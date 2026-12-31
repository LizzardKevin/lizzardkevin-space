import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readSourceFile, webPath } from "../helpers/projectPaths.mjs";
import { resolveAppRoute } from "../../src/app/routeConfig.ts";

assert.match(readSourceFile("main.tsx"), /<BrowserRouter\s+basename=/);
for (const path of ["profile","devstories","archive","works"]) {
  assert.ok(!existsSync(webPath("src/pages/"+path)), "Keep "+path+" within the gallery and STUDIO");
}
for (const key of ["profile","devstories","works"]) {
  assert.equal(resolveAppRoute("/"+key).kind,key);
}
assert.equal(resolveAppRoute("/dev/particle-calibrator").kind,"not-found");
assert.equal(resolveAppRoute("/not-a-page").kind,"not-found");
assert.match(readSourceFile("app/DesktopApp.tsx"), /resolveDesktopRoute/);
assert.match(readSourceFile("app/MobileApp.tsx"), /resolveMobileRouteView/);
