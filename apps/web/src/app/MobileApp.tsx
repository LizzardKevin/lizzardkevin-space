import { Navigate, useLocation } from "react-router-dom";
import { resolveMobileRouteView } from "../mobile/mobileRouteView";
import { MobileExperience } from "../pages/MobileExperience";
import { resolveAppRoute } from "./routeConfig";

export default function MobileApp() {
  const location = useLocation();
  const route = resolveAppRoute(location.pathname);
  const suffix = location.search + location.hash;
  const aliasRedirectTo = route.kind === "space-alias" ? "/" + suffix
    : route.kind === "profile-alias" ? "/profile" + suffix : null;

  return <>
    <MobileExperience routeView={resolveMobileRouteView(route, location.hash)} />
    {aliasRedirectTo ? <Navigate replace to={aliasRedirectTo} /> : null}
  </>;
}
