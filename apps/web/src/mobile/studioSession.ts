import type { Mesh, PerspectiveCamera, Vector3 } from "three";
import { beginTurn, centre, combineView } from "./studioView";
import { setStudioLanguage } from "../space/studioLanguage";
import { connectRecords } from "../space/studioRecords";
import { connectProjection } from "../media/projectionFrames";

// Runs exclusively in the sandboxed STUDIO frame. The parent can select a public
// work ID, never a file, an audio track, a player object or a script.
type Page = "profile" | "journal";
type Machine = {
  readonly loaded: number;
  readonly chosen: number;
  content(slot: number): { id: string } | undefined;
  handleButton(key: string): void;
  closeCaptions(): void;
  archive: { panel: Mesh; active: Page | ""; close(): void };
  project: { panel: Mesh; gallery: { index: number }; visible: boolean; item: { id: string } | null; hide(): void };
  fx: { setRoomActive(active: boolean): void };
  frame(now: number, dt: number): boolean;
};
type Desk = {
  canvas: HTMLCanvasElement;
  openWork(id: string): Promise<void>;
  turnCabinet?: (event: PointerEvent, hit?: string) => boolean;
  readonly size: [number, number];
  reduced: boolean;
  camera: PerspectiveCamera;
  controls: { enabled: boolean; target: Vector3 };
  settings: { lens: { distance: number; shiftX: number; shiftY: number; yaw: number; pitchDeg: number; lag: number; follow: boolean } };
  renderer: { setClearColor(value: number): void; getContext(): WebGL2RenderingContext };
  invalidate(): void;
};
const { port1: port, port2 } = new MessageChannel();
connectRecords(port);
connectProjection(port);
parent.postMessage("space:touch-studio", location.origin, [port2]);
export const fail = () => port.postMessage({ type: "failed" });
window.addEventListener("error", fail, { once: true });
// Context creation can fail before the player's startup label is observable.
document.addEventListener("webglcontextcreationerror", fail, { capture: true, once: true });
window.addEventListener("pagehide", event => { if (!event.persisted) port.close(); });

// Installed at the player's own frame callback. Work, tree and book taps from
// the 3D scene and taps on the large sleeves have one owner for their motion.
export function attach(desk: Desk, rig: Machine) {
  const sound = document.querySelector<HTMLButtonElement>("#sound")!;
  const lens = desk.settings.lens;
  const projection = () => rig.archive.active || (rig.project.visible && rig.project.item?.id) || "";
  let reported = "", active = true, screening = false;
  let pendingPaint = 0, lastPhoto = -1;
  let lastWork: string | undefined;
  let pendingSelection: string | undefined;

  // rig.frame runs before both the scene draw and the final lens pass.
  // Fence that specific draw after the tick, without blocking touch input.
  function afterDraw(ticket: number) {
    const gl = desk.renderer.getContext();
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) return fail();
    gl.flush();
    const check = () => {
      const status = gl.clientWaitSync(fence, 0, 0);
      if (status === gl.TIMEOUT_EXPIRED) return requestAnimationFrame(check);
      gl.deleteSync(fence);
      if (status === gl.WAIT_FAILED) return fail();
      requestAnimationFrame(() => {
        // Later non-graphics errors must not dismantle an already drawn scene.
        window.removeEventListener("error", fail);
        port.postMessage({ type: "ready", ticket });
      });
    };
    requestAnimationFrame(check);
  }
  let audio: boolean | null = true;
  let homeDistance = 0;
  function frameDesk(open: boolean) {
    // The authored camera reserves a wide desktop margin on square canvases.
    // Bring the sleeves within thumb reach and return space for the hologram.
    const ratio = innerWidth / innerHeight;
    const square = Math.min(1, Math.max(0, (ratio - .64) / .19), Math.max(0, (1.34 - ratio) / .24));
    const split = open && ratio >= .91;
    const portraitDistance = .92 + .08 * Math.max(0, Math.min(1, (ratio - .54) / .12));
    homeDistance = .90 - .11 * square;
    lens.distance = split ? Math.max(.97, 2.38 / ratio) : open ? portraitDistance : homeDistance;
    lens.shiftX = split && !rig.archive.active ? -.17 : open ? 0 : -.02;
    applyView();
  }
  // On a wide phone the original oblique plane is almost edge-on. Keep
  // the real, pickable surface in the free half of the scene, at desk depth.
  const { camera, controls } = desk;
  const offset = controls.target.clone();
  function compose(panel: Mesh, right: boolean) {
    if (!panel.visible) return;
    const split = innerWidth / innerHeight >= .91;
    const ratio = panel.scale.x / panel.scale.y;
    const top = Math.max(55, innerHeight * .087);
    const height = split ? Math.min(innerHeight * .68, innerWidth * .41 / ratio)
      : Math.min(innerHeight * .374 - top, innerWidth * .84 / ratio);
    const depth = camera.position.distanceTo(controls.target);
    const metres = 2 * depth * Math.tan(camera.fov * Math.PI / 360) / innerHeight;
    const z = offset.copy(controls.target).project(camera).z;
    const x = split ? (right ? .46 : -.46) : 0;
    const y = split ? -50 / innerHeight : 1 - (2 * top + height) / innerHeight;
    panel.position.set(x, y, z).unproject(camera);
    panel.quaternion.copy(camera.quaternion);
    panel.rotateY(split ? (right ? -.09 : .09) : .18);
    if (!split) panel.rotateX(-.09);
    panel.scale.set(height * ratio * metres, height * metres, 1);
    panel.updateMatrixWorld();
  }
  function sync() {
    const id = projection();
    if (id === reported) return;
    reported = id;
    frameDesk(!!id);
    port.postMessage({ type: "display", id });
  }
  function display(id: string) {
    if (id === projection()) return;
    // The public player publishes the selection synchronously and handles
    // an interrupted handoff itself, including switching LP sides.
    if (id) void desk.openWork(id).catch(fail);
    else {
      rig.project.hide();
      rig.archive.close();
    }
    reported = projection();
    frameDesk(!!reported);
  }
  const { canvas } = desk;
  // A second fingertip must not pick up a different prop while the first
  // owns the camera. The gamepad and cabinet both listen on the canvas.
  window.addEventListener("pointerdown", event => {
    if (event.target === canvas && event.pointerType === "touch" && !event.isPrimary) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
  const { yaw, pitchDeg, lag, follow } = lens;
  let hand = centre, tilt = centre, turning = false;

  function applyView() {
    const open = !!projection();
    const delta = open ? centre : combineView(hand, tilt);
    // Reduced motion still permits direct manipulation, with no spring or idle sway.
    lens.follow = follow && !turning && !desk.reduced;
    lens.yaw = yaw + delta.yaw;
    lens.pitchDeg = pitchDeg + delta.pitch;
    lens.lag = open ? lag : .18;
    if (!open) {
      // Leave room for the gamepad on the left and the book on the right.
      const left = Math.min(1, Math.max(0, -delta.yaw / 24));
      const wide = innerWidth > innerHeight;
      const low = wide ? Math.max(0, delta.pitch / 19) : 0;
      lens.distance = homeDistance + Math.abs(delta.yaw) * .00086
        + left * .22 + Math.abs(delta.pitch) * .0019 + low * .080;
      lens.shiftX = -.02 + .045 * left;
      lens.shiftY = .04 * low;
    } else lens.shiftY = 0;
    desk.invalidate();
  }

  desk.turnCabinet = (event, hit) => {
    if (!active || !controls.enabled || projection() || turning) return false;
    const tap = () => {
      // Keep the inscription on its face for the entire orbit, including
      // the first few pixels before the movement becomes a drag.
      rig.closeCaptions();
      if (hit === "speaker" && !sound.disabled) rig.handleButton(hit);
      else if (hit) {
        if (rig.loaded >= 0) rig.handleButton("show");
        else {
          const work = rig.content(rig.chosen);
          if (work) void desk.openWork(work.id).catch(fail);
        }
      } else hand = centre;
    };
    return beginTurn(canvas, event, hand, value => {
      turning = true;
      hand = value;
      applyView();
    }, tap, () => {
      turning = false;
      applyView();
      port.postMessage({ type: "hand", hand });
    });
  };
  canvas.addEventListener("webglcontextlost", fail, { once: true });
  window.addEventListener("resize", () => frameDesk(!!projection()));
  frameDesk(false);
  port.onmessage = ({ data }) => {
    if (data.type === "angles" && !turning) {
      hand = data.hand;
      tilt = data.tilt;
      if (controls.enabled && !projection()) applyView();
    }
    if (data.type === "paint") {
      pendingPaint = data.ticket;
      desk.invalidate();
    }
    if (data.type === "display") {
      pendingSelection = data.id;
      desk.invalidate();
    }
    if (data.type === "sound" && data.enabled !== audio) sound.click();
    if (data.type === "screening") {
      screening = data.open;
      window.dispatchEvent(new CustomEvent("studio-active", {detail:active && !screening}));
      desk.invalidate();
    }
    if (data.type === "view") {
      setStudioLanguage(data.zh);
      canvas.setAttribute("aria-description", data.zh
        ? "拖动机身转动视角，点屏幕看作品，点空白处回正"
        : "Drag to rotate. Tap the display to open the work or the background to reset.");
      active = data.active;
      window.dispatchEvent(new CustomEvent("studio-active", {detail:active && !screening}));
      desk.canvas.setAttribute("aria-label", data.zh ? "点唱片看作品，点小树看简介，手记本可拖放、点开看日志" : "Tap a record to see a work or the tree for a profile. Drag the journal or tap to read it.");
      // The projection uses black ink. Always keep its paper light.
      desk.renderer.setClearColor(data.dark ? 0x272829 : 0xededea);
      desk.invalidate();
    }
  };
  return (now: number, dt: number) => {
    // Returning from the directory can post a selection before the scene's
    // ResizeObserver restores its width. The mixer pans from that width.
    if (!active || screening) return false;
    const [width, height] = desk.size;
    if (!width || !height) return false;
    if (pendingSelection !== undefined) {
      display(pendingSelection);
      pendingSelection = undefined;
    }
    const redraw = rig.frame(now, dt);
    compose(rig.project.panel, false);
    compose(rig.archive.panel, true);
    if (pendingPaint && canvas.clientWidth && canvas.clientHeight) {
      const ticket = pendingPaint;
      pendingPaint = 0;
      queueMicrotask(() => afterDraw(ticket));
    }
    sync();
    const work = rig.project.visible ? rig.project.item?.id : undefined;
    const index = rig.project.gallery.index;
    if (work !== lastWork || index !== lastPhoto) {
      lastWork = work;
      lastPhoto = index;
      if (work) port.postMessage({ type: "photo", work, index });
    }
    const enabled = sound.disabled ? null : sound.getAttribute("aria-pressed") === "true";
    if (audio !== enabled) {
      audio = enabled;
      port.postMessage({ type: "sound", enabled });
    }
    return redraw;
  };
}
