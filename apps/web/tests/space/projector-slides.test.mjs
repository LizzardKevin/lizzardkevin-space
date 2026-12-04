import { createProjectorSlideshow } from "../../src/scenes/projector/projectorSlideshow.ts";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import test from "node:test";
import { importSourceModule, publicPath } from "../helpers/projectPaths.mjs";

const PROJECTOR_OPTIMIZED_IMAGE_MAX_BYTES = 1_000_000;

function readWebpSize(filePath) {
  const buffer = readFileSync(filePath);
  assert.equal(buffer.toString("ascii", 0, 4), "RIFF", `${filePath} must be a RIFF WebP`);
  assert.equal(buffer.toString("ascii", 8, 12), "WEBP", `${filePath} must be a WebP file`);

  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const type = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const payload = offset + 8;
    if (type === "VP8X") {
      return {
        width: 1 + buffer.readUIntLE(payload + 4, 3),
        height: 1 + buffer.readUIntLE(payload + 7, 3),
      };
    }
    if (type === "VP8 ") {
      return {
        width: buffer.readUInt16LE(payload + 6) & 0x3fff,
        height: buffer.readUInt16LE(payload + 8) & 0x3fff,
      };
    }
    if (type === "VP8L") {
      const b0 = buffer[payload + 1];
      const b1 = buffer[payload + 2];
      const b2 = buffer[payload + 3];
      const b3 = buffer[payload + 4];
      return {
        width: 1 + (((b1 & 0x3f) << 8) | b0),
        height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)),
      };
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error(`${filePath} does not contain a readable WebP image chunk`);
}

test("projection uses only the selected photos and their captions", async () => {
  const { buildProjectorSlides } = await importSourceModule("scenes/projector/projectorSlides.ts");
  const { PROJECTOR_IMAGE_FILES } = await importSourceModule("scenes/projector/projectorImageDirectory.ts");

  assert.ok(PROJECTOR_IMAGE_FILES.length > 0);
  const gallery = publicPath("exhibits", "projector-selection", "SPACE selected");
  const files = readdirSync(gallery).filter((file) => file.endsWith(".webp")).sort();
  assert.deepEqual(PROJECTOR_IMAGE_FILES, files.map((file) => `SPACE selected/${file}`));
  assert(buildProjectorSlides().every((slide) => slide.caption?.zh && slide.caption?.en));
  assert.deepEqual(buildProjectorSlides().map((slide) => slide.imageUrl),
    PROJECTOR_IMAGE_FILES.map((file) => "/exhibits/projector-selection/" + file));
  assert.deepEqual(buildProjectorSlides(["life/optimized/evening.webp", "", "life/optimized/train.webp"]), [
    { imageUrl: "/exhibits/projector-selection/life/optimized/evening.webp" },
    { imageUrl: "/exhibits/projector-selection/life/optimized/train.webp" },
  ]);
});

test("default projector selection image files exist in public assets", async () => {
  const { PROJECTOR_IMAGE_FILES } = await importSourceModule("scenes/projector/projectorImageDirectory.ts");

  for (const fileName of PROJECTOR_IMAGE_FILES) {
    assert.match(fileName, /^SPACE selected\/slide_\d+\.webp$/);
    const imagePath = publicPath("exhibits", "projector-selection", fileName);
    assert.equal(existsSync(imagePath), true, imagePath);
    const { width, height } = readWebpSize(imagePath);
    assert.ok(Math.max(width, height) <= 1600, imagePath);
    assert.ok(statSync(imagePath).size <= PROJECTOR_OPTIMIZED_IMAGE_MAX_BYTES, imagePath);
  }
});

test("projector image plane fits source aspect ratio inside the wall screen", async () => {
  const { fitProjectorImageToScreen } = await importSourceModule(
    "scenes/projector/projectorLayout.ts",
  );

  assert.deepEqual(
    fitProjectorImageToScreen({
      imageWidth: 1600,
      imageHeight: 900,
      screenWidth: 10,
      screenHeight: 4,
    }).map((value) => Number(value.toFixed(3))),
    [7.111, 4],
  );
  assert.deepEqual(
    fitProjectorImageToScreen({
      imageWidth: 1800,
      imageHeight: 600,
      screenWidth: 6,
      screenHeight: 4,
    }).map((value) => Number(value.toFixed(3))),
    [6, 2],
  );
  assert.deepEqual(
    fitProjectorImageToScreen({
      imageWidth: 900,
      imageHeight: 1350,
      screenWidth: 6,
      screenHeight: 4,
    }).map((value) => Number(value.toFixed(3))),
    [2.667, 4],
  );
});

test("shuffle shows every image once per cycle without repeating at the boundary", async () => {
  const { createProjectorPlaylist } = await importSourceModule("scenes/projector/projectorPlaylist.ts");
  let seed = 729;
  const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const playlist = createProjectorPlaylist(97, random);
  const shown = [];
  for (let i = 0; i < 97 * 3; i++) {
    const target = playlist.next();
    assert(target);
    shown.push(target.index);
    playlist.commit(target);
  }
  for (let cycle = 0; cycle < 3; cycle++) {
    assert.equal(new Set(shown.slice(cycle * 97, (cycle + 1) * 97)).size, 97);
    if (cycle) assert.notEqual(shown[cycle * 97], shown[cycle * 97 - 1]);
  }
  assert.notDeepEqual(shown.slice(0, 97), [...Array(97).keys()]);
  const previous = playlist.previous();
  assert.equal(previous.index, shown.at(-2));
  playlist.commit(previous);
  const forward = playlist.next();
  assert.equal(forward.index, shown.at(-1));
});

test("a selected work projects in drawing order before the shuffled photography collection", async () => {
  const { createProjectorPlaylist } = await importSourceModule("scenes/projector/projectorPlaylist.ts");
  const deck = createProjectorPlaylist(8, () => 0.2, 4);
  const shown = [];
  for (let i = 0; i < 9; i++) {
    const next = deck.next();
    shown.push(next.index);
    deck.commit(next);
  }
  assert.deepEqual(shown.slice(0, 4), [0, 1, 2, 3]);
  assert.deepEqual(shown.slice(4, 8).sort(), [4, 5, 6, 7]);
  assert.equal(shown[8], 0);
  const previous = deck.previous();
  deck.commit(previous);
  assert.equal(previous.index, shown[7]);
  assert.equal(deck.next().index, 0);
});

function projectorMachineFixture(reducedMotion = false) {
  const slides = ["first", "second", "third"].map((imageUrl) => ({ imageUrl }));
  const requests = [];
  const opened = [];
  const frames = [];
  let sounds = 0;
  let stopped = 0;
  const player = createProjectorSlideshow(slides, {
    draw: (frame) => frames.push(frame),
    present: (slide, _, changed) => opened.push({ id: slide.imageUrl, changed }),
    clear: () => {},
    playSound: () => { sounds++; },
    stopSound: () => { stopped++; },
  }, (url, signal) => new Promise((resolve, reject) => {
    const texture = { disposed: false, dispose() { this.disposed = true; } };
    requests.push({ url, signal, texture, resolve: () => resolve(texture), reject });
  }), () => reducedMotion, () => 0.999999);
  player.setInteractive(true);
  return { player, requests, opened, frames, get sounds() { return sounds; }, get stopped() { return stopped; } };
}

test("projector waits for decode and commits the new slide once while the projection is off", async () => {
  const fx = projectorMachineFixture();
  const { player, requests, opened, frames } = fx;
  requests[0].resolve();
  await Promise.resolve();
  player.advance(0);
  assert.deepEqual(opened, [{ id: "first", changed: false }]);
  assert.equal(fx.sounds, 0);
  assert.equal(requests.length, 2, "only the next image is prefetched");
  player.request({ direction: "next", nonce: 1 });
  player.advance(500);
  assert.equal(fx.sounds, 0);
  requests[1].resolve();
  await Promise.resolve();
  player.advance(0);
  assert.equal(fx.sounds, 0, "the outgoing slide is still on screen");
  player.advance(165);
  assert(frames.at(-1).height < 0.02 && frames.at(-1).opacity > 0);
  assert.equal(opened.length, 1);
  player.advance(15);
  assert.deepEqual(frames.at(-1), { height: 0, opacity: 0 });
  assert.deepEqual(opened[1], { id: "second", changed: true });
  assert.equal(fx.sounds, 1);
  assert(requests[0].texture.disposed);
  player.advance(69);
  assert.equal(frames.at(-1).opacity, 0);
  player.advance(101);
  assert(frames.at(-1).height > 0 && frames.at(-1).opacity < 1);
  player.advance(150);
  assert.deepEqual(frames.at(-1), { height: 1, opacity: 1 });
  player.dispose();
  assert(requests[1].texture.disposed);
});

test("leaving before the screen changes cancels the confirmation sound", async () => {
  const fx = projectorMachineFixture();
  fx.requests[0].resolve();
  await Promise.resolve();
  fx.player.advance(0);
  fx.player.request({ direction: "next", nonce: 1 });
  fx.requests[1].resolve();
  await Promise.resolve();
  fx.player.advance(0);
  fx.player.advance(100);
  fx.player.setHidden(true);
  fx.player.setHidden(false);
  fx.player.advance(500);
  assert.equal(fx.opened.length, 1);
  assert.equal(fx.sounds, 0);
  fx.player.dispose();
});

test("projector skips a failed photo and releases cancelled or superseded textures", async () => {
  const fx = projectorMachineFixture(true);
  const { player, requests, opened } = fx;
  requests[0].resolve();
  await Promise.resolve();
  player.advance(0);
  assert.equal(requests.length, 2);
  requests[1].reject(new Error("missing image"));
  await Promise.resolve();
  assert.equal(requests[2].url, "third");
  player.request({ direction: "next", nonce: 1 });
  requests[2].resolve();
  await Promise.resolve();
  player.advance(0);
  assert.deepEqual(opened.map((slide) => slide.id), ["first", "third"]);
  assert.equal(fx.sounds, 1);
  assert(requests[0].texture.disposed);
  const prefetch = requests.at(-1);
  player.setHidden(true);
  assert(prefetch.signal.aborted);
  assert(fx.stopped > 0);
  prefetch.resolve();
  await Promise.resolve();
  assert(prefetch.texture.disposed);
  player.setHidden(false);
  assert.equal(opened.length, 2);
  player.dispose();
  assert(requests[2].texture.disposed);
});

test("hidden during initial decode retains the first image without playing a sound", async () => {
  const fx = projectorMachineFixture();
  fx.requests[0].resolve();
  await Promise.resolve();
  fx.player.setHidden(true);
  fx.player.advance(500);
  assert.equal(fx.opened.length, 0);
  fx.player.setHidden(false);
  fx.player.advance(0);
  assert.deepEqual(fx.opened, [{ id: "first", changed: false }]);
  assert.equal(fx.sounds, 0);
  fx.player.dispose();
});

test("Q returns to the previous photo and E follows browsing history", async () => {
  const fx = projectorMachineFixture(true);
  const { player, requests, opened } = fx;
  requests[0].resolve();
  await Promise.resolve();
  player.advance(0);
  player.request({ direction: "previous", nonce: 0 });
  player.advance(0);
  assert.deepEqual(opened.map((slide) => slide.id), ["first"]);
  assert.equal(requests.length, 2, "Q at the start preserves the existing prefetch");

  requests[1].resolve();
  await Promise.resolve();
  player.request({ direction: "next", nonce: 1 });
  player.advance(0);
  assert.deepEqual(opened.map((slide) => slide.id), ["first", "second"]);
  const nextPrefetch = requests[2];
  player.request({ direction: "previous", nonce: 2 });
  assert(nextPrefetch.signal.aborted);
  nextPrefetch.resolve();
  await Promise.resolve();
  assert(nextPrefetch.texture.disposed);
  const back = requests[3];
  assert.equal(back.url, "first");
  back.resolve();
  await Promise.resolve();
  player.advance(0);
  assert.deepEqual(opened.map((slide) => slide.id), ["first", "second", "first"]);
  const forward = requests[4];
  assert.equal(forward.url, "second");
  forward.resolve();
  await Promise.resolve();
  player.request({ direction: "next", nonce: 3 });
  player.advance(0);
  assert.deepEqual(opened.map((slide) => slide.id), ["first", "second", "first", "second"]);
  player.dispose();
});
