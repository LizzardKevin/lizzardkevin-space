import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { workRoute } from "../../app/routeConfig";
import { generatedExhibitLabels } from "../../generated/exhibitLabels.generated";
import { formatExhibitIdFallback } from "../../exhibits/exhibitContent";
import { loadManifest, type ExhibitManifestItem } from "../../exhibits/manifest";
import { workVideoPoster } from "./workVideoPoster";
import { usePageLanguage } from "../../scroll/usePageLanguage";

export default function WorksIndexPage() {
  const { t } = useTranslation();
  const language = usePageLanguage();
  const [works, setWorks] = useState<ExhibitManifestItem[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadManifest().then(
      ({ exhibits }) => { if (!cancelled) setWorks(exhibits); },
      () => { if (!cancelled) setFailed(true); },
    );
    return () => { cancelled = true; };
  }, []);

  const labels: Record<string, { en: string; zh: string }> = generatedExhibitLabels;
  return (
    <main className="app-route-layer space-public-route">
      <header className="space-public-route__header">
        <Link to="/">LizzardKevin SPACE</Link>
        <Link to="/">{t("route.enterSpace")} <span aria-hidden="true">↗</span></Link>
      </header>
      <section className="space-public-route__content">
        <h1>{t("route.worksTitle")}</h1>
        {failed ? <p role="status">{t("route.worksUnavailable")}</p> : null}
        {!works && !failed ? <p role="status" className="space-public-route__loading">{t("space.loading")}</p> : null}
        {works ? (
          <ul className="space-works-index">
            {works.map(({ exhibitId, media }) => {
              const cover = workVideoPoster(exhibitId) ?? media?.imageUrls?.[0];
              return (
                <li key={exhibitId}>
                  <Link to={workRoute(exhibitId)}>
                    {cover ? <img src={cover} alt="" loading="lazy" /> : null}
                    <span>{labels[exhibitId]?.[language] ?? formatExhibitIdFallback(exhibitId)}</span>
                    <span aria-hidden="true">↗</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>
    </main>
  );
}
