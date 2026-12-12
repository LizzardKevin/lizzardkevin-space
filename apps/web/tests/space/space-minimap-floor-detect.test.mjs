import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { readFile } from "node:fs/promises";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { importSourceModule, publicPath } from "../helpers/projectPaths.mjs";

const {
  resolveSpaceMinimapFloorAt,
  SPACE_MINIMAP_FEET_OFFSET,
} = await importSourceModule("space/minimap/minimapFloorDetect.ts");

function piece(name, kind, min, max) {
  const low = kind === "stair" ? min[1] : max[1];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([
    min[0], low, min[2], min[0], max[1], max[2],
    max[0], max[1], max[2], max[0], low, min[2],
  ], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return {
    name,
    kind,
    geometry,
    bounds: new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max)),
  };
}

// pose.y 是胶囊中心;脚底 = y + FEET_OFFSET
const poseAtFeet = (feetY, x = 0, z = 0) => [x, feetY - SPACE_MINIMAP_FEET_OFFSET, z];

test("站在唯一楼板上时命中该板", () => {
  const pieces = [piece("floor_a", "floor", [-2, -0.5, -2], [2, 0, 2])];
  assert.equal(resolveSpaceMinimapFloorAt(pieces, poseAtFeet(0)), "floor_a");
});

test("多层重叠时取顶面不超过脚底的最高一块", () => {
  const pieces = [
    piece("floor_low", "floor", [-2, -0.5, -2], [2, 0, 2]),
    piece("floor_high", "floor", [-2, 4.5, -2], [2, 5, 2]),
  ];
  assert.equal(resolveSpaceMinimapFloorAt(pieces, poseAtFeet(5)), "floor_high");
  assert.equal(resolveSpaceMinimapFloorAt(pieces, poseAtFeet(0)), "floor_low");
  assert.equal(
    resolveSpaceMinimapFloorAt(pieces, poseAtFeet(1)),
    "floor_low",
    "夹层下方行走时,头顶夹层板(顶面高于脚底容差)不被点亮",
  );
});

test("跳跃/悬空时保持点亮脚底之下最高的板(空域归属)", () => {
  const pieces = [piece("floor_low", "floor", [-2, -0.5, -2], [2, 0, 2])];
  assert.equal(resolveSpaceMinimapFloorAt(pieces, poseAtFeet(0.3)), "floor_low", "小跳仍归属该板");
  assert.equal(resolveSpaceMinimapFloorAt(pieces, poseAtFeet(3)), "floor_low", "明显高于时也取脚下最高板");
});

test("楼梯段按竖直跨度判定且优先于楼板", () => {
  const pieces = [
    piece("floor_below", "floor", [-3, -0.5, -3], [3, 0, 3]),
    piece("stair_a", "stair", [-1, 0, -1], [1, 3, 1]),
  ];
  assert.equal(
    resolveSpaceMinimapFloorAt(pieces, poseAtFeet(1.5)),
    "stair_a",
    "坡道中段脚底介于梯段顶底之间,命中楼梯而非脚下投影的楼板",
  );
  assert.equal(resolveSpaceMinimapFloorAt(pieces, poseAtFeet(0, 0, -1)), "stair_a", "梯段底端起步仍算在楼梯上");
});

test("离开梯段竖直跨度后回落到楼板判定", () => {
  const pieces = [
    piece("floor_below", "floor", [-3, -0.5, -3], [3, 0, 3]),
    piece("stair_a", "stair", [-1, 0, -1], [1, 3, 1]),
  ];
  assert.equal(
    resolveSpaceMinimapFloorAt(pieces, poseAtFeet(10)),
    "floor_below",
    "远高于梯段时回落到脚下最高的楼板",
  );
});

test("水平面在包围盒外不命中,贴边外扩内容忍", () => {
  const pieces = [piece("floor_a", "floor", [-2, -0.5, -2], [2, 0, 2])];
  assert.equal(resolveSpaceMinimapFloorAt(pieces, poseAtFeet(0, 5, 0)), null);
  assert.equal(resolveSpaceMinimapFloorAt(pieces, poseAtFeet(0, 2.04, 0)), "floor_a");
  assert.equal(resolveSpaceMinimapFloorAt(pieces, poseAtFeet(0, 2.04, 2.04)), null, "outside the 5 cm corner radius");
});

test("无步行面或空列表返回 null", () => {
  assert.equal(resolveSpaceMinimapFloorAt([], poseAtFeet(0)), null);
});

const {
  createGalleryLocationTracker, galleryLocationName, locationForMinimapPiece, resolveGalleryLocation,
} = await importSourceModule("space/minimap/galleryWayfinding.ts");

test("world-aligned shipped GLB resolves the walking route, atrium voids and overlapping storeys", async () => {
  const bytes = await readFile(publicPath("models/space_minimap_strip.glb"));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
  const { buildSpaceHologramModel } = await importSourceModule("space/minimap/minimapModel.ts");
  const { floorPieces,wallGeometry } = buildSpaceHologramModel(gltf.scene);
  assert.ok(bytes.byteLength<500000,"Regenerate the simplified minimap before shipping");
  assert.ok(wallGeometry.index.count/3 < 6000,"The overlay must use the wall silhouette, not the full-detail render model");
  for (const piece of floorPieces) {
    assert.notEqual(locationForMinimapPiece(piece.name), "gallery", piece.name);
    assert.equal(locationForMinimapPiece(piece.name.replace(/^MAP_(STAIR|FLOOR)_/, "")), locationForMinimapPiece(piece.name));
  }
  // x, support elevation (feet), z. All samples use the shipped walkable triangles.
  const samples = [
    [-0.51, 35.98, -37.02, "entry"], [-0.55, 32.81, -17, "entryStair"],
    [-0.55, 28.98, 0, "landing3"], [-0.55, 27.48, 4, "centralStair"],
    [-0.55, 24.98, 8.5, "landing2"], [-0.55, 17.31, 8.5, "centralStair"],
    [-0.55, 20.98, 0, "landing1"], [-0.55, 13.31, 0, "lowerHall"],
    [-13, 14.31, -6, "dais"], [-19.7, 21.98, 3, "main"],
    [-19.7, 24.98, 3, "ring2"], [-19.7, 28.98, 3, "ring3"],
    [-19, 28.98, 0, "main"], // air inside both gallery rings
    [-27, 22.23, -5.66, "selector"], [-24.4, 21.98, -5.66, "main"],
    [-30, 24.98, 4.40, "ring2"], [-30, 24.98, 5.1, "screening"],
    [-20, 24.98, 16, "screening"], [-20, 27.48, 7.5, "screeningSteps"],
    [-12.1, 22.73, 9, "screeningStair"], [-12.1, 31.23, 9, "archiveStair"],
    [-19.76, 32.73, 8, "archive"], [-12.1, 32.73, 13.5, "archive"], [-27.2, 32.73, 13.8, "archive"],
    [-19.75, 24.98, 13.5, "screening"],
    [-0.55, 24.98, 16, "screenLanding"], [15, 20.98, 28, "east1"],
    [15, 24.98, 28, "east2"], [15, 28.98, 28, "east3"],
    [20.8, 22.98, -3.6, "spiral"], [20.8, 26.98, -3.6, "spiral"],
    [-26.65, 25.38, -17.46, "mainStair"], [21.89, 22.98, 20.19, "eastStair"],
    [-2.74, 15.31, 16.52, "rearStair"], [-2.74, 24.98, 16.52, "screenLanding"],
    [15, 28.98, 15, "east1"], // void inside the east gallery
    [60, 24.98, 0, "gallery"], [-20, 10, 0, "gallery"],
  ];
  for (const [x, feetY, z, expected] of samples) {
    const pose = poseAtFeet(feetY, x, z);
    const piece = resolveSpaceMinimapFloorAt(floorPieces, pose);
    const surface = locationForMinimapPiece(piece ?? "");
    assert.equal(resolveGalleryLocation(surface, pose, null), expected, JSON.stringify({ x, feetY, z, piece }));
    assert.ok(galleryLocationName(expected, "zh") && galleryLocationName(expected, "en"));
  }
});

test("doorway hysteresis, brief misses, same-name treads and fallback publish only settled changes", () => {
  const published = [];
  const sample = createGalleryLocationTracker(value => published.push(value));
  const atDoor = (z, time) => sample("ring2", poseAtFeet(24.98, -30, z), time);
  atDoor(4.4, 0);
  for (const [i, z] of [4.76, 4.70, 4.83, 4.74].entries()) atDoor(z, i * 300 + 300);
  assert.deepEqual(published, ["ring2"]);
  atDoor(5.1, 1600);
  atDoor(5.2, 1850);
  atDoor(4.64, 2200);
  atDoor(4.65, 2600);
  assert.deepEqual(published, ["ring2", "screening"]);
  atDoor(4.3, 3000);
  atDoor(4.3, 3300);
  const pose = poseAtFeet(27, -20, 8);
  sample("screeningSteps", pose, 3600);
  sample("screeningSteps", pose, 3900);
  sample("gallery", pose, 3950);
  sample("screeningSteps", pose, 4000);
  sample("gallery", pose, 5000);
  sample("gallery", pose, 5300);
  sample("gallery", null, 5500);
  assert.deepEqual(published, ["ring2", "screening", "ring2", "screeningSteps", "gallery", null]);
  assert.equal(locationForMinimapPiece("ARCH_STAIR_UNKNOWN_123"), "gallery");
  assert.equal(resolveGalleryLocation("ring2", poseAtFeet(24.98, -30, 4.8), null), "screening",
    "a resumed pose at the door uses the physical threshold until a side is established");
});
