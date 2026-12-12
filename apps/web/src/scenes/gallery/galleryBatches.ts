import { Box3, Group, Matrix4, Mesh, Vector3, type Material, type Object3D } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type StaticMesh = Mesh<Mesh["geometry"], Material>;

// Keep groups local to a room. The three aperture planes are queried by
// shadow and air-light systems, so retain them as individual meshes.
function family(name: string) {
  if (name.startsWith("LIGHT_GENERIC_LIGHT_") && !/_(146|198|199)$/.test(name)) return "lamp";
  if (name.startsWith("GLASS_")) return "glass";
  if (name.startsWith("METAL_ALUMINUM_")) return "aluminium";
  if (name.startsWith("ARCH_STAIR_PLASTER_WHITE_")) return "steps";
}

function sector({ x, y, z }: Vector3) {
  if (x > 3.56) return "east" + Math.floor(y / 5);
  if (x > -4.73) return z < -12 ? "entry" : "stair" + Math.floor(y / 5);
  if (y < 20) return "base";
  if (z < 4.7) return y > 35 ? "roof" : "atrium" + Math.floor(y / 5);
  if (y > 35) return "theatre-roof";
  if (y > 32.32) return "soffit";
  return x < -23.9 ? "theatre-left" : x > -15.6 ? "theatre-right" : "tiers";
}

// Batch only authored static surfaces. Collision, rotation, interaction and
// daylight lookup objects keep the same identity and original geometry.
export function mountStaticBatches(root: Object3D) {
  const groups = new Map<string, StaticMesh[]>();
  const centre = new Vector3();
  const bounds = new Box3();
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  root.traverseVisible((object) => {
    if (!(object instanceof Mesh) || Array.isArray(object.material)) return;
    const type = family(object.name);
    if (!type) return;
    const geo = object.geometry;
    if (!geo.boundingBox) geo.computeBoundingBox();
    bounds.copy(geo.boundingBox).applyMatrix4(object.matrixWorld);
    // Large individual profiles retain their own frustum culling.
    if (type === "aluminium" && geo.attributes.position.count > 1800) return;
    const key = [
      type,
      sector(bounds.getCenter(centre)),
      object.material.uuid,
      object.layers.mask,
      object.castShadow,
      object.receiveShadow,
      !!geo.index,
      geo.hasAttribute("daylightUV"),
    ].join(":");
    const list = groups.get(key);
    if (list) list.push(object);
    else groups.set(key, [object]);
  });

  const merged = new Group();
  merged.name = "Static gallery fittings";
  const saved: StaticMesh[] = [];
  const local = new Matrix4();
  for (const [key, list] of groups) {
    if (list.length < 2) continue;
    const first = list[0];
    const parts = list.map((o) =>
      o.geometry.clone().applyMatrix4(local.multiplyMatrices(inverse, o.matrixWorld)),
    );
    const geometry = mergeGeometries(parts);
    parts.forEach((part) => part.dispose());
    geometry.computeBoundingSphere();
    const batch = new Mesh(geometry, first.material);
    batch.name = "Fittings " + key.split(":").slice(0, 2).join(" ");
    batch.layers.mask = first.layers.mask;
    batch.renderOrder = first.renderOrder;
    batch.receiveShadow = first.receiveShadow;
    batch.castShadow = first.castShadow;
    batch.matrixAutoUpdate = false;
    batch.raycast = () => {};
    merged.add(batch);
    for (const part of list) {
      part.visible = false;
      saved.push(part);
    }
  }
  root.add(merged);
  return () => {
    root.remove(merged);
    for (const item of saved) item.visible = true;
    for (const object of merged.children) (object as Mesh).geometry.dispose();
  };
}
