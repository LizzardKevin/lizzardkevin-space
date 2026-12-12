import { matchPath } from "react-router-dom";

export const APP_ROUTE_PATHS = {
  space: "/",
  // Mobile reuses the terminal projects view at this address.
  works: "/works",
  work: "/works/:exhibitId",
  profile: "/profile",
  devStories: "/devstories",
  /** dev-only:DesktopApp 里以 import.meta.env.DEV 门控注册,production 落 NotFound。 */
  devParticleCalibrator: "/dev/particle-calibrator",
} as const;

export type AppRoute =
  | { kind: "space" }
  | { kind: "works" }
  | { kind: "work"; exhibitId: string }
  | { kind: "profile" }
  | { kind: "devstories" }
  | { kind: "dev-particle-calibrator" }
  | { kind: "space-alias" }
  | { kind: "profile-alias" }
  | { kind: "not-found" };

export function normalizeRouterBasename(baseUrl: string) {
  if (!baseUrl || baseUrl === "/" || baseUrl === "./") return "/";
  const withLeadingSlash = baseUrl.startsWith("/") ? baseUrl : `/${baseUrl}`;
  return withLeadingSlash.replace(/\/+$/, "") || "/";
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
  if (pathname === APP_ROUTE_PATHS.devParticleCalibrator) return { kind: "dev-particle-calibrator" };
  if (pathname === "/space") return { kind: "space-alias" };
  if (pathname === "/lizzardkevin") return { kind: "profile-alias" };
  return { kind: "not-found" };
}

export function workRoute(exhibitId: string) {
  return `/works/${encodeURIComponent(exhibitId)}`;
}

// Published archive links from before these studies became gallery exhibits.
const previousWorkIds = new Map([
  ["three-circles-in", "arch_three_circles_in"],
  ["sky-village", "arch_sky_village"],
  ["storyline-studio", "arch_storyline_studio"],
  ["the-home-alive", "arch_the_home_alive"],
  ["liberation-of-antarctica", "arch_antarctic_station"],
  ["sovereignty-of-voices", "arch_sovereignty_of_voices"],
]);

export function canonicalWorkId(id: string) {
  return previousWorkIds.get(id) ?? id;
}
