"""Build the Sky Village maquette from the layered portfolio original.

Pass --sky pointing to porfolio sky village.3dm. Requires the packages in
scripts/requirements-gallery.txt and the project's meshoptimizer dependency.
"""

import argparse
import struct
import subprocess
from pathlib import Path

import numpy as np
import rhino3dm as r
import trimesh
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh

PUBLIC = Path(__file__).resolve().parents[1] / "apps/web/public"
SKY_BLUE = [116, 136, 148]
CLEAR = [176, 186, 191]


def triangulate(m):
    """Z-up to Y-up, retaining the original material group for later simplification."""
    if not m or not len(m.Vertices) or not m.Faces.Count:
        return None
    v = np.array([(i.X, i.Z, -i.Y) for i in m.Vertices], np.float32)
    f = np.asarray([(q.A, q.B, q.C, q.D) for q in m.Faces], np.int32)
    faces = np.vstack((f[:, 0:3], f[f[:, 2] != f[:, 3]][:, [0, 2, 3]]))
    return v, faces


def stored_meshes(geom):
    if isinstance(geom, r.Mesh):
        yield geom
    elif isinstance(geom, r.Brep):
        for face in geom.Faces:
            yield face.GetMesh(r.MeshType.Render)
    elif isinstance(geom, r.Extrusion):
        yield geom.GetMesh(r.MeshType.Render)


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


def build(sky_file, out_dir):
    name = "arch_sky_village"
    scene = trimesh.Scene()
    v, f, c = join(sky_village(sky_file))
    low, high = v.min(0), v.max(0)
    pivot = (low + high) * 0.5
    pivot[1] = low[1]
    k = 2.60 / max((high - low)[[0, 2]])
    v = (v - pivot) * k
    # Assign the two types of glass before lighting alters the colours.
    raw = c[f[:, 0]]
    finish = np.all(raw == SKY_BLUE, axis=1).astype(int) + 2 * np.all(raw == CLEAR, axis=1)
    opaque = finish == 0
    illum = bake(v, f[opaque])
    color = np.clip(255 * (c / 255) ** 2.2 * illum[:, None], 3, 255).astype(
        np.uint8
    )
    mesh = trimesh.Trimesh(vertices=v, faces=f, vertex_colors=color, process=False)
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
    if len(mesh.faces) >= 55000 or len(mesh.vertices) >= 65535:
        raise ValueError(f"{name} exceeds its gallery budget")
    # One index stream, split into contiguous ranges for the two glazing
    # passes. Shared attributes also keep the offline shadow baker intact.
    mesh.faces = mesh.faces[np.argsort(finish, kind="stable")]
    mesh.metadata["finishCounts"] = np.bincount(finish, minlength=3).tolist()
    scene.add_geometry(mesh, node_name=name, geom_name=name)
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
        "--sky", type=Path, required=True, help="Layered Sky Village portfolio original"
    )
    parser.add_argument("--output", type=Path, default=PUBLIC / "models")
    args = parser.parse_args()
    build(args.sky, args.output)
