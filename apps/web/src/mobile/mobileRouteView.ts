import { canonicalWorkId, workRoute, type AppRoute } from "../app/routeConfig.ts";
import { catalogue, type StudioItem } from "./studioCatalogue.ts";

export type MobileRouteView =
  | { kind: "studio" | "works" | "not-found" }
  | { kind: "work"; work: StudioItem }
  | { kind: "profile" | "journal"; anchor?: string };

export function resolveMobileRouteView(route: AppRoute, hash = ""): MobileRouteView {
  if (route.kind === "space" || route.kind === "space-alias") return { kind: "studio" };
  if (route.kind === "works") return { kind: "works" };
  if (route.kind === "work") {
    const id = canonicalWorkId(route.exhibitId);
    const work = catalogue.find(item => item.id === id);
    return work ? { kind: "work", work } : { kind: "not-found" };
  }
  if (route.kind === "devstories") {
    return /^#devlog-\d+$/.test(hash) ? { kind: "journal", anchor: hash.slice(1) } : { kind: "journal" };
  }
  if (route.kind === "profile" || route.kind === "profile-alias") {
    return /^#(?:profile-[a-z-]+|skills)$/.test(hash) ? { kind: "profile", anchor: hash.slice(1) } : { kind: "profile" };
  }
  return { kind: "not-found" };
}

export function projectionPath(id: string) {
  if (id === "profile") return "/profile";
  if (id === "journal") return "/devstories";
  if (catalogue.some(work => work.id === id)) return workRoute(id);
}
