import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { prepareGalleryMaterials } from "./prepareGalleryMaterials";
import { RenderPipeline, WebGPURenderer, type Node } from "three/webgpu";
import { clamp, color, float, Fn, If, length, Loop, max, mix, pass, perspectiveDepthToViewZ, renderOutput, rtt, saturation, smoothstep, uniform, uniformArray, uv, vec2, vec3, vec4 } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { fxaa } from "three/addons/tsl/display/FXAANode.js";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import {
  ENABLE_GALLERY_COLOR_GRADE,
  ENABLE_GALLERY_FXAA,
  ENABLE_GALLERY_RENDERER_ANTIALIAS,
  ENABLE_GALLERY_VIGNETTE,
  GALLERY_COLOR_GRADE,
  GALLERY_VIGNETTE,
} from "../scenes/gallery/galleryConfig";
import type { SpaceQualityConfig } from "../space/spaceVisualSettings";
import { readSpaceReducedMotionPreference } from "../space/spaceMotionPolicy";
import { advanceFocusDepthTransition, computeVisibleExhibitBounds, resolveFocusDepth, startFocusDepthTransition, type ExhibitFocusSample, type FocusDepthTransition } from "./exhibitFocusDepth";
import { advanceFocusTransition, createFocusTransition, resolveFocusEffect, setFocusTarget } from "./exhibitFocusTransition";
import {
  disposeGalleryPipelineResources,
  type GalleryPipelineResources,
} from "./galleryPipelineLifecycle";
import { createAtriumScattering } from "./atriumScattering";
import { GALLERY_KEY_LIGHT_NAME } from "../scenes/gallery/galleryShadow";

type PostFxContext = {
  scattering: ReturnType<typeof createAtriumScattering>;
  scene: THREE.Scene;
  camera: THREE.Camera;
  sceneColor: ReturnType<ReturnType<typeof pass>["getTextureNode"]>;
  sceneDepth: ReturnType<ReturnType<typeof pass>["getTextureNode"]>;
  motionBlur: Node<"bool">;
  motionVelocity: Node<"vec2">;
  fullPostProcessing: boolean;
  toneMapping: THREE.ToneMapping;
  outputColorSpace: THREE.ColorSpace;
  focusStrength: Node<"float">;
  focusFar: Node<"float">;
  focusResolution: Node<"vec2">;
  maxFocusBlur: number;
};

type TslColorNode = ReturnType<typeof vec4>;
type BloomConfig = SpaceQualityConfig["post"]["bloom"];
type BloomNode = ReturnType<typeof bloom> & { dispose: () => void };
type OcclusionConfig = SpaceQualityConfig["post"]["ambientOcclusion"];
type FocusConfig = SpaceQualityConfig["post"]["exhibitFocus"];
type OcclusionNode = ReturnType<typeof ao> & {
  dispose: () => void;
  _noiseNode?: { value?: THREE.Texture };
};
type OcclusionTexture = ReturnType<OcclusionNode["getTextureNode"]>;
type OcclusionSample = {
  texture: OcclusionTexture;
  resolution: Node<"vec2">;
  strength: number;
};

function sampleOcclusion(occlusion: OcclusionSample, point: Node<"vec2">) {
  // Smooth the low-resolution AO in the composite without another render target.
  const offset = vec2(0.85).div(occlusion.resolution);
  const horizontal = vec2(offset.x, 0);
  const vertical = vec2(0, offset.y);
  const center = occlusion.texture.sample(point).r;
  const left = occlusion.texture.sample(point.sub(horizontal)).r;
  const right = occlusion.texture.sample(point.add(horizontal)).r;
  const top = occlusion.texture.sample(point.sub(vertical)).r;
  const bottom = occlusion.texture.sample(point.add(vertical)).r;
  const a = occlusion.texture.sample(point.add(vec2(offset.x, offset.y))).r;
  const b = occlusion.texture.sample(point.add(vec2(offset.x.negate(), offset.y))).r;
  const c = occlusion.texture.sample(point.add(vec2(offset.x, offset.y.negate()))).r;
  const d = occlusion.texture.sample(point.sub(offset)).r;
  const softened = center.add(left).add(right).add(top).add(bottom).add(a).add(b).add(c).add(d).div(9);
  return mix(float(1), softened, float(occlusion.strength));
}

function sampleCameraMotion(
  sceneColor: PostFxContext["sceneColor"],
  velocity: PostFxContext["motionVelocity"],
  occlusion: OcclusionSample | null,
) {
  const center = uv();
  const near = velocity.mul(1 / 6);
  const far = velocity.mul(0.5);
  // Symmetric, normalized taps keep stationary frames at the original brightness.
  const sample = (point: Node<"vec2">) => {
    const colorAtPoint = sceneColor.sample(point);
    if (!occlusion) return colorAtPoint;
    const visibility = sampleOcclusion(occlusion, point);
    return vec4(colorAtPoint.rgb.mul(visibility), colorAtPoint.a);
  };
  return sample(center.sub(far))
    .add(sample(center.sub(near)))
    .add(sample(center.add(near)))
    .add(sample(center.add(far)))
    .mul(0.25);
}

/** Background-only defocus. A uniform branch skips the gathers when idle. */
function applyExhibitDepthOfField(
  ctx: PostFxContext,
  source: TslColorNode,
  occlusion: OcclusionSample | null,
) {
  const camera = ctx.camera as THREE.PerspectiveCamera;
  const viewDepth = (point: Node<"vec2">) =>
    perspectiveDepthToViewZ(ctx.sceneDepth.sample(point).r, float(camera.near), float(camera.far)).negate();
  const sampleAt = (point: Node<"vec2">) => {
    const shade = (p: Node<"vec2">) => {
      const c = ctx.sceneColor.sample(p).rgb;
      if (!occlusion) return c;
      // Gathered AO taps are averaged by the blur itself; avoid nine AO taps per sample.
      const visibility = mix(float(1), occlusion.texture.sample(p).r, float(occlusion.strength));
      return c.mul(visibility);
    };
    const sample = vec3(0).toVar();
    If(ctx.motionBlur, () => {
      const near = ctx.motionVelocity.mul(1 / 6);
      const far = ctx.motionVelocity.mul(0.5);
      sample.assign(shade(point.sub(far)).add(shade(point.sub(near)))
        .add(shade(point.add(near))).add(shade(point.add(far))).mul(0.25));
    }).Else(() => { sample.assign(shade(point)); });
    return sample;
  };
  // Symmetric spiral taps distribute the blur across a disk without a visible cross.
  const directions = Array.from({ length: 8 }, (_, i) => {
    const radius = Math.sqrt((i + 0.5) / 8);
    const angle = i * 2.399963229728653;
    return [radius * Math.cos(angle), radius * Math.sin(angle)] as const;
  }).flatMap(([x, y]) => [[x, y], [-x, -y]] as const);
  // Keep one loop in the shader instead of duplicating motion and depth sampling 16 times.
  const disk = uniformArray<"vec2">(directions.map(([x, y]) => new THREE.Vector2(x, y)));
  return Fn(() => {
    const result = source.toVar();
    If(ctx.focusStrength.greaterThan(0.001), () => {
      const distance = viewDepth(uv());
      const range = max(float(2.5), ctx.focusFar.mul(0.5));
      const blur = smoothstep(ctx.focusFar, ctx.focusFar.add(range), distance).mul(ctx.focusStrength);
      If(blur.greaterThan(0.001), () => {
        const sum = source.rgb.toVar();
        const weight = float(1).toVar();
        const scale = float(ctx.maxFocusBlur).mul(ctx.focusResolution.y.div(1080)).mul(blur);
        Loop(directions.length, ({ i }) => {
          const p = uv().add(disk.element(i).div(ctx.focusResolution).mul(scale));
          const sampleDistance = viewDepth(p);
          // Do not pull foreground exhibit colors across its silhouette.
          const w = smoothstep(ctx.focusFar.sub(0.2), ctx.focusFar.add(0.5), sampleDistance);
          sum.addAssign(sampleAt(p).mul(w));
          weight.addAssign(w);
        });
        result.assign(vec4(mix(source.rgb, sum.div(weight), blur), source.a));
      });
    });
    return result;
  })() as unknown as TslColorNode;
}

function buildPostFxOutput(
  ctx: PostFxContext,
  bloomConfig: BloomConfig,
  occlusionConfig: OcclusionConfig,
  owned: Pick<GalleryPipelineResources, "bloomNode" | "fxaaInput" | "occlusionNode" | "occlusionNoise">,
) {
  let occlusion: OcclusionSample | null = null;
  if (occlusionConfig.enabled) {
    // Three's runtime supports null normals and reconstructs them from the
    // existing depth texture; its TypeScript declaration omits that option.
    const node = ao(ctx.sceneDepth, null as unknown as Node, ctx.camera) as OcclusionNode;
    node.resolutionScale = occlusionConfig.resolutionScale;
    node.radius.value = occlusionConfig.radius;
    node.thickness.value = occlusionConfig.thickness;
    node.samples.value = occlusionConfig.samples;
    occlusion = {
      texture: node.getTextureNode(),
      resolution: node.resolution,
      strength: occlusionConfig.strength,
    };
    owned.occlusionNode = node;
    // GTAONode.dispose() frees its target and material, but not its noise texture.
    owned.occlusionNoise = node._noiseNode?.value;
  }
  // A uniform toggles blur without rebuilding the scene, bloom, shadows or AO.
  const sceneColor = Fn(() => {
    const result = vec4(0).toVar();
    If(ctx.motionBlur, () => {
      result.assign(sampleCameraMotion(ctx.sceneColor, ctx.motionVelocity, occlusion));
    }).Else(() => { result.assign(ctx.sceneColor); });
    return result;
  })();
  let out = sceneColor as unknown as TslColorNode;
  if (occlusion) {
    const aoSample = occlusion;
    out = Fn(() => {
      const shaded = sceneColor.toVar();
      If(ctx.motionBlur.not(), () => {
        const visibility = sampleOcclusion(aoSample, uv());
        shaded.assign(vec4(sceneColor.rgb.mul(visibility), sceneColor.a));
      });
      return shaded;
    })() as unknown as TslColorNode;
  }

  if (ctx.maxFocusBlur > 0) out = applyExhibitDepthOfField(ctx, out, occlusion);
  if (ctx.scattering) out = ctx.scattering.composite(out) as TslColorNode;

  if (ctx.fullPostProcessing && ENABLE_GALLERY_COLOR_GRADE) {
    const bright = out.rgb.mul(float(GALLERY_COLOR_GRADE.brightness));
    const contrasted = bright.sub(vec3(0.5)).mul(float(GALLERY_COLOR_GRADE.contrast)).add(vec3(0.5));
    const saturated = saturation(contrasted, float(GALLERY_COLOR_GRADE.saturation));
    const tinted = mix(saturated, saturated.mul(color(GALLERY_COLOR_GRADE.tint)), float(GALLERY_COLOR_GRADE.tintStrength));
    out = vec4(clamp(tinted, vec3(0), vec3(1)), out.a);
  }

  if (ctx.fullPostProcessing && bloomConfig.enabled) {
    const bloomNode = bloom(
      sceneColor,
      bloomConfig.strength,
      bloomConfig.radius,
      bloomConfig.threshold,
    ) as BloomNode;
    owned.bloomNode = bloomNode;
    out = out.add(bloomNode) as unknown as TslColorNode;
  }

  if (ctx.fullPostProcessing && ENABLE_GALLERY_VIGNETTE) {
    // Lightweight vignette in TSL (no extra passes).
    const p = uv().sub(vec2(0.5, 0.5)).mul(float(2.0));
    const r = length(p);
    const v = smoothstep(float(GALLERY_VIGNETTE.inner), float(GALLERY_VIGNETTE.outer), r);
    const darken = float(1.0).sub(v.mul(float(GALLERY_VIGNETTE.strength)));
    out = out.mul(vec4(vec3(darken), 1.0)) as unknown as TslColorNode;
  }

  if (ENABLE_GALLERY_FXAA) {
    // FXAA expects display-referred sRGB input. RenderPipeline normally applies
    // this transform after outputNode, so do it explicitly before FXAA instead.
    out = renderOutput(out, ctx.toneMapping, ctx.outputColorSpace) as unknown as TslColorNode;
    // FXAA reads only display color. Its input never needs a second depth buffer.
    const fxaaInput = rtt(out);
    if (fxaaInput.renderTarget) fxaaInput.renderTarget.depthBuffer = false;
    owned.fxaaInput = fxaaInput;
    out = fxaa(fxaaInput) as unknown as TslColorNode;
  }

  return out;
}

/**
 * Gallery scene occlusion, full-profile effects and optional camera-motion blur.
 * When all effects are off, R3F's default draw renders the scene directly.
 */
export function GalleryRenderPipeline({
  bloom: bloomConfig,
  ambientOcclusion: occlusionConfig,
  exhibitFocus: focusConfig,
  focusSampleRef,
  focusVignetteRef,
  suspended,
  focusEnabled,
  fullPostProcessing,
  motionBlurEnabled,
}: {
  bloom: BloomConfig;
  ambientOcclusion: OcclusionConfig;
  exhibitFocus: FocusConfig;
  focusSampleRef: RefObject<ExhibitFocusSample | null>;
  focusVignetteRef: RefObject<HTMLDivElement | null>;
  suspended: boolean;
  focusEnabled: boolean;
  fullPostProcessing: boolean;
  motionBlurEnabled: boolean;
}) {
  const gl = useThree((state) => state.gl as unknown as WebGPURenderer);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const viewportSize = useThree((state) => state.size);
  const pipelineRef = useRef<RenderPipeline | null>(null);
  const prepared = useRef(false);
  const scatteringRef = useRef<ReturnType<typeof createAtriumScattering>>(null);
  const [atriumLight, setAtriumLight] = useState<THREE.DirectionalLight | null>(null);
  const focusStrength = useMemo(() => uniform(0), []);
  const focusFar = useMemo(() => uniform(1), []);
  const focusResolution = useMemo(() => uniform(new THREE.Vector2(1920, 1080)), []);
  const motionBlur = useMemo(() => uniform(false), []);
  const uniformsRef = useRef({ motionBlur, strength: focusStrength, far: focusFar, resolution: focusResolution });
  const focusTransition = useRef(createFocusTransition());
  const reducedMotionRef = useRef(readSpaceReducedMotionPreference());
  const focusTarget = useRef<{
    object: THREE.Object3D;
    bounds: THREE.Box3;
  } & FocusDepthTransition | null>(null);
  const drawingBufferSize = useMemo(() => new THREE.Vector2(), []);
  const motionVelocity = useMemo(() => uniform(new THREE.Vector2()), []);
  const cameraMotionRef = useRef<{
    position: THREE.Vector3;
    yaw: number;
    pitch: number;
  } | null>(null);
  const cameraPosition = useMemo(() => new THREE.Vector3(), []);
  const cameraDirection = useMemo(() => new THREE.Vector3(), []);
  const cameraQuaternion = useMemo(() => new THREE.Quaternion(), []);
  const cameraRight = useMemo(() => new THREE.Vector3(), []);
  const cameraUp = useMemo(() => new THREE.Vector3(), []);
  const cameraMovement = useMemo(() => new THREE.Vector3(), []);
  const bloomEnabled = bloomConfig.enabled;
  const bloomRadius = bloomConfig.radius;
  const bloomStrength = bloomConfig.strength;
  const bloomThreshold = bloomConfig.threshold;
  const useBloom = fullPostProcessing && bloomEnabled;
  const useColorGrade = fullPostProcessing && ENABLE_GALLERY_COLOR_GRADE;
  const useVignette = fullPostProcessing && ENABLE_GALLERY_VIGNETTE;
  const useFxaa = ENABLE_GALLERY_FXAA;
  const useOcclusion = occlusionConfig.enabled;
  const postFxEnabled = motionBlurEnabled || useBloom || useColorGrade || useVignette || useFxaa || useOcclusion || focusConfig.enabled;
  // Keep scene color, depth and transmission textures across the first shadow
  // map and motion-blur changes. Avoid four offscreen samples when FXAA runs.
  const scenePass = useMemo(() => pass(scene, camera, {
    samples: useFxaa || !ENABLE_GALLERY_RENDERER_ANTIALIAS ? 0 : 4,
  }), [scene, camera, useFxaa]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => { reducedMotionRef.current = media.matches; };
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => () => {
    if (focusVignetteRef.current) focusVignetteRef.current.style.opacity = "0";
  }, [focusVignetteRef]);

  const resetFocus = useCallback(() => {
    focusSampleRef.current = null;
    focusTransition.current = createFocusTransition();
    focusTarget.current = null;
    uniformsRef.current.strength.value = 0;
    if (focusVignetteRef.current) focusVignetteRef.current.style.opacity = "0";
  }, [focusSampleRef, focusVignetteRef]);

  useLayoutEffect(() => {
    if (suspended) resetFocus();
  }, [resetFocus, suspended]);

  useEffect(() => {
    const onVisibilityChange = () => { if (document.hidden) resetFocus(); };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [resetFocus]);

  useLayoutEffect(() => {
    cameraMotionRef.current = null;
    motionVelocity.value.set(0, 0);
    if (!postFxEnabled) {
      pipelineRef.current = null;
      return;
    }

    const pipeline = new RenderPipeline(gl);
    // FXAA already receives an explicitly transformed display-color node above.
    // Avoid applying tone mapping/output color conversion a second time.
    pipeline.outputColorTransform = !useFxaa;
    const sceneColor = scenePass.getTextureNode("output");
    const sceneDepth = scenePass.getTextureNode("depth");
    const shadowDepth = atriumLight?.shadow.map?.depthTexture;
    const scattering = fullPostProcessing && atriumLight && shadowDepth && camera instanceof THREE.PerspectiveCamera
      ? createAtriumScattering(scene, camera, atriumLight, sceneDepth, shadowDepth)
      : null;
    scatteringRef.current = scattering;
    const owned: Pick<GalleryPipelineResources, "bloomNode" | "fxaaInput" | "occlusionNode" | "occlusionNoise"> = {};

    pipeline.outputNode = buildPostFxOutput(
      {
        scattering,
        scene,
        camera,
        sceneColor,
        sceneDepth,
        motionBlur,
        motionVelocity,
        fullPostProcessing,
        toneMapping: gl.toneMapping,
        outputColorSpace: gl.outputColorSpace as THREE.ColorSpace,
        focusStrength,
        focusFar,
        focusResolution,
        maxFocusBlur: focusConfig.enabled ? focusConfig.maxBlurPixels : 0,
      },
      {
        enabled: bloomEnabled,
        radius: bloomRadius,
        strength: bloomStrength,
        threshold: bloomThreshold,
      },
      occlusionConfig,
      owned,
    );
    pipeline.needsUpdate = true;
    pipelineRef.current = pipeline;

    return () => {
      scattering?.dispose();
      scatteringRef.current = null;
      disposeGalleryPipelineResources({
        pipeline,
        bloomNode: owned.bloomNode,
        fxaaInput: owned.fxaaInput,
        occlusionNode: owned.occlusionNode,
        occlusionNoise: owned.occlusionNoise,
      });
      pipelineRef.current = null;
    };
  }, [
    gl,
    scene,
    scenePass,
    camera,
    atriumLight,
    motionBlur,
    motionVelocity,
    focusStrength,
    focusFar,
    focusResolution,
    focusConfig.enabled,
    focusConfig.maxBlurPixels,
    fullPostProcessing,
    useFxaa,
    occlusionConfig,
    postFxEnabled,
    useBloom,
    bloomEnabled,
    bloomRadius,
    bloomStrength,
    bloomThreshold,
    useColorGrade,
    useVignette,
  ]);

  useLayoutEffect(() => () => scenePass.dispose(), [scenePass]);

  useLayoutEffect(() => {
    uniformsRef.current.motionBlur.value = motionBlurEnabled;
  }, [motionBlurEnabled]);

  useFrame((_, delta) => {
    if (!postFxEnabled || suspended) return;
    if (fullPostProcessing && !atriumLight) {
      // The existing scene draw allocates the shadow map on the first lit frame.
      const light = scene.getObjectByName(GALLERY_KEY_LIGHT_NAME);
      if (light instanceof THREE.DirectionalLight && light.shadow.map?.depthTexture) setAtriumLight(light);
    }
    scatteringRef.current?.update(gl, delta, reducedMotionRef.current);
    const sample = focusConfig.enabled && focusEnabled ? focusSampleRef.current : null;
    const targetId = sample ? `${sample.target.exhibitId}:${sample.target.object.uuid}` : null;
    let transition = setFocusTarget(focusTransition.current, targetId);
    transition = advanceFocusTransition(transition, document.hidden || delta > 0.5 ? 0 : delta);
    focusTransition.current = transition;
    const effect = resolveFocusEffect(transition, reducedMotionRef.current);
    uniformsRef.current.strength.value = effect.depth;
    if (focusVignetteRef.current) focusVignetteRef.current.style.opacity = String(effect.vignette);
    if (sample) {
      let target = focusTarget.current;
      if (!target || target.object !== sample.target.object) {
        const bounds = computeVisibleExhibitBounds(sample.target.object);
        const initial = resolveFocusDepth(camera, bounds, sample.hitPoint);
        const motion = startFocusDepthTransition(target?.currentFar ?? null, initial.far);
        target = { object: sample.target.object, bounds, ...motion };
        focusTarget.current = target;
      }
      const depth = resolveFocusDepth(camera, target.bounds, sample.hitPoint);
      const motion = advanceFocusDepthTransition(target, depth.far, delta);
      focusTarget.current = { ...target, ...motion };
      uniformsRef.current.far.value = motion.currentFar;
    } else if (transition.strength === 0) {
      // Do not retain an unloaded exhibit after its fade-out has finished.
      focusTarget.current = null;
    }
    gl.getDrawingBufferSize(drawingBufferSize);
    uniformsRef.current.resolution.value.copy(drawingBufferSize);
    if (!motionBlurEnabled || document.hidden || delta <= 0 || delta > 0.1) {
      motionVelocity.value.set(0, 0);
      cameraMotionRef.current = null;
    } else {
      camera.getWorldPosition(cameraPosition);
      camera.getWorldDirection(cameraDirection);
      camera.getWorldQuaternion(cameraQuaternion);

      const yaw = Math.atan2(cameraDirection.x, -cameraDirection.z);
      const pitch = Math.asin(THREE.MathUtils.clamp(cameraDirection.y, -1, 1));
      const previousMotion = cameraMotionRef.current;

      if (previousMotion) {
        const yawDelta = Math.atan2(
          Math.sin(yaw - previousMotion.yaw),
          Math.cos(yaw - previousMotion.yaw),
        );
        const pitchDelta = pitch - previousMotion.pitch;
        const verticalFov = THREE.MathUtils.degToRad(
          camera instanceof THREE.PerspectiveCamera ? camera.fov : 70,
        );
        const aspect = viewportSize.width / Math.max(viewportSize.height, 1);
        const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);

        cameraRight.set(1, 0, 0).applyQuaternion(cameraQuaternion);
        cameraUp.set(0, 1, 0).applyQuaternion(cameraQuaternion);
        cameraMovement.copy(cameraPosition).sub(previousMotion.position);
        const lateralMovement = cameraMovement.dot(cameraRight);
        const verticalMovement = cameraMovement.dot(cameraUp);
        const referenceDistance = 3;
        const horizontalTravel = referenceDistance * 2 * Math.tan(horizontalFov / 2);
        const verticalTravel = referenceDistance * 2 * Math.tan(verticalFov / 2);
        const velocityX = -yawDelta / horizontalFov - lateralMovement / horizontalTravel;
        const velocityY = pitchDelta / verticalFov + verticalMovement / verticalTravel;

        motionVelocity.value.set(
          THREE.MathUtils.clamp(velocityX, -0.035, 0.035),
          THREE.MathUtils.clamp(velocityY, -0.035, 0.035),
        );
      } else {
        motionVelocity.value.set(0, 0);
      }

      if (!previousMotion) {
        cameraMotionRef.current = {
          position: cameraPosition.clone(),
          yaw,
          pitch,
        };
      } else {
        previousMotion.position.copy(cameraPosition);
        previousMotion.yaw = yaw;
        previousMotion.pitch = pitch;
      }
    }
    const pipeline = pipelineRef.current;
    if (!pipeline) return;
    if (prepared.current) {
      pipeline.render();
      return;
    }
    prepared.current = true;
    const restore = prepareGalleryMaterials(scene, camera.layers.mask);
    try {
      pipeline.render();
    } finally {
      restore();
    }
  }, postFxEnabled ? 1 : 0);

  return null;
}
