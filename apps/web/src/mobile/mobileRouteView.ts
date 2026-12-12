import { canonicalWorkId, type AppRoute } from "../app/routeConfig.ts";

import type { MobileTabId } from "./mobileArchiveData.ts";

export const terminalPaths: Record<MobileTabId,string> = {
  projects: "/works",
  skills: "/profile#skills",
  soul: "/profile",
  contact: "/profile#profile-links",
};

export type MobileRouteView =
  | { kind: "root" }
  | { kind: "work"; projectId: string }
  | { kind: "skills" | "contact" }
  | { kind: "profile"; chapter?: string }
  | { kind: "journal"; storyId?: string }
  | { kind: "not-found" };

export function resolveMobileRouteView(route: AppRoute, hash = ""): MobileRouteView {
  if (route.kind === "space" || route.kind === "works" || route.kind === "space-alias") return { kind: "root" };
  if (route.kind === "work") {
    return { kind: "work", projectId: canonicalWorkId(route.exhibitId) };
  }
  if (route.kind === "devstories") {
    return /^#devlog-\d+$/.test(hash) ? { kind: "journal", storyId: hash.slice(1) } : { kind: "journal" };
  }
  if (route.kind === "profile" || route.kind === "profile-alias") {
    if (hash === "#skills") return { kind: "skills" };
    if (hash === "#profile-links") return { kind: "contact" };
    return /^#profile-[a-z-]+$/.test(hash) ? { kind: "profile", chapter: hash.slice(1) } : { kind: "profile" };
  }
  return { kind: "not-found" };
}
