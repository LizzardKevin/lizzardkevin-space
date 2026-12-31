import { useState } from "react";
import { controls, defaults, readStudioLens, storageKey } from "./workLens";

export function StudioLens({ zh }: { zh: boolean }) {
  const [lens, setLens] = useState(readStudioLens);
  function apply(value: typeof defaults) {
    setLens(value);
    window.dispatchEvent(new CustomEvent("space:work-lens", { detail: value }));
    try { localStorage.setItem(storageKey, JSON.stringify(value)); } catch { /* Current visit only. */ }
  }
  return <fieldset className="studio-lens">
    <legend>{zh ? "作品投影" : "Projection"}</legend>
    {controls.map(({key, min, max, zh: chinese, en, factor, unit}) => {
      const value = Math.round(lens[key] * factor);
      return <label key={key}>
        <span>{zh ? chinese : en}</span>
        <input type="range" min={min} max={max} value={value} aria-label={zh ? chinese : en}
          aria-valuetext={value + unit}
          onChange={e => apply({ ...lens, [key]: e.currentTarget.valueAsNumber / factor })} />
        <output>{value}{unit}</output>
      </label>;
    })}
    <button type="button" onClick={() => apply(defaults)}>{zh ? "恢复默认" : "Reset view"}</button>
  </fieldset>;
}
