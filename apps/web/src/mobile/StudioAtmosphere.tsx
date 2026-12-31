import { useEffect, useState, type CSSProperties } from "react";
import { generatedExhibitLabels as titles } from "../generated/exhibitLabels.generated";
import "./studioAtmosphere.css";

// eslint-disable-next-line react-refresh/only-export-components -- The theme controller lives in its own module behind this shared entry.
export { changeStudioTheme } from "./atmosphereTheme";

const flights = [
  titles.arch_lunar_station, titles.arch_treehabitat, titles.game_twin_gallery,
  titles.arch_antarctic_station, titles.tool_voxnip, titles.arch_sky_village,
  titles.arch_the_home_alive, titles.arch_mongolia_new_city, titles.photo_nyc_storybook,
];

export function StudioIntro({ ready, language }: { ready: boolean; language: "zh" | "en" }) {
  const [phase, setPhase] = useState<"waiting" | "leaving" | "done">(ready ? "done" : "waiting");
  const [slowLoad, setSlowLoad] = useState(false);
  const leaving = phase === "leaving";
  const done = phase === "done";
  // The player may report a second load on rotation or entry to a work.
  if (ready && !leaving && !done) setPhase("leaving");

  useEffect(() => {
    if (done) return;
    if (leaving) {
      const end = window.setTimeout(() => setPhase("done"), 260);
      return () => clearTimeout(end);
    }
    const skip = () => setPhase("leaving");
    const slow = window.setTimeout(() => setSlowLoad(true), 600);
    const limit = window.setTimeout(skip, 6800);
    window.addEventListener("pointerdown", skip, { capture: true, passive: true });
    window.addEventListener("keydown", skip, true);
    return () => {
      clearTimeout(slow);
      clearTimeout(limit);
      window.removeEventListener("pointerdown", skip, true);
      window.removeEventListener("keydown", skip, true);
    };
  }, [done, leaving]);

  if (done) return null;
  return <div className="studio-intro" lang={language} data-leaving={leaving} aria-hidden="true">
    {slowLoad && flights.map((title, i) =>
      <span className="studio-intro-title" key={title.en} style={{ "--flight": i } as CSSProperties}>
        {Array.from(title[language], (glyph, j) =>
          <span key={j} style={{ "--glyph": j } as CSSProperties}>{glyph}</span>)}
      </span>)}
  </div>;
}
