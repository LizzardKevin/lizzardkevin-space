"""Prepare three downscaled maquettes from the artist's original studies.

Pass the SPACE exhibits directory (read only) as the positional argument.
Sky Village and the Waterfront Complex use embedded Rhino render meshes.
Storyline Studio is a sectional reconstruction from the published point
survey, not an export of the original CAD model. See requirements-gallery.txt.
"""

import argparse
import struct
from collections import Counter
from pathlib import Path

import fast_simplification
import numpy as np
import rhino3dm as r
import trimesh
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh
from scipy.spatial import ConvexHull

PUBLIC = Path(__file__).resolve().parents[1] / "apps/web/public"
RHINO_FILES = {
    "sky": "Arch_Sky Village/sky village_space ver.3dm",
    "waterfront": "Arch_Waterfront Complex/20261126_水上中心 简化模型.3dm",
}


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
            meshes = (
                [geom]
                if kind == "Mesh"
                else [face.GetMesh(r.MeshType.Render) for face in geom.Faces]
                if kind == "Brep"
                else [geom.GetMesh(r.MeshType.Render)]
                if kind == "Extrusion"
                else []
            )
            cache[key] = []
            for mesh in meshes:
                raw = triangulate(mesh)
                if raw is None:
                    missing[kind] += 1
                else:
                    cache[key].append(raw)
        for vertices, f in cache[key]:
            v = (vertices @ matrix[:3, :3].T + matrix[:3, 3]).astype(np.float32)
            layer = item.Attributes.LayerIndex
            if layer == 2 and file.name == Path(RHINO_FILES["waterfront"]).name:
                # Wheel fasteners are too small to resolve on a display model.
                if np.linalg.norm(np.ptp(v, axis=0)) < 3350:
                    continue
                layer = 34 if np.ptp(v, axis=0).max() > 39000 else 2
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


def studio():
    pts = np.fromfile(
        PUBLIC / "particles/arch_storyline_studio.particles.bin", dtype="<f4", offset=36
    ).reshape(-1, 7)
    xyz = pts[:, :3].astype(float)
    normal = pts[:, 3:6].astype(float)
    key = np.round(np.c_[normal, (normal * xyz).sum(1)], 3)
    planes, index = np.unique(key, axis=0, return_inverse=True)
    index = index.ravel()
    # Identify the coplanar facets in the artist's point survey, then give
    # the drawn planes a museum-board thickness around the visible outlines.
    for j in range(len(planes)):
        a = xyz[index == j]
        if len(a) < 20:
            continue
        n = normal[index == j].mean(0)
        n /= np.linalg.norm(n)
        u = np.cross(n, [1, 0, 0] if abs(n[1]) > 0.8 else [0, 1, 0])
        u /= np.linalg.norm(u)
        v = np.cross(n, u)
        pts2 = np.column_stack((a @ u, a @ v))
        outline = ConvexHull(pts2)
        xy = pts2[outline.vertices]
        # Square off the trimmed edges of a rectangular plate.
        lo = xy.min(0)
        hi = xy.max(0)
        if outline.volume > np.prod(hi - lo) * 0.945:
            xy = np.array(
                [[lo[0], lo[1]], [hi[0], lo[1]], [hi[0], hi[1]], [lo[0], hi[1]]]
            )
        xyz0 = xy[:, 0, None] * u + xy[:, 1, None] * v + n * (a @ n).mean()
        depth = 0.19 if abs(n[1]) > 0.7 else 0.13
        length = len(xy)
        f = []
        for k in range(length):
            h = (k + 1) % length
            f.extend([[k, k + length, h + length], [k, h + length, h]])
            if 1 <= k < length - 1:
                f.extend([[0, k, k + 1], [length, length + k + 1, length + k]])
        board = [170, 181, 189] if abs(n[1]) > 0.9 and n[1] > 0 else [231, 232, 232]
        if abs(n[2]) > 0.9 and n[2] < 0:
            board = [178, 185, 193]
        if abs(n[0]) > 0.9 and abs(n[2]) > 0.08:
            board = [106, 118, 129]
        yield np.vstack([xyz0 + n * depth * 0.5, xyz0 - n * depth * 0.5]), f, board


def rhino(base, which):
    vv, ff, ii = render_meshes(base / RHINO_FILES[which])
    if which == "sky":
        settings = {0: (22000, [107, 128, 139]), 1: (73000, [229, 231, 231])}
    else:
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
        glass = [136, 168, 183]
        water = [117, 177, 191]
        settings = {
            1: (300, metal),
            2: (8500, metal),
            34: (10700, [164,176,185]),
            20: (1200, shell),
            4: (1000, metal),
            5: (6200, shell),
            6: (180, metal),
            7: (160, glass),
            8: (5100, shell),
            9: (2700, glass),
            10: (820, glass),
            11: (1200, [202, 207, 207]),
            14: (1250, metal),
            16: (8000, metal),
            18: (1800, shell),
            19: (3700, glass),
            21: (4600, shell),
            22: (4200, shell),
            23: (1300, [201, 207, 208]),
            25: (3700, water),
            26: (3100, shell),
            27: (13000, glass),
            28: (4800, metal),
            29: (16000, shell),
            30: (500, water),
            33: (3200, shell),
        }
    for group, (target, c) in settings.items():
        f = ff[ii == group]
        if not len(f):
            continue
        # Merge coincident render vertices before quadric reduction.
        unique, ids = np.unique(f.ravel(), return_inverse=True)
        mm = trimesh.Trimesh(
            vertices=vv[unique], faces=ids.reshape(-1, 3), process=False
        )
        # The escalator treads and glazing mullions are sub-millimetre
        # elements at display scale. Cluster them before reducing faces.
        if which == "waterfront" and group in (2, 16, 18, 20, 21, 22, 28, 34):
            resolution = {2:5,16:2,34:20}.get(group,4)
            mm.vertices = np.round(mm.vertices * resolution) / resolution
        mm.merge_vertices(merge_tex=True, merge_norm=True, digits_vertex=5)
        mm.update_faces(mm.nondegenerate_faces())
        mm.remove_unreferenced_vertices()
        v = np.array(mm.vertices, np.float64, order="C")
        f = np.array(mm.faces, np.int32, order="C")
        if len(f) > target:
            v, f = fast_simplification.simplify(v, f, target_count=target, agg=10 if group==34 else 8)

        yield v, f, c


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
    weight[mesh.triangles_center[:,1]>.42]*=3.5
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


def build(base, out_dir):
    scene = trimesh.Scene()
    for name, parts, length in [
        ("arch_storyline_studio", studio(), 1.08),
        ("arch_sky_village", rhino(base, "sky"), 2.60),
        ("arch_waterfront_complex", rhino(base, "waterfront"), 3.28),
    ]:
        v, f, c = join(parts)
        low, high = v.min(0), v.max(0)
        pivot = (low + high) * 0.5
        pivot[1] = low[1]
        k = length / max((high - low)[[0, 2]])
        v = (v - pivot) * k
        illum = bake(v, f)
        color = np.clip(255 * (c / 255) ** 2.2 * illum[:, None], 3, 255).astype(
            np.uint8
        )
        mesh = trimesh.Trimesh(vertices=v, faces=f, vertex_colors=color, process=False)
        scene.add_geometry(mesh, node_name=name, geom_name=name)
        if name == "arch_waterfront_complex":
            write_cloud(mesh, out_dir.parent / "particles" / (name + ".particles.bin"))
        print(name, "faces", len(f), "size", v.max(0) - v.min(0), flush=True)
    out_dir.mkdir(parents=True, exist_ok=True)
    out = out_dir / "atrium-studies.glb"
    out.write_bytes(trimesh.exchange.gltf.export_glb(scene, include_normals=False))
    print(out, out.stat().st_size, "bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "exhibits",
        type=Path,
        help="Directory containing Arch_Sky Village and Arch_Waterfront Complex",
    )
    parser.add_argument("--output", type=Path, default=PUBLIC / "models")
    args = parser.parse_args()
    build(args.exhibits, args.output)
