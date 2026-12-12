import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { mobileProjectItems } from "../mobile/mobileArchiveData";
import { MobileStartMenu } from "../mobile/MobileStartMenu";
import { PersistentMobileExperienceBoundary } from "../mobile/PersistentMobileExperienceBoundary";
import { resolveMobileRouteView, terminalPaths } from "../mobile/mobileRouteView";
import { MobileExperience } from "../pages/MobileExperience";
import { resolveAppRoute, workRoute } from "./routeConfig";

export default function MobileApp() {
  const [mobileStarted, setMobileStarted] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const route = resolveAppRoute(location.pathname);
  const source = location.state?.workSource;
  const suffix = location.search + location.hash;
  const aliasRedirectTo =
    route.kind === "space-alias" ? "/" + suffix : route.kind === "profile-alias" ? "/profile" + suffix : null;

  const handleEnter = () => {
    setMobileStarted(true);
  };

  if (!mobileStarted) {
    if (aliasRedirectTo) return <Navigate replace to={aliasRedirectTo} />;
    if (route.kind === "space") return <MobileStartMenu onEnter={handleEnter} />;
  }

  const resolvedView = resolveMobileRouteView(route, location.hash);
  const view = resolvedView.kind === "work" && !mobileProjectItems.some((item) => item.id === resolvedView.projectId)
    ? { kind: "not-found" as const }
    : resolvedView;

  return (
    <div style={{ minHeight: "100dvh", width: "100vw", background: "#ffffff" }}>
      <PersistentMobileExperienceBoundary
        experience={
          <MobileExperience
            routeView={view}
            onNavigateToProject={(id) => navigate(workRoute(id), {state:{workSource:"projects"}})}
            returnToProfile={source === "profile"}
            onCloseProject={() => {
              if(source === "profile" || source === "projects") navigate(-1);
              else navigate("/works",{replace:true});
            }}
            onNavigateTab={(tab) => navigate(terminalPaths[tab])}
            onNavigateToRoot={() => navigate("/")}
          />
        }
      />
      {aliasRedirectTo ? <Navigate replace to={aliasRedirectTo} /> : null}
    </div>
  );
}
