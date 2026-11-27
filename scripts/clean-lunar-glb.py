"""Remove zero-area triangles after mesh simplification, retaining layers."""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import trimesh

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("input", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
scene = trimesh.load(args.input, force="scene", process=False)
removed = 0
for name, mesh in scene.geometry.items():
    triangles = np.asarray(mesh.vertices)[np.asarray(mesh.faces)]
    double_area = np.linalg.norm(np.cross(triangles[:, 1]-triangles[:, 0], triangles[:, 2]-triangles[:, 0]), axis=1)
    keep = np.isfinite(double_area) & (double_area >= 2e-12)
    removed += int((~keep).sum())
    mesh.update_faces(keep)
    mesh.remove_unreferenced_vertices()
args.output.write_bytes(scene.export(file_type="glb"))
print(f"Removed {removed} degenerate triangles from {len(scene.geometry)} named groups")
