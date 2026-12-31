import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { RoomDeparture } from "../space/roomDeparture";
import * as THREE from "three";
import { compileNextGalleryObject, prepareGalleryMaterials } from "./prepareGalleryMaterials";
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
import { advanceFocusDepthTransition, computeVisibleExhibitBounds, resolveFocusDepth, startFocusDepthTransition, type ExhibitFocusSample, type FocusDepthTransition } from "./exhibitFocusDepth";
import { advanceFocusTransition, createFocusTransition, setFocusTarget } from "./exhibitFocusTransition";
import {
  disposeGalleryPipelineResources,
  type GalleryPipelineResources,
} from "./galleryPipelineLifecycle";
import { createAtriumScattering } from "./atriumScattering";
import { GALLERY_KEY_LIGHT_NAME } from "../scenes/gallery/galleryShadow";
import { createCorridorArrival } from "../lobby/corridorArrival";
import type { GalleryArrival } from "../lobby/galleryPassageMotion";

type PostFxContext = {
  needsArrivalFrame: boolean;
  scattering: ReturnType<typeof createAtriumScattering>;
  scene: THREE.Scene;
  camera: THREE.Camera;
  sceneColor: ReturnType<ReturnType<typeof pass>["getTextureNode"]>;
  sceneDepth: ReturnType<ReturnType<typeof pass>["getTextureNode"]>;
  motionBlur: Node<"bool">;
  motionVelocity: Node<"vec2">;
  zoomShutter: Node<"float">;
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
  // Four bilinear taps cover the surrounding 3x3 neighbourhood. At the
  // texel centre each neighbour contributes one ninth of the result.
  const offset = vec2(2 / 3).div(occlusion.resolution);
  const a = occlusion.texture.sample(point.add(vec2(offset.x, offset.y))).r;
  const b = occlusion.texture.sample(point.add(vec2(offset.x.negate(), offset.y))).r;
  const c = occlusion.texture.sample(point.add(vec2(offset.x, offset.y.negate()))).r;
  const d = occlusion.texture.sample(point.sub(offset)).r;
  const softened = a.add(b).add(c).add(d).mul(0.25);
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
  // Share the aperture samples with the shutter. Opposite pairs have
  // opposite exposure times, so even a pan stays centred without a second
  // four-tap motion kernel inside every depth-of-field tap.
  const directions = Array.from({ length: 8 }, (_, i) => {
    const radius = Math.sqrt((i + 0.5) / 8);
    const angle = i * 2.399963229728653;
    const shutter = (((i * 5) % 8) + .5) / 16;
    const offset = new THREE.Vector3(radius * Math.cos(angle), radius * Math.sin(angle), shutter);
    return [offset, offset.clone().negate()];
  }).flat();
  const disk = uniformArray<"vec3">(directions);
  return Fn(() => {
    const result = source.toVar();
    const radius = ctx.focusStrength.mul(ctx.focusResolution.y).mul(ctx.maxFocusBlur / 1080);
    If(radius.greaterThan(.35), () => {
      const distance = viewDepth(uv());
      const range = max(float(2.5), ctx.focusFar.mul(0.5));
      const blur = smoothstep(ctx.focusFar, ctx.focusFar.add(range), distance).mul(ctx.focusStrength);
      const scale = float(ctx.maxFocusBlur).mul(ctx.focusResolution.y.div(1080)).mul(blur);
      If(scale.greaterThan(.35), () => {
        const sum = source.rgb.toVar();
        const weight = float(1).toVar();
        const shutter = ctx.motionVelocity.add(uv().sub(.5).mul(ctx.zoomShutter));
        Loop(directions.length, ({ i }) => {
          const tap = disk.element(i);
          const p = uv().add(tap.xy.div(ctx.focusResolution).mul(scale)).add(shutter.mul(tap.z));
          const sampleDistance = viewDepth(p);
          // Do not pull foreground exhibit colors across its silhouette.
          const w = smoothstep(ctx.focusFar.sub(0.2), ctx.focusFar.add(0.5), sampleDistance);
          const c = ctx.sceneColor.sample(p).rgb;
          const shade = occlusion ? mix(float(1), occlusion.texture.sample(p).r, float(occlusion.strength)) : float(1);
          sum.addAssign(c.mul(w).mul(shade));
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
  // Both profiles receive the baked visibility and diffuse returns. Keep the
  // additional screen-space pass for the full profile's moving detail.
  if (occlusionConfig.enabled && ctx.fullPostProcessing) {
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

  if (ENABLE_GALLERY_FXAA || ctx.needsArrivalFrame) {
    // FXAA expects display-referred sRGB input. RenderPipeline normally applies
    // this transform after outputNode, so do it explicitly before FXAA instead.
    out = renderOutput(out, ctx.toneMapping, ctx.outputColorSpace) as unknown as TslColorNode;
    // FXAA reads only display color. Its input never needs a second depth buffer.
    const fxaaInput = rtt(out);
    if (fxaaInput.renderTarget) fxaaInput.renderTarget.depthBuffer = false;
    owned.fxaaInput = fxaaInput;
    const output = ENABLE_GALLERY_FXAA ? fxaa(fxaaInput) : fxaaInput;
    return { output, display: fxaaInput.value };
  }

  return { output: out, display: null };
}

/**
 * Gallery scene occlusion, full-profile effects and optional camera-motion blur.
 * When all effects are off, R3F's default draw renders the scene directly.
 */
export function GalleryRenderPipeline({
  arrival,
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
  arrival: GalleryArrival | null;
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
  const departure = useContext(RoomDeparture);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const viewportSize = useThree((state) => state.size);
  const pipelineRef = useRef<RenderPipeline | null>(null);
  const displayRef = useRef<THREE.Texture | null>(null);
  const assemblyRef = useRef<ReturnType<typeof createCorridorArrival> | null>(null);
  useLayoutEffect(() => {
    if (!arrival) return;
    const assembly = createCorridorArrival(gl, camera, arrival);
    assemblyRef.current = assembly;
    return () => {
      assemblyRef.current = null;
      assembly.dispose();
    };
  }, [arrival, camera, gl]);
  const prepared = useRef(false);
  const scatteringRef = useRef<ReturnType<typeof createAtriumScattering>>(null);
  const [atriumLight, setAtriumLight] = useState<THREE.DirectionalLight | null>(null);
  const focusStrength = useMemo(() => uniform(0), []);
  const focusFar = useMemo(() => uniform(1), []);
  const focusResolution = useMemo(() => uniform(new THREE.Vector2(1920, 1080)), []);
  const motionBlur = useMemo(() => uniform(false), []);
  const zoomShutter = useMemo(() => uniform(0), []);
  const uniformsRef = useRef({ motionBlur, zoomShutter, strength: focusStrength, far: focusFar, resolution: focusResolution });
  const focusTransition = useRef(createFocusTransition());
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
  const needsArrivalFrame = !useFxaa && arrival !== null;
  const useOcclusion = fullPostProcessing && occlusionConfig.enabled;
  const postFxEnabled = motionBlurEnabled || useBloom || useColorGrade || useVignette || useFxaa || useOcclusion || focusConfig.enabled || needsArrivalFrame;
  // Keep scene color, depth and transmission textures across the first shadow
  // map and motion-blur changes. Avoid four offscreen samples when FXAA runs.
  const scenePass = useMemo(() => pass(scene, camera, {
    samples: useFxaa || !ENABLE_GALLERY_RENDERER_ANTIALIAS ? 0 : 4,
  }), [scene, camera, useFxaa]);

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
    pipeline.outputColorTransform = !useFxaa && !needsArrivalFrame;
    const sceneColor = scenePass.getTextureNode("output");
    const sceneDepth = scenePass.getTextureNode("depth");
    const shadowDepth = atriumLight?.shadow.map?.depthTexture;
    const scattering = fullPostProcessing && atriumLight && shadowDepth && camera instanceof THREE.PerspectiveCamera
      ? createAtriumScattering(scene, camera, atriumLight, sceneDepth, shadowDepth)
      : null;
    scatteringRef.current = scattering;
    const owned: Pick<GalleryPipelineResources, "bloomNode" | "fxaaInput" | "occlusionNode" | "occlusionNoise"> = {};

    const { output, display } = buildPostFxOutput(
      {
        needsArrivalFrame,
        scattering,
        scene,
        camera,
        sceneColor,
        sceneDepth,
        motionBlur,
        motionVelocity,
        zoomShutter,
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
    pipeline.outputNode = output;
    displayRef.current = display;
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
      displayRef.current = null;
    };
  }, [
    gl,
    scene,
    scenePass,
    camera,
    atriumLight,
    motionBlur,
    motionVelocity,
    zoomShutter,
    focusStrength,
    focusFar,
    focusResolution,
    focusConfig.enabled,
    focusConfig.maxBlurPixels,
    fullPostProcessing,
    useFxaa,
    needsArrivalFrame,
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

  useFrame((_, delta) => {
    if (!postFxEnabled || suspended) return;
    if (fullPostProcessing && !atriumLight) {
      // The existing scene draw allocates the shadow map on the first lit frame.
      const light = scene.getObjectByName(GALLERY_KEY_LIGHT_NAME);
      if (light instanceof THREE.DirectionalLight && light.shadow.map?.depthTexture) {
        setAtriumLight(light);
        // This light rebuilds the post chain. Stage the fragments with that chain
        // so its first GPU compilation never lands on the first step.
        if (assemblyRef.current) return;
      }
    }
    scatteringRef.current?.update(gl, delta);
    const sample = focusConfig.enabled && focusEnabled ? focusSampleRef.current : null;
    const targetId = sample ? `${sample.target.exhibitId}:${sample.target.object.uuid}` : null;
    let transition = setFocusTarget(focusTransition.current, targetId);
    transition = advanceFocusTransition(transition, document.hidden || delta > 0.5 ? 0 : delta);
    focusTransition.current = transition;
    uniformsRef.current.strength.value = transition.strength;
    if (focusVignetteRef.current) focusVignetteRef.current.style.opacity = String(transition.strength);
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
    uniformsRef.current.zoomShutter.value = 0;
    if (departure) {
      // Reuse the scene depth and the 16 aperture samples. A CSS blur over
      // the whole viewport would also blur close objects and stall the dive.
      const { defocus, shutter } = departure.sample(Number(document.timeline.currentTime));
      uniformsRef.current.zoomShutter.value = shutter;
      uniformsRef.current.strength.value = Math.max(defocus, transition.strength);
      uniformsRef.current.far.value = .1;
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
    // Subpixel velocities only gather nearly identical texels.
    const dx = motionVelocity.value.x * drawingBufferSize.x;
    const dy = motionVelocity.value.y * drawingBufferSize.y;
    uniformsRef.current.motionBlur.value = motionBlurEnabled && dx * dx + dy * dy > .16;
    const pipeline = pipelineRef.current;
    if (!pipeline) return;
    if (assemblyRef.current && displayRef.current && prepared.current) {
      assemblyRef.current.render(pipeline, displayRef.current, drawingBufferSize);
      return;
    }
    if (prepared.current) {
      pipeline.render();
      compileNextGalleryObject(gl, scene, camera, scenePass.renderTarget);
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
