import { useTranslation } from "react-i18next";
import { Link, Navigate } from "react-router-dom";

export function SpaceAliasRoute() {
  return <Navigate replace to="/" />;
}

export function ProfileAliasRoute() {
  return <Navigate replace to="/profile" />;
}

export function NotFound({ terminal = false }: { terminal?: boolean }) {
  const { t } = useTranslation();
  return (
    <main
      role="main"
      data-route-not-found="true"
      className={terminal ? "mobile-site mobile-terminal-site" : "app-route-layer app-route-message"}
      style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#fff" }}
    >
      <section className="space-public-route__empty">
        <h1>{terminal ? t("route.notFoundTerminal") : t("route.notFound")}</h1>
        <div className="space-public-route__actions">
          <Link to="/">{t(terminal ? "route.browseWorks" : "route.enterSpace")}</Link>
        </div>
      </section>
    </main>
  );
}
