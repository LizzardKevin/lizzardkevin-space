import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { publicAssetUrl } from "../platform/publicAssets";

export function NotFound() {
  const { t } = useTranslation();
  return (
    <main
      role="main"
      data-route-not-found="true"
      className="app-route-layer app-route-message"
    >
      <img className="space-public-route__hall" src={publicAssetUrl("/journal/devlog-01.webp")} alt="" />
      <section className="space-public-route__empty">
        <span aria-hidden="true">404</span>
        <h1>{t("route.notFound")}</h1>
        <div className="space-public-route__actions">
          <Link to="/works">{t("route.browseWorks")} <span aria-hidden="true">↗</span></Link>
          <Link to="/">{t("route.enterSpace")} <span aria-hidden="true">↗</span></Link>
        </div>
      </section>
    </main>
  );
}
