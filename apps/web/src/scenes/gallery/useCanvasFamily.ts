import { useEffect, useState } from "react";

// Canvas lettering must be redrawn when its actual font arrives. Keep
// the gallery usable while the first download is still in flight.
export function useCanvasFamily(style: "display" | "sign", sample: string) {
  const fallback = style === "display" && !/\p{Script=Han}/u.test(sample) ? "Georgia, serif" : "sans-serif";
  const [face, setFace] = useState({ sample: "", family: fallback });
  useEffect(() => {
    let active = true;
    const family = getComputedStyle(document.documentElement).getPropertyValue("--type-" + style).trim();
    const weight = style === "display" ? 500 : 600;
    void document.fonts.load(`${weight} 48px ${family}`, sample).then(() => {
      if (active) setFace({ sample, family });
    }, () => { /* Keep legible fallback lettering offline. */ });
    return () => { active = false; };
  }, [style, sample]);
  return face.sample === sample ? face.family : fallback;
}
