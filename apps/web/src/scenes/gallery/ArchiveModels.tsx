import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import {
  BufferGeometry,
  InstancedBufferAttribute,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Points,
  Sprite,
  type Material,
} from "three";
import { PointsNodeMaterial } from "three/webgpu";
import {
  attribute,
  float,
  instancedBufferAttribute,
  mix,
  modelViewMatrix,
  screenSize,
  sin,
  smoothstep,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { publicAssetUrl } from "../../platform/publicAssets";
import { useRegisterExhibitInteractionTarget } from "../exhibits/exhibitInteractionRegistry";
import { ARCHIVE_MODELS, cloudPicker, type ArchiveModel } from "./archiveInstallation";
import { LOWER_VIEW, LOWER_MASK } from "./galleryViewLayers";
import { archiveLighting } from "./archiveLighting";

function buildModel(spec: ArchiveModel, packed: Int16Array, simplified: boolean) {
  const {
    radius,
    yaw,
    elevation,
    id,
    base: [x, y, z],
  } = spec;
  const clock = uniform(0);
  const material = new PointsNodeMaterial();
  const data = Float32Array.from(packed, (value) => value / 32767);
  const samples = simplified
    ? attribute<"vec4">("survey", "vec4")
    : instancedBufferAttribute<"vec4">(new InstancedBufferAttribute(data, 4), "vec4");
  const local = samples.xyz.mul(radius);
  const position = modelViewMatrix.mul(vec4(local, 1));
  const depth = position.z.negate().max(0.001);
  const centre = modelViewMatrix.mul(vec4(0, 0, 0, 1)).z;
  const near = position.z.sub(centre).div(radius).mul(0.63).add(0.52).clamp(0.065, 1);
  const sweep = sin(clock.mul(0.46).add(yaw)).mul(0.95);
  const section = smoothstep(0.015, 0.067, samples.x.sub(sweep).abs()).oneMinus();
  const surface = mix(vec3(0.016, 0.14, 0.52), vec3(0.78, 1.0, 0.92), samples.w.sub(0.37).mul(1.55));
  const light = mix(surface, vec3(1.6, 0.49, 0.16), section);
  material.positionNode = local;
  material.colorNode = varying(light.mul(near.mul(1.01).add(0.035)));
  let points: Points | Sprite;
  if (simplified) {
    // Native points avoid a separate quad instance per sample on WebGL.
    const buffer = new InterleavedBuffer(data, 4);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new InterleavedBufferAttribute(buffer, 3, 0));
    geometry.setAttribute("survey", new InterleavedBufferAttribute(buffer, 4, 0));
    points = new Points(geometry, material);
  } else {
    const unit = depth.div(screenSize.y);
    material.sizeNode = float(radius * 0.0114)
      .clamp(unit.mul(2.1), unit.mul(9.2))
      .mul(section.mul(0.42).add(1));
    material.opacityNode = smoothstep(0.37, 0.5, uv().sub(vec2(0.5)).length()).oneMinus();
    material.alphaTest = 0.22;
    const sprite = new Sprite(material);
    sprite.geometry = sprite.geometry.clone();
    sprite.count = packed.length / 4;
    points = sprite;
  }
  material.transparent = false;
  material.toneMapped = false;
  material.fog = false;
  points.name = id;
  points.layers.enable(LOWER_VIEW);
  points.position.set(x, y + elevation, z);
  points.rotation.y = yaw;
  points.frustumCulled = false;
  points.userData = {
    exhibitId: id,
    archiveScreen: true,
    exhibitMaxDistance: 10,
    disableExhibitHoverHighlight: true,
  };
  points.raycast = cloudPicker(packed, radius);
  return {
    points,
    update(dt: number) {
      clock.value += dt;
      points.rotation.y = yaw + Math.sin(clock.value * 0.23) * 0.25;
    },
    dispose() {
      points.geometry.dispose();
      material.dispose();
    },
  };
}

function Projection({
  spec,
  reduced,
  simplified,
}: {
  spec: ArchiveModel;
  reduced: MediaQueryList;
  simplified: boolean;
}) {
  const [model, setModel] = useState<ReturnType<typeof buildModel> | null>(null);
  useRegisterExhibitInteractionTarget(model?.points);
  useEffect(() => {
    const controller = new AbortController();
    let instance: ReturnType<typeof buildModel> | undefined;
    const url = publicAssetUrl(`/clouds/${spec.id}.bin`);
    void fetch(url, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(url);
        const bytes = await response.arrayBuffer();
        if (controller.signal.aborted) return;
        instance = buildModel(spec, new Int16Array(bytes), simplified);
        setModel(instance);
      })
      .catch((error) => {
        if (!controller.signal.aborted) console.warn("SPACE", error);
      });
    return () => {
      controller.abort();
      instance?.dispose();
    };
  }, [spec, simplified]);
  useFrame((_, dt) => {
    if (model && !reduced.matches && !document.hidden) model.update(Math.min(0.08, dt));
  });
  return model ? <primitive object={model.points} /> : null;
}

function StudyRoom({ light, simplified }: { light: Material; simplified: boolean }) {
  const reduced = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)"), []);
  const geometry = useMemo(() => archiveLighting(), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <group name="Architectural studies" dispose={null}>
      <mesh layers-mask={LOWER_MASK} geometry={geometry} material={light} raycast={() => null} />
      {ARCHIVE_MODELS.map((spec) => (
        <Projection key={spec.id} spec={spec} reduced={reduced} simplified={simplified} />
      ))}
    </group>
  );
}

// The floor and flights occlude the installation from the upper galleries.
export function ArchiveModels({ light, simplified }: { light: Material; simplified: boolean }) {
  const [visible, setVisible] = useState(false);
  useFrame(({ camera }) => {
    const near = camera.position.y < (visible ? 21.8 : 20.9);
    if (visible !== near) setVisible(near);
  });
  return visible ? <StudyRoom light={light} simplified={simplified} /> : null;
}
