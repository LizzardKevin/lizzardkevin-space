import type { Camera, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { sampleMachineApproach, sampleMachineWithdrawal } from "../space/roomMotion";
import { setStudioLanguage } from "../space/studioLanguage";
import { connectRecords } from "../space/studioRecords";
import { connectProjection } from "../media/projectionFrames";

/** Runs inside the isolated STUDIO frame. The camera rig, media, pointer
 * picking and idle motion continue to belong to the current artwork. */
function connectMachine() {
  const { port1: port, port2 } = new MessageChannel();
  connectRecords(port);
  connectProjection(port);
  parent.postMessage("space:machine-frame", location.origin, [port2]);
  const frame = window as Window & { __THREE_DEVTOOLS__?: EventTarget };
  const observed = frame.__THREE_DEVTOOLS__ = new EventTarget();
  let running = false, live = false, staged = false, disposed = false;
  function roomActive(active: boolean) {
    frame.dispatchEvent(new CustomEvent("studio-active", { detail: active }));
  }
  let retreating = false;
  let mainScene: Scene | null = null;
  let elapsed = 0, previous: number | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let device: WebGLRenderer | null = null;
  const cleanup: (() => void)[] = [];
  const doc = document;

  // The player has many physical materials. Submit all their programs together
  // before the first visible draw, rather than blocking the gallery on each one.
  function prepare(renderer: WebGLRenderer) {
    device = renderer;
    // Shader compilation can lose its context before the first camera pass.
    canvas = renderer.domElement;
    canvas.addEventListener("webglcontextlost", fail);
    port.postMessage("uploading");
    const render = renderer.render;
    let compiling = false;
    const restore = () => { renderer.render = render; };
    cleanup.push(restore);
    renderer.render = (object, eye) => {
      if (compiling) return;
      if (!object.children.some(child => child.name === "SPACE_Tree")) return render.call(renderer, object, eye);
      compiling = true;
      renderer.compileAsync(object, eye).then(restore, fail);
    };
  }

  function observe(event: Event) {
    const item = (event as CustomEvent<Scene | WebGLRenderer>).detail;
    if ("domElement" in item) {
      if (item.domElement.id === "scene") prepare(item);
      return;
    }
    if (item.isScene) attachCamera(item);
  }

  function attachCamera(scene: Scene) {
    const before = scene.onBeforeRender;
    const after = scene.onAfterRender;
    let restore: (() => void) | null = null;
    let primary = false;
    function dolly(renderer: WebGLRenderer, camera: Camera) {
      const eye = camera as PerspectiveCamera;
      if (disposed || live || !eye.isPerspectiveCamera || renderer.domElement.id !== "scene") return;
      if (!primary) {
        if (!scene.children.some(child => child.name === "SPACE_Tree")) return;
        primary = true;
        mainScene = scene;
      }
      const now = Number(doc.timeline.currentTime);
      if (running && previous !== null && !doc.hidden) elapsed += Math.max(0, Math.min(64, now - previous));
      previous = running && !doc.hidden ? now : null;
      const pose = retreating ? sampleMachineWithdrawal(elapsed) : sampleMachineApproach(elapsed);
      const image = renderer.domElement;
      if (pose.settled) {
        live = true;
        image.style.opacity = retreating ? "0" : "1";
        image.style.filter = "";
        return;
      }
      // The authored home pivot and offsets are in metres. Move the real camera
      // along its viewing ray and restore its exact world matrix after this draw.
      const pivot = eye.position.clone().set(.135, .23, -.057);
      const origin = eye.position.clone();
      const rotation = eye.quaternion.clone();
      const ray = origin.clone().sub(pivot);
      const distance = ray.length() * pose.distanceRatio;
      ray.normalize();
      const azimuth = Math.atan2(ray.x, ray.z) + pose.turn * Math.PI / 180;
      const elevation = Math.asin(ray.y) + pose.lift * Math.PI / 180;
      const approach = ray.clone().setFromSphericalCoords(1, Math.PI * .5 - elevation, azimuth);
      const far = eye.far;
      eye.position.copy(pivot).addScaledVector(approach, distance);
      eye.quaternion.premultiply(rotation.clone().setFromUnitVectors(ray, approach));
      eye.far = Math.max(far, distance + 2);
      eye.updateProjectionMatrix();
      eye.updateMatrixWorld();
      image.style.filter = `blur(${pose.blur * image.clientHeight / 1080}px)`;
      image.style.opacity = String(1 - pose.exposure);
      restore = () => {
        eye.position.copy(origin);
        eye.quaternion.copy(rotation);
        eye.far = far;
        eye.updateProjectionMatrix();
        eye.updateMatrixWorld();
      };
    }
    scene.onBeforeRender = (...args) => {
      before.apply(scene, args);
      dolly(args[0], args[2]);
    };
    scene.onAfterRender = (...args) => {
      after.apply(scene, args);
      restore?.();
      restore = null;
      if (!primary || disposed || (staged && !live)) return;
      if (live) releaseCamera();
      else staged = true;
      // Wait through the player's own lens pass. The parent must never arm
      // input on a frame still showing the previous, defocused pose.
      const status = !live ? "staged" : retreating ? "outside" : "active";
      requestAnimationFrame(() => {
        if (!disposed) port.postMessage(status);
      });
    };
    cleanup.push(() => {
      scene.onBeforeRender = before;
      scene.onAfterRender = after;
    });
  }
  function fail() {
    if (!disposed) port.postMessage("failed");
  }
  observed.addEventListener("observe", observe);
  frame.addEventListener("error", fail);
  const busy = new MutationObserver(() => {
    if (!staged && doc.querySelector("#busy span")?.textContent !== initialStatus) fail();
  });
  let initialStatus: string | null = null;
  function monitor() {
    const label = doc.querySelector("#busy span");
    if (!label) return fail();
    initialStatus = label.textContent;
    busy.observe(label, { childList: true, characterData: true, subtree: true });
  }
  doc.addEventListener("DOMContentLoaded", monitor, { once: true });

  frame.addEventListener("studio-selection", event => {
    port.postMessage({ type: "selection", id: (event as CustomEvent<string | null>).detail });
  });
  frame.addEventListener("studio-projection", event => {
    port.postMessage({ type: "projection", item: (event as CustomEvent).detail });
  });
  port.onmessage = ({ data }) => {
    if (data === "enter") {
      running = true;
    } else if (data === "withdraw" && mainScene && live && !retreating) {
      roomActive(false);
      // Travel from the visitor's actual angle, including an open projection.
      // Leave the native mechanism in place until it is fully obscured.
      retreating = true;
      elapsed = 0;
      previous = null;
      live = false;
      // The player's pointer is a DOM overlay and would otherwise float
      // above the white field after the parent has taken pointer lock.
      doc.querySelectorAll<HTMLElement>(".space-cursor-layer, #status, #take").forEach(layer => {
        layer.style.visibility = "hidden";
      });
      attachCamera(mainScene);
    } else if (data?.type === "select" && live && !retreating) {
      frame.dispatchEvent(new CustomEvent("studio-select", { detail: data.id }));
    } else if (data?.type === "preview" && live && !retreating) {
      frame.dispatchEvent(new CustomEvent("studio-preview", { detail: data.id }));
    } else if (data?.type === "directory" && live && !retreating) {
      frame.dispatchEvent(new CustomEvent("studio-directory", { detail: data.open }));
    } else if (data?.type === "screening" && live && !retreating) {
      roomActive(!data.open);
    } else if (data?.type === "work-lens") {
      frame.dispatchEvent(new CustomEvent("studio-lens", { detail: data.lens }));
    } else if (typeof data?.sound === "boolean") {
      setStudioLanguage(data.zh);
      canvas?.setAttribute("aria-label", data.zh ? "移动指针查看机箱，点击或拖动媒介" :
        "Move the pointer to look around the machine. Click or drag a disc or drive.");
      const control = doc.querySelector<HTMLButtonElement>("#sound");
      if (control && control.getAttribute("aria-pressed") === String(!data.sound)) control.click();
      if (live && !retreating) roomActive(true);
    }
  };
  function releaseCamera() {
    busy.disconnect();
    doc.removeEventListener("DOMContentLoaded", monitor);
    frame.removeEventListener("error", fail);
    observed.removeEventListener("observe", observe);
    cleanup.splice(0).forEach(close => close());
  }
  frame.addEventListener("pagehide", (event) => {
    roomActive(false);
    if (event.persisted) return;
    disposed = true;
    port.close();
    releaseCamera();
    canvas?.removeEventListener("webglcontextlost", fail);
    device?.dispose();
    device?.forceContextLoss();
  });
  frame.addEventListener("pageshow", event => {
    if (event.persisted && live && !retreating) roomActive(true);
  });
}

connectMachine();
