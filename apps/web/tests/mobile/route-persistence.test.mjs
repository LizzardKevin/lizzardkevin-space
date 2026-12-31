import assert from "node:assert/strict";
import test from "node:test";
import { projectionPath, resolveMobileRouteView } from "../../src/mobile/mobileRouteView.ts";
import { catalogue } from "../../src/mobile/studioCatalogue.ts";
import { resolveAppRoute } from "../../src/app/routeConfig.ts";
import { previousWorkIds } from "../../src/app/previousWorks.ts";

function view(path) {
  const { pathname, hash } = new URL(path, "https://space.test");
  return resolveMobileRouteView(resolveAppRoute(pathname), hash);
}

test("direct paths address the same mobile STUDIO, its rack and its two archive projections", () => {
  for (const path of ["/","/#studio","/space/","/space?lang=zh#studio"]) {
    assert.deepEqual(view(path), { kind: "studio" });
  }
  assert.deepEqual(view("/works/"), { kind: "works" });
  for (const root of ["/profile", "/lizzardkevin/"]) {
    assert.deepEqual(view(root + "#skills"), { kind: "profile", anchor: "skills" });
    assert.deepEqual(view(root + "#profile-links"), { kind: "profile", anchor: "profile-links" });
    assert.deepEqual(view(root + "#other"), { kind: "profile" });
  }
  assert.deepEqual(view("/devstories#devlog-03"), { kind: "journal", anchor: "devlog-03" });
  assert.deepEqual(view(projectionPath("profile")), { kind: "profile" });
  assert.deepEqual(view(projectionPath("journal")), { kind: "journal" });
  assert.equal(projectionPath("missing"), undefined);
  for (const path of ["/no-such-path", "/works/missing", "/works/arch_waterfront_complex"]) {
    assert.deepEqual(view(path), { kind: "not-found" });
  }
});

test("all published work addresses, including aliases, resolve to the matching physical selection", () => {
  for (const work of catalogue) {
    assert.deepEqual(view(projectionPath(work.id)), { kind: "work", work });
  }
  for (const [old, id] of previousWorkIds) {
    assert.equal(view("/works/" + old + "/").work.id, id);
  }
});
