// Offline only. Read the exhibited meshes in architectural coordinates, before
// their plinth transforms. Keep the shared PVB1 format used by both renderers.
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Box3, EdgesGeometry, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { encodeParticleBin, mulberry32 } from "./bake-particle-visual-cache.mjs";

const root = resolve(import.meta.dirname, "../apps/web/public");
const count = 50000;

// Relative budgets [crease lines, surfaces, optional horizontal sections in metres].
// Surface area alone gives priority to roofs and undersides over the habitable spaces.
const studies = {
  // The catalogue keeps the first 67% (floor plates and skin) movable
  // around the final 33% (continuous lift core and supports).
  arch_treehabitat: {
    TreeHabitat_floor: [41, 17], TreeHabitat_glazing: [5, 4],
    TreeHabitat_core: [12, 6, [[24.47, 2], [26.22, 1], [28.03, 1], [29.2, 1]]],
    TreeHabitat_support: [7, 3],
  },
  arch_lunar_station: {
    Lunar_Shell: [55, 22, [[10.15, 19], [22.5, 32], [34.7, 23], [52.6, 14]]],
    Lunar_Glazing: [14, 3], Lunar_Core: [32, 13, [[10.15, 14], [22.5, 20]]],
    Lunar_Decks: [42, 19, [[12.9, 31], [27.1, 36]]], Lunar_Cabins: [17, 5, [[18.6, 13]]],
    Lunar_Connector: [15, 5, [[9.85, 15], [48.1, 23]]],
    Lunar_Ecology: [7, 2], Lunar_Residence: [7, 2],
    Lunar_Manufacture: [7, 2], Lunar_Science: [7, 2],
  },
  arch_3d_printing_architecture: {
    mat_treehabitat_white_matte: [35, 13, [[30.11, 13], [30.16, 10], [30.25, 10], [30.34, 8]]],
    mat_treehabitat_glass_frosted: [3, 1], Exhibit_metal: [6, 1],
  },
  arch_sovereignty_of_voices: {
    "Site cut and foundations": [3, 1], "Theaters and interior circulation": [9, 5, [[12, 16], [14.9, 7]]],
    "Walkable roof": [10, 4, [[12, 5], [18.5, 6], [25, 5]]], "Public landscape": [5, 2],
    "Supports and guardrails": [9, 2], "Open stairs and ramps": [8, 2, [[14.9, 5]]], Glazing: [1, 0],
  },
  arch_antarctic_station: {
    // The cut base is at 130 m. Sample only the snow surface for contours,
    // leaving the vertical walls to the silhouette pass.
    Antarctic_terrain: [3, 3, Array.from({ length: 14 }, (_, i) => [5 + i * 2.5, 2])],
    Antarctic_blue_roofs: [9, 4, [[37.53, 6], [41.88, 6]]],
    Antarctic_silver_buildings: [11, 7, [[32.84, 6], [38.73, 6]]],
    Antarctic_blush_facade: [9, 4, [[34.73, 6]]], Antarctic_foundations: [3, 1],
    Antarctic_supports: [7, 3], Antarctic_steel_details: [1, 1],
    Antarctic_station_details: [10, 4], Antarctic_glazed_panels: [1, 0], Antarctic_windows: [1, 0],
  },
};

// Stratify along cumulative length/area. Straight edges get evenly spaced
// samples with a little jitter, without clumps at tessellation seams.
function sample(parts, n, random, output) {
  if (!n) return;
  const total = parts.reduce((sum, part) => sum + part.weight, 0);
  if (!(total > 0)) throw new Error("Empty architectural layer");
  let index = 0, start = 0;
  const p = new Vector3(), q = new Vector3();
  for (let i = 0; i < n; i++) {
    const cursor = (i + .25 + random() * .5) * total / n;
    while (cursor >= start + parts[index].weight) start += parts[index++].weight;
    const { a, b, c, normal, weight } = parts[index];
    if (c) p.copy(a).lerp(q.copy(b).lerp(c, random()), Math.sqrt(random()));
    else p.copy(a).lerp(b, (cursor - start) / weight);
    output.push([p.x, p.y, p.z, normal.x, normal.y, normal.z, random()]);
  }
}

function sampleLayer(mesh, span, nEdges, nFaces, slices, random, output) {
  const geo = mesh.geometry;
  const edges = new EdgesGeometry(geo, 26);
  const line = edges.attributes.position, lines = [];
  for (let i = 0; i < line.count; i += 2) {
    const a = new Vector3().fromBufferAttribute(line, i);
    const b = new Vector3().fromBufferAttribute(line, i + 1);
    const length = a.distanceTo(b);
    if (!length) continue;
    const tangent = b.clone().sub(a).normalize();
    // For a crease, use a highlight normal perpendicular to its tangent.
    const normal = new Vector3(.36, .84, .4);
    normal.addScaledVector(tangent, -normal.dot(tangent)).normalize();
    const vertical = Math.abs(tangent.y);
    const axisWeight = vertical < .01 || vertical > .999 ? 1 : .18;
    const weight = length * axisWeight * Math.min(1, length * 90 / span);
    lines.push({ a, b, normal, weight });
  }
  edges.dispose();
  sample(lines, nEdges, random, output);

  const vertex = i => new Vector3().fromBufferAttribute(geo.attributes.position, geo.index?.getX(i) ?? i);
  const faces = [];
  for (let i = 0; i < (geo.index?.count ?? geo.attributes.position.count); i += 3) {
    const a = vertex(i), b = vertex(i + 1), c = vertex(i + 2);
    const normal = b.clone().sub(a).cross(c.clone().sub(a));
    const area = normal.length() * .5;
    if (!area) continue;
    normal.normalize();
    const snow = mesh.material.name === "Antarctic_terrain";
    if (snow && Math.abs(normal.y) < .01) continue;
    const weight = area * (!snow && Math.abs(normal.y) > .94 ? .09 : 1);
    faces.push({ a, b, c, normal, weight });
    // Trace the actual walls crossing a section plane, including apertures.
    // The same mesh supplies the visible creases, skins and interior profiles.
    for (const slice of slices) {
      const vertices = [a, b, c];
      let start;
      for (let i = 0; i < 3; i++) {
        const from = vertices[i], to = vertices[(i + 1) % 3];
        if ((from.y < slice.y) === (to.y < slice.y)) continue;
        const point = from.clone().lerp(to, (slice.y - from.y) / (to.y - from.y));
        if (!start) start = point;
        else if (!start.equals(point)) {
          slice.parts.push({ a: start, b: point, normal, weight: start.distanceTo(point) });
        }
      }
    }
  }
  sample(faces, nFaces, random, output);
  for (const slice of slices) sample(slice.parts, slice.count, random, output);
}

export async function bakeArchitecture(id) {
  const source = readFileSync(join(root, "exhibits", id, "space_" + id + ".glb"));
  const { scene } = await new GLTFLoader().parseAsync(source.buffer.slice(source.byteOffset, source.byteOffset + source.length), "");
  const layers = new Map();
  const box = new Box3();
  scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    const name = mesh.material.name;
    if (layers.has(name) || !Object.hasOwn(studies[id], name)) throw new Error("Review sampling for " + name);
    layers.set(name, mesh);
    mesh.geometry.computeBoundingBox();
    box.union(mesh.geometry.boundingBox);
  });
  const span = box.getSize(new Vector3()).length();
  const random = mulberry32(1234), points = [];
  const total = Object.values(studies[id]).reduce((sum, [lines, faces, cuts = []]) =>
    sum + lines + faces + cuts.reduce((n, [, weight]) => n + weight, 0), 0);
  let budget = 0;
  function allocate(weight) {
    const before = Math.round(count * budget / total);
    budget += weight;
    return Math.round(count * budget / total) - before;
  }
  for (const [name, [lines, faces, cuts = []]] of Object.entries(studies[id])) {
    if (!layers.has(name)) throw new Error("Missing architectural layer " + name);
    const slices = cuts.map(([y, weight]) => ({ y, count: allocate(weight), parts: [] }));
    sampleLayer(layers.get(name), span, allocate(lines), allocate(faces), slices, random, points);
  }
  // Keep the stratified order so the 20k catalogue subset retains every contour.
  const data = new Float32Array(count * 7), bounds = new Box3(), p = new Vector3();
  for (let i = 0; i < count; i++) {
    data.set(points[i], i * 7);
    bounds.expandByPoint(p.fromArray(points[i]));
  }
  return encodeParticleBin({ pointCount: count, bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() }, data });
}

if (import.meta.main) {
  for (const id of Object.keys(studies)) {
    const bytes = await bakeArchitecture(id);
    writeFileSync(join(root, "particles", id + ".particles.bin"), bytes);
    console.log(id, bytes.length);
  }
}
