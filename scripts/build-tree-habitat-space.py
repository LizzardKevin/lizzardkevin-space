"""Rebuild the Tree Habitat SPACE exhibit from the author's TOWER.3dm.

    python scripts/build-tree-habitat-space.py --source .../TOWER.3dm \
        --reference ".../TOWER mesh - space.3dm"

Requires rhino3dm 8.17, numpy, scipy and the workspace Node packages (three and meshoptimizer). The small reference
3DM identifies the exhibited version among studies in the same author file.
Its object identities, layers and bounding boxes establish correspondence.
The original author geometry supplies the 491 building parts. Seven further
guards extrude top contours from three original slabs to the study height.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import struct
import subprocess
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import rhino3dm as rhino
import scipy
from scipy.optimize import linear_sum_assignment
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

EXHIBIT = Path(__file__).resolve().parents[1] / "apps/web/public/exhibits/arch_treehabitat"
ORIGINAL_HASH = "117d224bea3ed8237ee818d7beb0a0e4d0d0cd94e539882486e295cc0d43d5c4"
STUDY_HASH = "f1794fdb8b57f93ca22fccabd4eb9c9de953f137fff8f1676ff8d6b6adf97786"
# Indices are stable only in the fingerprinted source. The reference check
# below independently verifies these selections against all 497 study parts.
PARTS = {
    "floor": [
        (11538, 11657),
        (11660, 11662),
        (11683, 11712),
        (11769, 11779),
        (11838, 11848),
        (11850, 11851),
        (11864, 11865),
        (13464, 13465),
    ],
    "core": [(11663, 11668), (11760, 11765)],
    "support": [
        (11658, 11659),
        (11669, 11682),
        (11716, 11759),
        (11766, 11768),
        (11780, 11837),
        (11871, 11876),
    ],
    "glazing": [(11534, 11537), (11713, 11715), (11849, 11849), (11852, 11863), (11866, 11870)],
    "canopy": [(12999, 13144)],
}
# Canopy meshes share the core finish, keeping four draw calls.
PALETTE = json.loads((Path(__file__).resolve().parents[1] /
    "apps/web/src/scenes/exhibits/homeAliveFinishes.json").read_text(encoding="utf-8"))
SLOTS = {slot: PALETTE["finishes"][PALETTE["bakedSlots"]["TreeHabitat_" + slot]]
         for slot in ("floor", "core", "support", "glazing")}
BUDGET = {"floor": 38500, "core": 12000, "support": 46000, "glazing": 12514, "canopy": 10500}
SCALE = 0.3048 * 0.015
STUDY_ORIGIN = np.array([1.296874, -7.306533, 0])


@dataclass
class Part:
    index: int
    family: str
    material: str
    guid: str
    kind: str
    verts: np.ndarray
    faces: np.ndarray
    raw_triangles: int


def fingerprint(path):
    with path.open("rb") as src:
        return hashlib.file_digest(src, "sha256").hexdigest()


def checked_model(path, sha, units):
    if fingerprint(path) != sha:
        raise ValueError(f"Unexpected source fingerprint for {path}")
    model = rhino.File3dm.Read(str(path))
    if model is None or model.Settings.ModelUnitSystem != units:
        raise ValueError(f"Unexpected model units in {path}")
    return model


def weld(vertices, faces):
    # One thousandth of a source foot joins the independent Rhino face seams.
    grid = np.round(vertices * 1000).astype(np.int64)
    _, first, inverse = np.unique(grid, axis=0, return_index=True, return_inverse=True)
    vertices, faces = vertices[first], inverse[faces].reshape(-1, 3)
    cross = np.cross(
        vertices[faces[:, 1]] - vertices[faces[:, 0]], vertices[faces[:, 2]] - vertices[faces[:, 0]]
    )
    faces = faces[np.einsum("ij,ij->i", cross, cross) > 1e-16]
    indices, remap = np.unique(faces, return_inverse=True)
    return vertices[indices], remap.reshape(-1, 3).astype(np.int32)


def extract_part(document, index, family):
    obj = document.Objects[index]
    geom, attr = obj.Geometry, obj.Attributes
    if attr.LayerIndex != 0 or attr.IsInstanceDefinitionObject:
        raise ValueError(f"Unexpected drawing or definition at {index}")
    if isinstance(geom, rhino.Brep):
        meshes = [face.GetMesh(rhino.MeshType.Render) for face in geom.Faces]
    elif isinstance(geom, rhino.Extrusion):
        meshes = [geom.GetMesh(rhino.MeshType.Render)]
    elif isinstance(geom, rhino.SubD):
        surface = geom.Duplicate()
        if not surface.Subdivide(3):
            raise ValueError(f"Could not subdivide original root support {index}")
        meshes = [rhino.Mesh.CreateFromSubDControlNet(surface, False)]
    elif isinstance(geom, rhino.Mesh):
        meshes = [geom]
    else:
        raise TypeError(f"Unsupported architecture geometry at {index}")
    vertices, faces, offset = [], [], 0
    for mesh in meshes:
        if mesh is None:
            raise ValueError(f"Missing Rhino render mesh at {index}")
        if not len(mesh.Faces):
            continue
        pts = np.array([(v.X, v.Y, v.Z) for v in mesh.Vertices], dtype=np.float64)
        quads = np.asarray(mesh.Faces, dtype=np.int32).reshape(-1, 4)
        tris = np.vstack((quads[:, :3], quads[quads[:, 2] != quads[:, 3]][:, [0, 2, 3]]))
        vertices.append(pts)
        faces.append(tris + offset)
        offset += len(pts)
    raw = np.concatenate(faces)
    pts, tris = weld(np.concatenate(vertices), raw)
    name = (
        document.Materials.FindIndex(attr.MaterialIndex).Name
        if attr.MaterialIndex >= 0
        else "(unassigned)"
    )
    return Part(index, family, name, str(attr.Id), type(geom).__name__, pts, tris, len(raw))


def bounds(v):
    return np.r_[v.min(0), v.max(0)]


def make_guardrails(part):
    # On the three sky terraces, the author study shows a four-foot guard
    # around each outer edge and opening. Rebuild it directly on the slab's
    # top contour. Matching all seven study AABBs is checked separately.
    top = np.abs(part.verts[:, 2] - part.verts[:, 2].max()) < 0.01
    cap = part.faces[np.all(top[part.faces], axis=1)]
    edges = np.sort(np.concatenate([cap[:, [0, 1]], cap[:, [1, 2]], cap[:, [2, 0]]]), axis=1)
    edges, occurrences = np.unique(edges, axis=0, return_counts=True)
    edges = edges[occurrences == 1]
    graph = coo_matrix((np.ones(len(edges)), edges.T), shape=(len(top), len(top)))
    _, components = connected_components(graph, directed=False)
    for component in np.unique(components[edges[:, 0]]):
        loop = edges[components[edges[:, 0]] == component]
        indices, remap = np.unique(loop, return_inverse=True)
        bottom = part.verts[indices]
        a, b = remap.reshape(-1, 2).T
        n = len(bottom)
        vertices = np.vstack((bottom, bottom + [0, 0, 4]))
        # Follow the contour cyclically so neighboring sheets have consistent winding.
        adjacency = defaultdict(list)
        for x, y in zip(a, b):
            adjacency[x].append(y)
            adjacency[y].append(x)
        if any(len(neighbors) != 2 for neighbors in adjacency.values()):
            raise ValueError(f"Open top contour in slab {part.index}")
        ring = [0, adjacency[0][0]]
        while len(ring) < n:
            previous, here = ring[-2:]
            ring.append(next(x for x in adjacency[here] if x != previous))
        a = np.asarray(ring)
        b = np.roll(a, -1)
        faces = np.vstack((np.column_stack([a, b, b + n]), np.column_stack([a, b + n, a + n])))
        yield Part(
            part.index,
            "glazing",
            "four-foot terrace guard",
            part.guid,
            "slab contour",
            vertices,
            faces,
            len(faces),
        )


def register(parts, reference, glb):
    chunk_size = struct.unpack_from("<I", glb, 12)[0]
    doc = json.loads(glb[20 : 20 + chunk_size])
    accessors = {
        n["name"]: doc["accessors"][doc["meshes"][n["mesh"]]["primitives"][0]["attributes"]["POSITION"]]
        for n in doc["nodes"]
    }
    boxes, names, ids, shifts = [], [], [], []
    for obj in reference.Objects:
        name = obj.Attributes.Name
        box = obj.Geometry.GetBoundingBox()
        bb = np.array([box.Min.X, box.Min.Y, box.Min.Z, box.Max.X, box.Max.Y, box.Max.Z])
        axis_box = bb[[0, 2, 4, 3, 5, 1]] * [1, 1, -1, 1, 1, -1]
        shifts.extend((np.r_[accessors[name]["min"], accessors[name]["max"]] - axis_box).reshape(2, 3))
        names.append(name)
        ids.append(str(obj.Attributes.Id))
        boxes.append(bb)
    offset = np.median(shifts, axis=0)
    if np.max(np.abs(shifts - offset)) > 5e-6 or len(names) != 497:
        raise ValueError("Study GLB and layered staging 3DM disagree")
    source_boxes = [bounds(p.verts) for p in parts if p.index != 11838]
    # Two consecutive high-level stair flights were joined into one study object.
    stairs = np.concatenate([p.verts for p in parts if p.index in (11838, 11839)])
    search_parts = [p for p in parts if p.index != 11838]
    source_boxes[next(i for i, p in enumerate(search_parts) if p.index == 11839)] = bounds(stairs)
    projected = np.asarray(source_boxes) * SCALE + np.tile(STUDY_ORIGIN, 2)
    distance = np.max(np.abs(projected[:, None] - boxes), axis=2)
    same_guid = {p.guid: i for i, p in enumerate(search_parts) if p.kind == "Mesh"}
    for j, guid in enumerate(ids):
        if guid in same_guid:
            distance[same_guid[guid], j] = -1
    rows, columns = linear_sum_assignment(distance)
    if len(rows) != 497:
        raise ValueError("Incomplete registration against the 497-part exhibit study")
    deviations, canopy_deviations, rail_deviations = [], [], []
    for i, j in zip(rows, columns):
        part = search_parts[i]
        if (part.family == "glazing") != names[j].startswith("MODEL_GLASS_"):
            raise ValueError(f"Glazing identity mismatch at {names[j]}")
        error = float(np.max(np.abs(projected[i] - boxes[j])))
        (canopy_deviations if part.kind == "Mesh" else deviations).append(error)
        if part.kind == "slab contour":
            rail_deviations.append(error)
    if max(deviations) > 0.015 or max(rail_deviations) > 0.003:
        raise ValueError(f"Original architecture and exhibit registration disagree: {max(deviations)}")
    return offset, {
        "studyObjectsMatched": len(rows),
        "unchangedCanopyGuidsMatched": sum(i in same_guid for i in ids),
        "feetToStudyMeters": SCALE,
        "studyXYZOffset": STUDY_ORIGIN.tolist(),
        "glTFAxisOrder": ["X", "Z", "-Y"],
        "glTFPlacementOffset": offset.tolist(),
        "allStudyGlbAabbMaxDeltaM": float(np.max(np.abs(shifts - offset))),
        "originalToStudyArchitecturalAabbMaxDeltaM": max(deviations),
        "terraceGuardAabbMaxDeltaM": max(rail_deviations),
        "canopyStudyAabbMaxDeltaM": max(canopy_deviations),
    }


def simplify(parts, targets):
    # Per-axis normalization gives very thin floor thickness and very narrow
    # columns meaningful error weight. The reducer selects source vertices.
    request = bytearray()
    caps = {}
    for part in parts:
        v = part.verts
        faces = part.faces
        budget = targets[id(part)]
        if part.family == "floor":
            height = np.ptp(v[:, 2])
            top = np.all(v[faces, 2] >= v[:, 2].max() - 0.005, axis=1)
            bottom = np.all(v[faces, 2] <= v[:, 2].min() + 0.005, axis=1)
            normals = np.cross(v[faces[:, 1]] - v[faces[:, 0]], v[faces[:, 2]] - v[faces[:, 0]])
            areas = np.linalg.norm(normals, axis=1)
            top_area, bottom_area = areas[top].sum(), areas[bottom].sum()
            # The paired planar caps cover at least 90 percent of a thin
            # plate's area. Real stair flights and multi-level geometry stay
            # three dimensional. Keep both elevations of eligible plates
            # exact, reducing their original plan tessellation just once.
            if (
                top_area + bottom_area > 0.90 * areas.sum()
                and abs(top_area - bottom_area) < 0.003 * max(top_area, 1)
                and height > 0.1
            ):
                cap = faces[top].copy()
                flip = normals[top, 2] < 0
                cap[flip] = cap[flip][:, [0, 2, 1]]
                ix, cap = np.unique(cap, return_inverse=True)
                v, faces = v[ix], cap.reshape(-1, 3)
                caps[id(part)] = (v, height)
                budget = max(8, (budget - 4) // 4)
        xyz = (v - v.min(0)) / np.maximum(np.ptp(v, axis=0), 0.0001)
        request.extend(struct.pack("<IIII", len(v), faces.size, budget, int(id(part) in caps)))
        request.extend(xyz.astype("<f4").tobytes())
        request.extend(faces.astype("<u4").tobytes())
    helper = Path(__file__).with_name("reduce-tree-habitat.mjs")
    result = subprocess.run(["node", str(helper)], input=request, stdout=subprocess.PIPE, check=True)
    raw = result.stdout
    offset, meshes = 0, []
    for part in parts:
        (count,) = struct.unpack_from("<I", raw, offset)
        faces = np.frombuffer(raw, dtype="<u4", count=count, offset=offset + 4).reshape(-1, 3)
        if id(part) in caps:
            cap_verts, height = caps[id(part)]
            top, upper = weld(cap_verts, faces)
            edges = np.concatenate([upper[:, [0, 1]], upper[:, [1, 2]], upper[:, [2, 0]]])
            _, first, counts = np.unique(
                np.sort(edges, axis=1), axis=0, return_index=True, return_counts=True
            )
            a, b = edges[first[counts == 1]].T
            n = len(top)
            vertices = np.vstack([top, top - [0, 0, height]])
            faces = np.vstack(
                [
                    upper,
                    upper[:, [2, 1, 0]] + n,
                    np.column_stack((b, a, a + n)),
                    np.column_stack((b, a + n, b + n)),
                ]
            )
        else:
            vertices, faces = weld(part.verts, faces)
        meshes.append((vertices, faces))
        offset += 4 + count * 4
    if offset != len(raw):
        raise ValueError("Unexpected simplifier output size")
    return meshes


def unit(x):
    return x / np.maximum(np.linalg.norm(x, axis=-1, keepdims=True), 1e-20)


def split_normals(v, f):
    # Crease-preserving normals. Smooth only patches joined along a common
    # edge with a dihedral below 40 degrees; keep plate walls and caps crisp.
    normals = unit(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]))
    edges = np.sort(f[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), axis=1)
    key = edges[:, 0].astype(np.int64) * len(v) + edges[:, 1]
    order = np.argsort(key, kind="stable")
    runs = np.r_[0, np.flatnonzero(np.diff(key[order])) + 1, len(key)]
    pairs = runs[:-1][np.diff(runs) == 2]
    a, b = order[pairs] // 3, order[pairs + 1] // 3
    smooth = np.einsum("ij,ij->i", normals[a], normals[b]) > np.cos(np.radians(40))
    graph = coo_matrix(
        (np.ones(smooth.sum(), dtype=np.uint8), (a[smooth], b[smooth])), shape=(len(f), len(f))
    )
    _, patch = connected_components(graph, directed=False)
    keys, remap = np.unique(patch[:, None].astype(np.int64) * len(v) + f, return_inverse=True)
    idx = remap.reshape(-1, 3)
    accum = np.zeros((len(keys), 3))
    for corner in range(3):
        ab = unit(v[f[:, (corner + 1) % 3]] - v[f[:, corner]])
        ac = unit(v[f[:, (corner + 2) % 3]] - v[f[:, corner]])
        angle = np.arccos(np.clip(np.einsum("ij,ij->i", ab, ac), -1, 1))
        np.add.at(accum, idx[:, corner], normals * angle[:, None])
    norm = unit(accum)
    bad = np.linalg.norm(norm, axis=1) < 0.99
    if np.any(bad):
        # Opposed coincident study triangles can exactly cancel at a corner.
        face_at_corner = np.empty(len(norm), dtype=int)
        face_at_corner[idx.ravel()] = np.repeat(np.arange(len(f)), 3)
        norm[bad] = normals[face_at_corner[bad]]
    # A smooth patch can wrap around a crease. Split only the corners
    # whose averaged normals face away from their own triangle.
    vertices = v[keys % len(v)]
    rows, cols = np.where(np.einsum("ijk,ik->ij", norm[idx], normals) < 0)
    if len(rows):
        vertices = np.vstack((vertices, vertices[idx[rows, cols]]))
        idx[rows, cols] = len(norm) + np.arange(len(rows))
        norm = np.vstack((norm, normals[rows]))
    return vertices, idx, norm


def make_material(name):
    finish = SLOTS[name]
    hex_color = finish["color"].removeprefix("#")
    alpha = finish.get("opacity", 1.0)
    srgb = np.array([int(hex_color[i : i + 2], 16) for i in (0, 2, 4)]) / 255
    linear = np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)
    return {
        "name": "TreeHabitat_" + name,
        "pbrMetallicRoughness": {
            "baseColorFactor": [*linear, alpha],
            "roughnessFactor": finish["roughness"],
            "metallicFactor": 0.0,
        },
        "doubleSided": True,
        "alphaMode": "BLEND" if alpha < 1 else "OPAQUE",
    }


def encode_glb(groups):
    binary, views, accessors, primitives = bytearray(), [], [], []

    def accessor(values, target, kind, ctype):
        binary.extend(b"\0" * ((-len(binary)) % 4))
        views.append(
            {"buffer": 0, "byteOffset": len(binary), "byteLength": values.nbytes, "target": target}
        )
        entry = {"bufferView": len(views) - 1, "componentType": ctype, "count": len(values), "type": kind}
        if kind == "VEC3":
            entry.update(min=values.min(0).tolist(), max=values.max(0).tolist())
        accessors.append(entry)
        binary.extend(values.tobytes())
        return len(accessors) - 1

    for i, slot in enumerate(SLOTS):
        positions, indices, normals, offset = [], [], [], 0
        for v, f, n in groups[slot]:
            positions.append(v)
            indices.append(f + offset)
            normals.append(n)
            offset += len(v)
        points = accessor(np.vstack(positions).astype("<f4"), 34962, "VEC3", 5126)
        norm = accessor(np.vstack(normals).astype("<f4"), 34962, "VEC3", 5126)
        short = offset <= 65535
        idx = accessor(
            np.vstack(indices).ravel().astype("<u2" if short else "<u4"),
            34963,
            "SCALAR",
            5123 if short else 5125,
        )
        primitives.append(
            {"attributes": {"POSITION": points, "NORMAL": norm}, "indices": idx, "material": i}
        )
    binary.extend(b"\0" * ((-len(binary)) % 4))
    doc = {
        "asset": {"version": "2.0", "generator": "SPACE Tree Habitat Rhino source build"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": "arch_treehabitat_space_visual", "mesh": 0}],
        "meshes": [{"name": "Tree Habitat", "primitives": primitives}],
        "materials": [make_material(k) for k in SLOTS],
        "buffers": [{"byteLength": len(binary)}],
        "bufferViews": views,
        "accessors": accessors,
    }
    head = json.dumps(doc, separators=(",", ":")).encode()
    head += b" " * ((-len(head)) % 4)
    result = struct.pack("<4sII", b"glTF", 2, 28 + len(head) + len(binary))
    return (
        result
        + struct.pack("<I4s", len(head), b"JSON")
        + head
        + struct.pack("<I4s", len(binary), b"BIN\0")
        + binary
    )


def distribute(parts):
    targets = {}
    for family, budget in BUDGET.items():
        selected = [p for p in parts if p.family == family]
        # A minimum per component protects small exhibit parts. Only the four
        # extremely dense secondary-column assemblies need thousands each.
        sizes = np.array([len(p.faces) for p in selected])
        fixed = np.array([p.kind == "slab contour" for p in selected])
        minimum = np.where(fixed, sizes, np.minimum(18, sizes))
        weights = np.sqrt(sizes) * np.where(sizes > 100000, 2.0, 1.0)
        if family == "canopy":
            # Preserve the large crowns that read against sky, spending fewer
            # faces on tiny original foliage proxies below the rooftop.
            weights = np.array(
                [
                    np.linalg.norm(np.ptp(p.verts, axis=0)) ** 1.3
                    * (1.45 if p.verts[:, 2].max() > 1500 else 0.8)
                    for p in selected
                ]
            )
            minimum = np.minimum(10, sizes)
        if family == "floor":

            def floor_weight(part):
                v, f = part.verts, part.faces
                area = np.linalg.norm(
                    np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1
                ).sum()
                return area**0.42 * np.log1p(len(f))

            weights = np.asarray([floor_weight(p) for p in selected])
        low, high = 0, budget
        for _ in range(35):
            factor = (low + high) / 2
            counts = np.minimum(sizes, minimum + factor * weights * (~fixed))
            if np.sum(counts) <= budget:
                low = factor
            else:
                high = factor
        for part, target in zip(
            selected, np.minimum(sizes, minimum + low * weights * (~fixed)).astype(int)
        ):
            targets[id(part)] = target
    return targets


def run(args):
    directory = args.output_dir.resolve()
    glb_path = directory / "space_arch_treehabitat.glb"
    report_path = directory / "arch_treehabitat.report.json"
    destinations = [glb_path, report_path]
    if args.high_reference:
        args.high_reference = args.high_reference.resolve()
        if args.high_reference.suffix.lower() != ".glb" or args.high_reference.is_relative_to(EXHIBIT):
            raise ValueError(
                "Place the optional high-detail QA GLB outside the shipped exhibit directory"
            )
        destinations.append(args.high_reference)
    if len(set(destinations)) != len(destinations) or any(
        output.is_relative_to(source.resolve().parent)
        for output in destinations
        for source in (args.source, args.reference)
    ):
        raise ValueError("Outputs must be distinct and outside the read-only Rhino source directories")
    directory.mkdir(exist_ok=True, parents=True)
    doc = checked_model(args.source, ORIGINAL_HASH, rhino.UnitSystem.Feet)
    ref = checked_model(args.reference, STUDY_HASH, rhino.UnitSystem.Meters)
    parts = [
        extract_part(doc, index, family)
        for family, ranges in PARTS.items()
        for start, end in ranges
        for index in range(start, end + 1)
    ]
    guards = [
        rail for part in parts if part.index in (11538, 11657, 11660) for rail in make_guardrails(part)
    ]
    if len(guards) != 7:
        raise ValueError("Expected 7 terrace contours")
    parts += guards
    original_glb = EXHIBIT / "arch_treehabitat.source.glb"
    offset, registration = register(parts, ref, original_glb.read_bytes())
    targets = distribute(parts)
    reduced, full, metrics = defaultdict(list), defaultdict(list), defaultdict(list)
    for p, (v, f) in zip(parts, simplify(parts, targets)):
        # The straight lower cladding at 11780 continues the blue tower core.
        # Assign its finish after reduction to preserve the original mesh budgets.
        family = "core" if p.index == 11780 else p.family
        slot = "core" if family == "canopy" else family
        source_bounds = bounds(p.verts)
        if not len(f) or not np.all(np.isfinite(v)):
            raise ValueError(f"Empty or invalid part {p.index}")
        for pts, tris, destination in [(v, f, reduced)] + (
            [(p.verts, p.faces, full)] if args.high_reference else []
        ):
            xyz = pts * SCALE + STUDY_ORIGIN
            xyz = xyz[:, [0, 2, 1]] * [1, 1, -1] + offset
            # Remove faces that collapse when glTF positions are rounded to float32.
            xyz = xyz.astype("f4").astype("f8")
            area = np.cross(xyz[tris[:, 1]] - xyz[tris[:, 0]], xyz[tris[:, 2]] - xyz[tris[:, 0]])
            tris = tris[np.any(area != 0, axis=1)]
            if destination is reduced:
                rendered_count = len(tris)
            vertices, indices, normals = split_normals(xyz, tris)
            destination[slot].append((vertices.astype("f4"), indices.astype("i4"), normals.astype("f4")))
        metrics[family].append(
            {
                "raw": p.raw_triangles,
                "original": len(p.faces),
                "final": rendered_count,
                "material": p.material,
                "kind": p.kind,
                "slot": slot,
                "aabbChangeM": float(np.abs(bounds(v) - source_bounds).max() * SCALE),
                "fractionOfOriginalZSpan": float(np.ptp(v[:, 2]) / max(0.001, np.ptp(p.verts[:, 2]))),
            }
        )
    output = encode_glb(reduced)
    total = sum(n["final"] for records in metrics.values() for n in records)
    if total > 120_000:
        raise ValueError(f"Output exceeds budget: {total}")
    if args.high_reference:
        args.high_reference.write_bytes(encode_glb(full))
    previous = json.loads((EXHIBIT / "arch_treehabitat.report.json").read_text(encoding="utf-8"))
    focus = next(o for o in previous["outputs"] if o["variant"] == "focus")
    focus["source"] = "apps/web/public/exhibits/arch_treehabitat/arch_treehabitat.source.glb"
    focus["path"] = "apps/web/public/exhibits/arch_treehabitat/focus_arch_treehabitat.glb"
    per_family = {}
    for family, records in metrics.items():
        per_family[family] = {
            "objects": len(records),
            "slot": "TreeHabitat_" + records[0]["slot"],
            "sourceObjectMaterials": dict(Counter(r["material"] for r in records)),
            "originalObjectTypes": dict(Counter(r["kind"] for r in records)),
            "originalGeometryTriangles": sum(r["raw"] for r in records if r["kind"] != "slab contour"),
            "derivedGuardTriangles": sum(r["raw"] for r in records if r["kind"] == "slab contour"),
            "weldedNondegenerateTriangles": sum(r["original"] for r in records),
            "finalTriangles": sum(r["final"] for r in records),
            "minimumFinalTrianglesPerPart": min(r["final"] for r in records),
            "p95AabbChangeMeters": float(np.quantile([r["aabbChangeM"] for r in records], 0.95)),
            "maxAabbChangeMeters": max(r["aabbChangeM"] for r in records),
            "minimumFractionOfOriginalHeight": min(r["fractionOfOriginalZSpan"] for r in records),
        }
    final_bounds = bounds(np.vstack([v for group in reduced.values() for v, _, _ in group]))
    original_verts = np.vstack([p.verts for p in parts]) * SCALE + STUDY_ORIGIN
    original_bounds = bounds(original_verts[:, [0, 2, 1]] * [1, 1, -1] + offset)
    report = {
        "source": "Arch_Tree Habitat/TOWER.3dm",
        "sourceSha256": ORIGINAL_HASH,
        "sourceBytes": args.source.stat().st_size,
        "method": "Rhino-saved Brep and extrusion meshes, three subdivisions of original SubD supports, and selected native meshes. Planar slab caps retain paired elevations and original outline vertices. Area-weighted per-object triangle budgets, meshoptimizer simplification and 40-degree crease normals.",
        "tools": {
            "rhino3dm": rhino.__version__,
            "numpy": np.__version__,
            "scipy": scipy.__version__,
            "meshoptimizer": json.loads(
                (
                    Path(__file__).resolve().parents[1] / "node_modules/meshoptimizer/package.json"
                ).read_text(encoding="utf-8")
            )["version"],
        },
        "sourceIdentity": {
            "units": "feet",
            "layers": [l.FullPath for l in doc.Layers],
            "fileObjects": len(doc.Objects),
            "architectureLayer": doc.Layers[0].FullPath,
            "selection": "491 original objects in the tower shown in the 497-object exhibit study, including two stair flights joined in the study. Seven further guards are reconstructed from top-edge loops on three original terraces, at the four-foot study height. Make2D lines, site context, and adjacent design alternatives are excluded.",
            "studyFile": "Arch_Tree Habitat/TOWER mesh - space.3dm",
            "studyBytes": args.reference.stat().st_size,
            "studySha256": STUDY_HASH,
            "studyLayers": [l.FullPath for l in ref.Layers],
            "studyUsage": "Names, bounds and authored glazing assignment only; no study vertices or faces are used in the output.",
            "excludedSiteFile": {
                "name": "site with tower.3dm",
                "bytes": 665218273,
                "sha256": "6beb97c537b60075ac7da16290f526b9c72f14babc18d72622fc0326622292f9",
                "units": "feet",
                "objectCount": 22738,
                "layers": 13,
                "reason": "Separate site composite, including buildings, parks, water, railways and vehicles.",
            },
        },
        "registration": registration,
        "generator": "scripts/build-tree-habitat-space.py",
        "outputs": [
            {
                "variant": "space",
                "path": "apps/web/public/exhibits/arch_treehabitat/space_arch_treehabitat.glb",
                "targetTriangles": 120_000,
                "before": {
                    "triangleCount": sum(p.raw_triangles for p in parts if p.kind != "slab contour"),
                    "storedRenderMeshAndNativeMeshTriangles": sum(
                        p.raw_triangles for p in parts if p.kind not in ("slab contour", "SubD")
                    ),
                    "originalSubDSupports": sum(p.kind == "SubD" for p in parts),
                    "originalSubDSupportsTessellatedTriangles": sum(
                        p.raw_triangles for p in parts if p.kind == "SubD"
                    ),
                    "sourceObjectCount": sum(p.kind != "slab contour" for p in parts),
                    "additionalDerivedTerraceGuards": len(guards),
                    "additionalDerivedGuardTriangles": sum(p.raw_triangles for p in guards),
                    "referenceTrianglesBeforeWelding": sum(p.raw_triangles for p in parts),
                    "referenceTrianglesAfterWelding": sum(len(p.faces) for p in parts),
                    "bounds": original_bounds.tolist(),
                },
                "after": {
                    "triangleCount": total,
                    "meshCount": 1,
                    "materialCount": 4,
                    "primitives": 4,
                    "vertexCount": sum(len(v) for g in reduced.values() for v, _, _ in g),
                    "bounds": final_bounds.tolist(),
                },
                "fileSizeBytes": len(output),
                "sha256": hashlib.sha256(output).hexdigest(),
                "perFamily": per_family,
                "paletteSRGB": {k: v["color"] for k, v in SLOTS.items()},
                "glassAlpha": SLOTS["glazing"]["opacity"],
                "geometryNotes": "All 181 floor and stair parts, 126 support parts (including six SubD roots), thirteen core/cladding parts, 146 canopy study meshes and all 32 glazed elements receive separate geometry allocations before merging by finish.",
            },
            focus,
        ],
        "focusMethod": "Existing Blender Focus export from the author's exhibit GLB (150k target). This build only regenerates SPACE.",
    }
    glb_path.write_bytes(output)
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(
        json.dumps(
            {
                "triangles": total,
                "bytes": len(output),
                "bounds": final_bounds.tolist(),
                "families": per_family,
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--reference", required=True, type=Path)
    parser.add_argument(
        "--output-dir", type=Path, default=EXHIBIT, help="Directory for the SPACE build and report"
    )
    parser.add_argument(
        "--high-reference", type=Path, help="Optional large QA-only GLB at original tessellation"
    )
    run(parser.parse_args())
