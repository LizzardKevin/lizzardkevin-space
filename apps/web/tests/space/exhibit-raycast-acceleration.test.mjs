import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { importSourceModule, publicPath } from "../helpers/projectPaths.mjs";

const { accelerateExhibitRaycasts: install } = await importSourceModule(
  "scenes/exhibits/accelerateExhibitRaycasts.ts",
);

function nearest(raycaster, root) {
  const hit = raycaster.intersectObject(root, true)[0];
  return hit && {
    object: hit.object,
    distance: hit.distance,
    point: hit.point.toArray(),
    faceIndex: hit.faceIndex,
    uv: hit.uv?.toArray(),
  };
}

function assertSameHit(actual, expected) {
  assert.equal(Boolean(actual), Boolean(expected));
  if (!actual || !expected) return;
  assert.equal(actual.object, expected.object);
  assert.equal(actual.faceIndex, expected.faceIndex);
  assert.ok(Math.abs(actual.distance - expected.distance) < 1e-5);
  for (let i = 0; i < 3; i += 1) assert.ok(Math.abs(actual.point[i] - expected.point[i]) < 1e-5);
  if (expected.uv) {
    assert.ok(actual.uv);
    for (let i = 0; i < 2; i += 1) assert.ok(Math.abs(actual.uv[i] - expected.uv[i]) < 1e-5);
  }
}

test("the transferred exhibit tree preserves GPU buffers and exact triangle hits", async () => {
  const {buildExhibitIndex,readExhibitIndex} = await importSourceModule("scenes/exhibits/exhibitIndex.ts");
  const {acceleratedRaycast} = await import("three-mesh-bvh");
  for(const segments of [88,280]){
    const geometry = new THREE.SphereGeometry(1.75,segments,segments);
    const mesh = new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
    const caster=new THREE.Raycaster(new THREE.Vector3(.124,.37,5),new THREE.Vector3(0,0,-1));
    caster.firstHitOnly=true;
    const expected=nearest(caster,mesh);
    const index=geometry.index.array, vertices=geometry.attributes.position.array;
    const request={positions:vertices.slice(),index:index.slice()};
    const copy=structuredClone(request,{transfer:[request.positions.buffer,request.index.buffer]});
    const serialized=buildExhibitIndex(copy);
    const response=structuredClone(serialized,{transfer:[...serialized.roots,serialized.indirectBuffer.buffer]});
    geometry.boundsTree=readExhibitIndex(response,geometry);
    mesh.raycast=acceleratedRaycast;
    assertSameHit(nearest(caster,mesh),expected);
    assert.equal(geometry.index.array,index);
    assert.equal(geometry.attributes.position.array,vertices);
    assert.ok(vertices.byteLength>0 && index.byteLength>0);
  }
});

test("a distant exhibit shares the original vertices, hit testing and close-up geometry",async()=>{
  const {distantIndex}=await importSourceModule("scenes/exhibits/distantIndex.ts");
  const {registerDistantIndex, mountExhibitDetail}=await importSourceModule("scenes/exhibits/exhibitDetail.ts");
  const geometry=new THREE.SphereGeometry(1.25,160,112);
  const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial());
  const original=geometry.index.array.slice();
  mesh.updateMatrixWorld(true);
  const detail=mountExhibitDetail(mesh);
  const release=install(mesh);
  const ray=new THREE.Raycaster(new THREE.Vector3(.1,.13,16),new THREE.Vector3(0,0,-1));
  ray.firstHitOnly=true;
  const baseline=nearest(ray,mesh);
  const reduced=await distantIndex({positions:geometry.attributes.position.array,index:geometry.index.array});
  assert.ok(reduced && reduced.error<=.006 && reduced.index.length<original.length);
  registerDistantIndex(geometry,reduced);
  detail.update(new THREE.Vector3(0,0,18),620);
  const far=mesh.geometry;
  assert.notEqual(far,geometry);
  assert.equal(far.attributes.position,geometry.attributes.position);
  assert.equal(far.attributes.normal,geometry.attributes.normal);
  assertSameHit(nearest(ray,mesh),baseline);
  assert.equal(mesh.geometry,far,"Restore the render geometry after picking");
  detail.update(new THREE.Vector3(0,0,4),620);
  assert.equal(mesh.geometry,geometry,"Restore the full model before it reaches the visitor");
  detail.update(new THREE.Vector3(0,0,18),620);
  assert.equal(mesh.geometry,far);
  detail.restore();release();
  assert.equal(mesh.geometry,geometry);
  assert.deepEqual(geometry.index.array,original);
  geometry.dispose();mesh.material.dispose();
});

test("dense static exhibit raycasts avoid scanning every triangle and restore cleanly", () => {
  const geometry = new THREE.SphereGeometry(2, 128, 64);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const root = new THREE.Group();
  root.add(mesh);
  root.updateMatrixWorld(true);
  const raycaster = new THREE.Raycaster(new THREE.Vector3(0.15, 0.2, 6), new THREE.Vector3(0, 0, -1));
  const expectedAll = raycaster.intersectObject(root, true);
  assert.ok(expectedAll.length > 1, "the test ray must cross multiple triangles");
  raycaster.firstHitOnly = true;
  const expected = nearest(raycaster, root);
  const originalIndex = geometry.index.array.slice();
  const originalPositions = geometry.attributes.position.array.slice();
  const originalRaycast = mesh.raycast;
  let vertexReads = 0;
  const position = geometry.attributes.position;
  const getX = position.getX;
  position.getX = function (...args) { vertexReads += 1; return getX.apply(this, args); };

  const release = install(root);
  vertexReads = 0;
  const actual = nearest(raycaster, root);
  assertSameHit(actual, expected);
  assert.ok(vertexReads < 1000, `accelerated raycast still read ${vertexReads} vertices`);
  assert.deepEqual(geometry.index.array, originalIndex, "BVH must not reorder the rendered index buffer");
  assert.deepEqual(geometry.attributes.position.array, originalPositions, "rendered vertices must stay unchanged");
  assert.equal(geometry.boundsTree, undefined, "the helper must not leave a tree on shared geometry");
  raycaster.firstHitOnly = false;
  const actualAll = raycaster.intersectObject(root, true);
  assert.equal(actualAll.length, expectedAll.length);
  for (let i = 0; i < expectedAll.length; i += 1) {
    assert.equal(actualAll[i].faceIndex, expectedAll[i].faceIndex);
    assert.ok(Math.abs(actualAll[i].distance - expectedAll[i].distance) < 1e-5);
  }
  raycaster.firstHitOnly = true;

  release();
  assert.equal(mesh.raycast, originalRaycast);
  vertexReads = 0;
  assertSameHit(nearest(raycaster, root), expected);
  assert.ok(vertexReads > 1000, "cleanup restores the original raycast");
  geometry.dispose();
  mesh.material.dispose();
});

test("accelerated hits agree with native hits on shipped exhibit models", async () => {
  const manifest = JSON.parse(readFileSync(publicPath("exhibits/manifest.json"), "utf8"));
  const sceneExhibits = manifest.exhibits.filter((item) => item.scene?.modelUrl);
  assert.ok(sceneExhibits.length >= 5, "the gallery model exhibits must remain covered");
  // CPU raycasts use geometry, UVs and material sidedness. Bitmap decoding requires a browser.
  const loader = new GLTFLoader().register(() => ({
    name: "raycast-test-textures",
    loadTexture: async () => new THREE.Texture(),
  }));
  for (const item of sceneExhibits) {
    const file = readFileSync(publicPath(item.scene.modelUrl.replace(/^\//, "")));
    const data = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
    const gltf = await new Promise((resolve, reject) => loader.parse(data, "", resolve, reject));
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const buffers = [];
    root.traverse((object) => {
      if (object.isMesh) buffers.push({
        mesh: object,
        raycast: object.raycast,
        indices: object.geometry.index.array.slice(),
        positions: object.geometry.attributes.position.array.slice(),
      });
    });
    const box = new THREE.Box3().setFromObject(root);
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(box.getSize(new THREE.Vector3()).length(), 1);
    const casts = Array.from({ length: 28 }, (_, index) => {
      const angle = (index / 28) * Math.PI * 2;
      const origin = center.clone().add(new THREE.Vector3(Math.sin(angle) * radius, radius * 0.3, Math.cos(angle) * radius));
      const aim = center.clone().add(new THREE.Vector3((index % 3 - 1) * radius * 0.08, (index % 5 - 2) * radius * 0.03, 0));
      const raycaster = new THREE.Raycaster(origin, aim.sub(origin).normalize(), 0, radius * 3);
      raycaster.firstHitOnly = true;
      return raycaster;
    });
    const expected = casts.map((raycaster) => nearest(raycaster, root));
    assert.ok(expected.some(Boolean), `${item.exhibitId} rays must include real hits`);
    const release = install(root);
    casts.forEach((raycaster, index) => assertSameHit(nearest(raycaster, root), expected[index]));
    for (const { mesh, indices, positions } of buffers) {
      assert.deepEqual(mesh.geometry.index.array, indices, `${item.exhibitId} index order`);
      assert.deepEqual(mesh.geometry.attributes.position.array, positions, `${item.exhibitId} vertices`);
      assert.equal(mesh.geometry.boundsTree, undefined);
    }
    release();
    for (const { mesh, raycast } of buffers) assert.equal(mesh.raycast, raycast);
    root.traverse((object) => {
      if (!object.isMesh) return;
      object.geometry.dispose();
      (Array.isArray(object.material) ? object.material : [object.material]).forEach((material) => material.dispose());
    });
  }
});

test("transforms, material sides and near/far clipping preserve the nearest hit", () => {
  const geometry = new THREE.SphereGeometry(2, 128, 64);
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(1, 0.5, -2);
  const root = new THREE.Group();
  root.position.set(4, -1, 2);
  root.rotation.set(0.2, 0.5, -0.1);
  root.scale.set(-1.25, 0.7, 1.8);
  root.add(mesh);
  root.updateMatrixWorld(true);
  const center = new THREE.Box3().setFromObject(root).getCenter(new THREE.Vector3());
  const casts = Array.from({ length: 20 }, (_, i) => {
    const angle = i * Math.PI / 10;
    const origin = center.clone().add(new THREE.Vector3(Math.sin(angle) * 8, 1, Math.cos(angle) * 8));
    const raycaster = new THREE.Raycaster(origin, center.clone().sub(origin).normalize(), i % 2 ? 0 : 2, i % 5 ? 30 : 1);
    raycaster.firstHitOnly = true;
    return raycaster;
  });
  const sides = [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide];
  const expected = sides.map((side) => { material.side = side; return casts.map((ray) => nearest(ray, root)); });
  assert.ok(expected.some((hits) => hits.some(Boolean)));
  const release = install(root);
  for (let i = 0; i < sides.length; i += 1) {
    material.side = sides[i];
    casts.forEach((ray, j) => assertSameHit(nearest(ray, root), expected[i][j]));
  }
  release();
  geometry.dispose();
  material.dispose();
});

test("unsupported or changed meshes retain their original raycast", () => {
  const root = new THREE.Group();
  const custom = new THREE.Mesh(new THREE.SphereGeometry(2, 128, 64), new THREE.MeshBasicMaterial());
  const sentinel = () => {};
  custom.raycast = sentinel;
  const morphed = new THREE.Mesh(new THREE.SphereGeometry(2, 128, 64), new THREE.MeshBasicMaterial());
  morphed.geometry.morphAttributes.position = [morphed.geometry.attributes.position.clone()];
  const customVertex = new THREE.Mesh(new THREE.SphereGeometry(2, 128, 64), new THREE.MeshBasicMaterial());
  customVertex.getVertexPosition = () => new THREE.Vector3();
  const grouped = new THREE.Mesh(new THREE.SphereGeometry(2, 128, 64), new THREE.MeshBasicMaterial());
  grouped.geometry.addGroup(0, 3, 0);
  const multiMaterial = new THREE.Mesh(new THREE.SphereGeometry(2, 128, 64), [new THREE.MeshBasicMaterial()]);
  const instanced = new THREE.InstancedMesh(new THREE.SphereGeometry(2, 128, 64), new THREE.MeshBasicMaterial(), 1);
  const skinned = new THREE.SkinnedMesh(new THREE.SphereGeometry(2, 128, 64), new THREE.MeshBasicMaterial());
  root.add(custom, morphed, customVertex, grouped, multiMaterial, instanced, skinned);
  const originalMorphRaycast = morphed.raycast;
  const originalInstancedRaycast = instanced.raycast;
  const originalSkinnedRaycast = skinned.raycast;
  const release = install(root);
  assert.equal(custom.raycast, sentinel);
  assert.equal(morphed.raycast, originalMorphRaycast);
  assert.equal(customVertex.raycast, THREE.Mesh.prototype.raycast);
  assert.equal(grouped.raycast, THREE.Mesh.prototype.raycast);
  assert.equal(multiMaterial.raycast, THREE.Mesh.prototype.raycast);
  assert.equal(instanced.raycast, originalInstancedRaycast);
  assert.equal(skinned.raycast, originalSkinnedRaycast);
  release();
  for (const mesh of [custom, morphed, customVertex, grouped, multiMaterial, instanced, skinned]) {
    mesh.geometry.dispose();
    (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((material) => material.dispose());
  }
});

test("geometry changes fall back to native raycasts without disturbing another bounds tree", () => {
  const geometry = new THREE.SphereGeometry(2, 128, 64);
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  const root = new THREE.Group();
  root.add(mesh);
  root.updateMatrixWorld(true);
  const raycaster = new THREE.Raycaster(new THREE.Vector3(0.15, 0.2, 6), new THREE.Vector3(0, 0, -1));
  raycaster.firstHitOnly = true;
  const expected = nearest(raycaster, root);
  const existingTree = { owner: "another consumer" };
  geometry.boundsTree = existingTree;
  let vertexReads = 0;
  const position = geometry.attributes.position;
  const getX = position.getX;
  position.getX = function (...args) { vertexReads += 1; return getX.apply(this, args); };
  const release = install(root);
  vertexReads = 0;
  assertSameHit(nearest(raycaster, root), expected);
  assert.ok(vertexReads < 1000);
  assert.equal(geometry.boundsTree, existingTree);

  position.needsUpdate = true;
  vertexReads = 0;
  assertSameHit(nearest(raycaster, root), expected);
  assert.ok(vertexReads > 1000, "updated geometry must use the native implementation");
  assert.equal(geometry.boundsTree, existingTree);
  release();
  geometry.dispose();
  material.dispose();
});

test("shared geometries and unrelated raycast owners survive cleanup", () => {
  const geometry = new THREE.SphereGeometry(2, 128, 64);
  const material = new THREE.MeshBasicMaterial();
  const one = new THREE.Mesh(geometry, material);
  const two = new THREE.Mesh(geometry, material);
  const root = new THREE.Group();
  root.add(one, two);
  const release = install(root);
  assert.notEqual(one.raycast, THREE.Mesh.prototype.raycast);
  assert.notEqual(two.raycast, THREE.Mesh.prototype.raycast);
  const replacement = () => {};
  two.raycast = replacement;
  release();
  assert.equal(one.raycast, THREE.Mesh.prototype.raycast);
  assert.equal(two.raycast, replacement);
  assert.equal(geometry.boundsTree, undefined);
  geometry.dispose();
  material.dispose();
});

test("geometry switched to dynamic usage does not keep a static acceleration tree", () => {
  const geometry = new THREE.SphereGeometry(2, 128, 64);
  const material = new THREE.MeshBasicMaterial();
  const mesh = new THREE.Mesh(geometry, material);
  const root = new THREE.Group();
  root.add(mesh);
  root.updateMatrixWorld(true);
  const position = geometry.attributes.position;
  let vertexReads = 0;
  const getX = position.getX;
  position.getX = function (...args) { vertexReads += 1; return getX.apply(this, args); };
  const release = install(root);
  position.setUsage(THREE.DynamicDrawUsage);
  vertexReads = 0;
  const raycaster = new THREE.Raycaster(new THREE.Vector3(0.15, 0.2, 6), new THREE.Vector3(0, 0, -1));
  raycaster.firstHitOnly = true;
  assert.ok(nearest(raycaster, root));
  assert.ok(vertexReads > 1000, "dynamic geometry must use the original raycast");
  release();
  geometry.dispose();
  material.dispose();
});

test("accelerated exhibit hits retain invisible-wall occlusion and follow motion", () => {
  const target = new THREE.Mesh(new THREE.SphereGeometry(2, 128, 64), new THREE.MeshBasicMaterial());
  target.position.z = -8;
  const root = new THREE.Group();
  root.add(target);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 0.2), new THREE.MeshBasicMaterial());
  wall.name = "COL_WALL_TEST";
  wall.visible = false;
  wall.position.z = -4;
  root.updateMatrixWorld(true);
  wall.updateMatrixWorld(true);
  const raycaster = new THREE.Raycaster(new THREE.Vector3(0.2, 0.1, 0), new THREE.Vector3(0, 0, -1), 0, 30);
  raycaster.firstHitOnly = true;
  function read() {
    const hit = nearest(raycaster, root);
    const blocker = raycaster.intersectObject(wall, false)[0];
    return { hit, blocked: Boolean(hit && blocker && blocker.distance < hit.distance - 0.05) };
  }
  const expected = read();
  assert.equal(expected.blocked, true);
  const release = install(root);
  let actual = read();
  assertSameHit(actual.hit, expected.hit);
  assert.equal(actual.blocked, true);
  wall.position.z = -12;
  wall.updateMatrixWorld(true);
  actual = read();
  assertSameHit(actual.hit, expected.hit);
  assert.equal(actual.blocked, false, "a wall behind the ray target cannot block it");
  raycaster.ray.direction.set(1, 0, 0);
  assert.equal(nearest(raycaster, root), undefined, "turning away immediately clears the target");
  release();
  target.geometry.dispose(); target.material.dispose();
  wall.geometry.dispose(); wall.material.dispose();
});
