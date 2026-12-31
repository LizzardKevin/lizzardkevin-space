import { useEffect, useState } from "react";
import { inkFont, spaceInkFamily } from "../../styles/spaceInk";

// Canvas lettering must be redrawn when its actual font arrives. Keep
// the gallery usable while the first download is still in flight.
export function useCanvasFamily() {
  const [family] = useState(spaceInkFamily);
  const [ready, setReady] = useState(() => document.fonts.check(inkFont(48, family)));
  useEffect(() => {
    if (ready) return;
    let active = true;
    void document.fonts.load(inkFont(48, family), "SPACE 展厅").then(() => {
      if (active) setReady(true);
    }, () => { /* Keep legible fallback lettering offline. */ });
    return () => { active = false; };
  }, [family, ready]);
  return ready ? family : "sans-serif";
}
