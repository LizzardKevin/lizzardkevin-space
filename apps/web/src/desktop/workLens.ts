export const storageKey = "space.studio.workLens";
export const defaults = { scale: 1, yaw: 11, pitch: 12 };
export const controls = [
  { key: "scale", min: 75, max: 120, zh: "投影大小", en: "Image size", unit: "%", factor: 100 },
  { key: "yaw", min: 0, max: 25, zh: "水平角度", en: "Turn", unit: "°", factor: 1 },
  { key: "pitch", min: 0, max: 24, zh: "俯视角度", en: "Tilt", unit: "°", factor: 1 },
] as const;

export function readStudioLens() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (saved && controls.every(({ key, min, max, factor }) => {
      const v = saved[key] * factor;
      return Number.isFinite(saved[key]) && v >= min && v <= max;
    })) return saved as typeof defaults;
  } catch { /* Use the authored camera when storage is unavailable. */ }
  return defaults;
}
