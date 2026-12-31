import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const base = new URL(process.argv[2]);
assert(["127.0.0.1", "localhost"].includes(base.hostname));
const { chromium, webkit, devices } = createRequire(import.meta.url)(resolve(process.env.SPACE_PLAYWRIGHT_MODULE));
const browser = process.argv[3] === "webkit" ? await webkit.launch({ headless: true }) : await chromium.launch({
  headless: true, executablePath: process.env.SPACE_CHROMIUM_EXECUTABLE,
  args: ["--enable-gpu", "--mute-audio", "--ignore-gpu-blocklist"],
});

try {
  for (const updated of [true, false]) {
    const page = await browser.newPage({ ...devices["iPhone 13"], locale: "zh-CN" });
    const work = new URL("works/arch_sky_village/", base);
    let documents = 0, checks = 0, failures = 0;
    await page.route(work.href, async route => {
      if (route.request().isNavigationRequest()) {
        documents++;
        if (updated && documents === 1) {
          const response = await route.fetch();
          const html = await response.text();
          const body = html.replace(/(src="[^"]*\/assets\/index-[^"]+\.js)"/, '$1?previous"');
          assert.notEqual(html, body);
          return route.fulfill({ response, body });
        }
      } else checks++;
      return route.continue();
    });
    await page.route(/\/assets\/MobileApp-[^/]+\.js$/, async route => {
      if (!failures++) return route.fulfill({ status: 404, body: "" });
      return route.continue();
    });
    await page.goto(work.href, { waitUntil: "commit" });
    if (updated) {
      await page.locator(".studio-home, .studio-stage").first().waitFor({ timeout: 20_000 });
      assert.equal(new URL(page.url()).pathname.replace(/\/$/, ""), work.pathname.slice(0, -1));
    } else {
      await page.waitForFunction(() => performance.getEntriesByType("resource")
        .some(e => e.initiatorType === "fetch" && e.name === location.href), null, { timeout: 8000 });
    }
    await page.waitForTimeout(450);
    assert.equal(documents, updated ? 2 : 1, "Reload only when the deployed entry changed.");
    assert.equal(checks, 1, "Only revalidate the failed route once.");
    await page.close();
  }
  console.log("Reopened the selected work after a deployment and avoided a same-build refresh loop.");
} finally {
  await browser.close();
}
