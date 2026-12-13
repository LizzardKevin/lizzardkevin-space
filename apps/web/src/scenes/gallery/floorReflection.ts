import { Object3D, type Mesh, type Camera } from "three";
import type { MeshStandardNodeMaterial, Node } from "three/webgpu";
import { abs, cameraPosition, float, normalWorld, positionWorld, reflector, vec3 } from "three/tsl";
import { MAIN_FLOOR } from "./archiveInstallation.ts";

import { ENTRY_VIEW } from "./galleryViewLayers.ts";

// The entrance and atrium are in separate sightline groups. Each only needs
// a reduced, prefiltered image of the visible room, with no recursive bounces.
export function mountFloorReflection(root: Object3D, camera: Camera, entrance = false) {
  const floor = entrance ? "ARCH_FLOOR_PLASTER_WHITE_016" : "ARCH_FLOOR_PLASTER_WHITE_001";
  const slab = root.getObjectByName(floor) as Mesh;
  const source = slab.material as MeshStandardNodeMaterial;
  const surface = source.clone();
  const plane = new Object3D();
  plane.position.y = entrance ? MAIN_FLOOR + 14 : MAIN_FLOOR;
  plane.rotation.x = -Math.PI / 2;
  plane.updateMatrixWorld();
  const reflection = reflector({ target: plane, resolutionScale: .28, bounces: false, generateMipmaps: true });
  // The first frame can be compiled inside the entrance's restricted view.
  // The mirror must always face the main gallery, including after a reload.
  reflection.reflector.getVirtualCamera(camera).layers.set(entrance ? ENTRY_VIEW : 0);
  const eye = cameraPosition.sub(positionWorld).normalize();
  const grazing = abs(normalWorld.dot(eye)).oneMinus().clamp().pow(3);
  const film = normalWorld.y.max(0).mul(grazing.mul(entrance ? .14 : .235).add(entrance ? .038 : .079));
  reflection.levelNode = float(2.05);
  const light = reflection as Node<"vec4">;
  surface.emissiveNode = light.rgb.mul(film).mul(vec3(.92, .965, 1));
  surface.colorNode = (source.colorNode as Node<"vec3">).mul(film.oneMinus());
  slab.material = surface;
  return () => {
    slab.material = source;
    surface.dispose();
    reflection.dispose();
  };
}
