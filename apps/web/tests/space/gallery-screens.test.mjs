import assert from "node:assert/strict";
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync } from "node:fs";
import test from "node:test";
import * as THREE from "three";
import { isRuntimePublicAsset } from "../../vite.public-assets.ts";
import { generatedProfileByLanguage } from "../../src/generated/profile.generated.ts";
import { generatedStartLobbyExhibitText } from "../../src/generated/startLobbyExhibitText.generated.ts";
import { catalogue } from "../../src/mobile/studioCatalogue.ts";
import { readVolume } from "../helpers/volume.mjs";
import { readGlbJson } from "../helpers/glb.mjs";
import { importSourceModule, publicPath } from "../helpers/projectPaths.mjs";

const { games, gamePlinths, ARCHIVE_FLOOR_Y, inArchiveView } = await importSourceModule(
  "scenes/gallery/archiveRoom.ts",
);
const { hallNumbers, galleryLocationName, hallTitle, galleryLettering, entranceWordmark } = await importSourceModule("space/minimap/galleryWayfinding.ts");
const { doorOpenings, hallGuides } = await importSourceModule("scenes/gallery/galleryGuides.ts");
const { LIVE_SCREEN, PRINTING_SCREEN, VOXNIP_POSTER, workInProgressDoors } = await importSourceModule(
  "scenes/gallery/galleryScreenLayout.ts",
);
const gallery = readGlbJson(publicPath("models/space_main.glb"));
const openings = gallery.nodes.filter((node) => node.name?.startsWith("TEMP_BLOCKER_"));
const { exhibits } = JSON.parse(readFileSync(publicPath("exhibits/manifest.json"), "utf8"));

test("every hall guide shares its localized number and title with the live map", () => {
  const legends = { main: ["01 主厅", "01 Main Hall"], screening: ["02 放映厅", "02 Screening Hall"],
    archive: ["03 档案馆", "03 Archive"] };
  for (const [hall] of hallGuides) {
    for (const [i, lang] of ["zh", "en"].entries()) {
      const legend = hallNumbers[hall] + " " + hallTitle(hall, lang);
      assert.equal(legend, legends[hall][i]);
      assert.equal(galleryLocationName(hall, lang).split(" · ")[0].replace(/\s+/g, " "), legend);
    }
  }
  for (const key of ["city", "construction"]) {
    assert.match(galleryLettering.zh[key], /\p{Script=Han}/u);
    assert.match(galleryLettering.en[key], /^[a-z ]+$/i);
  }
});

test("the entrance wordmark stays SPACE in every language", () => {
  assert.equal(entranceWordmark, "SPACE");
});

test("framed captions clear the print until there is no margin left for them", async () => {
  const { captionOrigin } = await importSourceModule("space/frameCaption.ts");
  for (const box of [
    { left: 300, top: 80, right: 1500, bottom: 795 },
    { left: -80, top: -130, right: 1480, bottom: 1120 },
    { left: 450, top: -150, right: 1980, bottom: 1660 },
    { left: -300, top: 203, right: 2300, bottom: 1390 },
    { left: -900, top: -200, right: 2950, bottom: 1800 },
  ]) {
    const [x, y] = captionOrigin(box, 320, 84, 1920, 1080);
    assert.ok(x >= 16 && x + 320 <= 1904 && y >= 58 && y + 84 <= 1064);
    if (box.left > -900) assert.ok(y > box.bottom || x > box.right || x + 320 < box.left || y + 84 < box.top);
  }
});

test("PeeKaBoo streams the four-song edit within the published size and time limits", () => {
  const file = publicPath("exhibits/music_peekaboo_live/video/reel.mp4");
  assert.ok(statSync(file).size < 100_000_000, "Re-encode the live edit below 100 MB before publishing.");
  const header = Buffer.alloc(1024);
  const fd = openSync(file, "r");
  try { readSync(fd, header); } finally { closeSync(fd); }
  const k = header.indexOf("mvhd");
  assert.ok(k >= 0 && k < header.length - 36, "Export a fast-start MP4 so playback can begin before download.");
  const v1 = header[k+4] === 1;
  const seconds = (v1 ? Number(header.readBigUInt64BE(k+28)) : header.readUInt32BE(k+20))
    / header.readUInt32BE(k+(v1 ? 24 : 16));
  assert.ok(seconds >= 60 && seconds <= 80, "Keep only highlights from the four songs, between 60 and 80 seconds.");
  const content = JSON.parse(readFileSync(publicPath("exhibits/music_peekaboo_live/content.json"), "utf8"));
  for (const title of ["Just Awake", "Repaint", "HELL or HELL", "R.I.O.T"]) {
    for (const lang of ["zh", "en"]) assert.ok(content.storyHtml[lang].includes(title));
  }
});

test("the three upper openings remain doors and hold no artwork or film", () => {
  assert.deepEqual(workInProgressDoors, ["TEMP_BLOCKER_004", "TEMP_BLOCKER_005", "TEMP_BLOCKER_006"]);
  assert.equal(LIVE_SCREEN.id, "music_peekaboo_live");
  assert.deepEqual(games, ["game_detective_study", "game_shenzhen_waters"]);
  for (const id of [LIVE_SCREEN.id, ...games]) {
    const work = exhibits.find((item) => item.exhibitId === id);
    assert.ok(work, id);
    assert.ok(existsSync(publicPath("covers", id + ".webp")), id);
    assert.ok(work.media.imageUrls?.length, id);
    if (work.type === "model3d") assert.ok(existsSync(publicPath("volumes", id + ".bin")), id);
    if (work.media.videoUrl) assert.ok(existsSync(publicPath(work.media.videoUrl)), id);
  }
});

test("VoXnip keeps the author's own use visible across the label, project and profile", () => {
  const id = "tool_voxnip";
  const content = JSON.parse(readFileSync(publicPath("exhibits", id, "content.json"), "utf8"));
  const mobile = catalogue.find(item=>item.id===id);
  for (const lang of ["zh", "en"]) {
    const label = generatedStartLobbyExhibitText[lang].find(item => item.exhibitId === id && item.kind === "subtitle");
    assert.equal(label.text, content.subtitle[lang]);
    assert.ok(lang==="zh" ? mobile.note : mobile.noteEn);
    const profile = generatedProfileByLanguage[lang].sections.find(section => section.id === "profile-experiments");
    for (const text of [label.text + " " + content.overview[lang], profile.summary]) {
      assert.match(text, lang === "zh" ? /我.{0,8}做的截图/ : /I (?:also )?built/i, "Credit the author of VoXnip");
      assert.match(text, lang === "zh" ? /一直在用/ : /used.*ever since/i, "Keep the author's continued use of VoXnip");
      assert.match(text, lang === "zh" ? /顺手/ : /love/i, "Describe what makes VoXnip useful in practice");
    }
  }
});

test("VoXnip keeps the complete poster clear of the foyer and shares one silent demo with mobile", () => {
  const { id, width, height, position, angle } = VOXNIP_POSTER;
  assert.equal(id, "tool_voxnip");
  assert.ok(Math.abs(width / height - 1040 / 620) < 1e-6);
  assert.equal(angle, -Math.PI / 2);
  assert.ok(position.z - width / 2 > 4.979 && position.z + width / 2 + .042 < 11.716);
  const work = exhibits.find(item => item.exhibitId === id);
  assert.equal(work.type, "video");
  assert.equal(work.media.imageUrls, undefined);
  assert.ok(existsSync(publicPath("covers", id + ".webp")));
  assert.ok(catalogue.some(item=>item.id===id));
  const clip = readFileSync(publicPath(work.media.videoUrl));
  assert.ok(clip.length < 1_000_000);
  const header = clip.indexOf("mvhd");
  assert.ok(header > 0);
  assert.equal(clip.readUInt32BE(header + 20) / clip.readUInt32BE(header + 16), 24);
  assert.equal(clip.includes("soun"), false);
});

test("films face their audience, separate from the original door planes", () => {
  const root = new THREE.Group();
  for (const node of openings) {
    const a = gallery.accessors[gallery.meshes[node.mesh].primitives[0].attributes.POSITION];
    const bounds = new THREE.Box3(new THREE.Vector3(...a.min), new THREE.Vector3(...a.max));
    const obj = new THREE.Mesh(new THREE.BoxGeometry(...bounds.getSize(new THREE.Vector3()).toArray()));
    obj.position.copy(bounds.getCenter(new THREE.Vector3()));
    obj.name = node.name;
    root.add(obj);
  }
  const doors = doorOpenings(root);
  assert.equal(doors.length, 3);
  assert.ok(doors.every(({ x, y, w, h }) => x > 3 && y > 20 && w >= 1.99 && h >= 2.99));
  assert.ok(LIVE_SCREEN.position.x < -34.4 && LIVE_SCREEN.position.z > 11);
  assert.ok(Math.abs(LIVE_SCREEN.width / LIVE_SCREEN.height - 1920 / 804) < 1e-6);
  for (const s of [LIVE_SCREEN, PRINTING_SCREEN]) {
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(s.width, s.height));
    surface.position.copy(s.position);
    surface.rotation.y = s.angle;
    surface.updateMatrixWorld();
    assert.ok(s.position.dot(s.direction) < 0);
    assert.ok(doors.every((door) => Math.abs(door.x - s.position.x) > 9));
    const visitor = s.position.clone().addScaledVector(s.direction, 2);
    const ray = new THREE.Raycaster(visitor, s.direction.clone().negate());
    assert.ok(ray.intersectObject(surface)[0]?.distance < 2.01, s.id);
    assert.ok(s.width > s.height);
  }
});

const { ARCHIVE_MODELS } = await importSourceModule("scenes/gallery/archiveInstallation.ts");
const { mountedPrints } = await importSourceModule("scenes/gallery/galleryPrintLayout.ts");

test("Sky Village occupies the western bay and leaves its eastern bay clear", () => {
  assert.deepEqual(ARCHIVE_MODELS.map(({ id, base: [x, , z] }) => [id, x, z]), [["arch_sky_village", -26.9714, -1.18]]);
  assert.equal(ARCHIVE_MODELS[0].yaw, Math.PI);
  const models = readGlbJson(publicPath("models/atrium-studies.glb"));
  assert.deepEqual(
    models.nodes
      .filter((n) => n.mesh !== undefined)
      .map((n) => n.name),
    ARCHIVE_MODELS.map(({ id }) => id),
  );
  for (const {
    id,
    base: [x, y, z],
    size: [w, h, d],
    yaw,
  } of ARCHIVE_MODELS) {
    assert.ok(
      y > 21.97 && y < 21.99 && x < -8 && z < 2 && z > -13,
      "Move the model to the main atrium and keep the livehouse free",
    );
    const slab = gallery.nodes
      .filter((node) => node.name?.startsWith("ARCH_FLOOR"))
      .map((node) => gallery.accessors[gallery.meshes[node.mesh].primitives[0].attributes.POSITION])
      .find(
        ({ min, max }) =>
          Math.abs(max[1] - y) < 0.005 &&
          min[0] < x - w / 2 &&
          max[0] > x + w / 2 &&
          min[2] < z - d / 2 &&
          max[2] > z + d / 2,
      );
    assert.ok(slab, id + " case must clear the edge of the slab");
    const node = models.nodes.find((n) => n.name === id);
    const primitive = models.meshes[node.mesh].primitives[0];
    const positions = models.accessors[primitive.attributes.POSITION];
    const triangles = models.accessors[primitive.indices].count / 3;
    assert.ok(triangles < 55000, id + " exceeds its maquette budget");
    assert.equal(models.accessors[primitive.indices].componentType, 5123);
    assert.equal(positions.count, models.accessors[primitive.attributes.COLOR_0].count);
    const size = positions.max.map((n, i) => n - positions.min[i]);
    const c = Math.abs(Math.cos(yaw)),
      s = Math.abs(Math.sin(yaw));
    assert.ok(c * size[0] + s * size[2] <= w && s * size[0] + c * size[2] <= d);
    assert.ok(h > 0.65 && Math.abs(positions.min[1]) < 0.0001);
  }
});

test("Storyline stays a personal work in pictures on desktop and mobile", () => {
  const studio = exhibits.find((e) => e.exhibitId === "arch_storyline_studio");
  assert.equal(studio.type, "image");
  assert.equal(studio.media.imageUrls.length, 8);
  assert.ok(mountedPrints.some((p) => p.id === studio.exhibitId && p.file.includes("section-sketch")));
  const phone = catalogue.find(x=>x.id===studio.exhibitId);
  assert.ok(phone.images.length >= 3 && phone.images.every(isRuntimePublicAsset));
  assert.ok(phone.images.every(image=>existsSync(publicPath(image))));
});

test("both editions explain the jam, AI modelling, writing and Coze workflow", () => {
  const id = "game_detective_study";
  const content = JSON.parse(readFileSync(publicPath("exhibits", id, "content.json"), "utf8"));
  const phone = catalogue.find(x=>x.id===id);
  for (const language of ["zh", "en"]) {
    const desktop = content.subtitle[language] + content.overview[language];
    const mobile = language==='en' ? phone.noteEn : phone.note;
    assert.match(mobile, /AI/i);
    assert.match(mobile, /Coze/i);
    for (const text of [desktop]) {
      for (const term of [/CiGA 2026 Game Jam/, /AI/, /建模|modell?ing/, /对白|dialogue/, /Coze/]) {
        assert.match(text, term);
      }
    }
  }
});

test("atrium displays use approved images, cover four walls and fit the column bays", async () => {
  const { atriumPrints, atriumColumns } = await importSourceModule("scenes/gallery/galleryPrintLayout.ts");
  assert.equal(new Set(atriumPrints.map((p) => p.rotation)).size, 4);
  assert.equal(atriumPrints.length, 19);
  assert.ok(!mountedPrints.some(({ id }) => id === "arch_waterfront_complex"), "Remove all Waterfront Complex frames from the atrium");
  assert.ok(!atriumPrints.some(({ position: [x, , z] }) => x === -34.42 && z === 3.03), "Leave the former west wall frame empty");
  const { printSheets } = await importSourceModule("scenes/gallery/printSheets.ts");
  const { pictures, frames } = printSheets(atriumPrints, atriumColumns);
  const uv = pictures.attributes.uv;
  const rows = Math.ceil(atriumPrints.length / atriumColumns);
  assert.equal(uv.count, atriumPrints.length * 4);
  for (let i = 0; i < atriumPrints.length; i++) {
    const x = (uv.getX(4 * i) + uv.getX(4 * i + 3)) / 2;
    const y = (uv.getY(4 * i) + uv.getY(4 * i + 3)) / 2;
    assert.equal(Math.floor(x * atriumColumns) + Math.floor((1 - y) * rows) * atriumColumns, i, atriumPrints[i].file);
  }
  pictures.dispose();
  frames.dispose();
  assert.equal(atriumPrints.filter(p => p.position[1] > 29).length, 4);
  const entries = new Set();
  for (const p of atriumPrints) {
    const url = "/exhibits/" + p.id + "/" + p.file;
    const work = exhibits.find((item) => item.exhibitId === p.id);
    assert.ok(work.media.imageUrls.includes(url), url + " is missing from the project's gallery");
    assert.ok(!entries.has(url), "Use a different drawing in each frame");
    entries.add(url);
    const floor = p.position[1] > 29 ? 28.977 : 21.977;
    assert.ok(p.width < 2.52 && p.position[1] - p.height / 2 > floor + .1 && p.position[1] + p.height / 2 < floor + 2.4);
  }
  assert.ok(
    existsSync(publicPath("models/atrium-prints.webp")),
    "Pack the atrium images with bake-gallery-daylight.py",
  );
});

test("late exhibit preparation uses one object per frame and restores the live scene", async () => {
  const { queueGalleryMaterials, compileNextGalleryObject } = await importSourceModule(
    "rendering/prepareGalleryMaterials.ts",
  );
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  camera.layers.set(2);
  const target = new THREE.WebGLRenderTarget(1, 1);
  const objects = [new THREE.Mesh(), new THREE.Mesh(), new THREE.Mesh()];
  const compiled = [];
  let active = null;
  const renderer = {
    getRenderTarget: () => active,
    setRenderTarget: (next) => { active = next; },
    compileAsync(root, view, owner) {
      assert.equal(active, target);
      assert.equal(view, camera);
      assert.equal(owner, scene);
      assert.ok(root.visible && root.layers.test(camera.layers) && !root.frustumCulled);
      compiled.push(root);
      return Promise.resolve();
    },
  };
  objects[0].visible = false;
  const cancel = objects.map((root) => queueGalleryMaterials(scene, root));
  cancel[1]();
  const frame = () => compileNextGalleryObject(renderer, scene, camera, target);
  frame();
  assert.deepEqual(compiled, [objects[0]]);
  assert.equal(objects[0].visible, false, "Keep the parked arm hidden after preparation");
  assert.equal(active, null);
  assert.ok(objects[0].frustumCulled && objects[0].layers.mask === 1);
  frame();
  frame();
  assert.deepEqual(compiled, [objects[0], objects[2]]);
  target.dispose();
});

test("the archive shelf stays inside the box and remains visible from both upper landings", async () => {
  const { canSeeArchiveShelf } = await importSourceModule("scenes/gallery/archiveRoom.ts");
  for (const x of [-27.4, -12.1]) {
    assert.ok(canSeeArchiveShelf({ x, y: 33.35, z: 10 }));
    assert.ok(!canSeeArchiveShelf({ x, y: 30.6, z: 5.2 }));
  }
  assert.ok(!canSeeArchiveShelf({ x: -20, y: 34.3, z: 4.5 }));
  assert.ok(canSeeArchiveShelf({ x: -20, y: 34.3, z: 5.6 }));
});

test("the open atrium stays populated on both stair flights and across the screening balcony", async () => {
  const { canSeeAtrium } = await importSourceModule("scenes/gallery/archiveInstallation.ts");
  const { GALLERY_SPAWN } = await importSourceModule("scenes/gallery/galleryConfig.ts");
  assert.ok(!canSeeAtrium(...GALLERY_SPAWN), "Keep atrium assets out of the initial corridor");
  const arriving = y => ["prints", "models", "book"].map(item => canSeeAtrium(-.55, y, -14, item));
  assert.deepEqual(arriving(37.6), [false, false, false]);
  assert.deepEqual(arriving(34), [true, false, false]);
  assert.deepEqual(arriving(32), [true, true, false]);
  assert.deepEqual(arriving(30.6), [true, true, true]);
  assert.ok(canSeeAtrium(-0.55, 30.59, -5.28), "Prepare the displays before crossing the main doorway");
  for (const x of [-27.4, -12.12]) {
    for (const [y, z] of [[30.59, 4.06], [32.48, 7.98], [32.54, 8.02], [32.83, 8.97], [34.35, 13.09]]) {
      assert.ok(canSeeAtrium(x, y, z), "Keep the opposite wall visible through the archive stair at " + [x, y, z]);
    }
  }
  for (const x of [-31.38, -30.7, -9.8]) {
    for (const z of [7.26, 7.98, 8.02, 8.72, 15.66]) {
      assert.ok(canSeeAtrium(x, 26.6, z), "Prepare Sky Village and the wall art across the open balcony");
    }
  }
});

test("each archive photograph has an undistorted, non-overlapping tile and a matching project", async () => {
  const { archivePrints, archiveColumns, PRINT_FINISH } = await importSourceModule(
    "scenes/gallery/galleryPrintLayout.ts",
  );
  const { printSheets } = await importSourceModule("scenes/gallery/printSheets.ts");
  const { canSeeAtrium } = await importSourceModule("scenes/gallery/archiveInstallation.ts");
  const slots = new Set();
  assert.deepEqual(new Set(archivePrints.map((p) => p.rotation)), new Set([0, Math.PI]), "Leave both stair ends clear");
  assert.equal(new Set(archivePrints.map((p) => p.file)).size, archivePrints.length);
  for (const p of archivePrints) {
    assert.ok(games.includes(p.id));
    const [x, y, z] = p.position;
    assert.ok(x >= -28.31 && x <= -11.21 && z >= 4.83 && z <= 14.92);
    assert.ok(y - p.height / 2 > ARCHIVE_FLOOR_Y && y + p.height / 2 < 37.43);
    assert.ok(!canSeeAtrium(x, y, z), "Do not mount the main hall behind the archive plates");
    const project = exhibits.find((work) => work.exhibitId === p.id);
    assert.ok(project.media.imageUrls.includes("/exhibits/" + p.id + "/" + p.file));
    const ratio = (p.width - 2 * PRINT_FINISH.rim) / (p.height - 2 * PRINT_FINISH.rim);
    assert.ok(Math.abs(ratio - 16 / 9) < 0.0001);
    for (let x = 0; x < p.cells; x++)
      for (let y = 0; y < p.cells; y++) {
        const slot = p.tile + x + y * archiveColumns;
        assert.ok(!slots.has(slot) && slot < archiveColumns * 3);
        slots.add(slot);
      }
  }
  assert.ok(existsSync(publicPath("models/archive-prints.webp")));
  const { frames, pictures } = printSheets(archivePrints, archiveColumns);
  assert.equal(pictures.attributes.position.count, archivePrints.length * 4);
  assert.ok(frames.attributes.normal.count === frames.attributes.position.count);
  assert.ok(pictures.attributes.uv.array.every((x) => x >= 0 && x <= 1));
  frames.dispose();
  pictures.dispose();
});

test("the large game prints reach across the archive without extending every small frame", async () => {
  const { archivePrints, atriumPrints, printViewingDistance } = await importSourceModule(
    "scenes/gallery/galleryPrintLayout.ts",
  );
  for (const p of [...archivePrints, ...atriumPrints]) {
    const reach = printViewingDistance(p.width);
    if (p.cells === 2) {
      const [x, , z] = p.position;
      for (const px of [x - 2, x + 2]) assert.ok(Math.hypot(px - x, 14.65 - z) < reach);
    } else assert.equal(reach, 7);
  }
});

test("each artwork and model has a real light and the guards keep both flights open", async () => {
  const { archiveRails, lightPanels, lightTracks, printLights } = await importSourceModule(
    "scenes/gallery/archiveFixtureLayout.ts",
  );
  const { archivePrints } = await importSourceModule("scenes/gallery/galleryPrintLayout.ts");
  assert.equal(archiveRails.length, 2);
  for (const rail of archiveRails) {
    assert.ok(rail.x > -26.49 && rail.x < -13.03, "Do not place the guard in the middle of a stair");
    assert.equal(rail.y, ARCHIVE_FLOOR_Y);
    assert.ok(rail.z + rail.length / 2 < 12.23);
  }
  for (const { x, z } of Object.values(gamePlinths)) {
    assert.ok(
      lightPanels.some((panel) => Math.abs(panel.x - x) < 0.01 && Math.abs(panel.z - z) < panel.depth / 2),
    );
  }
  for (const p of archivePrints) {
    const [x, y, z] = p.position;
    const lamps = printLights.filter(
      ({ aim: [a, b, c] }) =>
        Math.abs(x - a) < p.width / 2 && Math.abs(y - b) < p.height / 2 + 0.05 && Math.abs(z - c) < 0.01,
    );
    assert.equal(lamps.length, p.cells, p.file + " needs a matching track light");
  }
  for (const {
    origin: [x, y, z],
  } of printLights) {
    assert.ok(
      lightTracks.some((t) => Math.abs(x - t.x) < t.length / 2 && Math.abs(z - t.z) < 0.001 && t.y > y),
    );
  }
});

test("each case top samples its own contact shadow without repeating it on the sides", async () => {
  const { caseSurface } = await importSourceModule("scenes/gallery/caseSurface.ts");
  const count = ARCHIVE_MODELS.length;
  for (const [tile, spec] of ARCHIVE_MODELS.entries()) {
    const geometry = caseSurface(spec);
    const { uv, normal } = geometry.attributes;
    let topCount = 0;
    for (let i = 0; i < uv.count; i++) {
      assert.equal(Math.floor(uv.getX(i) * count), tile);
      if (normal.getY(i) === 1) topCount++;
      else assert.ok(uv.getY(i) < 0.002);
    }
    assert.equal(topCount, 4);
    geometry.dispose();
  }
  assert.ok(existsSync(publicPath("models/case-shadows.webp")));
});

test("the mounting board has no triangles over the photo, even along a raking sightline", async () => {
  const { printSurround } = await importSourceModule("scenes/gallery/printSurround.ts");
  for (const { width, height } of mountedPrints) {
    const border = 0.13;
    const mat = new THREE.Mesh(
      new THREE.ShapeGeometry(printSurround(width, height, width - 2 * border, height - 2 * border)),
    );
    const eye = new THREE.Vector3(6, 1.4, 2.7);
    const aim = (x) =>
      new THREE.Raycaster(eye, new THREE.Vector3(x, 0, 0).sub(eye).normalize()).intersectObject(mat);
    assert.equal(
      aim(0).length,
      0,
      "Leave the centre open. A backing plane can obscure the print from a distance.",
    );
    assert.ok(aim(width / 2 - border / 2).length, "Keep the visible mat around each print");
    mat.geometry.dispose();
    mat.material.dispose();
  }
});

test("the mounting paper is grey, the edges are mid-grey and every model base shares the same profile", async () => {
  const { PRINT_FINISH } = await importSourceModule("scenes/gallery/galleryPrintLayout.ts");
  const { markPlinth, isPlinth } = await importSourceModule("scenes/gallery/plinth.ts");
  const { readSourceFile } = await import("../helpers/projectPaths.mjs");
  for (const [key, min, max] of [
    ["mat", 165, 221],
    ["edge", 95, 170],
  ]) {
    const channels = PRINT_FINISH[key]
      .slice(1)
      .match(/../g)
      .map((h) => parseInt(h, 16));
    assert.ok(
      channels.every((x) => x >= min && x <= max) && Math.max(...channels) - Math.min(...channels) < 12,
      "Keep the " + key + " grey, without black edges, white paper or coloured casts",
    );
  }
  for (const node of gallery.nodes.filter((n) => n.name?.startsWith("ARCH_SELECTOR_PLATFORM_"))) {
    assert.equal(isPlinth(node.name), true, node.name + " must share the pedestal material");
  }
  for (const name of [
    "ARCH_WALL_PLASTER_WHITE_002",
    "ARCH_WALL_PLASTER_WHITE_003",
    "ARCH_WALL_PLASTER_WHITE_024",
  ]) {
    assert.ok(isPlinth(name));
  }
  assert.match(readSourceFile("scenes/gallery/HarbourModel.tsx"), /<GamePlinth id="game_shenzhen_waters"/);
  const block = markPlinth(new THREE.BoxGeometry(1, 0.75, 1));
  for (let i = 0; i < block.attributes.position.count; i++) {
    const profile = block.attributes.plinthProfile;
    assert.ok(Math.abs(profile.getX(i) + profile.getY(i) - 0.75) < 0.0001);
  }
  block.dispose();
  for (const file of ["ArchiveModels", "GamePlinth"]) {
    assert.match(readSourceFile("scenes/gallery/" + file + ".tsx"), /galleryFinish\(PLINTH_GRAY, "plinth"/);
  }
  assert.doesNotMatch(
    readSourceFile("scenes/gallery/Arrival.tsx"),
    /ashFinish|oak|wood|workCover|mountedPrints/i,
  );
  const dust = readSourceFile("rendering/atriumScattering.ts");
  assert.match(
    dust,
    /motes.layers.mask = ENTRY_MASK/,
    "Keep motes visible in the entrance as well as the main hall",
  );
});

test("only hall destinations appear on the stairs, with a single numbering system", () => {
  assert.deepEqual(hallNumbers, { main: "01", screening: "02", archive: "03" });
  assert.deepEqual([...new Set(hallGuides.map((guide) => guide[0]))], Object.keys(hallNumbers));
  for (const [room, code] of Object.entries(hallNumbers)) {
    for (const language of ["en", "zh"]) assert.ok(galleryLocationName(room, language).startsWith(code));
  }
  const rails = hallGuides.filter((g) => g[0] === "archive" && g[6].startsWith("up-"));
  assert.equal(rails.length, 2);
  assert.ok(rails.every(([, , y, z, , width]) => y < 29.98 && z < 4.73 && width < 1.2),
    "Mount the two archive arrows below the stair rails");
});

test("the first direction is visible from the entrance stair and points straight through the main doorway", async () => {
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const bytes = readFileSync(publicPath("models/space_main.glb"));
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
  scene.updateMatrixWorld(true);
  const shell = [];
  scene.traverse(o => { if (o.isMesh && o.name.startsWith("COL_")) shell.push(o); });
  const main = hallGuides.filter(([name]) => name === "main");
  assert.equal(main.length, 1);
  const [, x, y, z, yaw, width, direction, depth] = main[0];
  assert.equal(direction, "right");
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const centre = new THREE.Vector3(x, y, z);
  const eye = new THREE.Vector3(-.51, 31.26, -12.04);
  const camera = new THREE.PerspectiveCamera(70, 4 / 3, .05, 50);
  camera.position.copy(eye);
  camera.lookAt(-.51, 31.26, 0);
  camera.updateMatrixWorld();
  for (const u of [-.5, .5]) for (const v of [-.5, .5]) {
    const corner = centre.clone().addScaledVector(right, u * width).addScaledVector(forward, v * depth);
    const [support] = new THREE.Raycaster(corner, new THREE.Vector3(0, -1, 0), 0, .01).intersectObjects(shell, false);
    assert.equal(support?.object.name, "COL_FLOOR_013", "keep the marking on the landing");
    const sight = new THREE.Raycaster(eye, corner.clone().sub(eye).normalize(), 0, eye.distanceTo(corner));
    assert.equal(sight.intersectObjects(shell, false).length, 0, "the stair opening must not clip the marking");
    const ndc = corner.project(camera);
    assert.ok(Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1 && ndc.z < 1);
  }
  const exit = new THREE.Raycaster(new THREE.Vector3(x, y + 1.65, z), right, 0, 5);
  assert.ok(right.x < -.99);
  assert.equal(exit.intersectObjects(shell, false).length, 0, "the arrow must point through the door, not at a wall");
});

test("the archive holds both game cases clear of the two flights with a path around every side", () => {
  const id = "game_detective_study";
  const model = readGlbJson(publicPath("exhibits", id, "study.glb"));
  const root = model.nodes.find((n) => n.name === "DetectiveStudy");
  const primitive = model.meshes[root.mesh].primitives[0];
  const pos = model.accessors[primitive.attributes.POSITION];
  assert.ok(model.accessors[primitive.indices].count / 3 < 50000);
  assert.equal(model.accessors[primitive.attributes.COLOR_0].count, pos.count);
  const { width, depth } = gamePlinths[id];
  assert.ok(Math.abs(pos.min[1]) < 0.001 && pos.max[1] < 0.72);
  const scale = gamePlinths[id].scale;
  assert.ok((pos.max[0] - pos.min[0]) * scale < width && (pos.max[2] - pos.min[2]) * scale < depth);
  for (const { x, y, z, width, depth } of Object.values(gamePlinths)) {
    assert.equal(y, ARCHIVE_FLOOR_Y);
    assert.ok(
      x - width / 2 > -26.49 + 1.2 && x + width / 2 < -13.03 - 1.2,
      "Keep a walk between the stairwell and each case",
    );
    assert.ok(z - depth / 2 > 4.84 + 1.5 && z + depth / 2 < 12.23 - 1.5);
    assert.ok(inArchiveView({ x, y: y + 1.6, z }));
  }
  assert.ok(!inArchiveView({ x: -19.8, y: 27.1, z: 10 }), "Pause the wave surface from the room below");
  assert.ok(existsSync(publicPath("exhibits", id, "study-shadow.webp")));
  assert.ok(existsSync(publicPath("exhibits", id, "study-floor.webp")), "Include the original study floor with the props");
});

test("Sanyuanli is represented by only the final key drawing, never a model or a detail page", async () => {
  const { readSourceFile } = await import("../helpers/projectPaths.mjs");
  const singles = mountedPrints.filter((p) => !p.id);
  assert.deepEqual(
    singles.map((p) => p.file),
    ["/models/sanyuanli-keydrawing.webp"],
  );
  assert.ok(existsSync(publicPath(singles[0].file)));
  for (const pattern of ["arch_three_circles_in", "three-circles-in"]) {
    assert.ok(!JSON.stringify(exhibits).includes(pattern));
    assert.ok(!existsSync(publicPath("particles", pattern + ".particles.bin")));
    for (const file of [
      "space/volume/collection.json",
      "app/previousWorks.ts",
      "pages/MobileExperience.tsx",
    ]) {
      assert.ok(!readSourceFile(file).includes(pattern), "Remove the retired project from " + file);
    }
  }
});

test("daylit rooms present framed artworks, with no luminous overlays or floating sculptures", async () => {
  const { readSourceFile } = await import("../helpers/projectPaths.mjs");
  for (const work of mountedPrints) {
    assert.ok(
      ((work.position[1] > 22 && work.position[1] < 25) || work.position[1] === 30.59) && work.position[0] < -4.8,
      "Keep the onboarding corridor and livehouse clear",
    );
    if (!work.id) continue;
    assert.ok(exhibits.some((e) => e.exhibitId === work.id));
    assert.ok(
      existsSync(
        work.file ? publicPath("exhibits", work.id, work.file) : publicPath("covers", work.id + ".webp"),
      ),
    );
  }
  for (const file of [
    "GalleryModel",
    "GalleryScreens",
    "GalleryPrints",
    "ArchiveModels",
    "GalleryDirections",
  ]) {
    const source = readSourceFile("scenes/gallery/" + file + ".tsx");
    assert.doesNotMatch(
      source,
      /GalleryLightwork|atriumMobile|kineticLight|archiveLighting|landingLighting|AdditiveBlending|PointsNodeMaterial|scanline/i,
      "Keep decorative light ribbons, projection bands and holograms off the exhibit floor",
    );
  }
  const intro = readSourceFile("lobby/StartLobbyBarrage.tsx");
  assert.doesNotMatch(intro, /lightOrbit|paintOrbit/);
  const bytes = readFileSync(publicPath("models/light-charts.bin"));
  const chart = JSON.parse(bytes.toString("utf8", 4, 4 + bytes.readUInt32LE(0)));
  for (const node of gallery.nodes.filter((n) => /^ARCH_(WALL|FLOOR|STAIR|CEILING)|^PLASTER_/.test(n.name))) {
    const prim = gallery.meshes[node.mesh].primitives[0];
    const [count, indexCount, offset, extra] = chart[node.name];
    assert.equal(count, gallery.accessors[prim.attributes.POSITION].count);
    assert.equal(indexCount, gallery.accessors[prim.indices].count);
    assert.ok(4 + bytes.readUInt32LE(0) + offset + 4 * count + 8 * extra <= bytes.length);
  }
});

test("the construction preview sits above its maquette and keeps the full film on the work page", async () => {
  const { PRINTING_SCREEN: screen } = await importSourceModule("scenes/gallery/galleryScreenLayout.ts");
  const work = exhibits.find((item) => item.exhibitId === screen.id);
  assert.ok(work.scene);
  assert.match(work.media.videoUrl, /final-clip-without-bgm\.mp4$/);
  assert.ok(existsSync(publicPath("exhibits", screen.id, "video", "assembly-loop.mp4")));
  const plinth = gallery.nodes.find((node) => node.name === "ARCH_WALL_PLASTER_WHITE_002");
  const box = gallery.accessors[gallery.meshes[plinth.mesh].primitives[0].attributes.POSITION];
  assert.ok(Math.abs(screen.position.x - (box.max[0] + box.min[0]) * 0.5) < 0.005);
  assert.ok(screen.position.y - screen.height * 0.5 > box.max[1] + 0.5);
  assert.notEqual(LIVE_SCREEN.id, screen.id);
});

test("the book keeps its spine fixed, shows both faces in order and bends without stretching the printed sheet", async () => {
  const { createPhotoBook, LEAF_METRES } = await importSourceModule("storybook/bookLeaf.ts");
  const book = createPhotoBook();
  const [left, right, verso, recto] = book.group.children;
  const page = (index) => ({ index, texture: new THREE.Texture() });
  const cover = page(0),
    start = page(1),
    next = page(2),
    end = page(14);
  book.settle(cover);
  assert.deepEqual(
    book.group.children.map((leaf) => leaf.visible),
    [false, true, false, false],
  );
  assert.equal(book.group.position.x, -LEAF_METRES * 0.5);
  book.settle(start);
  assert.deepEqual(
    book.group.children.map((leaf) => leaf.visible),
    [true, true, false, false],
  );
  for (const [a, b] of [
    [start, next],
    [next, start],
  ]) {
    book.turn(a, b, 0.5);
    assert.equal(left.material.map, start.texture);
    assert.equal(right.material.map, next.texture);
    assert.equal(recto.material.map, start.texture);
    assert.equal(verso.material.map, next.texture);
    const { position, uv } = recto.geometry.attributes;
    assert.deepEqual(verso.geometry.attributes.position.array, position.array);
    assert.ok(Math.max(...position.array) > LEAF_METRES * 0.7);
    assert.equal(uv.getX(0), 0.5);
    let width = 0;
    const prev = new THREE.Vector3();
    for (let i = 0; i < position.count && uv.getY(i) === 0; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(position, i);
      if (i === 0) assert.ok(Math.abs(v.x) + Math.abs(v.z) < 1e-6);
      else width += prev.distanceTo(v);
      prev.copy(v);
    }
    assert.ok(Math.abs(width - LEAF_METRES) < 1e-5);
    book.settle(b);
    assert.equal(left.material.map, b.texture);
    assert.equal(right.material.map, b.texture);
    assert.equal(recto.material.map, null);
  }
  book.settle(end);
  assert.deepEqual(
    book.group.children.map((leaf) => leaf.visible),
    [true, false, false, false],
  );
  assert.equal(book.group.position.x, LEAF_METRES * 0.5);
  book.dispose();
});

test("the lower stair sees its sloping soffit and every open ceiling is shaded from the room", async () => {
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const { applyDaylightCharts } = await importSourceModule("scenes/gallery/galleryDaylight.ts");
  const { galleryViewLayer, mountGalleryViewLayers } = await importSourceModule(
    "scenes/gallery/galleryViewLayers.ts",
  );
  const bytes = (file) => {
    const b = readFileSync(publicPath("models", file));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  };
  const { scene: root } = await new GLTFLoader().parseAsync(bytes("space_main.glb"), "");
  const charts = bytes("light-charts.bin");
  applyDaylightCharts(root, charts);
  applyDaylightCharts(root, charts);
  const camera = new THREE.PerspectiveCamera();
  root.updateMatrixWorld(true);
  const release = mountGalleryViewLayers(root, root, camera);
  camera.position.set(-6.41, 15.67, 8.23);
  camera.layers.set(galleryViewLayer(camera.position));
  for (const n of ["016", "017", "019", "020"]) {
    const mesh = root.getObjectByName("ARCH_CEILING_PLASTER_WHITE_" + n);
    assert.ok(camera.layers.test(mesh.layers), "The view up from the switchback needs ceiling " + n);
  }
  const singleSides = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.name.startsWith("ARCH_CEILING_")) return;
    const a = o.geometry.getAttribute("normal");
    let min = 1,
      max = -1;
    for (let i = 0; i < a.count; i++) {
      min = Math.min(min, a.getY(i));
      max = Math.max(max, a.getY(i));
    }
    assert.ok(min < 0, "Rebake the inward-facing ceiling normals for " + o.name);
    if (max < 0) singleSides.push(o.name);
  });
  assert.ok(singleSides.includes("ARCH_CEILING_PLASTER_WHITE_023"));
  const soffit = root.getObjectByName("ARCH_CEILING_PLASTER_WHITE_020");
  soffit.material = new THREE.MeshBasicMaterial({ side: THREE.FrontSide });
  for (const x of [-5.28, -4.85, -3.64, -1.98]) {
    for (const z of [7.45, 8.13, 9.05]) {
      const up = new THREE.Raycaster(new THREE.Vector3(x, 17.25, z), new THREE.Vector3(0, 1, 0), 0, 5);
      assert.ok(
        up.intersectObject(soffit, false).length,
        "Seal the lower stair soffit from below at " + [x, z],
      );
    }
  }
  release();
});

test("the gallery floor has a continuous colour and receives actual shadows", async () => {
  const { readSourceFile } = await import("../helpers/projectPaths.mjs");
  const finish = readSourceFile("scenes/gallery/galleryFinishes.ts");
  assert.doesNotMatch(
    finish,
    /grout|fract\(p\.xz|mountFloorReflection/,
    "Keep gallery floors free of tile lines and mirror passes",
  );
  assert.match(finish, /daylightUV/);
  assert.match(finish, /texture\(grain, p\.xz/, "Floor grain must stay fixed in world coordinates");
});

test("both atrium stair landings continue the floor lighting through the threshold", async () => {
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const { applyDaylightCharts } = await importSourceModule("scenes/gallery/galleryDaylight.ts");
  const load = name => {
    const b = readFileSync(publicPath("models", name));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  };
  const { scene } = await new GLTFLoader().parseAsync(load("space_main.glb"), "");
  applyDaylightCharts(scene, load("light-charts.bin"));
  scene.updateMatrixWorld(true);
  const surfaces = ["FLOOR_PLASTER_WHITE_001", "STAIR_PLASTER_WHITE_003"]
    .map(id => scene.getObjectByName("ARCH_" + id));
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, .5);
  for (const x of [-33.28, -32.52, -6.98, -6.24]) {
    const samples = surfaces.map((object, side) => {
      ray.ray.origin.set(x, 22.13, -16.04726 + (side ? -.002 : .002));
      const hit = ray.intersectObject(object, false)[0];
      assert.ok(hit, "Expected a walkable surface on both sides of the doorway at " + x);
      const uv = object.geometry.getAttribute("daylightUV");
      const out = new THREE.Vector2();
      for (const [i, id] of [hit.face.a, hit.face.b, hit.face.c].entries()) {
        out.addScaledVector(new THREE.Vector2().fromBufferAttribute(uv, id), hit.barycoord.getComponent(i));
      }
      return out;
    });
    assert.ok(samples[0].distanceTo(samples[1]) < .0001, "Rebake adjacent horizontal surfaces in one chart");
  }
});

test("enclosed views skip the far hall without changing picking, shadows or objects on the way back", async () => {
  const { galleryViewLayer, mountGalleryViewLayers, ALL_HALLS_MASK } = await importSourceModule(
    "scenes/gallery/galleryViewLayers.ts",
  );
  const scene = new THREE.Scene(),
    root = new THREE.Group(),
    camera = new THREE.PerspectiveCamera();
  const lamp = new THREE.DirectionalLight();
  const shadow = lamp.shadow.camera;
  shadow.layers.enable(1);
  scene.add(root, lamp);
  function add(name) {
    const node = gallery.nodes.find((n) => n.name === name);
    const a = gallery.accessors[gallery.meshes[node.mesh].primitives[0].attributes.POSITION];
    const box = new THREE.Box3(new THREE.Vector3(...a.min), new THREE.Vector3(...a.max));
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...box.getSize(new THREE.Vector3()).toArray()));
    mesh.position.copy(box.getCenter(new THREE.Vector3()));
    mesh.name = name;
    root.add(mesh);
    return mesh;
  }
  const entry = add("ARCH_FLOOR_PLASTER_WHITE_016");
  const stair = add("ARCH_STAIR_PLASTER_WHITE_063");
  const lower = add("ARCH_FLOOR_PLASTER_WHITE_008");
  const main = add("ARCH_WALL_PLASTER_WHITE_024");
  const collider = add("COL_FLOOR_016");
  collider.visible = false;
  const picker = new THREE.Raycaster();
  const cleanup = mountGalleryViewLayers(scene, root, camera);
  const go = (x, y, z) => camera.layers.set(galleryViewLayer({ x, y, z }));
  go(-0.51, 37.596, -36.87);
  assert.ok(camera.layers.test(entry.layers) && camera.layers.test(stair.layers));
  assert.ok(!camera.layers.test(main.layers) && !camera.layers.test(lower.layers));
  assert.ok(shadow.layers.test(main.layers) && picker.layers.test(lower.layers));
  assert.ok(!camera.layers.test({ mask: 2 }), "never show the shadow-only roof");
  assert.equal(lamp.layers.mask, ALL_HALLS_MASK);
  assert.equal(collider.layers.mask, 1);
  const bounds = new THREE.Box3().setFromObject(stair);
  // Walk both ways across the actual Rhino flight, including the former cut at Z=-13.
  for (const direction of [1, -1]) {
    for (let step = 0; step <= 42; step++) {
      const t = direction === 1 ? step / 42 : 1 - step / 42;
      const z = THREE.MathUtils.lerp(bounds.min.z, bounds.max.z, t);
      const eyeY = THREE.MathUtils.lerp(bounds.max.y, bounds.min.y, t) + 1.61;
      go(-0.55, eyeY, z);
      assert.ok(camera.layers.test(main.layers), "Keep the full landing visible on the entry stair at Z=" + z);
    }
  }
  go(-7.91, 14.97, 6.1);
  assert.ok(camera.layers.test(lower.layers) && camera.layers.test(lamp.layers));
  assert.ok(!camera.layers.test(main.layers) && !camera.layers.test(entry.layers));
  go(-19.7, 30.62, -15.4);
  assert.ok(camera.layers.test(main.layers), "never suppress the gallery beside the entrance");
  go(-0.51, 37.596, -36.87);
  cleanup();
  for (const obj of [camera, lamp, entry, stair, lower, main, collider]) assert.equal(obj.layers.mask, 1);
  assert.equal(shadow.layers.mask, 3);
});

test("the game's wave cut sits on the plinth and moves the boat on both axes", async () => {
  const { createHarbour, first, rows, seaFloor, seaSection } = await importSourceModule("exhibits/moyu/harbourWaves.ts");
  const { side } = await importSourceModule("exhibits/moyu/moyuOcean.ts");
  const { vesselPose } = await importSourceModule("scenes/gallery/archiveRoom.ts");
  const base = gamePlinths.game_shenzhen_waters, scale = base.scale * vesselPose.scale;
  const water = createHarbour(), { indices, rim } = seaSection();
  assert.ok(2 * water.halfWidth * scale < base.width && 2 * water.halfDepth * scale < base.depth);
  assert.ok(Math.abs(vesselPose.rise + seaFloor * scale) < 1e-6);
  assert.equal(rim.length, 2 * (rows + side - 2));
  assert.ok(indices.every(n => n >= 0 && n < side * rows + rim.length));
  const maxima = [0, 0, 0];
  for (let i = 0; i <= 180; i++) {
    water.advance(i / 30);
    for (let k = first; k < first + rows * side; k++) {
      if (water.sea.position[3*k+1] <= seaFloor) assert.fail("Water must stay above the bottom of the section");
    }
    const { trim, roll, bob } = water.hull;
    [trim, roll, bob].forEach((v, j) => { maxima[j] = Math.max(maxima[j], Math.abs(v)); });
  }
  assert.ok(maxima[0] > .02 && maxima[0] <= .059);
  assert.ok(maxima[1] > .02 && maxima[1] <= .134);
  assert.ok(maxima[2] > .04 && maxima[2] < .25);
});

test("Moyu keeps the sailing display and includes the boat and surrounding water in the catalogue", async () => {
  const boat = readGlbJson(publicPath("exhibits/game_shenzhen_waters/vessel.glb"));
  const work = exhibits.find((item) => item.exhibitId === "game_shenzhen_waters");
  assert.equal(work.type, "model3d");
  assert.equal(boat.meshes.length, 2);
  const bounds = new THREE.Box3();
  for (const mesh of boat.meshes)
    for (const p of mesh.primitives) {
      const a = boat.accessors[p.attributes.POSITION];
      bounds.expandByPoint(new THREE.Vector3(...a.min));
      bounds.expandByPoint(new THREE.Vector3(...a.max));
      assert.equal(boat.accessors[p.attributes.COLOR_0].count, a.count);
    }
  assert.ok(readVolume(work.exhibitId).count>10000);
  const project = catalogue.find(item=>item.id===work.exhibitId);
  assert.equal(project.title.zh, "摸鱼");
  assert.equal(project.title.en, "Moyu");
  assert.ok(boat.nodes.every(n => n.extras.source.includes("Moyu d413ff8")));
  assert.deepEqual(work.media.imageUrls.map(url => url.split("/").pop()), [
    "01-river.webp", "02-departure.webp", "03-catch.webp", "04-tide.webp", "05-deck.webp", "06-quay.webp",
  ]);
  const { vesselPose } = await importSourceModule("scenes/gallery/archiveRoom.ts");
  const caseSize = gamePlinths.game_shenzhen_waters;
  const extent = bounds.getSize(new THREE.Vector3()).multiplyScalar(vesselPose.scale * caseSize.scale);
  assert.ok(extent.x < caseSize.width - 0.036 && extent.z < caseSize.depth - 0.036);
});
