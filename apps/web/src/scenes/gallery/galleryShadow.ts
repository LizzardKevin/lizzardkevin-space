import * as THREE from "three";
import { ClippingGroup } from "three/webgpu";
import { GALLERY_SHADOW } from "./galleryConfig.ts";

/** Name of the SpaceSession key light so the gallery can fit its shadow camera without prop drilling. */
export const GALLERY_KEY_LIGHT_NAME = "space_gallery_key_light";

/** The walking camera uses layer 0. Only the sun's depth camera sees this copy. */
const ROOF_SHADOW_LAYER = 1;

/**
 * The atrium's luminous ceiling has an opaque backing in the export. Admit
 * daylight through the diffuser while retaining the real roof outside its
 * footprint. The mullions, overhangs and exhibits still cast their own shadows.
 */
export function mountAtriumShadowAperture(root: THREE.Object3D, shadowCamera: THREE.Camera) {
  const roof = root.getObjectByName("ARCH_CEILING_PLASTER_WHITE_002");
  const diffuser = root.getObjectByName("LIGHT_GENERIC_LIGHT_146");
  if (!(roof instanceof THREE.Mesh) || !roof.castShadow || !(diffuser instanceof THREE.Mesh)) return;

  diffuser.updateWorldMatrix(true, false);
  const footprint = new THREE.Box3().setFromObject(diffuser);
  if (footprint.isEmpty()) return;
  const { min, max } = footprint;
  const aperture = new ClippingGroup();
  aperture.clipShadows = true;
  aperture.clipIntersection = true;
  aperture.clippingPlanes = [
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), min.x),
    new THREE.Plane(new THREE.Vector3(1, 0, 0), -max.x),
    new THREE.Plane(new THREE.Vector3(0, 0, -1), min.z),
    new THREE.Plane(new THREE.Vector3(0, 0, 1), -max.z),
  ];

  const caster = new THREE.Mesh(roof.geometry, roof.material);
  caster.name = "atrium_roof_shadow";
  caster.castShadow = true;
  caster.layers.set(ROOF_SHADOW_LAYER);
  caster.raycast = () => {};
  const layerWasEnabled = shadowCamera.layers.isEnabled(ROOF_SHADOW_LAYER);
  shadowCamera.layers.enable(ROOF_SHADOW_LAYER);
  roof.castShadow = false;
  roof.add(aperture);
  aperture.add(caster);

  return () => {
    roof.remove(aperture);
    roof.castShadow = true;
    if (!layerWasEnabled) shadowCamera.layers.disable(ROOF_SHADOW_LAYER);
  };
}

/** Finish on the exact settled pose even if the previous refresh was one frame ago. */
export function nextSelectorShadowRefresh(now: number, next: number, settled: boolean) {
  if (settled) return 0;
  return now >= next ? now + 1 / 15 : null;
}

/**
 * Fit a directional light's orthographic shadow camera to the gallery bounds in
 * LIGHT SPACE: project the 8 bounds corners into the light's view frame and hug
 * their min/max. The light keeps its authored direction and is pushed out along
 * it. Tight per-axis coverage + short depth range = denser texels and no acne.
 */
export function fitDirectionalShadowCamera(
  light: THREE.DirectionalLight,
  bounds: THREE.Box3,
  margin = GALLERY_SHADOW.margin,
): void {
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const radius = size.length() / 2;

  const direction = light.position.clone().sub(light.target.position);
  if (direction.lengthSq() === 0) direction.set(1, 1, 1);
  direction.normalize();

  light.target.position.copy(center);
  light.position.copy(center.clone().add(direction.multiplyScalar(radius * 2 + margin)));
  light.target.updateMatrixWorld();

  const rotation = new THREE.Matrix4().lookAt(light.position, light.target.position, new THREE.Vector3(0, 1, 0));
  const lightWorld = new THREE.Matrix4()
    .makeTranslation(light.position.x, light.position.y, light.position.z)
    .multiply(rotation);
  const view = lightWorld.invert();

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const corner = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    corner.set(
      i & 1 ? bounds.max.x : bounds.min.x,
      i & 2 ? bounds.max.y : bounds.min.y,
      i & 4 ? bounds.max.z : bounds.min.z,
    ).applyMatrix4(view);
    minX = Math.min(minX, corner.x);
    maxX = Math.max(maxX, corner.x);
    minY = Math.min(minY, corner.y);
    maxY = Math.max(maxY, corner.y);
    minZ = Math.min(minZ, corner.z);
    maxZ = Math.max(maxZ, corner.z);
  }

  const camera = light.shadow.camera;
  camera.left = minX - margin;
  camera.right = maxX + margin;
  camera.top = maxY + margin;
  camera.bottom = minY - margin;
  camera.near = Math.max(0.1, -maxZ - margin);
  camera.far = -minZ + margin;
  camera.updateProjectionMatrix();

  // WebGPURenderer owns static updates per LightShadow (not on
  // renderer.shadowMap). Render the fitted camera once, then stay frozen until
  // a scene change explicitly marks this light again.
  light.shadow.autoUpdate = false;
  light.shadow.needsUpdate = true;
}

/**
 * Static-scene shadow policy: the map re-renders only when something asks for it.
 * Call after exhibit LOD mounts/unmounts so their silhouettes join the pass once.
 */
export function refreshStaticShadowMap(root: THREE.Object3D): void {
  const light = root.getObjectByName(GALLERY_KEY_LIGHT_NAME) as THREE.DirectionalLight | undefined;
  if (light?.isDirectionalLight && light.castShadow && !light.shadow.autoUpdate) {
    light.shadow.needsUpdate = true;
  }
}
