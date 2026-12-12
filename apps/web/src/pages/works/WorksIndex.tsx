import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { workRoute } from "../../app/routeConfig";
import { workCover } from "../../content/workCover";
import { generatedExhibitLabels } from "../../generated/exhibitLabels.generated.ts";
import { ScrollPageShell, type SpaceReturnHandler } from "../../scroll/ScrollPageShell";
import { scrollBusJumpTo } from "../../scroll/scrollBus";
import { usePageLanguage } from "../../scroll/usePageLanguage";
import "./works-index.css";

const entries = Object.entries(generatedExhibitLabels);
const visits = new Map<string, number>();

function rememberWork(key: string, index: number) {
  visits.set(key, index);
  if (visits.size > 100) visits.delete(visits.keys().next().value!);
}

export default function WorksIndex({ onNavigateToSpace }: { onNavigateToSpace: SpaceReturnHandler }) {
  const language = usePageLanguage();
  const location = useLocation();
  const list = useRef<HTMLElement | null>(null);
  const [initial] = useState(
    () =>
      visits.get(location.key) ??
      Math.max(
        0,
        entries.findIndex(([id]) => id === location.state?.previewWork),
      ),
  );
  const [active, choose] = useState(initial);
  const [shown, reveal] = useState(initial);
  const [id, labels] = entries[active];
  const heading = language === "zh" ? "作品" : "Works";

  useEffect(() => {
    if (!initial) return;
    const task = requestAnimationFrame(() => {
      const row = list.current?.children[initial];
      const scroller = row?.closest(".ark-scroll");
      if (!row || !scroller) return;
      const bounds = row.getBoundingClientRect(),
        view = scroller.getBoundingClientRect();
      if (bounds.top < view.top || bounds.bottom > view.bottom) {
        scrollBusJumpTo(scroller.scrollTop + bounds.top - view.top - (view.height - bounds.height) / 2);
      }
    });
    return () => cancelAnimationFrame(task);
  }, [initial]);

  const remember = (index: number) => rememberWork(location.key, index);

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
          <nav ref={list} aria-label={heading}>
            {entries.map(([key, label], i) => (
              <Link
                key={key}
                className="works-index__line"
                to={workRoute(key)}
                data-current={active === i || undefined}
                onPointerEnter={() => choose(i)}
                onFocus={() => choose(i)}
                onClick={() => remember(i)}
              >
                <span>{String(i + 1).padStart(2, "0")}</span>
                <strong>{label[language]}</strong>
                <span aria-hidden="true">↗</span>
              </Link>
            ))}
          </nav>
        </div>
        <Link className="works-index__art" tabIndex={-1} to={workRoute(id)} onClick={() => remember(active)}>
          {shown !== active ? (
            <img key={entries[shown][0]} alt="" src={workCover(entries[shown][0])} />
          ) : null}
          <img
            key={id}
            src={workCover(id)}
            alt={labels[language]}
            decoding="async"
            data-arriving={shown !== active || undefined}
            onLoad={() => reveal(active)}
          />
          <span>{labels[language]}</span>
        </Link>
      </section>
    </ScrollPageShell>
  );
}
