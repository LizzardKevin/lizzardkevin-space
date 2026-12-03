import type { AppRoute } from "../app/routeConfig";

export type MobileRouteView =
  | { kind: "root" }
  | { kind: "work"; projectId: string }
  | { kind: "profile" }
  | { kind: "not-found" };

export function resolveMobileRouteView(route: AppRoute): MobileRouteView {
  if (route.kind === "space" || route.kind === "works" || route.kind === "space-alias") return { kind: "root" };
  if (route.kind === "work") {
    // Preserve links to the original text-only mobile project.
    const projectId = route.exhibitId === "the-home-alive" ? "arch_the_home_alive" : route.exhibitId;
    return { kind: "work", projectId };
  }
  if (route.kind === "profile" || route.kind === "profile-alias") return { kind: "profile" };
  return { kind: "not-found" };
}
