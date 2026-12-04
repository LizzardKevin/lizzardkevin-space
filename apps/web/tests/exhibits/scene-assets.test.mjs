import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { importSourceModule, publicPath } from "../helpers/projectPaths.mjs";
import { readGlbJson } from "../helpers/glb.mjs";

const publicDir = publicPath();
const SCENE_EXHIBIT_IDS = [
  "arch_treehabitat",
  "arch_uabb_exhibit",
  "arch_3d_printing_architecture",
];
const SPACE_TRIANGLE_BUDGET = 50_000;
const FOCUS_TRIANGLE_BUDGET = 150_000;

function readWebpDimensions(data) {
  assert.equal(data.toString("ascii", 0, 4), "RIFF");
  assert.equal(data.toString("ascii", 8, 12), "WEBP");
  for (let offset = 12; offset + 8 <= data.length;) {
    const type = data.toString("ascii", offset, offset + 4);
    const size = data.readUInt32LE(offset + 4);
    const payload = offset + 8;
    if (type === "VP8X") return [1 + data.readUIntLE(payload + 4, 3), 1 + data.readUIntLE(payload + 7, 3)];
    if (type === "VP8 ") return [data.readUInt16LE(payload + 6) & 0x3fff, data.readUInt16LE(payload + 8) & 0x3fff];
    if (type === "VP8L") {
      const b0 = data[payload + 1], b1 = data[payload + 2], b2 = data[payload + 3], b3 = data[payload + 4];
      return [1 + (((b1 & 0x3f) << 8) | b0), 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6))];
    }
    offset += 8 + size + size % 2;
  }
  throw new Error("Missing WebP image chunk");
}

test("storybook assets preserve cover and facing-page order without source documents", async () => {
  const { STORYBOOK_EXHIBIT_ID, STORYBOOK_PAGES, STORYBOOK_PAGE_COUNT, storybookPageUrl, storybookIsCover } =
    await importSourceModule("storybook/storybookAssets.ts");
  const manifest = JSON.parse(fs.readFileSync(publicPath("exhibits", "manifest.json"), "utf8"));
  const exhibit = manifest.exhibits.find(item => item.exhibitId === STORYBOOK_EXHIBIT_ID);
  assert.equal(exhibit.type, "image");
  assert.equal(exhibit.focusGlbUrl, undefined);
  assert.deepEqual(STORYBOOK_PAGES, [1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17]);
  assert.deepEqual(exhibit.media.imageUrls, STORYBOOK_PAGES.map((_, i) => storybookPageUrl(i)));
  assert.equal(STORYBOOK_PAGE_COUNT, 15);
  const directory = publicPath("exhibits", STORYBOOK_EXHIBIT_ID);
  assert.ok(fs.readdirSync(directory).every(name => !/\.(?:psd|pdf)$/i.test(name)));
  let total = 0;
  for (let i = 0; i < STORYBOOK_PAGE_COUNT; i += 1) {
    const file = path.join(directory, `page-${String(STORYBOOK_PAGES[i]).padStart(2, "0")}.webp`);
    const data = fs.readFileSync(file);
    total += data.length;
    const [width, height] = readWebpDimensions(data);
    assert.equal(width, storybookIsCover(i) ? height : height * 2);
    assert.equal(height, 1920);
  }
  assert.ok(total < 8_000_000, `storybook website images total ${total} bytes`);
});

function countGlbTriangles(filePath) {
  const json = readGlbJson(filePath);
  let triangles = 0;
  for (const mesh of json.meshes ?? []) {
    for (const primitive of mesh.primitives ?? []) {
      const mode = primitive.mode ?? 4;
      const count =
        primitive.indices !== undefined
          ? json.accessors[primitive.indices].count
          : json.accessors[primitive.attributes.POSITION].count;
      if (mode === 4) triangles += Math.floor(count / 3);
      else if (mode === 5 || mode === 6) triangles += Math.max(0, count - 2);
    }
  }
  return triangles;
}

function readExhibitContent(exhibitId) {
  return JSON.parse(
    fs.readFileSync(path.join(publicDir, `exhibits/${exhibitId}/content.json`), "utf8"),
  );
}

function localizedString(content, field, language) {
  const value = content[field];
  if (typeof value === "string") return value;
  assert.equal(typeof value, "object", `${field} must be a localized object or string`);
  assert.equal(typeof value[language], "string", `${field}.${language} must be a string`);
  return value[language];
}

function localizedStringArray(content, field, language) {
  const value = content[field];
  if (Array.isArray(value)) return value;
  assert.equal(typeof value, "object", `${field} must be a localized object or array`);
  assert.ok(Array.isArray(value[language]), `${field}.${language} must be an array`);
  return value[language];
}

function localizedMetadata(content, language) {
  const metadata = content.metadata;
  if (Array.isArray(metadata)) return metadata;
  assert.equal(typeof metadata, "object", "metadata must be a localized object or array");
  assert.ok(Array.isArray(metadata[language]), `metadata.${language} must be an array`);
  return metadata[language];
}

test("scene exhibit manifest uses authored world coordinates and one SPACE model", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(publicDir, "exhibits/manifest.json"), "utf8"),
  );
  const ids = manifest.exhibits.map((item) => item.exhibitId);

  assert.ok(!ids.includes("demo_box"));
  assert.ok(!ids.includes("demo_bass"));

  for (const exhibitId of SCENE_EXHIBIT_IDS) {
    const exhibit = manifest.exhibits.find((item) => item.exhibitId === exhibitId);
    assert.ok(exhibit?.scene, `${exhibitId} needs scene placement config`);
    assert.equal("anchor" in exhibit.scene, false, `${exhibitId} must not use exhibit anchors`);
    assert.equal("distanceAnchor" in exhibit.scene, false, `${exhibitId} must not use legacy distance anchors`);
    assert.equal("models" in exhibit.scene, false, `${exhibitId} must not declare LOD models`);
    assert.match(exhibit.scene.modelUrl, /^\/exhibits\/.+\/space_.+\.glb$/);
    assert.ok(fs.existsSync(path.join(publicDir, exhibit.scene.modelUrl)), `${exhibit.scene.modelUrl} must exist`);
  }
});

test("Tree Habitat manifest exposes all focus images in natural order", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(publicDir, "exhibits/manifest.json"), "utf8"),
  );
  const exhibit = manifest.exhibits.find((item) => item.exhibitId === "arch_treehabitat");
  const imageDir = path.join(publicDir, "exhibits/arch_treehabitat/img");
  const expected = fs
    .readdirSync(imageDir)
    .filter((name) => /\.(avif|gif|jpe?g|png|webp)$/i.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((name) => `/exhibits/arch_treehabitat/img/${name}`);

  assert.deepEqual(exhibit?.media?.imageUrls, expected);
});

test("Tree Habitat focus images stay below the 2MB loading budget", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(publicDir, "exhibits/manifest.json"), "utf8"),
  );
  const exhibit = manifest.exhibits.find((item) => item.exhibitId === "arch_treehabitat");
  const imageUrls = exhibit?.media?.imageUrls ?? [];
  assert.ok(imageUrls.length > 0, "Tree Habitat needs focus images to validate");
  assert.ok(
    imageUrls.every((url) => url.endsWith(".webp")),
    "Tree Habitat focus images should use optimized WebP assets",
  );

  for (const url of imageUrls) {
    const filePath = path.join(publicDir, url.replace(/^\//, ""));
    const size = fs.statSync(filePath).size;
    assert.ok(size < 2 * 1024 * 1024, `${url} should be under 2MB, got ${size} bytes`);
  }
});

test("UABB manifest exposes optimized board images in natural order", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(publicDir, "exhibits/manifest.json"), "utf8"),
  );
  const exhibit = manifest.exhibits.find((item) => item.exhibitId === "arch_uabb_exhibit");
  const imageDir = path.join(publicDir, "exhibits/arch_uabb_exhibit/img");
  const expected = fs
    .readdirSync(imageDir)
    .filter((name) => /\.(avif|gif|jpe?g|png|webp)$/i.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((name) => `/exhibits/arch_uabb_exhibit/img/${name}`);

  assert.deepEqual(exhibit?.media?.imageUrls, expected);
});

test("UABB focus board images stay below the 2MB loading budget", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(publicDir, "exhibits/manifest.json"), "utf8"),
  );
  const exhibit = manifest.exhibits.find((item) => item.exhibitId === "arch_uabb_exhibit");
  const imageUrls = exhibit?.media?.imageUrls ?? [];
  assert.ok(imageUrls.length > 0, "UABB needs focus board images to validate");

  for (const url of imageUrls) {
    const filePath = path.join(publicDir, url.replace(/^\//, ""));
    const size = fs.statSync(filePath).size;
    assert.ok(size < 2 * 1024 * 1024, `${url} should be under 2MB, got ${size} bytes`);
  }
});

test("world-coordinate exhibit GLBs keep authored placement without anchors or floor snapping", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(publicDir, "exhibits/manifest.json"), "utf8"),
  );
  for (const exhibitId of SCENE_EXHIBIT_IDS) {
    const exhibit = manifest.exhibits.find((item) => item.exhibitId === exhibitId);
    assert.equal("anchor" in exhibit.scene, false, `${exhibitId} anchor`);
    assert.equal(exhibit?.scene?.distanceCenter?.length, 3, `${exhibitId} needs a distance center`);
    assert.ok(
      exhibit.scene.distanceCenter.every((value) => typeof value === "number" && Number.isFinite(value)),
      `${exhibitId} distance center should be finite`,
    );
    assert.ok(
      exhibit.scene.distanceCenter.some((value) => Math.abs(value) > 0.001),
      `${exhibitId} distance center should track the authored model bounds, not the world origin`,
    );
    assert.equal(exhibit?.scene?.placement?.snap, "none", `${exhibitId} should keep authored world coordinates`);
    assert.equal(exhibit?.scene?.placement?.heightOffset, 0, `${exhibitId} height offset`);
  }
});

test("3D Printing scene model stays inside the authored walkable gallery envelope", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(publicDir, "exhibits/manifest.json"), "utf8"),
  );
  const exhibit = manifest.exhibits.find(
    (item) => item.exhibitId === "arch_3d_printing_architecture",
  );
  const [x, y, z] = exhibit.scene.distanceCenter;

  assert.ok(x > -30 && x < 30, "3D Printing should not be exported hundreds of meters from the gallery");
  assert.ok(y > 20 && y < 40, "3D Printing should sit near an authored gallery floor level");
  assert.ok(z > -55 && z < 25, "3D Printing should remain inside the active gallery footprint");
});

test("UABB uses generated SPACE model from the named source model", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(publicDir, "exhibits/manifest.json"), "utf8"),
  );
  const exhibit = manifest.exhibits.find((item) => item.exhibitId === "arch_uabb_exhibit");
  assert.equal(exhibit?.scene?.modelUrl, "/exhibits/arch_uabb_exhibit/space_arch_uabb_exhibit.glb");

  const source = readGlbJson(path.join(publicDir, "exhibits/arch_uabb_exhibit/arch_uabb_exhibit.source.glb"));
  const namedNodes = (source.nodes ?? []).filter((node) => node.name);
  assert.ok(namedNodes.length > 0, "UABB source GLB should preserve authored mesh/node names");
});

test("UABB has a closed white plinth above the actual gallery floor and below its plan", async () => {
  const id = "arch_uabb_exhibit";
  const bytes = fs.readFileSync(publicPath("exhibits", id, "space_" + id + ".glb"));
  const load = (data) => new GLTFLoader().parseAsync(
    data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), "",
  );
  const [exhibit, gallery] = await Promise.all([load(bytes), load(fs.readFileSync(publicPath("models", "space_main.glb")))]);
  const findMaterialMesh = (name) => {
    let mesh;
    exhibit.scene.traverse(object => {
      if (object.isMesh && object.material.name === name) mesh = object;
    });
    assert.ok(mesh, `Missing ${name} in the UABB scene asset`);
    return mesh;
  };
  const plinth = findMaterialMesh("UABB_Plinth_White");
  const plan = findMaterialMesh("UABB_Plan");
  assert.equal(plinth.material.color.getHex(), 0xffffff);
  assert.equal(plinth.material.transparent, false);
  assert.equal(plinth.material.depthWrite, true);

  const floor = gallery.scene.getObjectByName("ARCH_FLOOR_PLASTER_WHITE_001");
  assert.ok(floor?.isMesh);
  gallery.scene.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(plinth);
  const center = bounds.getCenter(new THREE.Vector3());
  const ray = new THREE.Raycaster(new THREE.Vector3(center.x, 25, center.z), new THREE.Vector3(0, -1, 0));
  const floorY = ray.intersectObject(floor)[0].point.y;
  assert.ok(floorY >= bounds.min.y && floorY - bounds.min.y < 0.005);
  assert.ok(bounds.max.y - floorY > 0.18 && bounds.max.y - floorY < 0.21);
  assert.ok(new THREE.Box3().setFromObject(plan).min.y > bounds.max.y + 0.0005);

  // glTF splits the normals at the sharp rim. Count edges by position so
  // missing caps or gaps still fail even though those vertices are duplicated.
  const positions = plinth.geometry.getAttribute("position");
  const indices = plinth.geometry.index.array;
  const edgeCounts = new Map();
  const vertexKey = (index) => [positions.getX(index), positions.getY(index), positions.getZ(index)].join(",");
  assert.equal(indices.length / 3, 28);
  for (let i = 0; i < indices.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const key = [vertexKey(indices[i + j]), vertexKey(indices[i + (j + 1) % 3])].sort().join("|");
      edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
    }
  }
  assert.ok([...edgeCounts.values()].every(count => count === 2));
  for (const [x, z] of [[center.x, center.z], [center.x - 2, center.z], [center.x + 2, center.z]]) {
    ray.ray.origin.set(x, 25, z);
    assert.ok(Math.abs(ray.intersectObject(plinth)[0].point.y - bounds.max.y) < 0.0001);
  }
});

test("scene and focus exhibit models stay within triangle budgets", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(publicDir, "exhibits/manifest.json"), "utf8"),
  );

  for (const exhibitId of SCENE_EXHIBIT_IDS) {
    const exhibit = manifest.exhibits.find((item) => item.exhibitId === exhibitId);
    const spacePath = path.join(publicDir, exhibit.scene.modelUrl);
    const focusPath = path.join(publicDir, exhibit.focusGlbUrl);
    assert.ok(
      countGlbTriangles(spacePath) <= SPACE_TRIANGLE_BUDGET,
      `${exhibitId} SPACE model must be <= ${SPACE_TRIANGLE_BUDGET} triangles`,
    );
    assert.ok(
      countGlbTriangles(focusPath) <= FOCUS_TRIANGLE_BUDGET,
      `${exhibitId} Focus model must be <= ${FOCUS_TRIANGLE_BUDGET} triangles`,
    );
  }
});

test("Rhino scene exports retain independently shaded structure, glass and programme slots", () => {
  const expected = {
    arch_treehabitat: ["TreeHabitat_floor", "TreeHabitat_core", "TreeHabitat_support", "TreeHabitat_glazing"],
    arch_lunar_station: ["Lunar_Shell", "Lunar_Glazing", "Lunar_Decks", "Lunar_Cabins", "Lunar_Core",
      "Lunar_Connector", "Lunar_Ecology", "Lunar_Residence", "Lunar_Manufacture", "Lunar_Science"],
  };
  for (const [id, slots] of Object.entries(expected)) {
    const asset = publicPath("exhibits", id, `space_${id}.glb`);
    const glb = readGlbJson(asset);
    const tree = id === "arch_treehabitat";
    const reportPath = tree ? publicPath("exhibits", id, id + ".report.json") :
      path.resolve(publicDir, "../../../docs/assets/lunar-station/space-mesh-report.json");
    const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
    const generated = tree ? report.outputs.find(output => output.variant === "space") : report;
    assert.equal(generated.sha256, createHash("sha256").update(fs.readFileSync(asset)).digest("hex"));
    assert.equal(tree ? generated.fileSizeBytes : generated.bytes, fs.statSync(asset).size);
    assert.equal(tree ? generated.after.triangleCount : generated.triangleCount, countGlbTriangles(asset));
    const primitives = glb.meshes.flatMap(mesh => mesh.primitives);
    const used = primitives.map(primitive => glb.materials[primitive.material]);
    assert.deepEqual(new Set(used.map(material => material.name)), new Set(slots), id);
    if (tree) {
      const bounds = new THREE.Box3();
      for (const primitive of primitives) {
        const position = glb.accessors[primitive.attributes.POSITION];
        bounds.expandByPoint(new THREE.Vector3(...position.min));
        bounds.expandByPoint(new THREE.Vector3(...position.max));
      }
      const authoredCenter = new THREE.Vector3(-12.590655, 26.41809, -5.630336);
      assert.ok(bounds.getCenter(new THREE.Vector3()).distanceTo(authoredCenter) < 0.02);
      assert.ok(Math.abs(bounds.min.y - 22.227) < 0.01, "root supports stay on the authored plinth");
    }
    const transparent = used.filter(material => material.alphaMode === "BLEND");
    assert.ok(transparent.length > 0);
    assert.ok(transparent.every(material => material.name.toLowerCase().includes("glazing")));
    assert.ok(transparent.every(material => {
      const alpha = material.pbrMetallicRoughness.baseColorFactor[3];
      return alpha > 0 && alpha < 1;
    }));
    assert.ok(primitives.every(primitive =>
      primitive.indices !== undefined && glb.accessors[primitive.indices].count > 0));
  }
});

test("mounted exhibition finishes follow the original Home Alive solids and pale grey glazing", async () => {
  const { mountExhibitMaterials } = await importSourceModule("scenes/exhibits/exhibitMaterialOverrides.ts");
  const reference = readGlbJson(publicPath("exhibits", "arch_the_home_alive", "space_arch_the_home_alive.glb"));
  const authorColors = new Set(reference.materials.filter(material => material.alphaMode !== "BLEND").map(material => {
    const [r, g, b] = material.pbrMetallicRoughness.baseColorFactor ?? [1, 1, 1];
    return new THREE.Color(r, g, b).getHex();
  }));
  for (const id of ["arch_treehabitat", "arch_lunar_station", "arch_uabb_exhibit",
    "arch_mongolia_new_city", "arch_3d_printing_architecture"]) {
    const bytes = fs.readFileSync(publicPath("exhibits", id, `space_${id}.glb`));
    const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
    const release = mountExhibitMaterials(gltf.scene, id);
    gltf.scene.traverse(mesh => {
      if (!mesh.isMesh) return;
      for (const material of [].concat(mesh.material)) {
        if (/glass|glaz/i.test(material.name)) {
          assert.equal(material.color.getHex(), 0xdcddde, material.name);
          assert.ok(material.transparent && material.opacity > 0 && material.opacity <= 0.33);
          assert.equal(material.depthWrite, false);
        } else if (material.name !== "UABB_Plan") {
          assert.ok(authorColors.has(material.color.getHex()), `${id} / ${material.name} differs from the Home Alive swatches`);
        }
      }
    });
    release();
  }
});

test("Lunar Station fits its plinth, preserves glazing, and meets the SPACE triangle budget", async () => {
  const modelPath = path.join(publicDir, "exhibits/arch_lunar_station/space_arch_lunar_station.glb");
  const manifest = JSON.parse(fs.readFileSync(path.join(publicDir, "exhibits/manifest.json"), "utf8"));
  const exhibit = manifest.exhibits.find((item) => item.exhibitId === "arch_lunar_station");
  assert.equal(exhibit?.scene?.modelUrl, "/exhibits/arch_lunar_station/space_arch_lunar_station.glb");
  assert.equal(exhibit.scene.placement.snap, "none");
  assert.ok(countGlbTriangles(modelPath) <= SPACE_TRIANGLE_BUDGET);

  const loadScene = async (file) => {
    const bytes = fs.readFileSync(file);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    return (await new Promise((resolve, reject) => new GLTFLoader().parse(buffer, "", resolve, reject))).scene;
  };
  const [station, gallery] = await Promise.all([
    loadScene(modelPath),
    loadScene(path.join(publicDir, "models/space_main.glb")),
  ]);
  const { applyLunarSelectorFrame } = await importSourceModule("scenes/gallery/exhibitSelectorTransform.ts");
  applyLunarSelectorFrame(station, { angle: 0, extensions: [2, 0, 0, 0] });
  const plinth = gallery.getObjectByName("ARCH_SELECTOR_PLATFORM_A_001");
  assert.ok(plinth, "the intended gallery plinth should exist");
  const bounds = new THREE.Box3().setFromObject(station, true);
  const base = new THREE.Box3().setFromObject(plinth, true);
  for (const axis of ["x", "z"]) {
    assert.ok(bounds.min[axis] >= base.min[axis] && bounds.max[axis] <= base.max[axis], `${axis} must remain on the plinth`);
    assert.ok((bounds.max[axis] - bounds.min[axis]) / (base.max[axis] - base.min[axis]) > 0.997, `${axis} should fill the plinth`);
  }
  assert.ok(Math.abs(bounds.min.y - base.max.y) < 0.001, "station base should sit on the plinth");
  const glass = station.getObjectByName("LunarStation_glass");
  assert.ok(glass?.material?.transparent && glass.material.opacity > 0 && glass.material.opacity < 1, "glazing should remain transparent");
});

test("selector geometry preserves the opening and separate named moving parts", async () => {
  const bytes = fs.readFileSync(publicPath("models/space_main.glb"));
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gallery = (await new Promise((resolve, reject) => new GLTFLoader().parse(buffer, "", resolve, reject))).scene;
  for (const slot of ["A", "B", "C", "D"]) {
    assert.ok(gallery.getObjectByName(`ARCH_SELECTOR_PLATFORM_${slot}_001`), `platform ${slot} is separate`);
    assert.ok(gallery.getObjectByName(`COL_SELECTOR_MOVING_${slot}_001`), `platform ${slot} has an authored collider`);
  }
  assert.ok(gallery.getObjectByName("ARCH_SELECTOR_ROTOR_001"));
  assert.ok(gallery.getObjectByName("COL_SELECTOR_MOVING_ROTOR_001"));
  const floor = gallery.getObjectByName("COL_FLOOR_001");
  assert.ok(floor?.isMesh);
  floor.material.side = THREE.DoubleSide;
  gallery.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(-26.971394, 25, -5.65893), new THREE.Vector3(0, -1, 0));
  assert.equal(ray.intersectObject(floor).length, 0, "new floor collider leaves the authored opening clear");
  ray.ray.origin.x = -29;
  assert.ok(ray.intersectObject(floor).length > 0, "the surrounding floor remains walkable");
});

test("Mongolia New City rests on the plinth in its rotated orientation", async () => {
  const id = "arch_mongolia_new_city";
  const manifest = JSON.parse(fs.readFileSync(publicPath("exhibits/manifest.json"), "utf8"));
  const exhibit = manifest.exhibits.find(item => item.exhibitId === id);
  assert.equal(exhibit?.type, "model3d");
  assert.equal(exhibit.scene.placement.snap, "none");
  assert.equal(exhibit.focusGlbUrl, undefined, "the existing baked particle cache avoids a duplicate focus GLB");
  const modelPath = publicPath("exhibits", id, "space_arch_mongolia_new_city.glb");
  const triangles = countGlbTriangles(modelPath);
  assert.ok(triangles >= 100_000 && triangles <= 150_000, `preserve city detail within its 150k budget: ${triangles}`);
  const load = async (file) => {
    const bytes = fs.readFileSync(file);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    return (await new Promise((resolve, reject) => new GLTFLoader().parse(buffer, "", resolve, reject))).scene;
  };
  const [city, gallery] = await Promise.all([load(modelPath), load(publicPath("models/space_main.glb"))]);
  const plinth = gallery.getObjectByName("ARCH_WALL_PLASTER_WHITE_003");
  assert.ok(plinth);
  const base = new THREE.Box3().setFromObject(plinth, true);
  const bounds = new THREE.Box3().setFromObject(city, true);
  for (const axis of ["x", "z"]) {
    assert.ok(bounds.min[axis] >= base.min[axis] && bounds.max[axis] <= base.max[axis], `${axis} remains on the plinth`);
  }
  assert.ok((bounds.max.x - bounds.min.x) / (base.max.x - base.min.x) > .95, "the rotated city fills the plinth width");
  assert.ok((bounds.max.z - bounds.min.z) / (base.max.z - base.min.z) > .60, "the city retains its depth");
  assert.ok(Math.abs(bounds.min.y - base.max.y) < .001, "city base rests on the plinth");
  assert.equal(city.userData.exhibitHoverIntensity, .08);
  const materials = new Set();
  const tall = [];
  const v = new THREE.Vector3();
  city.updateMatrixWorld(true);
  city.traverse(object => {
    if (!object.isMesh) return;
    materials.add(object.material.name);
    const positions = object.geometry.attributes.position;
    for (let i = 0; i < positions.count; i += 1) {
      v.fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld);
      if (v.y > base.max.y + 1.02) tall.push([v.x, v.z]);
    }
  });
  assert.deepEqual([...materials].sort(), ["City_dark_details", "City_glazing", "City_ground", "City_shell"]);
  assert.ok(tall.length > 100, "both tall towers need geometry");
  const center = base.getCenter(new THREE.Vector3());
  assert.ok(Math.max(...tall.map(p => p[0])) < center.x - .3, "towers keep the rotated position along the plinth");
  assert.ok(Math.max(...tall.map(p => p[1])) < center.z - .5, "towers move to the expected side after rotation");
  assert.ok(Math.max(...tall.map(p => p[0])) - Math.min(...tall.map(p => p[0])) > .5, "both towers remain separated");
  const particle = fs.readFileSync(publicPath("particles", `${id}.particles.bin`));
  assert.equal(particle.toString("ascii", 0, 4), "PVB1");
  assert.equal(particle.readUInt32LE(8), 50_000);
  assert.equal(particle.length, 36 + 50_000 * 7 * 4);
});

test("active exhibit content samples have portfolio metadata and no pipeline copy", () => {
  for (const exhibitId of [
    "arch_treehabitat",
    "arch_uabb_exhibit",
    "arch_3d_printing_architecture",
  ]) {
    const content = readExhibitContent(exhibitId);

    for (const field of ["title", "subtitle", "overview", "storyHtml"]) {
      for (const language of ["en", "zh"]) {
        assert.match(localizedString(content, field, language).trim(), /\S/, `${exhibitId} ${field}.${language}`);
      }
    }
    for (const language of ["en", "zh"]) {
      const tags = localizedStringArray(content, "tags", language);
      assert.deepEqual(tags, Array.from(new Set(tags.map((tag) => tag.trim()))), `${exhibitId} tags.${language} must be unique and trimmed`);
      const metadata = localizedMetadata(content, language);
      for (const item of metadata) {
        assert.equal(typeof item.label, "string");
        assert.equal(typeof item.value, "string");
        assert.match(item.label.trim(), /\S/);
        assert.match(item.value.trim(), /\S/);
      }
    }
    const englishMetadata = localizedMetadata(content, "en");
    assert.deepEqual(
      englishMetadata.map((item) => item.label).filter(label => label !== "Credits"),
      ["Year", "Type", "Medium", "Role", "Status"],
    );

    const exhibitCopy = [
      localizedString(content, "subtitle", "en"),
      localizedString(content, "overview", "en"),
      localizedString(content, "storyHtml", "en"),
      localizedString(content, "subtitle", "zh"),
      localizedString(content, "overview", "zh"),
      localizedString(content, "storyHtml", "zh"),
    ].join(" ");
    assert.doesNotMatch(
      exhibitCopy,
      /\b(?:LOD|pipeline|space_main\.glb|anchor|clicked|highlighted|focus flow)\b/i,
    );
  }
});

test("active exhibit content matches the current exhibit-facing metadata", () => {
  const expected = {
    arch_treehabitat: {
      tags: ["student work", "mixed use", "highrise building", "architecture"],
      metadata: {
        Year: "2021",
        Type: "student work/mixed use highrise",
      },
    },
    arch_uabb_exhibit: {
      tags: ["urban research", "field observation", "exhibition proposal"],
    },
    arch_3d_printing_architecture: {
      tags: ["student work", "3d printing", "architecture animation"],
      metadata: {
        Year: "2021",
      },
      storyTerms: [
        "crane",
        "3D-printed cement",
        "predesigned",
        "0.9-meter",
        "prefab",
        "rapidly iterated",
      ],
    },
  };

  for (const [exhibitId, expectedContent] of Object.entries(expected)) {
    const content = readExhibitContent(exhibitId);

    assert.deepEqual(localizedStringArray(content, "tags", "en"), expectedContent.tags, `${exhibitId} tags must match the requested set`);

    if (expectedContent.metadata) {
      const metadata = Object.fromEntries(localizedMetadata(content, "en").map((item) => [item.label, item.value]));
      for (const [label, value] of Object.entries(expectedContent.metadata)) {
        assert.equal(metadata[label], value, `${exhibitId} ${label} metadata must match`);
      }
    }

    for (const term of expectedContent.storyTerms ?? []) {
      assert.ok(localizedString(content, "storyHtml", "en").includes(term), `${exhibitId} story must mention ${term}`);
    }
  }
});

test("space_main GLB has no exhibit anchors or embedded exhibit meshes", () => {
  const json = readGlbJson(path.join(publicDir, "models/space_main.glb"));
  const names = new Set((json.nodes ?? []).map((node) => node.name).filter(Boolean));

  assert.ok(![...names].some((name) => name.startsWith("ANCHOR_")));
  assert.ok(![...names].some((name) => name.startsWith("exhibit_")));
});

test("space_main GLB does not ship vertex AO color attributes", () => {
  const json = readGlbJson(path.join(publicDir, "models/space_main.glb"));
  const colorPrimitives = [];
  for (const mesh of json.meshes ?? []) {
    for (const primitive of mesh.primitives ?? []) {
      if (primitive.attributes?.COLOR_0 !== undefined) {
        colorPrimitives.push(mesh.name ?? "unnamed mesh");
      }
    }
  }

  assert.deepEqual(colorPrimitives, []);
});
