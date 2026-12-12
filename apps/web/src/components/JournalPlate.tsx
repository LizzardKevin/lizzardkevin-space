import { useState, type CSSProperties } from "react";
import type { SupportedLanguage } from "../i18n/resolveInitialLanguage";
import { journalPlateUrl } from "../content/devStories";
import "./journal-plate.css";

export function JournalFrame({ id }: { id: string }) {
  return (
    <img
      className="journal-frame"
      src={journalPlateUrl(id)}
      width="960"
      height="540"
      loading="lazy"
      decoding="async"
      alt=""
    />
  );
}

/** Two renders taken through the same camera, with a keyboard and touch operable wipe. */
export function JournalPlate({ language, archive = false }: { language: SupportedLanguage; archive?: boolean }) {
  const [position, setPosition] = useState(48);
  const zh = language === "zh";
  const stem = archive ? "devlog-13" : "tower";
  const width = archive ? 960 : 1248;
  const height = archive ? 540 : 1040;
  const label = archive
    ? (zh ? "对比档案馆线稿和实景" : "Compare the archive drawing and the finished room")
    : (zh ? "对比中庭建筑线稿和展厅实景" : "Compare the atrium line drawing with the illuminated gallery");
  return (
    <div className="journal-plate" style={{ "--cut": `${position}%`, aspectRatio: `${width}/${height}` } as CSSProperties}>
      <img src={journalPlateUrl(stem)} width={width} height={height} alt="" draggable={false} />
      <img src={journalPlateUrl(stem + "-lines")} width={width} height={height} alt="" draggable={false} />
      <input
        type="range"
        aria-label={label}
        aria-valuetext={zh ? `线稿 ${position}%，实景 ${100-position}%` : `Drawing ${position}%, gallery ${100-position}%`}
        value={position}
        onChange={(event) => setPosition(event.currentTarget.valueAsNumber)}
      />
      <span className="journal-plate__cut" aria-hidden="true">
        <svg width="40" height="40" viewBox="0 0 40 40">
          <path d="M15 14l-6 6 6 6m10-12 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2"/>
        </svg>
      </span>
    </div>
  );
}
