"""Slice the original Rhino render meshes for the Lunar Station diagrams.

Input archives are produced by extract-lunar-rhino-mesh.py. Slice coordinates
are metres in the original Rhino coordinate system. A separate glass archive
is written in the coordinate convention used by extract-lunar-glazing.py.
"""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

GROUPS = {"shell": 0, "glass": 1, "interior": 2, "other": 2, "layer01": 2,
          "ecology": 2, "residence": 2, "manufacture": 2, "science": 2}
PLANES = {"plan0": ("z", 3.0013), "plan1": ("z", 8.0013),
          "plan2": ("z", 13.0013), "plan3": ("z", 18.0013),
          "section_x": ("x", .0013), "section_y": ("y", .0013),
          "diagonal_a": ("a", .0013), "diagonal_b": ("b", .0013)}


def intersect(triangles, axis, level):
    if axis == "x": values = triangles[:, :, 0] - level
    elif axis == "y": values = triangles[:, :, 1] - level
    elif axis == "z": values = triangles[:, :, 2] - level
    elif axis == "a": values = triangles[:, :, 0] - triangles[:, :, 1] - level
    else: values = triangles[:, :, 0] + triangles[:, :, 1] - level
    crossed = (values.min(axis=1) < 0) & (values.max(axis=1) > 0)
    triangles, values = triangles[crossed], values[crossed]
    if not len(triangles): return np.empty((0, 4), np.float32)
    points, masks = [], []
    for a, b in ((0, 1), (1, 2), (2, 0)):
        va, vb = values[:, a], values[:, b]
        hit = ((va < 0) & (vb > 0)) | ((vb < 0) & (va > 0))
        ratio = np.divide(-va, vb-va, out=np.zeros_like(va), where=hit)
        points.append(triangles[:, a] + ratio[:, None] * (triangles[:, b] - triangles[:, a]))
        masks.append(hit)
    points, masks = np.stack(points, axis=1), np.stack(masks, axis=1)
    valid = masks.sum(axis=1) == 2
    points = points[valid][masks[valid]].reshape(-1, 2, 3)
    if axis == "z": result = points[:, :, [0, 1]]
    elif axis == "x": result = points[:, :, [1, 2]]
    elif axis == "y": result = points[:, :, [0, 2]]
    elif axis == "a": result = np.stack(((points[:, :, 0]+points[:, :, 1])/np.sqrt(2), points[:, :, 2]), axis=2)
    else: result = np.stack(((points[:, :, 0]-points[:, :, 1])/np.sqrt(2), points[:, :, 2]), axis=2)
    return result.reshape(-1, 4).astype(np.float32)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mesh-dir", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--glass-input", required=True, type=Path)
    args = parser.parse_args()
    lines = {name: [] for name in PLANES}
    categories = {name: [] for name in PLANES}
    for group, category in GROUPS.items():
        with np.load(args.mesh_dir / f"{group}.npz") as data:
            triangles = data["vertices"][data["triangles"]]
        if group == "glass":
            legacy = triangles.copy() * 100
            legacy[:, :, :2] -= 3000
            np.savez_compressed(args.glass_input, triangles=legacy,
                                triangle_categories=np.ones(len(legacy), dtype=np.uint8))
        for name, (axis, level) in PLANES.items():
            segments = intersect(triangles, axis, level)
            lines[name].append(segments)
            categories[name].append(np.full(len(segments), category, dtype=np.uint8))
        print(group, len(triangles), flush=True)
    result = {}
    for name in PLANES:
        result[name] = np.concatenate(lines[name])
        result[name + "_cat"] = np.concatenate(categories[name])
        print(name, len(result[name]), 'glass', int((result[name + '_cat'] == 1).sum()), flush=True)
    np.savez_compressed(args.output, **result)


if __name__ == "__main__":
    main()
