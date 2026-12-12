import { visualStudies } from "../../content/visualStudies.ts";
import { publicAssetUrl } from "../../platform/publicAssets.ts";

export const CULTURAL = {
  count: 48000,
  scenes: visualStudies.length,
  rotateSeconds: 5,
  reliefRotateSeconds: 4,
  morphSeconds: 1.2,
  angle: Math.PI / 6,
  reliefAngle: Math.PI / 9,
  localScatter: 0.09,
  center: [-9.5, 0.6, -0.6] as const,
};
export function culturalAngle(index: number) {
  return index === 0 ? CULTURAL.angle : CULTURAL.reliefAngle;
}
export function culturalStart(index: number) {
  if (index === 0) return 0;
  return (
    CULTURAL.rotateSeconds +
    CULTURAL.morphSeconds +
    (index - 1) * (CULTURAL.reliefRotateSeconds + CULTURAL.morphSeconds)
  );
}
export function culturalCycle(time: number) {
  const duration = culturalStart(CULTURAL.scenes);
  let elapsed = Math.max(0, time) % duration,
    index = 0;
  while (index < CULTURAL.scenes - 1) {
    const section =
      (index === 0 ? CULTURAL.rotateSeconds : CULTURAL.reliefRotateSeconds) + CULTURAL.morphSeconds;
    if (elapsed < section - 1e-9) break;
    elapsed = Math.max(0, elapsed - section);
    index++;
  }
  const rotateSeconds = index === 0 ? CULTURAL.rotateSeconds : CULTURAL.reliefRotateSeconds,
    angle = culturalAngle(index);
  const raw = Math.max(0, (elapsed - rotateSeconds) / CULTURAL.morphSeconds),
    morph = raw * raw * (3 - 2 * raw);
  return {
    index,
    next: (index + 1) % CULTURAL.scenes,
    morph,
    angle: -angle / 2 + angle * Math.min(1, elapsed / rotateSeconds),
  };
}
export type CulturalScene = { positions: Float32Array; colors: Uint8Array };
/** Fit the visible volume throughout its turn, preserving depth and aspect ratio. */
export function culturalExtent(scene: CulturalScene, index = 0): [number, number] {
  let x = 0,
    y = 0;
  const angle = culturalAngle(index) / 2;
  const angles = [-angle, 0, angle].map((a) => ({ c: Math.cos(a), s: Math.sin(a) }));
  for (let i = 0; i < scene.colors.length / 4; i++) {
    if (scene.colors[i * 4 + 3] < 85) continue;
    const px = scene.positions[i * 3],
      py = scene.positions[i * 3 + 1],
      pz = scene.positions[i * 3 + 2];
    for (const { c, s } of angles) {
      const rx = px * c + pz * s,
        rz = pz * c - px * s;
      const depth = Math.max(0.2, 3.8 - rz);
      x = Math.max(x, (Math.abs(rx) * 1.55) / depth);
      y = Math.max(y, (Math.abs(py) * 1.55) / depth);
    }
  }
  return [Math.max(0.01, x), Math.max(0.01, y)];
}
/** Match the photographed subject to the space left by the reading column. */
export function culturalViewAspect(aspect: number, viewOffset: number, sceneIndex: number) {
  if (sceneIndex === 0) return aspect;
  const imageAspect = aspect * (1 - Math.min(0.4, Math.abs(viewOffset) * 2));
  return Math.min(sceneIndex === 1 ? 1.03 : 1.6, imageAspect);
}

export function culturalFit(extent: [number, number], aspect: number, sceneIndex = 0) {
  if (sceneIndex === 0) return Math.min((0.8 * aspect) / extent[0], 0.8 / extent[1]);
  // Cover the image area without stretching the photo. The shader feathers the
  // screen perimeter as well as the baked image edge when cover crops a side.
  return Math.max((1.06 * aspect) / extent[0], 1.06 / extent[1]);
}
export function culturalVerticalOffset(extent: [number, number], fit: number, sceneIndex: number) {
  // Tall portrait: keep the upper body in frame as the image fills the screen.
  if (sceneIndex === 0) return 0;
  const extra = Math.max(0, extent[1] * fit - 1.06);
  return sceneIndex === 1 ? -0.82 * extra - 0.22 : -0.55 * extra - (sceneIndex === 2 ? 0.19 : 0.05);
}
export function decodeCultural(buffer: ArrayBuffer): CulturalScene[] {
  const n = CULTURAL.count;
  if (buffer.byteLength !== 16 + n * 16 * CULTURAL.scenes) throw new Error("Invalid Cultural cache length");
  const h = new DataView(buffer);
  if (
    h.getUint32(0, true) !== 0x31554350 ||
    h.getUint32(4, true) !== n ||
    h.getUint32(8, true) !== CULTURAL.scenes ||
    h.getUint32(12, true) !== 1
  )
    throw new Error("Invalid Cultural cache header");
  return Array.from({ length: CULTURAL.scenes }, (_, i) => {
    const offset = 16 + i * n * 16,
      positions = new Float32Array(buffer, offset, n * 3);
    if (!positions.every(Number.isFinite)) throw new Error("Nonfinite Cultural coordinate");
    return { positions, colors: new Uint8Array(buffer, offset + n * 12, n * 4) };
  });
}
export async function fetchCultural(signal: AbortSignal) {
  const response = await fetch(publicAssetUrl("/particles/profile/cultural.bin"), {
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
  });
  if (!response.ok) throw new Error(`Cultural HTTP ${response.status}`);
  const buffer = await response.arrayBuffer();
  signal.throwIfAborted();
  return decodeCultural(buffer);
}
