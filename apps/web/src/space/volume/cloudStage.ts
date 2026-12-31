import {
  Camera, Euler, MathUtils, Matrix3, Matrix4, Points, Scene, ShaderMaterial,
  CanvasTexture, Vector2, Vector3, Vector4, WebGLRenderer,
} from "three";
import { fitVolume } from "./framing";
import { cloudData, type DisplayWork } from "./cloudData";
import { fragmentShader, vertexShader } from "./cloudShaders";

const { clamp, damp } = MathUtils;
const initialYaw: Record<string, number> = {
  arch_antarctic_station: .94, arch_sovereignty_of_voices: -.91, arch_sky_village: -.36, game_twin_gallery: 2.48,
  arch_mongolia_new_city: -.56, arch_treehabitat: -.53, game_shenzhen_waters: -.46,
  photo_nyc_storybook: -.48, tool_voxnip: -.33, music_peekaboo_live: -.26,
};

export type CloudStage = Awaited<ReturnType<typeof createCloudStage>>;

export async function createCloudStage(
  canvas: HTMLCanvasElement, plate: HTMLImageElement, shadow: HTMLElement, footer: HTMLElement,
  work: DisplayWork, signal: AbortSignal, openPhoto: (index: number) => void,
) {
  const { geometry, step, colored, count } = await cloudData(work, signal);
  signal.throwIfAborted();
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false });
  const scene = new Scene();
  const camera = new Camera();
  const extent = geometry.boundingBox!.getSize(new Vector3());
  const tall = extent.y > .82;
  const thumbnails = footer.querySelectorAll(".work-volume__strip button");
  const axis = extent.y >= extent.x && extent.y >= extent.z ? 1 : extent.x >= extent.z ? 0 : 2;
  let hot = -1, pressed = -1, lastMove = 0;
  function highlight(next: number) {
    if (hot === next) return;
    thumbnails[hot]?.removeAttribute("data-lit");
    hot = next;
    thumbnails[hot]?.setAttribute("data-lit", "");
  }
  const basis = new Matrix3();
  const rotation = new Matrix4();
  const angles = new Euler();
  const size = new Vector2(), centre = new Vector2();
  const brush = new Vector3(), echo = new Vector3(), pulse = new Vector3(0, 0, 2);
  const plane = new Vector4();
  let photo: CanvasTexture | null = null;
  let source = "";
  const uniforms = {
    titleEdge: { value: 0 }, screenSize: { value: size }, centre: { value: centre }, basis: { value: basis },
    unit: { value: step }, pixelScale: { value: 1 }, seconds: { value: 0 },
    arrival: { value: 0 },
    brush: { value: brush }, echo: { value: echo }, pulse: { value: pulse }, pressure: { value: 0 },
    photo: { value: null as CanvasTexture | null }, plate: { value: plane },
    sampleCount: { value: count }, pointCount: { value: count * geometry.instanceCount },
    printMix: { value: 0 }, preview: { value: 0 },
  };
  const material = new ShaderMaterial({
    defines: { COLORED: colored, PRINTING: work.printing },
    vertexShader, fragmentShader, uniforms, transparent: true,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);

  let yaw = initialYaw[work.id] ?? -.49;
  let pitch = tall ? .24 : .58;
  let vx = 0, vy = 0, zoom = 1, targetZoom = 1;
  let active: number | null = null;
  let hovering = false, preview = false, opened = false;
  let previousX = 0, previousY = 0, movedAt = 0;
  let startX = 0, startY = 0;
  let pointerX = 0, pointerY = 0, dpr = 1;
  let side = 0, upper = 0, lower = 0;
  let frame = 0, last = 0, elapsed = 0;
  let dirty = true;
  const refresh = () => {
    if (!frame && !signal.aborted) frame = requestAnimationFrame(draw);
  };
  function resize() {
    dpr = Math.min(devicePixelRatio, 2, 2200 / canvas.clientWidth);
    const width = Math.round(canvas.clientWidth * dpr), height = Math.round(canvas.clientHeight * dpr);
    if (size.x !== width || size.y !== height) {
      size.set(width, height);
      renderer.setSize(width, height, false);
    }
    uniforms.titleEdge.value = footer.offsetTop * dpr;
    dirty = true;
    refresh();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  observer.observe(plate);
  observer.observe(footer);
  // Pick an actual sample, including through holes in the model. Map the
  // longest axis to the contact sheet so a photo stays on the same part as it turns.
  function pick(x: number, y: number) {
    if (uniforms.arrival.value < .82 || opened) return -1;
    const s = uniforms.pixelScale.value;
    const px = (x * dpr - size.x * .5) / s, py = (size.y * .5 - y * dpr - centre.y) / s;
    const m = basis.elements;
    const p = geometry.attributes.position.array;
    const radius = Math.max(10 * dpr / s, step * 2);
    let best = -Infinity, nearest = -1;
    for (let j = 0; j < count * 3; j += 3) {
      const dx = p[j] * m[0] + p[j + 1] * m[3] + p[j + 2] * m[6] - px;
      if (Math.abs(dx) > radius) continue;
      const dy = p[j] * m[1] + p[j + 1] * m[4] + p[j + 2] * m[7] - py;
      const d2 = dx * dx + dy * dy;
      if (d2 > radius * radius) continue;
      const score = p[j] * m[2] + p[j + 1] * m[5] + p[j + 2] * m[8] - d2 * 7;
      if (score > best) { best = score; nearest = j; }
    }
    if (nearest < 0) return -1;
    const u = .5 + (axis === 1 ? -1 : 1) * p[nearest + axis];
    return clamp(Math.floor(u * thumbnails.length), 0, thumbnails.length - 1);
  }
  function aim(e: PointerEvent) {
    lastMove = performance.now();
    pointerX = e.clientX;
    pointerY = e.clientY;
    hovering = true;
    refresh();
  }
  function down(e: PointerEvent) {
    if (active !== null || e.button !== 0 || opened) return;
    canvas.setPointerCapture(e.pointerId);
    active = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    pressed = pick(e.clientX, e.clientY);
    previousX = e.clientX;
    previousY = e.clientY;
    movedAt = e.timeStamp;
    vx = vy = 0;
    aim(e);
    pulse.set((pointerX * dpr - size.x * .5) / uniforms.pixelScale.value,
      (size.y * .5 - pointerY * dpr - centre.y) / uniforms.pixelScale.value, 0);
  }
  function move(e: PointerEvent) {
    if (!e.isPrimary) return;
    aim(e);
    if (active !== e.pointerId) return;
    if (pressed >= 0 && Math.hypot(e.clientX - startX, e.clientY - startY) < 5) return;
    pressed = -1;
    const gain = 4.4 / Math.min(canvas.clientWidth, canvas.clientHeight);
    const dx = (e.clientX - previousX) * gain, dy = (e.clientY - previousY) * gain;
    yaw += dx;
    pitch = clamp(pitch + dy, -1.52, 1.52);
    const dt = Math.max(.008, (e.timeStamp - movedAt) * .001);
    vx = .48 * vx + .52 * clamp(dx / dt, -5, 5);
    vy = .48 * vy + .52 * clamp(dy / dt, -4, 4);
    movedAt = e.timeStamp;
    previousX = e.clientX;
    previousY = e.clientY;
  }
  function release(e?: PointerEvent) {
    if (e && active !== e.pointerId) return;
    if (!e || e.timeStamp - movedAt > 90) vx = vy = 0;
    active = null;
    pressed = -1;
    highlight(-1);
    hovering = false;
    refresh();
  }
  function wheel(e: WheelEvent) {
    if (opened || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    targetZoom = clamp(targetZoom * Math.exp(-e.deltaY * (e.deltaMode ? .038 : .0012)), .66, 2.1);
    refresh();
  }
  canvas.addEventListener("pointerdown", down, { signal });
  canvas.addEventListener("pointermove", move, { signal });
  canvas.addEventListener("pointerleave", () => { hovering = false; }, { signal });
  canvas.addEventListener("pointerup", e => {
    if (e.pointerId !== active) return;
    const next = pressed;
    release(e);
    if (next >= 0) openPhoto(next);
  }, { signal });
  canvas.addEventListener("lostpointercapture", release, { signal });
  canvas.addEventListener("pointercancel", release, { signal });
  canvas.addEventListener("wheel", wheel, { passive: false, signal });
  window.addEventListener("blur", () => release(), { signal });
  function draw(now: number) {
    frame = 0;
    const dt = last ? Math.min((now - last) / 1000, .05) : 0;
    elapsed += dt;
    last = now;
    if (dirty) {
      const b = plate.getBoundingClientRect();
      plane.set((b.left + b.width * .5) * dpr - size.x * .5, size.y * .5 - (b.top + b.height * .5) * dpr, b.width * dpr, b.height * dpr);
      dirty = false;
    }
    const u = uniforms;
    const t = elapsed;
    u.arrival.value = Math.min(1, t / 1.38);
    u.seconds.value = t;
    if (active === null && !opened) {
      yaw += vx * dt;
      pitch = clamp(pitch + vy * dt, -1.52, 1.52);
      vx *= Math.exp(-4.4 * dt);
      vy *= Math.exp(-5.1 * dt);
    }
    const intro = (1 - u.arrival.value) ** 3;
    angles.set(pitch + .025 * Math.sin(t * .76), yaw + intro * 1.28 + .11 * Math.sin(t * .52), 0, "XYZ");
    basis.setFromMatrix4(rotation.makeRotationFromEuler(angles));
    zoom = damp(zoom, targetZoom, 12, dt);
    const fit = fitVolume(geometry.attributes.position.array, count, basis.elements,
      size.x, size.y, u.titleEdge.value, Math.min(size.x * .78, size.y * (tall ? .625 : .72)));
    const scale = fit.scale * zoom;
    u.pixelScale.value = scale;
    centre.y = size.y * .5 - fit.y + scale * .009 * Math.sin(t * 1.32);
    const padding = Math.max(32 * dpr, scale * .085);
    side = fit.halfWidth * scale + padding;
    upper = size.y * .5 - centre.y - fit.top * scale - padding;
    lower = size.y * .5 - centre.y + fit.bottom * scale + padding;
    if (hovering) {
      brush.x = (pointerX * dpr - size.x * .5) / scale;
      brush.y = (size.y * .5 - pointerY * dpr - centre.y) / scale;
      if (brush.z < .002) echo.copy(brush);
    }
    highlight(!hovering ? -1 : active === null ? pick(pointerX, pointerY) : pressed);
    const energy = active === null ? .16 + .84 * Math.exp(-Math.max(0, now - lastMove) / 290) : 1;
    brush.z = damp(brush.z, hovering ? energy : 0, 10, dt);
    echo.lerp(brush, 1 - Math.exp(-8 * dt));
    pulse.z = Math.min(2, pulse.z + dt * 1.1);
    u.pressure.value = damp(u.pressure.value, active === null ? 0 : 1, 12, dt);
    u.preview.value = damp(u.preview.value, +preview, 11, dt);
    // Once below one colour step, stop sampling the photo on every point.
    if (!preview && u.preview.value < .0005) u.preview.value = 0;
    u.printMix.value = clamp(u.printMix.value + (opened ? 1 : -1) * dt * 1.26, 0, 1);
    const base = Math.min(u.titleEdge.value - size.y * .04, fit.y + fit.bottom * scale + size.y * .024);
    shadow.style.transform = `translate(-50%,calc(-50% + ${base / dpr}px)) scale(${scale / dpr / 520 * (tall ? .57 : 1)})`;
    renderer.render(scene, camera);
    if (!opened || u.printMix.value < 1) refresh();
  }
  resize();
  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    photo?.dispose();
    geometry.dispose();
    material.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }, { once: true });
  return {
    outsideModel(x: number, y: number) {
      return uniforms.arrival.value === 1 && uniforms.printMix.value === 0 &&
        (Math.abs(x * dpr - size.x * .5) > side || y * dpr < upper || y * dpr > lower);
    },
    rotate(dx: number, dy: number) {
      yaw += dx;
      pitch = clamp(pitch + dy, -1.52, 1.52);
      refresh();
    },
    project(image: HTMLImageElement | null, reading: boolean) {
      if (image && image.naturalWidth && source !== image.currentSrc) {
        source = image.currentSrc;
        // The original photo is displayed by the reader. Only a projected
        // photo needs the intermediate canvas and a GPU sampler.
        if (!photo) {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 768;
          photo = new CanvasTexture(canvas);
          uniforms.photo.value = photo;
        }
        const film = photo.image as HTMLCanvasElement;
        const context = film.getContext("2d")!;
        context.fillStyle = "#17181a";
        context.fillRect(0, 0, film.width, film.height);
        context.drawImage(image, 0, 0, film.width, film.height);
        photo.needsUpdate = true;
      }
      if (opened !== reading) {
        vx = vy = 0;
        hovering = false;
        highlight(-1);
        dirty = true;
        last = 0;
      }
      opened = reading;
      preview = !!image && !reading;
      refresh();
    },
  };
}
