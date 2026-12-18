"""Build the Sky Village and Waterfront Complex exhibition models.

Pass the SPACE exhibits directory and --sky pointing to the layered portfolio
original, porfolio sky village.3dm. Requires scripts/requirements-gallery.txt
and the project's meshoptimizer dependency.
"""

import argparse
import struct
import subprocess
from collections import Counter
from pathlib import Path

import numpy as np
import rhino3dm as r
import trimesh
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh

PUBLIC = Path(__file__).resolve().parents[1] / "apps/web/public"
SKY_BLUE = [116, 136, 148]
WATER_BLUE = [136, 168, 183]
CLEAR = [176, 186, 191]
# The four suspension arms and matching pins are instanced once per cabin.
CABIN_MOUNTS = {
    "eeda1b43-a6a5-4b70-a29e-17e6538a70ca", "5f19d9c8-e428-4a9f-a4c3-db7bd2ffcb30",
    "ec1c3ed4-89ef-4eba-8b79-d26326f9d263", "e8e5e18e-55a2-4738-aa0c-503c24b6c7ec",
    "5329a31a-0038-4bc4-9efc-51f72638de41", "f366e2c8-9376-4f13-8674-52ca23b1324e",
    "12b5d12c-606a-49f0-8742-ade9b4cdc095", "5ef52457-bc48-4f46-9f4c-af73ae4c0819",
}
WATERFRONT_FILE = "Arch_Waterfront Complex/20261126_水上中心 简化模型.3dm"


def triangulate(m):
    """Z-up to Y-up, retaining the original material group for later simplification."""
    if not m or not len(m.Vertices) or not m.Faces.Count:
        return None
    v = np.array([(i.X, i.Z, -i.Y) for i in m.Vertices], np.float32)
    f = np.asarray([(q.A, q.B, q.C, q.D) for q in m.Faces], np.int32)
    faces = np.vstack((f[:, 0:3], f[f[:, 2] != f[:, 3]][:, [0, 2, 3]]))
    return v, faces


def instances(doc):
    """Expand nested Rhino definitions, keeping each block's full local transform."""
    blocks = {d.Id: d.GetObjectIds() for d in doc.InstanceDefinitions}
    members = {oid for ids in blocks.values() for oid in ids}
    objects = {o.Attributes.ObjectId: o for o in doc.Objects}
    change = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1]], float)

    def visit(item, matrix):
        geo = item.Geometry
        if geo.ObjectType.name != "InstanceReference":
            yield item, matrix
            return
        t = geo.Xform
        step = np.array([[getattr(t, f"M{i}{j}") for j in range(4)] for i in range(4)])
        transform = matrix @ change @ step @ change.T
        for key in blocks[geo.ParentIdefId]:
            yield from visit(objects[key], transform)

    for key, item in objects.items():
        if key not in members and item.Attributes.Visible:
            yield from visit(item, np.eye(4))


def stored_meshes(geom):
    if isinstance(geom, r.Mesh):
        yield geom
    elif isinstance(geom, r.Brep):
        for face in geom.Faces:
            yield face.GetMesh(r.MeshType.Render)
    elif isinstance(geom, r.Extrusion):
        yield geom.GetMesh(r.MeshType.Render)


def render_meshes(file):
    d = r.File3dm.Read(str(file))
    if d is None:
        raise ValueError(f"Cannot read Rhino source {file}")
    V = []
    F = []
    labels = []
    current = 0
    missing = Counter()
    cache = {}
    for item, matrix in instances(d):
        geom = item.Geometry
        kind = geom.ObjectType.name
        key = item.Attributes.ObjectId
        if key not in cache:
            cache[key] = []
            for mesh in stored_meshes(geom):
                raw = triangulate(mesh)
                if raw is None:
                    missing[kind] += 1
                else:
                    cache[key].append(raw)
        for vertices, f in cache[key]:
            v = (vertices @ matrix[:3, :3].T + matrix[:3, 3]).astype(np.float32)
            layer = item.Attributes.LayerIndex
            if layer == 2:
                # Keep the four mounting arms per cabin, even though each
                # measures less than the 3.35 m threshold for small hardware.
                if str(key) in CABIN_MOUNTS:
                    layer = 35
                elif np.linalg.norm(np.ptp(v, axis=0)) < 3350:
                    continue
                elif np.ptp(v, axis=0).max() > 39000:
                    layer = 34
            V.append(v)
            F.append(f + current)
            current += len(v)
            labels.append(np.full(len(f), layer, np.uint16))
    verts = np.vstack(V)
    faces = np.vstack(F)
    group = np.concatenate(labels)
    if missing:
        print(
            f"{file.name}: omitted faces with no stored render mesh: {dict(missing)}",
            flush=True,
        )
    return verts, faces, group


def join(parts):
    V, F, C = [], [], []
    start = 0
    for verts, faces, color in parts:
        v = np.array(verts, np.float32)
        f = np.array(faces, np.int32)
        V.append(v)
        F.append(f + start)
        C.append(np.tile(np.array(color, np.float32), (len(v), 1)))
        start += len(v)
    return np.vstack(V), np.vstack(F), np.vstack(C)


def sky_finish(layer, material):
    if layer == "grass":
        return [166, 170, 168]
    if layer == "stone pave":
        return [211, 214, 211]
    if layer in ("Window", "1L Roof Glass") or material in ("玻璃", "Glass"):
        if layer in ("bridge", "lower FML fence", "upper FML fence", "stair fence"):
            return CLEAR
        return SKY_BLUE
    if layer == "vents" or material == "Metal":
        return [189, 197, 201]
    return [236, 236, 234]


def sky_components(source):
    doc = r.File3dm.Read(str(source))
    required = {"units", "1L Roof", "upper level bridge", "Window", "vents"}
    if (
        not doc
        or doc.Settings.ModelUnitSystem != r.UnitSystem.Feet
        or not required.issubset(layer.FullPath for layer in doc.Layers)
    ):
        raise ValueError("Use the layered original porfolio sky village.3dm for --sky")
    # The architecture is in visible Breps and extrusions. Exclude entourage
    # meshes, block definitions, hidden context buildings and Make2D drawings.
    members = {key for block in doc.InstanceDefinitions for key in block.GetObjectIds()}
    site = []
    for item in doc.Objects:
        attr = item.Attributes
        layer = doc.Layers[attr.LayerIndex]
        if not attr.Visible or not layer.IsVisible or attr.ObjectId in members:
            continue
        if not isinstance(item.Geometry, (r.Brep, r.Extrusion)):
            continue
        raw = [
            part for mesh in stored_meshes(item.Geometry) if (part := triangulate(mesh))
        ]
        if not raw:
            continue
        vertices = np.vstack([v for v, f in raw])
        if layer.FullPath == "1L Roof":
            # This layer includes the perimeter trim at grade.
            site.append(vertices)
        offsets = np.cumsum([0] + [len(v) for v, f in raw])
        faces = np.vstack([f + start for start, (_, f) in zip(offsets, raw)])
        # Weld only within this component. Use the actual source coordinates
        # for each representative to preserve the planes of the elevations.
        _, first, indices = np.unique(
            vertices.round(4), axis=0, return_index=True, return_inverse=True
        )
        v = vertices[first]
        f = indices[faces]
        a, b, c = v[f].transpose(1, 0, 2)
        f = f[np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-5].astype("<u4")
        material = (
            doc.Materials[attr.MaterialIndex].Name.lstrip("/")
            if attr.MaterialIndex >= 0
            else ""
        )
        yield v, f, sky_finish(layer.FullPath, material)

    # Match the exhibition's five-foot cut around and below the original site.
    edging = np.vstack(site)
    low, high = edging.min(0), edging.max(0)
    slab = trimesh.creation.box(bounds=[low - 5, [high[0] + 5, low[1], high[2] + 5]])
    yield slab.vertices, slab.faces, [219, 220, 220]


def sky_village(source):
    # One meshoptimizer session for all the separate components.
    parts = list(sky_components(source))
    payload = bytearray()
    for v, f, _ in parts:
        if len(f) > 12:
            payload.extend(struct.pack("<II", len(v), f.size))
            payload.extend(v.tobytes())
            payload.extend(f.tobytes())
    reduced = subprocess.check_output(
        ["node", Path(__file__).with_name("reduce-sky-village.mjs")], input=payload
    )
    offset = 0
    for v, f, color in parts:
        if len(f) > 12:
            (count,) = struct.unpack_from("<I", reduced, offset)
            f = np.frombuffer(reduced, "<u4", count=count, offset=offset + 4).reshape(
                -1, 3
            )
            offset += 4 + f.nbytes
        unique, ids = np.unique(f, return_inverse=True)
        yield v[unique], ids.reshape(-1, 3), color


def sky_surface(v, f):
    """Keep surfaces seen from the gallery, including grazing angles and the roof plan."""
    scene = rtcore_scene.EmbreeScene()
    _geometry = TriangleMesh(scene, v, f)
    keep = np.zeros(len(f), dtype=bool)
    center = (v.min(0) + v.max(0)) * 0.5
    # Distribute views over the upper hemisphere. Ray-cast from the outside
    # so even partially exposed faces of long walls and slabs are detected.
    samples = 144
    size = np.ptp(v, axis=0)
    width = np.linalg.norm(size)
    x = np.linspace(-width / 2, width / 2, 1024, dtype="f")
    for i in range(samples + 1):
        az = i * np.pi * (3 - np.sqrt(5))
        y = i / samples
        h = np.sqrt(1 - y * y)
        right = np.array([np.cos(az), 0, -np.sin(az)], dtype="f")
        eye = np.array([h * np.sin(az), y, h * np.cos(az)], dtype="f")
        up = np.cross(eye, right)
        grid = x[np.abs(x) <= np.dot(size, np.abs(up)) * 0.5]
        plane = x[None, :, None] * right + grid[:, None, None] * up
        start = center + width * eye + plane.reshape(-1, 3)
        ids = scene.run(start, np.broadcast_to(-eye, start.shape).copy())
        keep[ids[ids >= 0]] = True
    return keep


def waterfront(base):
    vv, ff, ii = render_meshes(base / WATERFRONT_FILE)
    # Retain model-space geometry only. The file also contains off-site blocks
    # near the origin and a submerged section below the exhibition cut plane.
    floor, high = vv[ff].min(axis=1), vv[ff].max(axis=1)
    keep = (
        (floor[:, 2] > 1940000)
        & (high[:, 2] < 2172000)
        & (floor[:, 1] >= -5600)
        & (high[:, 0] < 32000)
    )
    ff, ii = ff[keep], ii[keep]
    vv = vv * 0.001
    shell = [226, 230, 232]
    metal = [166, 176, 185]
    glass = WATER_BLUE
    water = [117, 177, 191]
    settings = {
        1: (300, metal),
        2: (13500, metal),
        34: (6500, [164, 176, 185]),
        35: (3200, metal),
        20: (1200, shell),
        4: (1000, metal),
        5: (6200, shell),
        6: (180, metal),
        7: (160, metal),
        8: (5100, shell),
        9: (2700, glass),
        10: (820, CLEAR),
        11: (1200, [202, 207, 207]),
        14: (1250, metal),
        16: (4000, metal),
        18: (1800, shell),
        19: (3700, glass),
        21: (4600, shell),
        22: (3750, shell),
        23: (1300, [201, 207, 208]),
        25: (3700, water),
        26: (3100, shell),
        27: (9000, glass),
        28: (4800, metal),
        29: (11000, shell),
        30: (500, water),
        33: (3200, shell),
    }
    parts = []
    payload = bytearray()
    for group, (target, color) in settings.items():
        # Weld Rhino seams by layer, never round the actual coordinates. Protect
        # each independent spoke, cabin, slab and stair with a separate budget.
        tri = ff[ii == group]
        ids, faces = np.unique(tri, return_inverse=True)
        mesh = trimesh.Trimesh(vv[ids], faces.reshape(-1, 3), process=False)
        mesh.merge_vertices(digits_vertex=3)
        mesh.update_faces(mesh.unique_faces() & mesh.nondegenerate_faces())
        mesh.remove_unreferenced_vertices()
        labels = trimesh.graph.connected_component_labels(mesh.edges_unique, node_count=len(mesh.vertices))
        components = labels[mesh.faces[:, 0]]
        order = np.argsort(components, kind="stable")
        counts = np.bincount(components)
        for selected in np.split(order, np.cumsum(counts)[:-1]):
            indices, faces = np.unique(mesh.faces[selected], return_inverse=True)
            v = mesh.vertices[indices].astype("<f4")
            f = faces.reshape(-1, 3).astype("<u4")
            limit = min(len(f), max(10, round(target * len(f) / len(mesh.faces))))
            parts.append((group, v, f, color))
            payload.extend(struct.pack("<III", len(v), f.size, limit))
            payload.extend(v.tobytes())
            payload.extend(f.tobytes())

    reduced = subprocess.check_output(
        ["node", Path(__file__).with_name("reduce-sky-village.mjs"), "--waterfront"], input=payload
    )
    offset = 0
    for group, v, f, color in parts:
        count, = struct.unpack_from("<I", reduced, offset)
        if not count:
            raise ValueError(f"Lost a component from Waterfront layer {group}")
        f = np.frombuffer(reduced, "<u4", count=count, offset=offset + 4).reshape(-1, 3)
        offset += 4 + f.nbytes
        unique, ids = np.unique(f, return_inverse=True)
        yield v[unique], ids.reshape(-1, 3), color


def bake(v, f):
    """Ambient visibility at each vertex, in metres after scaling for display."""
    s = rtcore_scene.EmbreeScene()
    _geometry = TriangleMesh(s, v.astype(np.float32), f.astype(np.int32))
    raw = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    raw /= np.maximum(np.linalg.norm(raw, axis=1), 1e-12)[:, None]
    n = np.zeros_like(v)
    for j in range(3):
        np.add.at(n, f[:, j], raw)
    n /= np.maximum(np.linalg.norm(n, axis=1), 1e-10)[:, None]
    rng = np.random.default_rng(4822)
    value = np.empty(len(v), np.float32)
    for start in range(0, len(v), 12000):
        p = v[start : start + 12000]
        ns = n[start : start + 12000]
        r = rng.normal(size=(len(p), 56, 3)).astype(np.float32)
        r /= np.maximum(np.linalg.norm(r, axis=2), 1e-6)[:, :, None]
        # Use the brighter of two hemispheres for two-sided architectural sheets.
        dot = (ns[:, None, :] * r).sum(2)
        pos = (
            p[:, None, :]
            + 0.0012 * r
            + 0.001 * ns[:, None, :] * np.sign(dot)[:, :, None]
        )
        h = s.run(pos.reshape(-1, 3).astype("f"), r.reshape(-1, 3), output=1)[
            "tfar"
        ].reshape(len(p), -1)
        access = h / (0.075 + h)
        a = (access * np.maximum(dot, 0)).sum(1) / np.maximum(
            np.maximum(dot, 0).sum(1), 1e-6
        )
        b = (access * np.maximum(-dot, 0)).sum(1) / np.maximum(
            np.maximum(-dot, 0).sum(1), 1e-6
        )
        weight = np.maximum(a, b) * 0.69 + np.minimum(a, b) * 0.31
        value[start : start + len(p)] = 0.26 + 0.88 * weight
    return value


def write_cloud(mesh, path):
    # Reduce the dominance of very large ground triangles over the roof details.
    weight = mesh.area_faces.copy()
    weight[mesh.triangles_center[:, 1] < 0.058] *= 0.075
    # Sample slender trusses and cabins densely enough to read at phone scale.
    weight[mesh.triangles_center[:, 1] > 0.42] *= 3.5
    points, faces = trimesh.sample.sample_surface(
        mesh, 80000, face_weight=weight, seed=1226
    )
    bounds = mesh.bounds
    rng = np.random.default_rng(415)
    dots = np.column_stack(
        (points, mesh.face_normals[faces], rng.random(len(points)))
    ).astype("<f4")
    header = struct.pack("<4sII6f", b"PVB1", 1, len(dots), *bounds.flatten())
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_bytes(header + dots.tobytes())


def compact_indices(buffers, tree):
    """Pack each mesh's indices in 16 bits when the original numbers fit."""
    keys = list(buffers)
    for accessor in tree["accessors"].values():
        if accessor["componentType"] != 5125 or accessor["max"][0] >= 65535:
            continue
        key = keys[accessor["bufferView"]]
        indices = np.frombuffer(buffers[key], "<u4", count=accessor["count"])
        data = indices.astype("<u2").tobytes()
        buffers[key] = data + bytes(-len(data) % 4)
        accessor["componentType"] = 5123


def build(base, sky_file, out_dir):
    scene = trimesh.Scene()
    for name, parts, length in [
        ("arch_sky_village", sky_village(sky_file), 2.60),
        ("arch_waterfront_complex", waterfront(base), 3.28),
    ]:
        v, f, c = join(parts)
        low, high = v.min(0), v.max(0)
        pivot = (low + high) * 0.5
        pivot[1] = low[1]
        k = length / max((high - low)[[0, 2]])
        v = (v - pivot) * k
        # Assign the two types of glass before lighting alters the colours.
        raw = c[f[:, 0]]
        blue = SKY_BLUE if name == "arch_sky_village" else WATER_BLUE
        finish = np.all(raw == blue, axis=1).astype(int) + 2 * np.all(raw == CLEAR, axis=1)
        opaque = finish == 0
        illum = bake(v, f[opaque])
        color = np.clip(255 * (c / 255) ** 2.2 * illum[:, None], 3, 255).astype(
            np.uint8
        )
        mesh = trimesh.Trimesh(vertices=v, faces=f, vertex_colors=color, process=False)
        if name == "arch_sky_village":
            # The second visibility pass looks through the glass. Keep the
            # largest newly visible floor, partition and stair faces first.
            unique = mesh.unique_faces()
            keep = sky_surface(v, f) & unique
            inside = np.zeros(len(f), dtype=bool)
            inside[opaque] = sky_surface(v, f[opaque])
            extra = np.flatnonzero(inside & unique & ~keep)
            priority = np.argsort(-mesh.area_faces[extra], kind="stable")
            available = max(0, 54900 - int(keep.sum()))
            keep[extra[priority[:available]]] = True
            mesh.update_faces(keep)
            finish = finish[keep]
            mesh.remove_unreferenced_vertices()
        if len(mesh.faces) >= (55000 if name == "arch_sky_village" else 115000) or len(mesh.vertices) >= 65535:
            raise ValueError(f"{name} exceeds its gallery budget")
        # One index stream, split into contiguous ranges for the two glazing
        # passes. Shared attributes also keep the offline shadow baker intact.
        mesh.faces = mesh.faces[np.argsort(finish, kind="stable")]
        mesh.metadata["finishCounts"] = np.bincount(finish, minlength=3).tolist()
        scene.add_geometry(mesh, node_name=name, geom_name=name)
        if name == "arch_waterfront_complex":
            write_cloud(mesh, out_dir.parent / "particles" / (name + ".particles.bin"))
        print(name, "faces", len(mesh.faces), "size", v.max(0) - v.min(0), flush=True)
    out_dir.mkdir(parents=True, exist_ok=True)
    out = out_dir / "atrium-studies.glb"
    out.write_bytes(
        trimesh.exchange.gltf.export_glb(
            scene, include_normals=False, buffer_postprocessor=compact_indices
        )
    )
    print(out, out.stat().st_size, "bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "exhibits",
        type=Path,
        help="Directory containing Arch_Waterfront Complex",
    )
    parser.add_argument(
        "--sky", type=Path, required=True, help="Layered Sky Village portfolio original"
    )
    parser.add_argument("--output", type=Path, default=PUBLIC / "models")
    args = parser.parse_args()
    build(args.exhibits, args.sky, args.output)
