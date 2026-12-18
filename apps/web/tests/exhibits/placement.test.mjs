import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { readGlbJson } from "../helpers/glb.mjs";
import { importSourceModule, projectPath } from "../helpers/projectPaths.mjs";

test("isSceneExhibitInRange keeps a single SPACE model mounted within unload distance", async () => {
  const { isSceneExhibitInRange } = await importSourceModule("scenes/exhibits/exhibitPlacement.ts");
  const load = { unloadDistance: 60 };

  assert.equal(isSceneExhibitInRange(6, load), true);
  assert.equal(isSceneExhibitInRange(60, load), true);
  assert.equal(isSceneExhibitInRange(60.01, load), false);
});

test("resolveExhibitFloorSnap drops exhibit bounding box onto floor hit", async () => {
  const { resolveExhibitFloorSnap } = await importSourceModule("scenes/exhibits/exhibitPlacement.ts");

  const root = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.BoxGeometry(10, 0.1, 10));
  floor.name = "COL_floor_test";
  root.add(floor);

  const exhibit = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1));
  body.position.y = 0;
  exhibit.add(body);
  root.updateMatrixWorld(true);
  exhibit.updateMatrixWorld(true);

  const snap = resolveExhibitFloorSnap({
    root,
    anchorPosition: new THREE.Vector3(0, 0, 0),
    exhibitObject: exhibit,
    heightOffset: 0.2,
  });

  assert.equal(snap.floorName, "COL_floor_test");
  assert.equal(Number(snap.position.y.toFixed(3)), 1.25);
});

test("resolveExhibitFloorSnap aligns the exhibit bbox bottom center to the floor hit point", async () => {
  const { resolveExhibitFloorSnap } = await importSourceModule("scenes/exhibits/exhibitPlacement.ts");

  const root = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.BoxGeometry(10, 0.1, 10));
  floor.name = "COL_floor_test";
  root.add(floor);

  const exhibit = new THREE.Group();
  const offsetBody = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 2));
  offsetBody.position.set(2, 3, -1.5);
  exhibit.add(offsetBody);
  root.updateMatrixWorld(true);
  exhibit.updateMatrixWorld(true);

  const snap = resolveExhibitFloorSnap({
    root,
    anchorPosition: new THREE.Vector3(1.5, 0, -2),
    exhibitObject: exhibit,
    heightOffset: 0.15,
  });

  exhibit.position.copy(snap.position);
  exhibit.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(exhibit);
  const bottomCenter = new THREE.Vector3(
    (box.min.x + box.max.x) / 2,
    box.min.y,
    (box.min.z + box.max.z) / 2,
  );

  assert.deepEqual(
    bottomCenter.toArray().map((value) => Number(value.toFixed(3))),
    [1.5, 0.2, -2],
  );
});

test("resolveExhibitFloorSnap uses a named platform above a lower floor when available", async () => {
  const { resolveExhibitFloorSnap } = await importSourceModule("scenes/exhibits/exhibitPlacement.ts");

  const root = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.BoxGeometry(10, 0.1, 10));
  floor.name = "COL_FLOOR_lower";
  floor.position.y = 0;
  root.add(floor);
  const platform = new THREE.Mesh(new THREE.BoxGeometry(2, 0.8, 2));
  platform.name = "COL_PLATFORM_treehabitat";
  platform.position.y = 1.35;
  root.add(platform);

  const exhibit = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1));
  exhibit.add(body);
  root.updateMatrixWorld(true);
  exhibit.updateMatrixWorld(true);

  const snap = resolveExhibitFloorSnap({
    root,
    anchorPosition: new THREE.Vector3(0, 1.8, 0),
    exhibitObject: exhibit,
    heightOffset: 0,
  });

  assert.equal(snap.floorName, "COL_PLATFORM_treehabitat");
  assert.equal(Number(snap.floorY.toFixed(3)), 1.75);
});

test("bindSceneExhibitId marks root and child meshes for raycast bubbling", async () => {
  const { bindSceneExhibitId } = await importSourceModule("scenes/exhibits/exhibitPlacement.ts");

  const root = new THREE.Group();
  const child = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  root.add(child);

  bindSceneExhibitId(root, "work_001");

  assert.equal(root.userData.exhibitId, "work_001");
  assert.equal(child.userData.exhibitId, "work_001");
});

test("one mounted exhibit can distinguish legacy shared glTF shells without editing the cache or geometry", async () => {
  const { mountExhibitMaterials } = await importSourceModule("scenes/exhibits/exhibitMaterialOverrides.ts");
  const shell = new THREE.MeshStandardMaterial({ name: "Shell", flatShading: true });
  const glass = new THREE.MeshStandardMaterial({
    name: "Glazing", transparent: true, side: THREE.DoubleSide, opacity: 0.34,
  });
  const slots = [shell, glass];
  const geometry = new THREE.BoxGeometry();
  const root = new THREE.Group();
  const ecology = new THREE.Mesh(geometry, slots);
  ecology.name = "LunarStation_ecology";
  const residence = new THREE.Mesh(geometry, shell);
  residence.name = "LunarStation_residence";
  const secondPanel = ecology.clone();
  root.add(ecology, residence, secondPanel);
  const otherMount = root.clone(true);

  for (let replay = 0; replay < 2; replay++) {
    const release = mountExhibitMaterials(root, "arch_lunar_station");
    assert.equal(ecology.geometry, geometry);
    assert.equal(ecology.material[0].flatShading, true);
    assert.equal(ecology.material[0].color.getHex(), 0xb2e8da);
    assert.equal(residence.material.color.getHex(), 0xffc8c8);
    assert.equal(ecology.material[0], secondPanel.material[0]);
    assert.notEqual(ecology.material[0], shell);
    assert.equal(shell.color.getHex(), 0xffffff);
    assert.equal(ecology.material[1].side, THREE.DoubleSide);
    assert.equal(ecology.material[1].transparent, true);
    assert.equal(ecology.material[1].depthWrite, false);

    const releaseOther = mountExhibitMaterials(otherMount, "arch_lunar_station");
    const otherShell = otherMount.children[0].material[0];
    ecology.material[0].emissive.setHex(0xf3f0e7);
    assert.equal(otherShell.emissive.getHex(), 0);
    let disposals = 0;
    for (const owned of [...ecology.material, residence.material]) {
      owned.addEventListener("dispose", () => disposals++);
    }
    release();
    assert.equal(disposals, 3);
    assert.equal(ecology.material, slots);
    assert.equal(residence.material, shell);
    releaseOther();
  }
});

test("Home Alive cutouts keep their alpha map on both faces without a second transparency pass", async () => {
  const { mountExhibitMaterials } = await importSourceModule("scenes/exhibits/exhibitMaterialOverrides.ts");
  const panel = new THREE.MeshStandardMaterial({
    name: "Green-moving parts / perforated", side: THREE.DoubleSide, transparent: true, map: new THREE.Texture(),
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), panel);
  const release = mountExhibitMaterials(mesh, "arch_the_home_alive");
  assert.equal(mesh.material.map, panel.map);
  assert.equal(mesh.material.side, THREE.DoubleSide);
  assert.equal(mesh.material.forceSinglePass, true);
  release();
  assert.equal(mesh.material, panel);
  assert.equal(panel.forceSinglePass, false);
});

test("image maps, vertex colors and calibration finishes survive material mounting", async () => {
  const { mountExhibitMaterials } = await importSourceModule("scenes/exhibits/exhibitMaterialOverrides.ts");
  const texture = new THREE.Texture();
  texture.colorSpace = THREE.SRGBColorSpace;
  const source = new THREE.MeshStandardMaterial({
    name: "mat_treehabitat_white_matte", color: 0xab8967, roughness: 0.41,
  });
  for (const [id, kind] of [
    ["arch_uabb_exhibit", "texture"], ["arch_3d_printing_architecture", "vertex"],
    ["arch_treehabitat", "attribute"], ["arch_the_home_alive", "plain"], ["future_work", "plain"],
  ]) {
    const authored = source.clone();
    const geometry = new THREE.BoxGeometry();
    if (kind === "texture") authored.map = texture;
    if (kind === "vertex") authored.vertexColors = true;
    if (kind === "attribute") geometry.setAttribute("color", geometry.attributes.normal);
    const mesh = new THREE.Mesh(geometry, authored);
    const release = mountExhibitMaterials(mesh, id);
    assert.notEqual(mesh.material, authored);
    assert.equal(mesh.material.color.getHex(), 0xab8967);
    assert.equal(mesh.material.roughness, 0.41);
    assert.equal(mesh.material.vertexColors, authored.vertexColors);
    assert.equal(mesh.material.map, authored.map);
    release();
    assert.equal(texture.colorSpace, THREE.SRGBColorSpace);
    assert.equal(mesh.material, authored);
  }
});

test("authored UABB roles survive in the source and the UABB and printing models expose a metal slot", () => {
  const source = readGlbJson(
    projectPath("apps/web/public/exhibits/arch_uabb_exhibit/arch_uabb_exhibit.source.glb"),
  );
  const sourceNodeNames = (source.nodes ?? []).map((node) => node.name ?? "");
  assert.ok(sourceNodeNames.some((name) => /^MODEL_WHITE_/i.test(name)));
  assert.ok(sourceNodeNames.some((name) => /^MODEL_GLASS_/i.test(name)));
  assert.ok(sourceNodeNames.some((name) => /^MODEL_METAL_/i.test(name)));

  for (const [id, detailSlot] of [
    ["arch_uabb_exhibit", "Exhibit_metal"],
    ["arch_3d_printing_architecture", "Exhibit_metal"],
  ]) {
    const path = projectPath("apps/web/public/exhibits", id);
    const space = readGlbJson(path + "/space_" + id + ".glb");
    const focus = readGlbJson(path + "/focus_" + id + ".glb");
    const neutralSlots = ["mat_treehabitat_glass_frosted", "mat_treehabitat_white_matte"];
    const sceneSlots = id === "arch_uabb_exhibit" ? ["UABB_Plan", "UABB_Column_Grey", "UABB_Lettering"] : [];
    const usedSlots = (glb) => glb.meshes.flatMap(mesh =>
      mesh.primitives.map(primitive => glb.materials[primitive.material].name)).sort();
    assert.equal(space.meshes.length, id === "arch_uabb_exhibit" ? 2 : 1, "Only the floor plan needs a separate UV stream");
    assert.deepEqual(usedSlots(space), [...neutralSlots, detailSlot, ...sceneSlots].sort());
    assert.deepEqual(usedSlots(focus), neutralSlots);
  }
});

test("findSceneExhibitRoot returns the whole exhibit root from a child mesh hit", async () => {
  const { bindSceneExhibitId, findSceneExhibitRoot } = await importSourceModule(
    "scenes/exhibits/exhibitPlacement.ts",
  );

  const exhibit = new THREE.Group();
  const section = new THREE.Group();
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  section.add(leaf);
  exhibit.add(section);

  bindSceneExhibitId(exhibit, "work_001");

  assert.equal(findSceneExhibitRoot(leaf, "work_001"), exhibit);
});

test("normalizeExhibitSceneConfig supplies default placement and load settings", async () => {
  const { normalizeExhibitSceneConfig } = await importSourceModule("exhibits/manifest.ts");

  const scene = normalizeExhibitSceneConfig({
    distanceCenter: [1, 2, 3],
    modelUrl: "/exhibits/work_001/space_work_001.glb",
  });

  assert.equal("anchor" in scene, false);
  assert.equal("models" in scene, false);
  assert.deepEqual(scene.distanceCenter, [1, 2, 3]);
  assert.equal(scene.modelUrl, "/exhibits/work_001/space_work_001.glb");
  assert.equal(scene.scale, 1);
  assert.deepEqual(scene.placement, { snap: "floor", heightOffset: 0, yawOffsetDeg: 0 });
  assert.deepEqual(scene.load, { unloadDistance: 60 });
});
