import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { RenderPipeline, WebGPURenderer, type Node } from "three/webgpu";
import { clamp, color, float, length, mix, pass, renderOutput, saturation, smoothstep, uniform, uv, vec2, vec3, vec4 } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { fxaa } from "three/addons/tsl/display/FXAANode.js";
import {
  ENABLE_GALLERY_COLOR_GRADE,
  ENABLE_GALLERY_FXAA,
  ENABLE_GALLERY_VIGNETTE,
  GALLERY_COLOR_GRADE,
  GALLERY_VIGNETTE,
} from "../scenes/gallery/galleryConfig";
import type { SpaceQualityConfig } from "../space/spaceVisualSettings";
import {
  disposeGalleryPipelineResources,
  type GalleryPipelineResources,
} from "./galleryPipelineLifecycle";

type PostFxContext = {
  scene: THREE.Scene;
  camera: THREE.Camera;
  sceneColor: ReturnType<ReturnType<typeof pass>["getTextureNode"]>;
  motionBlurEnabled: boolean;
  motionVelocity: Node<"vec2">;
  fullPostProcessing: boolean;
  toneMapping: THREE.ToneMapping;
  outputColorSpace: THREE.ColorSpace;
};

type TslColorNode = ReturnType<typeof vec4>;
type BloomConfig = SpaceQualityConfig["post"]["bloom"];
type BloomNode = ReturnType<typeof bloom> & { dispose: () => void };
type FxaaInputNode = GalleryPipelineResources["fxaaInput"];

function sampleCameraMotion(
  sceneColor: PostFxContext["sceneColor"],
  velocity: PostFxContext["motionVelocity"],
) {
  const center = uv();
  const near = velocity.mul(1 / 6);
  const far = velocity.mul(0.5);
  // Symmetric, normalized taps keep stationary frames at the original brightness.
  return sceneColor.sample(center.sub(far))
    .add(sceneColor.sample(center.sub(near)))
    .add(sceneColor.sample(center.add(near)))
    .add(sceneColor.sample(center.add(far)))
    .mul(0.25);
}

function buildPostFxOutput(
  ctx: PostFxContext,
  bloomConfig: BloomConfig,
  owned: Pick<GalleryPipelineResources, "bloomNode" | "fxaaInput">,
) {
  const sceneColor = ctx.motionBlurEnabled
    ? sampleCameraMotion(ctx.sceneColor, ctx.motionVelocity)
    : ctx.sceneColor;
  let out = sceneColor as unknown as TslColorNode;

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

  if (ctx.fullPostProcessing && ENABLE_GALLERY_FXAA) {
    // FXAA expects display-referred sRGB input. RenderPipeline normally applies
    // this transform after outputNode, so do it explicitly before FXAA instead.
    out = renderOutput(out, ctx.toneMapping, ctx.outputColorSpace) as unknown as TslColorNode;
    const fxaaNode = fxaa(out);
    // fxaa() converts non-texture input to an owned RTT node. Three's
    // RenderPipeline.dispose() does not release that target or quad material.
    owned.fxaaInput = fxaaNode.textureNode as unknown as FxaaInputNode;
    out = fxaaNode as unknown as TslColorNode;
  }

  return out;
}

/**
 * WebGPU RenderPipeline for profile effects and optional camera-motion blur.
 * When all effects are off, R3F's default draw renders the scene directly.
 */
export function GalleryRenderPipeline({
  bloom: bloomConfig,
  fullPostProcessing,
  motionBlurEnabled,
}: {
  bloom: BloomConfig;
  fullPostProcessing: boolean;
  motionBlurEnabled: boolean;
}) {
  const gl = useThree((state) => state.gl as unknown as WebGPURenderer);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const viewportSize = useThree((state) => state.size);
  const pipelineRef = useRef<RenderPipeline | null>(null);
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
  const useFxaa = fullPostProcessing && ENABLE_GALLERY_FXAA;
  const postFxEnabled = motionBlurEnabled || useBloom || useColorGrade || useVignette || useFxaa;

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
    // Full uses FXAA. Keep the expensive scene render single-sampled instead of
    // inheriting renderer MSAA (which remains enabled for simplified/fallback).
    const scenePass = pass(scene, camera, { samples: useFxaa ? 0 : undefined });

    const sceneColor = scenePass.getTextureNode("output");
    const owned: Pick<GalleryPipelineResources, "bloomNode" | "fxaaInput"> = {};

    pipeline.outputNode = buildPostFxOutput(
      {
        scene,
        camera,
        sceneColor,
        motionBlurEnabled,
        motionVelocity,
        fullPostProcessing,
        toneMapping: gl.toneMapping,
        outputColorSpace: gl.outputColorSpace as THREE.ColorSpace,
      },
      {
        enabled: bloomEnabled,
        radius: bloomRadius,
        strength: bloomStrength,
        threshold: bloomThreshold,
      },
      owned,
    );
    pipeline.needsUpdate = true;
    pipelineRef.current = pipeline;

    return () => {
      disposeGalleryPipelineResources({
        pipeline,
        scenePass,
        bloomNode: owned.bloomNode,
        fxaaInput: owned.fxaaInput,
      });
      pipelineRef.current = null;
    };
  }, [
    gl,
    scene,
    camera,
    motionBlurEnabled,
    motionVelocity,
    fullPostProcessing,
    useFxaa,
    postFxEnabled,
    useBloom,
    bloomRadius,
    bloomStrength,
    bloomThreshold,
    useColorGrade,
    useVignette,
  ]);

  useFrame((_, delta) => {
    if (!postFxEnabled) return;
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
    pipelineRef.current?.render();
  }, postFxEnabled ? 1 : 0);

  return null;
}
