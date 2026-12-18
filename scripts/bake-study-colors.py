"""Restore the archive model's vertex colours from the game's ten textured props.

Pass the original "scene_office room/tripo res" directory. Use the same Python
dependencies as prepare-archive-models.py (scripts/requirements-gallery.txt).
"""

import argparse
from io import BytesIO
from pathlib import Path
import runpy

import numpy as np
import trimesh


MODEL = Path(__file__).resolve().parents[1] / "apps/web/public/exhibits/game_detective_study/study.glb"
# The original placement export is ordered by Unity object name. Two instances
# of the same cabinet flank the room. Blender split some vertices at seams,
# but the order of the triangle corners survived the export.
INSTANCES = (1, 2, 3, 3, 4, 5, 6, 7, 8, 9, 10)


def sample_diffuse(mesh):
    image = mesh.visual.material.baseColorTexture
    rgb = np.asarray(image.convert("RGB"))
    srgb = np.arange(256) / 255
    linear = np.where(srgb <= .04045, srgb / 12.92, ((srgb + .055) / 1.055) ** 2.4)

    uv = mesh.visual.uv[mesh.faces].copy()
    uv[..., 1] = 1 - uv[..., 1]
    xy = uv * image.size - .5
    # Sample just inside each triangle so the atlas padding at UV seams
    # doesn't bleed into bevels. Give broad faces part of the footprint.
    delta = xy.mean(axis=1, keepdims=True) - xy
    offset = delta / np.maximum(1, np.linalg.norm(delta, axis=2, keepdims=True))

    def bilinear(p):
        p = np.clip(p, 0, np.array(image.size) - 1.000001)
        x, y = p.astype(int).transpose(2, 0, 1)
        u, v = (p - np.floor(p)).transpose(2, 0, 1)
        top = linear[rgb[y, x]] * (1 - u[..., None]) + linear[rgb[y, x + 1]] * u[..., None]
        bottom = linear[rgb[y + 1, x]] * (1 - u[..., None]) + linear[rgb[y + 1, x + 1]] * u[..., None]
        return top * (1 - v[..., None]) + bottom * v[..., None]

    return .6 * bilinear(xy + offset) + .4 * bilinear(xy + .38 * delta)


def bake_study(source):
    scene = trimesh.load_scene(MODEL, process=False)
    room = scene.geometry["DetectiveStudy"]
    colors = np.zeros_like(room.vertices)
    weights = np.zeros(len(room.vertices))
    start = 0
    for number in INSTANCES:
        path, = source.glob(f"{number:02}_*.glb")
        prop = trimesh.load_mesh(path, process=False)
        stop = start + len(prop.faces)
        faces = room.faces[start:stop]
        # Require every source corner to agree with the existing placement
        # under a single transform. Never fit a different prop by proximity.
        source_xyz = prop.triangles.reshape(-1, 3)
        placed = room.vertices[faces].reshape(-1, 3)
        basis = np.column_stack((source_xyz, np.ones(len(source_xyz))))
        placement = np.linalg.lstsq(basis, placed, rcond=None)[0]
        if not np.allclose(basis @ placement, placed, atol=1e-6, rtol=0):
            raise ValueError(f"Check the original Unity instance and triangle order for {path.name}")
        weight = np.sqrt(prop.area_faces[:, None])
        np.add.at(colors, faces, sample_diffuse(prop) * weight[..., None])
        np.add.at(weights, faces, weight)
        start = stop
    if start != len(room.faces) or np.any(weights <= 0):
        raise ValueError("Every study vertex must have a matching original material sample")
    visibility = runpy.run_path(str(Path(__file__).with_name("prepare-archive-models.py")))["bake"]
    light = visibility(room.vertices, room.faces)
    diffuse = colors / weights[:, None] * light[:, None]
    room.visual.vertex_colors = np.clip(np.rint(diffuse * 255), 0, 255).astype("u1")
    # These two keys are added by the importer and were absent on the prop.
    room.metadata.pop("units", None)
    room.metadata.pop("from_gltf_primitive", None)
    result = trimesh.exchange.gltf.export_glb(scene, include_normals=False)
    exported = trimesh.load_scene(BytesIO(result), file_type="glb", process=False).geometry["DetectiveStudy"]
    if not np.array_equal(exported.vertices, room.vertices) or not np.array_equal(exported.faces, room.faces):
        raise ValueError("The study bake may change colours only. Check the exporter and original placement.")
    if not np.array_equal(exported.visual.vertex_colors, room.visual.vertex_colors):
        raise ValueError("Export the original diffuse samples as the model's vertex colours")
    MODEL.write_bytes(result)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    bake_study(parser.parse_args().source)
