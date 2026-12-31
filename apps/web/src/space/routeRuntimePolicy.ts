export type SpaceRouteKind =
  | "space"
  | "works"
  | "work"
  | "profile"
  | "devstories"
  | "not-found";

export function resolveSpaceRouteRuntimePolicy(route: SpaceRouteKind) {
  const routeBlocked = route !== "space";
  return {
    routeBlocked,
    pauseContentPlayback: false,
  } as const;
}
