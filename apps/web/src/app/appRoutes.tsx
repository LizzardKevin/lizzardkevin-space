import { useTranslation } from "react-i18next";
import { Link, Navigate, useLocation } from "react-router-dom";
import { publicAssetUrl } from "../platform/publicAssets";

export function SpaceAliasRoute() {
  const { search, hash } = useLocation();
  return <Navigate replace to={{ pathname: "/", search, hash }} />;
}

export function ProfileAliasRoute() {
  const { search, hash } = useLocation();
  return <Navigate replace to={{ pathname: "/profile", search, hash }} />;
}

export function NotFound({ terminal = false }: { terminal?: boolean }) {
  const { t } = useTranslation();
  return (
    <main
      role="main"
      data-route-not-found="true"
      className={terminal ? "mobile-site mobile-terminal-site" : "app-route-layer app-route-message"}
    >
      <img className="space-public-route__hall" src={publicAssetUrl("/journal/devlog-01.webp")} alt="" />
      <section className="space-public-route__empty">
        <span aria-hidden="true">404</span>
        <h1>{terminal ? t("route.notFoundTerminal") : t("route.notFound")}</h1>
        <div className="space-public-route__actions">
          <Link to="/works">{t("route.browseWorks")} <span aria-hidden="true">↗</span></Link>
          <Link to="/">{t("route.enterSpace")} <span aria-hidden="true">↗</span></Link>
        </div>
      </section>
    </main>
  );
}
