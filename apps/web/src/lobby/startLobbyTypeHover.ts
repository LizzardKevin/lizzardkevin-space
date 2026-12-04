import { Raycaster, Vector2, Vector3, type Camera, type Intersection, type Mesh } from "three";

/** Pick the intact letter even while its visible pieces are moving apart. */
export class LobbyTypeHover {
  surface: Mesh | null = null;
  readonly contact = new Vector3();
  reducedMotion = false;
  private readonly surfaces: Mesh[] = [];
  private readonly ray = new Raycaster();
  private readonly hits: Intersection<Mesh>[] = [];
  private readonly cursor = new Vector2();
  private readonly ndc = new Vector2();
  private active = false;
  private dirty = false;
  private width = 0;
  private height = 0;

  register(surface: Mesh) {
    this.surfaces.push(surface);
    this.dirty = true;
    return () => {
      this.surfaces.splice(this.surfaces.indexOf(surface), 1);
      if (this.surface === surface) this.surface = null;
      this.dirty = true;
    };
  }

  move(x: number, y: number) {
    this.cursor.set(x, y);
    this.active = true;
    this.dirty = true;
  }

  clear() {
    this.active = false;
    this.surface = null;
  }

  setReducedMotion(reduced: boolean) {
    this.reducedMotion = reduced;
    this.clear();
  }

  pick(camera: Camera, width: number, height: number) {
    if (!this.active || (!this.dirty && width === this.width && height === this.height)) return;
    this.dirty = false;
    this.width = width;
    this.height = height;
    this.ndc.set(2 * this.cursor.x / width - 1, 1 - 2 * this.cursor.y / height);
    camera.updateWorldMatrix(true, false);
    for (const mesh of this.surfaces) mesh.updateWorldMatrix(true, false);
    this.ray.setFromCamera(this.ndc, camera);
    this.hits.length = 0;
    const [hit] = this.ray.intersectObjects(this.surfaces, false, this.hits);
    this.surface = hit?.object ?? null;
    if (hit) hit.object.worldToLocal(this.contact.copy(hit.point));
  }
}

export function poseLobbyHoverShard(
  mesh: Mesh, pivot: Vector3, contact: Vector3 | null, height: number,
  index: number, strength: number, delta: number, time: number,
) {
  let target = 0;
  if (contact) {
    const bounds = mesh.geometry.boundingBox!;
    const x = contact.x - pivot.x;
    const y = contact.y - pivot.y;
    const edgeDistance = Math.hypot(
      Math.max(bounds.min.x - x, 0, x - bounds.max.x),
      Math.max(bounds.min.y - y, 0, y - bounds.max.y),
    );
    // The edge can be under the pointer even on a long piece whose pivot is far away.
    const distance = 0.70 * edgeDistance + 0.30 * Math.hypot(x, y);
    const near = Math.max(0, 1 - distance / (height * 0.49));
    target = near * near * (3 - 2 * near);
  }
  strength += (target - strength) * -Math.expm1(-Math.min(delta, 0.05) * (target > strength ? 21 : 15));
  if (strength < 0.002 && target < 0.002) strength = 0;

  const phase = (index + 1) * 2.39996;
  const dx = pivot.x / height + 0.085 * Math.cos(phase);
  const dy = pivot.y / height + 0.085 * Math.sin(phase);
  const length = Math.max(0.09, Math.hypot(dx, dy));
  const tremor = Math.sin(time * (27 + index * 1.3) + phase);
  const gap = height * strength * (0.046 + 0.0035 * tremor);
  mesh.position.set(
    pivot.x + gap * dx / length,
    pivot.y + gap * dy / length,
    pivot.z + height * strength * (0.022 + 0.009 * Math.cos(phase)),
  );
  mesh.rotation.set(
    strength * dy / length * 0.055, -strength * dx / length * 0.055,
    strength * (0.031 * Math.sin(phase) + 0.0045 * tremor),
  );
  return strength;
}
