"""Project nearby glass behind two section cuts.

Input is a geometry NPZ containing triangles in the legacy Unreal-centimetre
coordinate convention and their material categories. The Rhino slicing script
can generate this input from the new source. The result keeps glazing within a
shallow band behind each cut.
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "docs/assets/lunar-station/glazing-context.npz"


def clip(points, distances, limit, keep_greater):
    result, result_distances = [], []
    for i, current in enumerate(points):
        previous = points[i-1]
        d0, d1 = distances[i-1], distances[i]
        inside0 = d0 >= limit if keep_greater else d0 <= limit
        inside1 = d1 >= limit if keep_greater else d1 <= limit
        if inside0 != inside1:
            fraction = (limit-d0)/(d1-d0)
            result.append(previous + fraction*(current-previous))
            result_distances.append(limit)
        if inside1:
            result.append(current)
            result_distances.append(d1)
    return result, result_distances


def project(triangles, diagonal, depth):
    root2 = math.sqrt(2)
    distances = ((triangles[:, :, 0] - triangles[:, :, 1]) if diagonal == "a"
                 else (triangles[:, :, 0] + triangles[:, :, 1] + 6000)) / (100*root2)
    mask = ((distances.max(axis=1) >= 0) & (distances.min(axis=1) <= depth)
            & (triangles[:, :, 2].max(axis=1) > -1000) & (triangles[:, :, 2].min(axis=1) < 4300))
    projected = []
    for triangle, distance in zip(triangles[mask], distances[mask]):
        points, d = clip(list(triangle), list(distance), 0, True)
        if len(points) < 3:
            continue
        points, _ = clip(points, d, depth, False)
        if len(points) < 3:
            continue
        points = np.asarray(points)
        u = ((points[:, 0] + points[:, 1] + 6000) if diagonal == "a"
             else (points[:, 0] - points[:, 1])) / (100*root2)
        vertices = np.column_stack((u, points[:, 2]/100))
        for i in range(1, len(vertices)-1):
            tri = vertices[[0, i, i+1]]
            a, b = tri[1]-tri[0], tri[2]-tri[0]
            cross = a[0]*b[1] - a[1]*b[0]
            if abs(cross) < 0.08:
                continue
            if cross < 0:
                tri = tri[[0, 2, 1]]
            projected.append(tri)
    return np.asarray(projected, dtype=np.float32).reshape(-1, 3, 2)


def glass_edges(triangles):
    normals = np.cross(triangles[:, 1]-triangles[:, 0], triangles[:, 2]-triangles[:, 0])
    lengths = np.linalg.norm(normals, axis=1)
    normals /= np.maximum(lengths[:, None], 1e-12)
    edges = np.concatenate((triangles[:, [0, 1]], triangles[:, [1, 2]], triangles[:, [2, 0]]))
    edge_normals = np.tile(normals, (3, 1))
    quantized = np.rint(edges * 10).astype(np.int64)
    a, b = quantized[:, 0], quantized[:, 1]
    swap = ((a[:, 0] > b[:, 0]) | ((a[:, 0] == b[:, 0]) & (a[:, 1] > b[:, 1]))
            | ((a[:, 0] == b[:, 0]) & (a[:, 1] == b[:, 1]) & (a[:, 2] > b[:, 2])))
    quantized[swap] = quantized[swap, ::-1]
    _, inverse, counts = np.unique(quantized.reshape(-1, 6), axis=0, return_inverse=True, return_counts=True)
    order = np.argsort(inverse, kind="stable")
    starts = np.cumsum(counts) - counts
    first = order[starts]
    shared = counts > 1
    second = order[starts[shared]+1]
    dot = np.abs((edge_normals[first[shared]] * edge_normals[second]).sum(axis=1))
    keep = counts == 1
    keep[shared] = dot < math.cos(math.radians(18))
    return edges[first[keep]]


def project_edges(edges, diagonal, depth):
    root2 = math.sqrt(2)
    distance = ((edges[:, :, 0] - edges[:, :, 1]) if diagonal == "a"
                else (edges[:, :, 0] + edges[:, :, 1] + 6000)) / (100*root2)
    delta = distance[:, 1] - distance[:, 0]
    parallel = np.abs(delta) < 1e-9
    safe_delta = np.where(parallel, 1, delta)
    at_zero = -distance[:, 0] / safe_delta
    at_depth = (depth-distance[:, 0]) / safe_delta
    lo = np.maximum(0, np.minimum(at_zero, at_depth))
    hi = np.minimum(1, np.maximum(at_zero, at_depth))
    lo[parallel], hi[parallel] = 0, 1
    valid = (lo <= hi) & (~parallel | ((distance[:, 0] >= 0) & (distance[:, 0] <= depth)))
    start, change = edges[:, 0], edges[:, 1]-edges[:, 0]
    clipped = np.stack((start+lo[:, None]*change, start+hi[:, None]*change), axis=1)[valid]
    u = ((clipped[:, :, 0] + clipped[:, :, 1] + 6000) if diagonal == "a"
         else (clipped[:, :, 0] - clipped[:, :, 1])) / (100*root2)
    projected = np.stack((u, clipped[:, :, 2]/100), axis=2)
    length = np.linalg.norm(projected[:, 1]-projected[:, 0], axis=1)
    relevant = ((length > 0.5) & (projected[:, :, 1].max(axis=1) > -10)
                & (projected[:, :, 1].min(axis=1) < 43))
    return projected[relevant].astype(np.float32)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--depth", type=float, default=25, help="metres behind the cut")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    with np.load(args.source) as source:
        glass = source["triangles"][source["triangle_categories"] == 1]
    edges = glass_edges(glass)
    context = {}
    for diagonal in ("a", "b"):
        context[f"diagonal_{diagonal}"] = project(glass, diagonal, args.depth)
        context[f"diagonal_{diagonal}_edges"] = project_edges(edges, diagonal, args.depth)
    np.savez_compressed(args.output, **context)
    print({name: len(triangles) for name, triangles in context.items()})


if __name__ == "__main__":
    main()
