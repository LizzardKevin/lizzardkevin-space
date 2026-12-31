import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { MACHINE_HASH, MACHINE_NAME } from "../../src/space/roomMotion.ts";

// Pass a local Vite preview with the published STUDIO assets.
// Use real gestures in headless Chromium. No player assets or captures are fixtures.
const url = new URL(process.argv[2]);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
const endpoint = new URL("studio/index.html", url);
const { chromium } = createRequire(import.meta.url)(resolve(process.env.SPACE_PLAYWRIGHT_MODULE));
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.SPACE_CHROMIUM_EXECUTABLE,
  args: ["--mute-audio", "--enable-gpu", "--ignore-gpu-blocklist"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, locale: "zh-CN" });
  await page.context().route(/^https?:/, route => new URL(route.request().url()).origin === url.origin
    ? route.continue() : route.abort());
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.addInitScript(origin => {
    if (window.top === window && location.origin === origin) localStorage.setItem("spaceBgmMuted", "true");
  }, url.origin);
  let available = true;
  let embeds = 0;
  await page.route(endpoint.href, async route => {
    if (!available) return route.fulfill({ status: 404 });
    if (route.request().method() === "GET") embeds++;
    return route.continue();
  });
  const stage = name => page.locator('.machine-room[data-stage="' + name + '"]').waitFor();
  const nav = page.locator(".topbar__button");
  const iframe = page.locator(".machine-room iframe");
  const selectWork = async (id, title) => {
    await page.locator(".work-directory [aria-haspopup=dialog]").click();
    await page.locator(".work-list__row").filter({ hasText: title }).click();
    await page.locator(`.studio-enlarge[data-project="${id}"]`).waitFor();
    assert.equal(page.url(), new URL("works/" + id, url).href, "the URL must reopen the projected work");
    assert.ok((await page.title()).includes(title), "the tab must name the projected work");
  };
  const checkHeader = async current => {
    const states = await nav.evaluateAll(buttons => buttons.map(button => {
      const style = getComputedStyle(button.querySelector(".topbar__buttonLabel"));
      return { selected: button.getAttribute("aria-current"), opacity: Number(style.opacity), filter: style.filter };
    }));
    assert.equal(states[current].selected, "page");
    assert.match(states[current].filter, /grayscale\(1\).*blur/);
    assert.ok(states[current].opacity < states[1 - current].opacity);
    assert.equal(states[1 - current].filter, "none");
  };
  const unlock = async () => {
    await page.keyboard.down("Alt");
    await page.waitForFunction(() => document.pointerLockElement === null);
  };
  const here = async button => {
    assert.equal(await button.getAttribute("aria-current"), "page");
    const original = page.url();
    const box = await button.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(page.url(), original);
    assert.equal(await page.locator(".start-lobby").count(), 0);
  };
  await page.goto(url.href);
  await page.locator('.start-lobby[data-intro="settled"]').waitFor();
  const entries = page.locator(".start-lobby__entries button");
  const studio = page.locator('.start-lobby__enter[data-room="studio"]');
  const frames = await entries.evaluateAll(choices => choices.map(el => {
    const { width, height, top } = el.getBoundingClientRect();
    return [width, height, top, getComputedStyle(el).fontSize, getComputedStyle(el).letterSpacing];
  }));
  assert.equal(frames.length, 2);
  assert.deepEqual(frames[0], frames[1]);
  assert.equal(embeds, 0, "the lobby must not mount the STUDIO frame before a choice");
  assert.equal((await page.request.get(endpoint.href)).status(), 200, "the studio entry is part of the site");
  await studio.click();
  await stage("active");
  assert.equal(new URL(page.url()).hash, MACHINE_HASH);
  assert.equal(await page.locator("#space-canvas canvas").count(), 0);
  assert.equal(await page.evaluate(() => document.pointerLockElement), null);
  const machine = await iframe.elementHandle();
  const length = await page.evaluate(() => history.length);
  await selectWork("arch_uabb_exhibit", "UABB");
  const print = page.locator('.studio-enlarge[data-project="arch_uabb_exhibit"]');
  await print.waitFor();
  const menuButton = page.locator(".work-directory [aria-haspopup=dialog]");
  await menuButton.click();
  await page.keyboard.press("Escape");
  await page.locator("#works-menu[open]").waitFor({state:"detached"});
  assert.ok(await print.isVisible(), "Closing the directory must preserve the projection");
  await page.locator(".topbar__settingsButton").click();
  await page.keyboard.press("Escape");
  await page.locator('.topbar__settingsButton[aria-expanded="false"]').waitFor();
  assert.ok(await print.isVisible(), "Closing settings must preserve the projection");
  await print.locator("button").first().click();
  await page.locator(".ark-lightbox").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".ark-lightbox").waitFor({state:"detached"});
  assert.ok(await print.isVisible(), "Closing the lightbox must preserve the projection");
  await menuButton.focus();
  await page.keyboard.press("Escape");
  await page.waitForURL(url.href + MACHINE_HASH);
  await print.waitFor({state:"detached"});
  await selectWork("arch_antarctic_station", "解放南极");
  await selectWork("game_twin_gallery", "双生画廊");
  assert.equal(await page.evaluate(() => history.length), length, "keep one history entry for the STUDIO visit");
  assert.ok(await machine.evaluate(el => el.isConnected), "switch projects without reloading the player");
  const shared = page.url();
  await page.reload();
  await stage("active");
  await page.locator('.studio-enlarge[data-project="game_twin_gallery"]').waitFor();
  assert.equal(page.url(), shared);
  await page.keyboard.press("Escape");
  await page.waitForURL(url.href + MACHINE_HASH);
  await page.locator(".studio-enlarge").waitFor({state:"detached"});
  await selectWork("game_twin_gallery", "双生画廊");
  const film = page.locator("dialog.screening[open]");
  await page.locator(".screening-trigger").click();
  await film.waitFor();
  await page.goBack();
  await film.waitFor({ state: "detached" });
  assert.equal(page.url(), shared);
  // A dismissed film remains reachable via Forward, even after another
  // selection replaces the work underneath its history entry.
  await selectWork("arch_antarctic_station", "解放南极");
  await page.goForward();
  await film.waitFor();
  await page.locator('.studio-enlarge[data-project="game_twin_gallery"]').waitFor();
  await page.goBack();
  await page.locator('.studio-enlarge[data-project="arch_antarctic_station"]').waitFor();
  await page.mouse.click(48, 220);
  await page.waitForURL(url.href + MACHINE_HASH);
  await page.locator(".studio-enlarge").waitFor({ state: "detached" });
  await page.waitForFunction(name => document.title.includes(name), MACHINE_NAME);
  await page.goForward();
  await film.waitFor();
  await page.goBack();
  await page.locator(".studio-enlarge").waitFor({ state: "detached" });
  assert.equal(page.url(), url.href + MACHINE_HASH);
  await page.goBack();
  await page.locator('.start-lobby[data-ready="true"]').waitFor();
  await page.locator('.start-lobby__enter[data-room="space"]').click();
  await nav.first().waitFor();
  await checkHeader(0);
  assert.deepEqual(await nav.allTextContents(), ["SPACE", MACHINE_NAME]);
  assert.equal((await page.locator(".topbar__cluster").textContent()).replace(/\s/g, ""), "SPACESTUDIO");
  const gap = await page.locator(".topbar__buttonLabel").evaluateAll(([left, right]) =>
    right.getBoundingClientRect().left - left.getBoundingClientRect().right);
  assert.ok(gap >= 28, "separate the names with empty space only");
  assert.equal(MACHINE_HASH, "#studio");
  assert.equal(await page.evaluate(() => document.pointerLockElement?.id), "space-pointer-lock-target");
  await unlock();
  await here(nav.first());
  const gallery = await page.locator("#space-canvas canvas").elementHandle();
  await nav.last().click();
  await page.keyboard.up("Alt");
  await stage("dive");
  assert.equal(new URL(page.url()).hash, MACHINE_HASH);
  await stage("entering");
  assert.equal(await iframe.evaluate(el => el.inert), true, "do not interact while approaching");
  await stage("active");
  await checkHeader(1);
  assert.equal(await iframe.evaluate(el => el.inert), false);
  assert.equal(await page.evaluate(() => document.pointerLockElement), null);
  assert.match(await page.title(), new RegExp(MACHINE_NAME));
  await here(nav.last());
  const player = page.frameLocator(".machine-room iframe");
  await player.locator("#scene").waitFor();
  await player.locator('#sound[aria-pressed="false"]').waitFor({ state: "attached" });
  assert.equal(await player.locator("#panel").isVisible(), false);
  // The tree and journal share an in-place projection. Switching languages keeps the scene alive.
  const before = page.context().pages().length;
  await page.mouse.click(1111, 291);
  assert.equal(page.context().pages().length, before);
  await page.locator(".topbar__settingsButton").click();
  await page.locator(".topbar__settingsPanel").getByRole("button", { name: "EN", exact: true }).click();
  await player.locator('html[lang="en"]').waitFor({ state: "attached" });
  await page.locator(".topbar__settingsPanel").getByRole("button", { name: "中", exact: true }).click();
  await player.locator('html[lang="zh"]').waitFor({ state: "attached" });
  await page.locator(".topbar__settingsButton").click();
  await selectWork("arch_uabb_exhibit", "UABB");
  await nav.first().click();
  await stage("withdrawing");
  assert.equal(await iframe.evaluate(el => el.inert), true);
  await stage("returning");
  assert.equal(await nav.count(), 0);
  await page.waitForURL(url.href);
  await nav.first().waitFor();
  await checkHeader(0);
  await page.waitForFunction(() => document.pointerLockElement?.id === "space-pointer-lock-target");
  assert.ok(await gallery.evaluate(el => el.isConnected), "keep the original SPACE session");
  await iframe.waitFor({ state: "detached" });
  assert.equal(await page.locator(".start-lobby").count(), 0);

  // Losing the player must leave both Retry and SPACE reachable.
  available = false;
  await unlock();
  await nav.last().click();
  await page.keyboard.up("Alt");
  await stage("failed");
  const choices = page.locator(".machine-room__failure button");
  assert.equal(await choices.count(), 2);
  available = true;
  await choices.first().click();
  await stage("active");

  // A failed player must release its canvas before the next attempt, even
  // if a previous frame already gave the parent control.
  await player.locator("#scene").evaluate(canvas => {
    canvas.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext();
  });
  await stage("failed");
  await iframe.waitFor({ state: "detached" });
  await choices.first().click();
  await stage("active");
  await nav.first().click();
  await page.waitForURL(url.href);
  assert.ok(await gallery.evaluate(el => el.isConnected));
  // A fresh hash link must not inherit the previous gallery visit's back target.
  await unlock();
  available = false;
  await page.evaluate(() => { location.hash = "#checkpoint"; });
  await page.waitForURL(url.href + "#checkpoint");
  await page.evaluate(hash => { location.hash = hash; }, MACHINE_HASH);
  await stage("failed");
  await choices.last().click();
  await page.waitForFunction(hash => location.hash !== hash, MACHINE_HASH);
  assert.equal(page.url(), url.href, "a direct STUDIO link should return to SPACE");
  await page.keyboard.up("Alt");
  // A lookup still in flight must leave the gallery usable.
  await page.unroute(endpoint.href);
  const lookup = Promise.withResolvers();
  const probes = [];
  await page.route(endpoint.href, async route => {
    probes.push(route.request().method());
    await lookup.promise;
    await route.fulfill({ status: 404 });
  });
  await page.reload();
  const enter = page.locator('.start-lobby__enter[data-room="space"]');
  await page.locator('.start-lobby[data-ready="true"]').waitFor();
  await enter.evaluate(button => button.dispatchEvent(new AnimationEvent("animationend", {
    animationName: "startLobbyFadeToWhite", bubbles: true,
  })));
  assert.equal(await page.locator(".start-lobby__barrage").count(), 1);
  assert.deepEqual(probes, []);
  try {
    await enter.click();
    await nav.first().waitFor();
    assert.deepEqual(probes, ["GET"], "a pending frame cannot block SPACE");
  } finally {
    lookup.resolve();
  }
  await unlock();
  await nav.last().click();
  await page.keyboard.up("Alt");
  await stage("failed");
  await choices.last().click();
  await page.waitForURL(url.href);
  await page.goForward();
  await stage("failed");
  await choices.last().click();
  await page.waitForURL(url.href);
  await page.goForward();
  await stage("failed");
  await page.goBack();
  await nav.first().waitFor();
  assert.equal(page.url(), url.href);

  // Cold direct links have no running gallery behind the failure panel.
  await page.goto("about:blank");
  await page.goto(url.href + MACHINE_HASH);
  await stage("failed");
  await choices.last().click();
  await page.waitForURL(url.href);
  await nav.first().waitFor();
  assert.equal(await page.locator(".start-lobby").count(), 0);

  // Force a real loss after the hidden player claims the upload slot but
  // before its first draw. SPACE must be allowed to finish entering.
  await page.unroute(endpoint.href);
  await page.addInitScript(() => {
    if (window === top || !location.pathname.endsWith("/studio/index.html")) return;
    const post = MessagePort.prototype.postMessage;
    MessagePort.prototype.postMessage = function (data, ...args) {
      const result = post.call(this, data, ...args);
      if (data === "uploading") {
        MessagePort.prototype.postMessage = post;
        document.getElementById("scene").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext();
        console.log("lost player context during warm-up");
      }
      return result;
    };
  });
  await page.reload();
  const lost = page.waitForEvent("console", msg => msg.text() === "lost player context during warm-up");
  await enter.click();
  await lost;
  await nav.first().waitFor();
  await iframe.waitFor({ state: "detached" });
  assert.equal(await page.locator(".start-lobby-handoff__cover").count(), 0);
  assert.deepEqual(errors, []);
  console.log("Verified both direct entrances, STUDIO switching, pointer ownership, retry, slow or missing player and history.");
} finally {
  await browser.close();
}
