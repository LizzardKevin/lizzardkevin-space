"""Offline daylight for the gallery. Run with Python 3.12 and Node 24.

The input is the source GLB, before Vite's lossless mesh packing.
R/G store near and broad visibility, B stores the contribution of skylights
and roof openings. Keep the transfer function in sync with galleryFinishes.ts.
See requirements-gallery.txt for the production bake environment.
"""

import argparse
import json
import math
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numba as nb
import numpy as np
import trimesh
import xatlas
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh
from PIL import Image
from scipy import ndimage
from scipy.spatial.transform import Rotation

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "apps/web/public/models"
origin = time.time()


def note(*a):
    print(round(time.time() - origin, 2), *a, flush=True)


def read_building(src, *, caster=False):
    """Read the source mesh order, before any merging or topology changes."""
    raw = src.read_bytes()
    head = int.from_bytes(raw[12:16], "little")
    g = json.loads(raw[20 : 20 + head])

    def accessor(i):
        a = g["accessors"][i]
        v = g["bufferViews"][a["bufferView"]]
        if v.get("byteStride"):
            raise ValueError(
                "Daylight needs an unpacked GLB. Export with separate attribute buffers."
            )
        start = 28 + head + v.get("byteOffset", 0) + a.get("byteOffset", 0)
        c = {"SCALAR": 1, "VEC3": 3}[a["type"]]
        return np.frombuffer(
            raw,
            {5126: "<f4", 5125: "<u4", 5123: "<u2", 5121: "u1"}[a["componentType"]],
            c * a["count"],
            start,
        ).reshape(a["count"], c)

    def matrix(n):
        if "matrix" in n:
            return np.array(n["matrix"]).reshape(4, 4).T
        out = np.eye(4)
        if "translation" in n:
            out[:3, 3] = n["translation"]
        if "rotation" in n:
            out[:3, :3] = Rotation.from_quat(n["rotation"]).as_matrix()
        out[:3, :3] *= np.array(n.get("scale", [1] * 3))[None, :]
        return out

    def nodes(ns, base):
        for i in ns:
            n = g["nodes"][i]
            m = base @ matrix(n)
            if "mesh" in n:
                mm = g["meshes"][n["mesh"]]
                if not caster and len(mm["primitives"]) != 1:
                    raise ValueError(f"Merge material groups before baking {n['name']}")
                for prim in mm["primitives"]:
                    if (
                        caster
                        and g["materials"][prim["material"]].get("alphaMode") == "BLEND"
                    ):
                        continue
                    attr = prim["attributes"]
                    v = accessor(attr["POSITION"])
                    f = accessor(prim["indices"]).reshape(-1, 3).astype(np.uint32)
                    xyz = np.ascontiguousarray(v @ m[:3, :3].T + m[:3, 3], np.float32)
                    norm = accessor(attr["NORMAL"]) @ np.linalg.inv(m[:3, :3])
                    norm /= np.maximum(1e-6, np.linalg.norm(norm, axis=1))[:, None]
                    yield n["name"], xyz, f, norm.astype("f")
            yield from nodes(n.get("children", []), m)

    return list(nodes(g["scenes"][g.get("scene", 0)]["nodes"], np.eye(4)))


def solid(name):
    return name.startswith(
        ("ARCH_WALL", "ARCH_FLOOR", "ARCH_STAIR", "ARCH_CEILING", "PLASTER_")
    )


def group(cases):
    names = []
    verts = []
    faces = []
    normals = []
    ends = [0]
    off = 0
    for name, v, f, n in cases:
        names.append(name)
        verts.append(v)
        faces.append(f + off)
        normals.append(n)
        ends.append(len(f) + ends[-1])
        off += len(v)
    return (
        names,
        np.concatenate(verts),
        np.concatenate(faces),
        np.concatenate(normals),
        ends,
    )


def chart(coords, tri):
    a = xatlas.Atlas()
    a.add_mesh(coords, tri)
    po = xatlas.PackOptions()
    po.resolution = 2688
    po.padding = 3
    po.bilinear = True
    po.bruteForce = False
    co = xatlas.ChartOptions()
    co.max_iterations = 1
    a.generate(co, po)
    m, f, uv = a[0]
    if a.atlas_count != 1 or not np.array_equal(m[f], tri):
        raise ValueError(
            "The light map must use one atlas in the original GLB triangle order."
        )
    return np.round(uv[f] * 65535).astype("<u2"), a.width, a.height


def layout():
    reference = subprocess.check_output(
        [
            "node",
            "-e",
            """const dir='./apps/web/src/scenes/gallery/';
 const { SELECTOR_EXHIBIT_IDS: rotating } = require(dir+'exhibitSelectorMotion.ts');
 console.log(JSON.stringify({...require(dir+'galleryPrintLayout.ts'), ...require(dir+'archiveInstallation.ts'), ...require(dir+'archiveRoom.ts'), ...require(dir+'galleryScreenLayout.ts'), rotating}))""",
        ],
        cwd=ROOT,
    )
    return json.loads(reference)


def extras(state):
    panels = state["mountedPrints"] + state["archivePrints"]
    for key in ["PRINTING_SCREEN", "LIVE_SCREEN"]:
        film = state[key]
        panels.append(
            {
                "position": [film["position"][a] for a in "xyz"],
                "rotation": film["angle"],
                "width": film["width"] + 0.084,
                "height": film["height"] + 0.084,
            }
        )
    fixtures = []

    def box(centre, extent, rotation=None):
        cage = trimesh.creation.box(extents=extent)
        if rotation is not None:
            cage.apply_transform(rotation)
        cage.apply_translation(centre)
        fixtures.append(
            (
                "case",
                np.asarray(cage.vertices, dtype="f"),
                np.asarray(cage.faces, dtype=np.uint32),
                np.asarray(cage.vertex_normals, dtype="f"),
            )
        )

    # The four fixed models use source coordinates. The turntable changes at
    # runtime, so it must never leave a shadow of a different work behind.
    public = MODELS.parent
    manifest = json.loads((public / "exhibits/manifest.json").read_text("utf-8"))
    for work in manifest["exhibits"]:
        scene = work.get("scene")
        if not scene or work["exhibitId"] in state["rotating"]:
            continue
        placement = scene["placement"]
        if (
            scene["scale"] != 1
            or placement["snap"] != "none"
            or placement["yawOffsetDeg"] != 0
        ):
            raise ValueError(
                f"Apply the runtime transform for {work['exhibitId']} before baking its shadow."
            )
        fixtures.extend(
            read_building(public / scene["modelUrl"].lstrip("/"), caster=True)
        )

    frame_depth = state["PRINT_FINISH"]["depth"]
    for panel in panels:
        angle = panel["rotation"]
        pos = np.array(panel["position"]) + frame_depth * 0.5 * np.array(
            [math.sin(angle), 0, math.cos(angle)]
        )
        box(
            pos,
            (panel["width"], panel["height"], frame_depth),
            trimesh.transformations.rotation_matrix(angle, [0, 1, 0]),
        )
    for model in state["ARCHIVE_MODELS"]:
        x, y, z = model["base"]
        w, h, d = model["size"]
        box((x, y + h / 2, z), (w - 0.03, h, d - 0.03))
    for plinth in state["gamePlinths"].values():
        x, y, z, w, h, d = (
            plinth[k] for k in ("x", "y", "z", "width", "height", "depth")
        )
        box((x, y + h / 2, z), (w, h, d))
    # Simplified shadow casters for the two rails on the long stair in Arrival.tsx.
    for x in [-1.46, 0.36]:
        box(
            (x, 33.365, -16.495),
            (0.07, 0.07, 12.608),
            trimesh.transformations.rotation_matrix(math.atan2(6.99, 10.49), [1, 0, 0]),
        )
    return fixtures, state["ARCHIVE_MODELS"]


def trace_scene(world, fixtures):
    surfaces = [
        o
        for o in world
        if solid(o[0])
        or o[0].startswith(("METAL_", "TEMP_BLOCK", "EXHIBITS_", "LIGHT_GENERIC"))
    ]
    surfaces.extend(fixtures)
    surfaces.sort(key=lambda o: o[0].startswith("LIGHT_GENERIC"))
    sn, sv, sf, _, se = group(surfaces)
    first = next(se[i] for i, n in enumerate(sn) if n.startswith("LIGHT_GENERIC"))
    scene = rtcore_scene.EmbreeScene()
    _geometry = TriangleMesh(scene, sv, sf.astype(np.int32))
    return scene, first


@nb.njit
def raster(xy, width, height):
    """Locate the triangle and barycentric coordinates at each texel centre."""
    ids = np.full(width * height, -1, np.int32)
    bary = np.zeros((width * height, 2), np.float32)
    for idx in range(len(xy)):
        ax, ay = xy[idx, 0, 0], xy[idx, 0, 1]
        bx, by = xy[idx, 1, 0], xy[idx, 1, 1]
        cx, cy = xy[idx, 2, 0], xy[idx, 2, 1]
        det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(det) < 1e-10:
            continue
        for y in range(
            max(0, math.ceil(min(ay, by, cy))),
            min(height, math.floor(max(ay, by, cy)) + 1),
        ):
            for x in range(
                max(0, math.ceil(min(ax, bx, cx))),
                min(width, math.floor(max(ax, bx, cx)) + 1),
            ):
                u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / det
                v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / det
                if u >= -1e-5 and v >= -1e-5 and u + v <= 1.00001:
                    k = y * width + x
                    ids[k] = idx
                    bary[k, 0] = u
                    bary[k, 1] = v
    return ids, bary


@nb.njit(nogil=True)
def launch(offsets, faces, bary, tri, coords, normals, directions):
    """Trace a cosine-weighted hemisphere in the local frame of each surface."""
    rays = np.zeros((len(offsets) * len(directions), 3), np.float32)
    origin = np.empty_like(rays)
    for j, k in enumerate(offsets):
        a, b, c = tri[faces[k]]
        u, v = bary[k]
        nx, ny, nz = normals[a] * (1 - u - v) + normals[b] * u + normals[c] * v
        idist = 1 / max(0.00001, math.sqrt(nx * nx + ny * ny + nz * nz))
        nx *= idist
        ny *= idist
        nz *= idist
        if abs(nz) < 0.985:
            s = 1 / math.sqrt(nx * nx + ny * ny)
            ux, uy, uz = -ny * s, nx * s, 0.0
        else:
            s = 1 / math.sqrt(ny * ny + nz * nz)
            ux, uy, uz = 0.0, -nz * s, ny * s
        vx = ny * uz - nz * uy
        vy = nz * ux - nx * uz
        vz = nx * uy - ny * ux
        ox, oy, oz = coords[a] * (1 - u - v) + coords[b] * u + coords[c] * v
        # Rotate the cosine sample disc about the smooth normal at every texel.
        th = (k * 2.39996322973 + (k // 443) * 1.1737) % 6.283185307
        co, si = math.cos(th), math.sin(th)
        for m in range(len(directions)):
            idx = j * len(directions) + m
            s, t, w = directions[m]
            du = s * co - t * si
            dv = s * si + t * co
            x = du * ux + dv * vx + w * nx
            y = du * uy + dv * vy + w * ny
            z = du * uz + dv * vz + w * nz
            origin[idx, 0] = ox + 0.009 * nx + 0.0007 * x
            origin[idx, 1] = oy + 0.009 * ny + 0.0007 * y
            origin[idx, 2] = oz + 0.009 * nz + 0.0007 * z
            rays[idx, 0] = x
            rays[idx, 1] = y
            rays[idx, 2] = z
    return origin, rays


@nb.njit(nogil=True)
def measure(out, offsets, distance, hits, lightstart, rays):
    n = distance.shape[0] // len(offsets)
    for i, k in enumerate(offsets):
        close = 0.0
        far = 0.0
        lit = 0.0
        for j in range(n):
            q = i * n + j
            d = distance[q]
            close += d / (d + 0.36)
            far += d / (d + 5.4)
            if hits[q] >= lightstart:
                lit += 1
            elif hits[q] < 0:
                lit += max(rays[q, 1], 0) * 0.65
        out[k, 0] = close / n
        out[k, 1] = far / n
        out[k, 2] = math.sqrt(lit / n)


def inward_ceilings(active):
    """Single-sheet stair soffits must face the space below, including in the light bake."""
    flipped = set()
    for name, vertices, triangles, normals in active:
        if not name.startswith("ARCH_CEILING_"):
            continue
        a, b, c = vertices[triangles].transpose(1, 0, 2)
        vertical = np.cross(b - a, c - a)[:, 1]
        if (
            vertical.min() >= -1e-6
            and vertical.max() > 1e-6
            and np.all(normals[:, 1] > 0)
        ):
            normals *= -1
            flipped.add(name)
    return flipped


def write_charts(path, active, uv, names, ends, flipped):
    """One UV per vertex followed by sparse seam patches for galleryDaylight.ts."""
    meta = {}
    parts = []
    byte_count = 0
    for i, name in enumerate(names):
        start, end = ends[i : i + 2]
        xyz = active[i][1]
        idx = active[i][2].ravel()
        pairs = uv[start:end].reshape(-1, 2)
        main = np.zeros((len(xyz), 2), dtype="<u2")
        main[idx] = pairs
        diff = np.flatnonzero(np.any(main[idx] != pairs, axis=1))
        more = np.empty((len(diff), 2), dtype="<u4")
        more[:, 0] = diff
        more[:, 1] = pairs[diff].copy().view("<u4").ravel()
        meta[name] = [len(xyz), len(idx), byte_count, len(diff), name in flipped]
        parts.extend([main.tobytes(), more.tobytes()])
        byte_count += main.nbytes + more.nbytes
    header = json.dumps(meta, separators=(",", ":")).encode("utf8")
    header += b" " * (-len(header) % 4)
    path.write_bytes(len(header).to_bytes(4, "little") + header + b"".join(parts))
    note("chart data", path.stat().st_size)


def tabletop(spec, model, pixels=512):
    """Diffuse falloff and soft shadows under the actual maquette, in display coordinates."""
    w, _, d = spec["size"]
    vertices = Rotation.from_euler("y", spec["yaw"]).apply(model.vertices)
    scene = rtcore_scene.EmbreeScene()
    _geometry = TriangleMesh(
        scene, vertices.astype("f"), np.asarray(model.faces, dtype=np.int32)
    )
    # Each side of the atrium roof contributes a broad patch of daylight.
    lights = [np.array([sx, 8.0, sz]) for sx in (-3, 3) for sz in (-2.3, 2.3)]
    u = (np.arange(pixels) + 0.5) / pixels - 0.5
    X, Z = np.meshgrid(u * w, u * d)
    points = np.column_stack((X.ravel(), np.full(pixels**2, 0.001), Z.ravel())).astype(
        "f"
    )

    def hemisphere(n):
        i = np.arange(n)
        r = np.sqrt((i + 0.5) / n)
        return np.stack(
            (
                r * np.cos(2.39996322973 * i),
                np.sqrt(1 - r * r),
                r * np.sin(2.39996322973 * i),
            ),
            axis=1,
        ).astype("f")

    sky = hemisphere(144)
    disc = hemisphere(24) * [1.6, 0, 1.6]
    light_samples = np.vstack([light + disc for light in lights]).astype("f")
    values = np.empty(len(points), dtype="f")
    for start in range(0, len(points), 1536):
        p = points[start : start + 1536]
        origin = np.repeat(p, len(sky), axis=0)
        dirs = np.tile(sky, (len(p), 1))
        distance = scene.run(origin, dirs, output=1)["tfar"].reshape(len(p), -1)
        near = (0.19 / (0.19 + distance)).mean(axis=1)
        far = (0.9 / (0.9 + distance)).mean(axis=1)
        origin = np.repeat(p, len(light_samples), axis=0)
        rays = np.tile(light_samples, (len(p), 1)) - origin
        occluded = scene.run(origin, rays, output=1)["tfar"].reshape(len(p), -1) < 1
        values[start : start + len(p)] = (
            1 - 0.5 * near - 0.16 * far - 0.20 * occluded.mean(axis=1)
        )
    return ndimage.gaussian_filter(values.reshape(pixels, pixels), 1.35)


def write_tabletops(out_dir, cases):
    """Keep one shared linear texture for all three cases, in archiveInstallation.ts order."""
    source = MODELS / "atrium-studies.glb"
    models = trimesh.load_scene(source, process=False)
    atlas = np.hstack([tabletop(spec, models.geometry[spec["id"]]) for spec in cases])
    path = out_dir / "case-shadows.webp"
    Image.fromarray(np.round(atlas * 255).astype("u1")).save(path, quality=95, method=5)
    note("Tabletops", path, path.stat().st_size)


def pack_prints(out_dir, state):
    """Pack the reduced gallery copies in shelf order, without cropping the artwork."""
    for room, width, height in [("atrium", 960, 600), ("archive", 768, 432)]:
        plates = state[room + "Prints"]
        columns = state[room + "Columns"]
        rows = columns if room == "archive" else math.ceil(len(plates) / columns)
        atlas = Image.new(
            "RGB", (width * columns, height * rows), state["PRINT_FINISH"]["mat"]
        )
        for i, item in enumerate(plates):
            src = MODELS.parent / "exhibits" / item["id"] / item["file"]
            tile = item.get("tile", i)
            cells = item.get("cells", 1)
            w, h = width * cells, height * cells
            margin = 80 if room == "atrium" else 48
            with Image.open(src) as im:
                im.thumbnail((w - margin, h - margin), Image.Resampling.LANCZOS)
                offset = (
                    tile % columns * width + (w - im.width) // 2,
                    tile // columns * height + (h - im.height) // 2,
                )
                atlas.paste(im.convert("RGB"), offset)
        path = out_dir / (room + "-prints.webp")
        atlas.save(path, quality=88, method=6)
        note("Gallery plates", path, path.stat().st_size)


def bake(out_dir, samples):
    world = read_building(MODELS / "space_main.glb")
    active = [o for o in world if solid(o[0])]
    flipped = inward_ceilings(active)
    note("Interior ceilings", sorted(flipped))
    names, coords, tri, normals, ends = group(active)
    state = layout()
    fixtures, cases = extras(state)
    uv, width, height = chart(coords, tri)
    note("Light atlas", width, height, "for", len(active), "surfaces")
    faces, bary = raster(
        uv.astype(np.float64) / 65535 * [width, height] - 0.5, width, height
    )
    offsets = np.flatnonzero(faces >= 0).astype(np.int32)
    output = np.zeros((len(faces), 3), np.float32)
    note("texels", len(offsets))
    scene, first = trace_scene(world, fixtures)
    q = np.arange(samples)
    r = np.sqrt((q + 0.5) / samples)
    dirs = np.array(
        [
            r * np.cos(q * 2.39996322973),
            r * np.sin(q * 2.39996322973),
            np.sqrt(1 - r * r),
        ],
        np.float32,
    ).T.copy()

    def block(offs):
        ori, ray = launch(offs, faces, bary, tri, coords, normals, dirs)
        ret = scene.run(ori, ray, output=1)
        measure(output, offs, ret["tfar"], ret["primID"], first, ray)
        return len(offs)

    # Compile the kernels and commit Embree's scene before distributing independent texels.
    block(offsets[:5])
    size = max(1024, int(333333 // samples))
    with ThreadPoolExecutor(max_workers=7) as pool:
        batches = (offsets[i : i + size] for i in range(0, len(offsets), size))
        for i, n in enumerate(pool.map(block, batches)):
            if i % 100 == 0:
                note(
                    "rays",
                    i * size * samples // 1000000,
                    "M",
                    round(i * size / len(offsets) * 100, 1),
                    "%",
                )
    # Extend chart borders before filtering, so the mip levels cannot sample black seams.
    mask = faces.reshape(height, width) < 0
    nearest = ndimage.distance_transform_edt(
        mask, return_distances=False, return_indices=True
    )
    img = output.reshape(height, width, 3)[tuple(nearest)]
    for ch, blur in enumerate([0.66, 1.1, 1.37]):
        img[:, :, ch] = ndimage.gaussian_filter(img[:, :, ch], blur)
    out_dir.mkdir(parents=True, exist_ok=True)
    write_charts(out_dir / "light-charts.bin", active, uv, names, ends, flipped)
    write_tabletops(out_dir, cases)
    pack_prints(out_dir, state)
    path = out_dir / "room-light.webp"
    Image.fromarray(np.round(np.clip(img * 255, 0, 255)).astype("u1")).save(
        path, quality=92, method=5
    )
    note("Done", path, path.stat().st_size)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=MODELS)
    parser.add_argument(
        "--rays",
        type=int,
        default=512,
        help="Directions per texel (512 for production)",
    )
    args = parser.parse_args()
    if args.rays <= 0:
        parser.error("Use at least one direction per texel.")
    bake(args.output, args.rays)
