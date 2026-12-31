import { previousWorkIds } from "./previousWorks.ts";
import { matchPath } from "react-router-dom";

export const APP_ROUTE_PATHS = {
  space: "/",
  works: "/works",
  work: "/works/:exhibitId",
  profile: "/profile",
  devStories: "/devstories",
} as const;

export type AppRoute =
  | { kind: "space" }
  | { kind: "works" }
  | { kind: "work"; exhibitId: string }
  | { kind: "profile" }
  | { kind: "devstories" }
  | { kind: "space-alias" }
  | { kind: "profile-alias" }
  | { kind: "not-found" };

export function normalizeRouterBasename(baseUrl: string) {
  if (!baseUrl || baseUrl === "/" || baseUrl === "./") return "/";
  const withLeadingSlash = baseUrl.startsWith("/") ? baseUrl : `/${baseUrl}`;
  // The project-site root must keep its terminal slash when creating #studio.
  return withLeadingSlash.replace(/\/+$/, "") + "/";
}

export function resolveAppRoute(path: string): AppRoute {
  const pathname = path.replace(/\/+$/, "") || "/";
  if (pathname === "/") return { kind: "space" };
  if (matchPath({ path: APP_ROUTE_PATHS.works, end: true }, pathname)) return { kind: "works" };
  const workMatch = matchPath({ path: APP_ROUTE_PATHS.work, end: true }, pathname);
  if (workMatch?.params.exhibitId) {
    const exhibitId = workMatch.params.exhibitId;
    if (!/^[A-Za-z0-9_-]+$/.test(exhibitId)) return { kind: "not-found" };
    return { kind: "work", exhibitId };
  }
  if (pathname === APP_ROUTE_PATHS.profile) return { kind: "profile" };
  if (pathname === APP_ROUTE_PATHS.devStories) return { kind: "devstories" };
  if (pathname === "/space") return { kind: "space-alias" };
  if (pathname === "/lizzardkevin") return { kind: "profile-alias" };
  return { kind: "not-found" };
}

export function workRoute(exhibitId: string) {
  return `/works/${encodeURIComponent(exhibitId)}`;
}

export function canonicalWorkId(id: string) {
  return previousWorkIds.get(id) ?? id;
}
