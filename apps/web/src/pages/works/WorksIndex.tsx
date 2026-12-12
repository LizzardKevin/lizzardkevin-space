import { useState } from "react";
import { Link } from "react-router-dom";
import { workRoute } from "../../app/routeConfig";
import { workCover } from "../../content/workCover";
import { generatedExhibitLabels } from "../../generated/exhibitLabels.generated.ts";
import { ScrollPageShell, type SpaceReturnHandler } from "../../scroll/ScrollPageShell";
import { usePageLanguage } from "../../scroll/usePageLanguage";
import "./works-index.css";

const entries = Object.entries(generatedExhibitLabels);

export default function WorksIndex({ onNavigateToSpace }: { onNavigateToSpace: SpaceReturnHandler }) {
  const language = usePageLanguage();
  const [active, choose] = useState(0);
  const [id, labels] = entries[active];
  const heading = language === "zh" ? "作品" : "Works";
  return (
    <ScrollPageShell
      accent="yellow"
      pageCode={heading}
      anchors={[]}
      background="none"
      rememberScroll
      onNavigateToSpace={onNavigateToSpace}
    >
      <section className="works-index">
        <div>
          <h1>
            {heading}
            <sup>{entries.length}</sup>
          </h1>
          <nav aria-label={heading}>
            {entries.map(([key, label], i) => (
              <Link
                key={key}
                className="works-index__line"
                to={workRoute(key)}
                data-current={active === i || undefined}
                onPointerEnter={() => choose(i)}
                onFocus={() => choose(i)}
              >
                <span>{String(i + 1).padStart(2, "0")}</span>
                <strong>{label[language]}</strong>
                <span aria-hidden="true">↗</span>
              </Link>
            ))}
          </nav>
        </div>
        <Link className="works-index__art" tabIndex={-1} to={workRoute(id)}>
          <img key={id} src={workCover(id)} alt={labels[language]} decoding="async" />
          <span>{labels[language]}</span>
        </Link>
      </section>
    </ScrollPageShell>
  );
}
