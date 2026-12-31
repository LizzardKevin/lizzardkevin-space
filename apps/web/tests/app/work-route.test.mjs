import assert from "node:assert/strict";
import test from "node:test";
import { resolveDesktopRoute, studioAddress } from "../../src/desktop/desktopRoute.ts";
import { generatedExhibitLabels } from "../../src/generated/exhibitLabels.generated.ts";
const knownExhibitIds = Object.keys(generatedExhibitLabels);
import { matchRoutes } from "react-router-dom";
import {
  normalizeRouterBasename,
  resolveAppRoute,
  workRoute,
} from "../../src/app/routeConfig.ts";

test("the router opens the relative Vite build at root and preserves the Pages prefix", () => {
  assert.equal(normalizeRouterBasename("./"), "/");
  assert.equal(normalizeRouterBasename("/lizzardkevin-space/"), "/lizzardkevin-space/");
});

test("static directory redirects retain the same route and exhibit", () => {
  for (const path of ["/profile", "/works", "/devstories", ...knownExhibitIds.map(workRoute)]) {
    assert.deepEqual(resolveAppRoute(path + "/"), resolveAppRoute(path));
  }
});

test("the shared resolver accepts the safe exhibit ID domain without decoding", () => {
  const id = "arch_treehabitat";
  assert.equal(workRoute(id), "/works/arch_treehabitat");
  assert.deepEqual(resolveAppRoute(workRoute(id)), { kind: "work", exhibitId: id });
});

test("malformed work route encoding becomes not-found without throwing", () => {
  const pathname = "/works/%E0%A4%A";
  const originalWarn = console.warn;
  console.warn = () => {};
  let route;
  let matches;
  try {
    assert.doesNotThrow(() => resolveAppRoute(pathname));
    route = resolveAppRoute(pathname);
    matches = matchRoutes(
      [
        { id: "work", path: "/works/:exhibitId" },
        { id: "wildcard", path: "*" },
      ],
      pathname,
    );
  } finally {
    console.warn = originalWarn;
  }
  assert.deepEqual(route, { kind: "not-found" });
  assert.equal(matches?.at(-1)?.route.id, "work");
});

test("published addresses open the selected STUDIO projection", () => {
  for (const id of knownExhibitIds) {
    assert.deepEqual(resolveDesktopRoute(workRoute(id),""), {kind:"space",target:"work",selection:id});
  }
  assert.equal(resolveDesktopRoute(workRoute("missing-work"),"").kind,"not-found");
  assert.equal(resolveDesktopRoute("/profile","").selection,"profile");
  assert.equal(resolveDesktopRoute("/devstories","").selection,"journal");
  assert.equal(resolveDesktopRoute("/works","").target,"directory");
  assert.equal(resolveDesktopRoute("/","#studio").target,"studio");
});

test("the address reported by the physical player reopens the same work or archive", () => {
  for (const selection of [...knownExhibitIds, "profile", "journal"]) {
    const { pathname, hash } = studioAddress(selection);
    assert.equal(resolveDesktopRoute(pathname, hash).selection, selection);
  }
  assert.equal(studioAddress("sky-village").pathname, workRoute("arch_sky_village"));
  assert.deepEqual(studioAddress(null), { pathname: "/", hash: "#studio" });
  for (const id of ["constructor", "unknown", "nested/path"]) {
    assert.equal(studioAddress(id), null, "Only published entries can set a work address");
  }
});
