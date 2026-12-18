import type { Camera, Object3D } from "three";

type Bounds = { left: number; right: number; top: number; bottom: number };

// Prefer a clear margin below the image. When a close-up leaves no margin,
// use the edge with most space and keep the entire caption on screen.
export function captionOrigin(box: Bounds, width: number, height: number, vw: number, vh: number) {
  const gap = 16, top = 58;
  const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
  const endX = vw - gap - width, endY = vh - gap - height;
  const x = clamp(vw / 2 + gap, gap, endX), y = clamp(vh / 2 + gap, top, endY);
  if (box.bottom + gap <= endY) return [x, box.bottom + gap];
  if (box.right + gap <= endX) return [box.right + gap, y];
  if (box.left - width - gap >= gap) return [box.left - width - gap, y];
  if (box.top - height - gap >= top) return [x, box.top - height - gap];
  return [x, Math.max(top, endY)];
}

const labels = new WeakMap<Object3D, (camera: Camera) => void>();

export function bindFrameCaption(object: Object3D, label: HTMLElement) {
  const frame: [number, number, number] | undefined = object.userData.frameSize;
  if (!frame) return;
  const [width, height, depth] = frame;
  const point = object.position.clone();
  const box = { left: 0, right: 0, top: 0, bottom: 0 };
  let w = label.offsetWidth, h = label.offsetHeight;
  const size = new ResizeObserver(() => { w = label.offsetWidth; h = label.offsetHeight; });
  size.observe(label);
  let lastX = NaN, lastY = NaN;
  labels.set(object, camera => {
    const vw = window.innerWidth, vh = window.innerHeight;
    box.left = vw; box.right = 0; box.top = vh; box.bottom = 0;
    for (let i = 0; i < 4; i++) {
      point.set((i & 1 ? .5 : -.5) * width, (i & 2 ? .5 : -.5) * height, depth)
        .applyMatrix4(object.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      if (point.z >= -.001) {
        box.left = box.top = 0; box.right = vw; box.bottom = vh;
        break;
      }
      point.applyMatrix4(camera.projectionMatrix);
      const x = (1 + point.x) * vw * .5, y = (1 - point.y) * vh * .5;
      box.left = Math.min(box.left, x); box.right = Math.max(box.right, x);
      box.top = Math.min(box.top, y); box.bottom = Math.max(box.bottom, y);
    }
    const [x, y] = captionOrigin(box, w, h, vw, vh);
    if (Math.abs(x - lastX) < 1 && Math.abs(y - lastY) < 1) return;
    lastX = x; lastY = y;
    label.style.left = Math.round(x) + "px";
    label.style.top = Math.round(y) + "px";
  });
  return () => {
    size.disconnect();
    labels.delete(object);
    label.style.removeProperty("left");
    label.style.removeProperty("top");
  };
}

export function positionFrameCaption(object: Object3D, camera: Camera) {
  labels.get(object)?.(camera);
}
