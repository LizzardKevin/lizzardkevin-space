import { APP_ROUTE_PATHS, canonicalWorkId, resolveAppRoute, workRoute } from "../app/routeConfig.ts";
import { exhibitIndexLabels } from "../generated/exhibitLabels.generated.ts";
import { MACHINE_HASH } from "../space/roomMotion.ts";

type DesktopRoute =
  | { kind: "space"; target: "gallery" | "studio" | "directory" }
  | { kind: "space"; target: "profile" | "journal" | "work"; selection: string }
  | { kind: "redirect"; pathname: string }
  | { kind: "not-found" };

export function studioAddress(selection: string | null) {
  if (selection === null) return { pathname: APP_ROUTE_PATHS.space, hash: MACHINE_HASH };
  if (selection === "profile") return { pathname: APP_ROUTE_PATHS.profile, hash: "" };
  if (selection === "journal") return { pathname: APP_ROUTE_PATHS.devStories, hash: "" };
  const id = canonicalWorkId(selection);
  return Object.hasOwn(exhibitIndexLabels, id) ? { pathname: workRoute(id), hash: "" } : null;
}

// Public links address a destination inside the same room. The gallery's
// boot, pointer-lock and return paths must also work on a cold shared link.
export function resolveDesktopRoute(pathname: string, hash: string): DesktopRoute {
  const route = resolveAppRoute(pathname);
  switch (route.kind) {
    case "space":
      return { kind: "space", target: hash === MACHINE_HASH ? "studio" : "gallery" };
    case "works":
      return { kind: "space", target: "directory" };
    case "work": {
      const id = canonicalWorkId(route.exhibitId);
      return Object.hasOwn(exhibitIndexLabels, id)
        ? { kind: "space", target: "work", selection: id }
        : { kind: "not-found" };
    }
    case "profile":
      return { kind: "space", target: "profile", selection: "profile" };
    case "devstories":
      return { kind: "space", target: "journal", selection: "journal" };
    case "space-alias":
      return { kind: "redirect", pathname: APP_ROUTE_PATHS.space };
    case "profile-alias":
      return { kind: "redirect", pathname: APP_ROUTE_PATHS.profile };
    default:
      return { kind: "not-found" };
  }
}
