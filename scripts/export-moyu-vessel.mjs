// node scripts/export-moyu-vessel.mjs <Moyu checkout at d413ff8, with its own dependencies>
// Then run node scripts/bake-moyu-cloud.mjs. Only the offline export needs the game engine.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { BufferGeometry, Float32BufferAttribute, Matrix4, Mesh, Scene, Uint8BufferAttribute } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";

const game = resolve(process.argv[2]);
const revision = "d413ff82e0112797858af7256060253ddc504de6";
const git = (...args) => execFileSync("git", ["-C", game, ...args], { encoding: "utf8" }).trim();
if (git("rev-parse", "HEAD") !== revision || git("status", "--porcelain", "--", "assets")) {
  throw new Error("Use the unmodified Moyu source at " + revision);
}
const world = name => resolve(game, "assets/presentation/world", name + ".ts");
const { tsImport } = createRequire(resolve(game, "package.json"))("tsx/esm/api");
const load = name => tsImport(pathToFileURL(world(name)).href, import.meta.url);
const { vesselKit, radioMast } = await load("vessel");
const { antennaFoot } = await load("hull-motion");
const { body, lamps } = vesselKit();
const { socket, tube, tip, beacon } = radioMast();

function mesh(asset, transform = new Matrix4()) {
  const { position, normal, color } = asset.attributes;
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(position, 3));
  geo.setAttribute("normal", new Float32BufferAttribute(normal, 3));
  geo.setAttribute("color", new Uint8BufferAttribute(color.map(v => Math.round(v * 255)), 4, true));
  geo.setIndex(Array.from(asset.indices));
  geo.applyMatrix4(transform);
  geo.normalizeNormals();
  return geo;
}

// world.ts uses these telescoping lengths before any catches are on deck.
const foot = new Matrix4().makeTranslation(...antennaFoot);
const pivot = foot.clone().multiply(new Matrix4().makeTranslation(0, .50, 0)).multiply(new Matrix4().makeRotationZ(.048));
const receiver = pivot.clone().multiply(new Matrix4().makeTranslation(0, .39, 0));
const scene = new Scene();
function add(name, parts) {
  const item = new Mesh(mergeGeometries(parts));
  item.name = name;
  item.material.vertexColors = true;
  item.userData = { source: "Moyu " + revision + "/assets/presentation/world/vessel.ts" };
  scene.add(item);
}
add("Waterside hull", [mesh(body), mesh(socket, foot.scale({ x: 1, y: .50, z: 1 })),
  mesh(tube, pivot.scale({ x: 1, y: .39, z: 1 })), mesh(tip, receiver)]);
add("Cabin lamps", [mesh(lamps), mesh(beacon, receiver)]);
// Node has Blob but no browser FileReader.
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const glb = await new GLTFExporter().parseAsync(scene, { binary: true });
const web = new URL("../apps/web/", import.meta.url);
writeFileSync(new URL("public/exhibits/game_shenzhen_waters/vessel.glb", web), new Uint8Array(glb));

// Extract the original numerical kernels without copying the game's asset
// registry, engine bindings, telemetry, interactive ripple or cargo systems.
function part(name, from, to) {
  const text = readFileSync(world(name), "utf8").replaceAll("\r\n", "\n");
  const start = text.indexOf(from), end = text.indexOf(to, start);
  if (start < 0 || end < 0) throw new Error("Check Moyu source range " + from);
  return text.slice(start, end).trimEnd();
}
const source = [
  "// Generated from Moyu " + revision + " by scripts/export-moyu-vessel.mjs.",
  "type ShipPose = {origin:number[];yaw:number;speed:number;roll?:number;trim?:number};",
  part("deck-plan", "export const transom", "export const bowSteps").replace(", sole=.822", ""),
  part("deck-plan", "export function deckSpanAt", "export const cabinBounds"),
  part("ocean-cells", "export const oceanPitch", "  private handle?")
    .replace(/const farSteps=\[([^\]]+)\]/, (_, steps) => "const farSteps=[" + steps.split(",").slice(0,7).join(",") + "]")
    .replace("constructor(private kx:number,private kz:number,private w:number){}",
      "private kx:number;private kz:number;private w:number;\n  constructor(x:number,z:number,w:number){this.kx=x;this.kz=z;this.w=w;}")
    .replace("const side=count+1,positions=side*side;", "export const side=count+1; const positions=side*side;"),
  part("ocean-cells", "  private align", "    if(motion)applyImpulses")
    .replace(",waves:readonly Ripple[]=[]", "").replace("    this.amplitude=rough;", "")
    .replace(/    let high=.*\n|        if\(r2<49\).*\n?/g, ""),
  "    for(let k=0;k<positions;k++)this.position[k*3+1]=h[k];\n    return true;\n  }",
  part("ocean-cells", "  private cell", "  densityAt"), "}",
  part("hull-motion", "const limit=", "const ease="),
  part("hull-motion", "export class HullMotion", "  aerial(")
    .replace("  extension=0;private reach=0;", "  ").replace("    this.extension=this.reach=0;", ""),
  "}",
].join("\n").replaceAll(/ +\n/g, "\n");
writeFileSync(new URL("src/scenes/gallery/moyuOcean.ts", web), source + "\n");

// Verify the extracted region against the installed game, including wake,
// foam, face lighting, heave and both axes of inclination.
const { OceanCells } = await load("ocean-cells");
const { HullMotion } = await load("hull-motion");
const { createHarbour, first, rows } = await import(new URL("src/scenes/gallery/harbourWaves.ts", web));
const { side } = await import(new URL("src/scenes/gallery/moyuOcean.ts", web));
const native = new OceanCells(), motion = new HullMotion(), cut = createHarbour();
const ship = { origin: [0,0,0], yaw: 0, speed: 0 };
const width = Math.sqrt(native.position.length / 3);
for (let i = 0; i <= 90; i++) {
  native.update(ship, i / 30, true, .64);
  motion.step(ship, native.level.bind(native), i / 30, .64, i ? 1 / 30 : 0, true);
  cut.advance(i / 30);
  for (const field of ["roll", "trim", "bob"]) assert.ok(Math.abs(motion[field] - cut.hull[field]) < 1e-8);
  for (let row = 0; row < rows; row++) {
    const offset = ((width - rows) / 2 + row) * width + (width - side) / 2;
    const start = first + row * side;
    for (const [key, stride] of [["position", 3], ["uv", 2]]) {
      assert.deepEqual(cut.sea[key].subarray(start * stride, (start + side) * stride),
        native[key].subarray(offset * stride, (offset + side) * stride));
    }
  }
}
