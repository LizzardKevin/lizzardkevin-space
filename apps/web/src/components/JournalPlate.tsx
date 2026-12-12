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
export function JournalPlate({ language }: { language: SupportedLanguage }) {
  const [position, setPosition] = useState(48);
  const zh = language === "zh";
  return (
    <div className="journal-plate" style={{ "--cut": `${position}%` } as CSSProperties}>
      <img src={journalPlateUrl("tower")} width="1248" height="1040" alt="" draggable={false} />
      <img src={journalPlateUrl("tower-lines")} width="1248" height="1040" alt="" draggable={false} />
      <input
        type="range"
        aria-label={zh ? "对比中庭建筑线稿和展厅实景" : "Compare the atrium line drawing with the illuminated gallery"}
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
