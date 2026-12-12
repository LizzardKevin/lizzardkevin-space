import { canonicalWorkId, type AppRoute } from "../app/routeConfig.ts";

export type MobileRouteView =
  | { kind: "root" }
  | { kind: "work"; projectId: string }
  | { kind: "profile" }
  | { kind: "journal" }
  | { kind: "not-found" };

export function resolveMobileRouteView(route: AppRoute): MobileRouteView {
  if (route.kind === "space" || route.kind === "works" || route.kind === "space-alias") return { kind: "root" };
  if (route.kind === "work") {
    return { kind: "work", projectId: canonicalWorkId(route.exhibitId) };
  }
  if (route.kind === "devstories") return { kind: "journal" };
  if (route.kind === "profile" || route.kind === "profile-alias") return { kind: "profile" };
  return { kind: "not-found" };
}
