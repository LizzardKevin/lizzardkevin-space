import { Box3, Matrix4, Plane, Raycaster, Vector2, Vector3, Vector4, type Camera, type Intersection, type Mesh, type Object3D } from "three";
import { initialGlassSettings, LOBBY_SELECTION, type LobbyGlassSettings } from "./lobbyGlassProfiles.ts";

function segmentDistanceSq(a: Vector3, b: Vector3) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / lengthSq)) : 0;
  return (a.x + t * dx) ** 2 + (a.y + t * dy) ** 2;
}

/** Hit-test the sealed letter. Pointer events never operate on fracture geometry. */
export class LobbyTypeHover {
  surface: Mesh | null = null;
  readonly contact = new Vector3();
  readonly field = new Vector4(0, 0, 0, 0);
  readonly lens = new Vector4();
  readonly pulse = new Vector4(0, 0, -1, 0);
  readonly matrix = new Vector4();
  readonly aspect = { value: 1 };
  readonly finish: { value: number } = { value: LOBBY_SELECTION.finish };
  private settings = initialGlassSettings();
  private readonly surfaces: Mesh[] = [];
  private readonly ray = new Raycaster();
  private readonly hits: Intersection<Mesh>[] = [];
  private readonly cursor = new Vector2();
  private readonly ndc = new Vector2();
  private readonly world = new Vector3();
  private readonly view = new Matrix4();
  private readonly screen = new Matrix4();
  private readonly bounds = new Box3();
  private readonly plane = new Plane();
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly c = new Vector3();
  private inReach = false;
  private active = false;
  private dirty = false;
  private width = 0;
  private height = 0;
  private firedAt = -Infinity;

  configure(settings: LobbyGlassSettings) {
    this.settings = settings;
    this.dirty = true;
  }

  get duration() { return this.settings.click.duration; }

  setFinish(index: number) {
    this.finish.value = index;
  }

  resize(width: number, height: number) {
    this.aspect.value = width / Math.max(1, height);
  }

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
    this.inReach = false;
    this.surface = null;
  }

  // Resolve at pointer-down. The cursor can already have crossed another stroke next frame.
  press(art: Object3D, camera: Camera, width: number, height: number, now: number) {
    this.pick(camera, width, height);
    if (!this.inReach) return false;
    const point = art.worldToLocal(this.world.clone());
    this.firedAt = now;
    this.pulse.set(point.x, point.y, 0, 3.9 + Math.abs(point.x));
    return true;
  }

  reset() {
    this.clear();
    this.firedAt = -Infinity;
    this.pulse.z = -1;
    this.field.set(0, 0, 0, 0);
  }

  // A gap belongs to the field if the wave reaches any visible front stroke.
  // Work in projected pixels so a tilt, a counter or the open bars of the E
  // do not turn the bounding rectangle into a giant invisible button.
  private reachesStroke(camera: Camera, width: number, height: number) {
    const radius = this.settings.hover.radius * height / 1080;
    const { a, b, c, screen, view, ndc, bounds, plane } = this;
    view.set(
      width / 2, 0, 0, -ndc.x * width / 2,
      0, height / 2, 0, -ndc.y * height / 2,
      0, 0, 1, 0,
      0, 0, 0, 1,
    ).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    for (const mesh of this.surfaces) {
      const { geometry, matrixWorld } = mesh;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      screen.multiplyMatrices(view, matrixWorld);
      bounds.copy(geometry.boundingBox!).applyMatrix4(screen);
      if (bounds.min.x > radius || bounds.max.x < -radius || bounds.min.y > radius || bounds.max.y < -radius) continue;
      plane.normal.setFromMatrixColumn(matrixWorld, 2).normalize();
      if (plane.normal.dot(this.ray.ray.direction) >= 0) continue;
      const { position, normal } = geometry.attributes;
      for (const { start, count, materialIndex } of geometry.groups) {
        if (materialIndex !== 0) continue;
        for (let i = start; i < start + count; i += 3) {
          if (normal.getZ(i) < .9) continue;
          a.fromBufferAttribute(position, i).applyMatrix4(screen);
          b.fromBufferAttribute(position, i + 1).applyMatrix4(screen);
          c.fromBufferAttribute(position, i + 2).applyMatrix4(screen);
          const distance = Math.min(segmentDistanceSq(a, b), segmentDistanceSq(b, c), segmentDistanceSq(c, a));
          if (distance > radius * radius) continue;
          // Keep the origin at the cursor, even when the click is between letters.
          plane.setFromNormalAndCoplanarPoint(plane.normal, a.fromBufferAttribute(position, i).applyMatrix4(matrixWorld));
          return this.ray.ray.intersectPlane(plane, this.world) !== null;
        }
      }
    }
    return false;
  }

  pick(camera: Camera, width: number, height: number, poseChanged = false) {
    if (!this.active || (!poseChanged && !this.dirty && width === this.width && height === this.height)) return;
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
    if (hit) {
      this.world.copy(hit.point);
      hit.object.worldToLocal(this.contact.copy(hit.point));
    }
    this.inReach = (hit?.face?.normal.z ?? 0) > .9 || this.reachesStroke(camera, width, height);
  }

  update(delta: number, now: number) {
    const { hover, click } = this.settings;
    const dt = Math.min(delta, .05);
    const target = this.inReach ? 1 : 0;
    const gain = this.field.z + (target - this.field.z) * -Math.expm1(-dt * (target ? 24 : 15));
    if (this.inReach) {
      this.field.x = .5 * this.ndc.x + .5;
      this.field.y = .5 * this.ndc.y + .5;
    }
    this.field.z = gain < .002 ? 0 : gain;
    this.field.w = (this.field.w + dt * 1000 / hover.period) % 1;
    this.lens.set(Number(hover.id[1]), hover.radius / 1080, hover.warp / 1080, hover.split / 1080);
    const age = (now - this.firedAt) / click.duration;
    this.pulse.z = age < 1 ? age : -1;
    this.matrix.set(Number(click.id[1]), click.pitch / 159, click.width / 159, click.brightness / 100);
    return this.inReach || this.field.z > 0 || this.pulse.z >= 0;
  }
}
