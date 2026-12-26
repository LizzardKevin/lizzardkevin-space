import { Link } from "react-router-dom";
import { workRoute } from "../../app/routeConfig";
import { generatedExhibitLabels } from "../../generated/exhibitLabels.generated.ts";
import { workCover } from "../../content/workCover";
import type { SupportedLanguage } from "../../i18n/resolveInitialLanguage";
import "./profile-works.css";

type WorkId = keyof typeof generatedExhibitLabels;
const chapters: Record<string, readonly WorkId[]> = {
  photo: ["photo_nyc_storybook"],
  band: ["music_peekaboo_live"],
  experiments: ["game_shenzhen_waters", "game_detective_study", "tool_voxnip"],
};

export function ProfileWorks({ stage, language }: { stage: string; language: SupportedLanguage }) {
  const entries = chapters[stage];
  if (!entries) return null;
  return (
    <div className="profile-workLinks">
      {entries.map((id) => (
        <Link
          key={id}
          to={workRoute(id)}
          state={{ workSource: "profile" }}
          data-profile-game={id.startsWith("game_") ? id : undefined}
          className="profile-workLink"
        >
          <img loading="lazy" decoding="async" src={workCover(id)} alt="" />
          <span>{generatedExhibitLabels[id][language]}</span>
          <span aria-hidden="true">↗</span>
        </Link>
      ))}
    </div>
  );
}
