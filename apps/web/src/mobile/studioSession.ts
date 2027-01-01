import { cabinetGesture } from "./cabinetGesture";
import { centre, combineView, framedView, fullFrame, type View } from "./studioView";
import { setStudioLanguage } from "../space/studioLanguage";
import { connectRecords } from "../space/studioRecords";

// Runs exclusively in the sandboxed STUDIO frame. The parent can select a public
// work ID, never a file, an audio track, a player object or a script.
type Page = "profile" | "journal";
type Machine = {
  readonly loaded: number;
  readonly chosen: number;
  content(slot: number): { id: string } | undefined;
  handleButton(key: string): void;
  closeCaptions(): void;
  previewWork(id: string | null): void;
  archive: { sourcePosition(id: Page): { x: number; y: number }; active: Page | ""; close(): void };
  project: { visible: boolean; item: { id: string } | null; hide(): void };
  fx: { setRoomActive(active: boolean): void };
  frame(now: number, dt: number): boolean;
};
type Desk = {
  canvas: HTMLCanvasElement;
  languageInk?: { value: Float32Array };
  setReading(open: boolean): void;
  afterDraw(callback: () => void): void;
  openWork(id: string): Promise<void>;
  drawerHeight?: number;
  turnCabinet?: (hit?: string) => void;
  readonly size: [number, number];
  reduced: boolean;
  cam: { tick(now: number, dt: number): boolean };
  controls: { enabled: boolean };
  settings: { lens: { zoom?: number; panX?: number; panY?: number; distance: number; shiftX: number; shiftY: number; yaw: number; pitchDeg: number; lag: number; follow: boolean } };
  renderer: { setClearColor(value: number): void; getContext(): WebGL2RenderingContext };
  invalidate(): void;
};
const { port1: port, port2 } = new MessageChannel();
connectRecords(port);
parent.postMessage("space:touch-studio", location.origin, [port2]);
export const fail = () => port.postMessage({ type: "failed" });
window.addEventListener("studio-transfer", event => {
  const { loaded, total } = event as ProgressEvent;
  port.postMessage({ type: "transfer", loaded, total });
});
window.addEventListener("error", fail, { once: true });
// Context creation can fail before the player's startup label is observable.
document.addEventListener("webglcontextcreationerror", fail, { capture: true, once: true });
window.addEventListener("pagehide", event => { if (!event.persisted) port.close(); });

// Installed at the player's own frame callback. Work, tree and book taps from
// the 3D scene and taps on the large sleeves have one owner for their motion.
export function attach(desk: Desk, rig: Machine, press: (event: PointerEvent, hold: boolean) => boolean) {
  const sound = document.querySelector<HTMLButtonElement>("#sound")!;
  const lens = desk.settings.lens;
  const projection = () => rig.archive.active || (rig.project.visible && rig.project.item?.id) || "";
  let reported = "", active = true, screening = false;
  let pendingPaint = 0, preview = "";
  let pendingSelection: string | undefined;

  // rig.frame runs before the scene draw.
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
  const { controls } = desk;
  function frameDesk() {
    desk.setReading(!!projection());
    const ratio = innerWidth / innerHeight;
    const square = Math.min(1, Math.max(0, (ratio - .64) / .19), Math.max(0, (1.34 - ratio) / .24));
    homeDistance = .90 - .11 * square;
    applyView();
  }
  function source(id: string) {
    if (id === "profile" || id === "journal") {
      port.postMessage({type: "source", id, point:rig.archive.sourcePosition(id)});
    }
  }
  function sync() {
    const id = projection();
    if (id === reported) return;
    reported = id;
    source(id);
    frameDesk();
    port.postMessage({ type: "display", id });
  }
  function display(id: string) {
    if (id === projection()) return;
    rig.closeCaptions();
    source(id);
    // The public player publishes the selection synchronously and handles
    // an interrupted handoff itself, including switching LP sides.
    if (id) void desk.openWork(id).catch(fail);
    else {
      rig.project.hide();
      rig.archive.close();
    }
    reported = projection();
    frameDesk();
  }
  const { canvas } = desk;
  const { yaw, pitchDeg, lag, follow } = lens;
  let hand = centre, tilt = centre, frame = fullFrame, turning = false;

  function applyView() {
    const open = !!projection();
    const delta = combineView(hand, tilt);
    // Reduced motion still permits direct manipulation, with no spring or idle sway.
    lens.follow = follow && !turning && !desk.reduced && !open;
    desk.drawerHeight = frame.bottom;
    const pose = framedView(hand, frame);
    lens.zoom = pose.zoom ?? 1;
    lens.panX = pose.panX ?? 0;
    lens.panY = pose.panY ?? 0;
    lens.yaw = yaw + delta.yaw;
    lens.pitchDeg = pitchDeg + delta.pitch;
    lens.lag = open ? lag : .18;
    // Leave room for the gamepad on the left and the book on the right.
    const left = Math.min(1, Math.max(0, -delta.yaw / 24));
    const wide = innerWidth > innerHeight;
    const low = wide ? Math.max(0, delta.pitch / 19) : 0;
    lens.distance = homeDistance + Math.abs(delta.yaw) * .00086
      + left * .22 + Math.abs(delta.pitch) * .0019 + low * .080;
    lens.shiftX = -.02 + .045 * left;
    lens.shiftY = .04 * low;
    desk.invalidate();
  }

  function commitHand() {
    // Consume the last finger position before restoring idle camera motion.
    if (turning) desk.cam.tick(performance.now(), 0);
    turning = false;
    applyView();
    port.postMessage({ type: "hand", hand });
  }
  desk.turnCabinet = hit => {
    rig.closeCaptions();
    if (hit === "speaker" && !sound.disabled) rig.handleButton(hit);
    else if (hit === "show" && preview) {
      // Tapping the displayed title confirms the preview, including a different side of the mounted record.
      void desk.openWork(preview).catch(fail);
    } else if (hit === "show") {
      if (rig.loaded >= 0) rig.handleButton("show");
      else {
        const work = rig.content(rig.chosen);
        if (work) void desk.openWork(work.id).catch(fail);
      }
    } else {
      hand = centre;
      commitHand();
    }
  };
  cabinetGesture(canvas, {
    enabled: () => active && controls.enabled && !projection(),
    read: () => hand,
    framing: () => frame,
    change(value: View) {
      turning = true;
      hand = value;
      applyView();
    },
    hold: event => press(event, true),
    tap: event => { press(event, false); },
    finish: commitHand,
  });
  canvas.addEventListener("webglcontextlost", fail, { once: true });
  window.addEventListener("resize", frameDesk);
  frameDesk();
  port.onmessage = ({ data }) => {
    if (data.type === "frame") {
      frame = data.frame;
      applyView();
    }
    if (data.type === "angles" && !turning) {
      frame = data.frame ?? fullFrame;
      hand = data.hand;
      tilt = data.tilt;
      if (controls.enabled && !projection()) applyView();
    }
    if (data.type === "paint") {
      desk.setReading(!!projection());
      pendingPaint = data.ticket;
      desk.invalidate();
    }
    if (data.type === "display") {
      pendingSelection = data.id;
      preview = data.preview || "";
      desk.invalidate();
    }
    if (data.type === "sound" && data.enabled !== audio) sound.click();
    if (data.type === "ink" && desk.languageInk) {
      const [cell, high, low] = data.frame;
      const mask = desk.languageInk.value;
      mask[0] = cell * canvas.width / Math.max(1, desk.size[0]);
      mask[1] = high;
      mask[2] = low;
      if (!projection()) desk.invalidate();
    }
    if (data.type === "screening") {
      screening = data.open;
      window.dispatchEvent(new CustomEvent("studio-active", {detail:active && !screening}));
      desk.invalidate();
    }
    if (data.type === "view") {
      desk.setReading(!!projection());
      setStudioLanguage(data.zh);
      canvas.setAttribute("aria-description", data.zh
        ? "单指转动，双指缩放或平移，长按半秒抓取，点空白处回正"
        : "Drag to rotate, pinch or pan with two fingers. Hold for half a second to pick up. Tap the background to reset.");
      active = data.active;
      window.dispatchEvent(new CustomEvent("studio-active", {detail:active && !screening}));
      desk.canvas.setAttribute("aria-label", data.zh ? "点唱片看作品，点小树看简介，手记本可拖放、点开看日志" : "Tap a record to see a work or the tree for a profile. Drag the journal or tap to read it.");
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
      rig.previewWork(preview || null);
      pendingSelection = undefined;
    }
    const redraw = rig.frame(now, dt);
    if (pendingPaint && canvas.clientWidth && canvas.clientHeight) {
      const ticket = pendingPaint;
      pendingPaint = 0;
      desk.afterDraw(() => afterDraw(ticket));
    }
    sync();
    const enabled = sound.disabled ? null : sound.getAttribute("aria-pressed") === "true";
    if (audio !== enabled) {
      audio = enabled;
      port.postMessage({ type: "sound", enabled });
    }
    return redraw;
  };
}
