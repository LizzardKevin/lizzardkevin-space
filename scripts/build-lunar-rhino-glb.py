"""Build layered web GLBs from extracted Lunar Station Rhino render meshes.

Requires numpy, trimesh and fast-simplification. The source archives are left
untouched. Rhino XYZ metres become glTF (X, Z + 10, -Y), keeping the station
base at Y=0. The focus copy clips only the distant end of the connector.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import fast_simplification
import numpy as np
import trimesh

GROUPS = {
    # group: (target triangle count, material)
    "shell": (32000, "Shell"),
    "glass": (75000, "Glazing"),
    "interior": (270000, "Structure and floors"),
    "other": (25000, "Structure and floors"),
    "layer01": (9000, "Structure and floors"),
    "ecology": (8000, "Structure and floors"),
    "residence": (8000, "Structure and floors"),
    "manufacture": (6500, "Structure and floors"),
    "science": (8000, "Structure and floors"),
}


def optimize(vertices: np.ndarray, faces: np.ndarray, target: int):
    # Cached Brep faces are independent meshes. Weld identical positions within
    # each semantic layer before simplifying, then discard degenerate triangles.
    used, reindex = np.unique(faces.reshape(-1), return_inverse=True)
    vertices = vertices[used]
    faces = reindex.reshape(-1, 3)
    vertices, inverse = np.unique(vertices, axis=0, return_inverse=True)
    faces = inverse[faces].astype(np.int32)
    faces = faces[(faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])]
    if len(faces) > target:
        vertices, faces = fast_simplification.simplify(vertices, faces, target_count=target,
                                                       agg=5, preserve_border=True)
    return np.asarray(vertices, dtype=np.float32), np.asarray(faces, dtype=np.uint32)


def material(name: str):
    glass = name == "Glazing"
    return trimesh.visual.material.PBRMaterial(
        name=name,
        baseColorFactor=[.64, .78, .83, .34] if glass else [.83, .84, .82, 1.0],
        metallicFactor=0.0, roughnessFactor=.22 if glass else .8,
        alphaMode="BLEND" if glass else "OPAQUE", doubleSided=True,
    )


def export(groups, output: Path, focus: bool):
    scene = trimesh.Scene(base_frame="LunarStation")
    stats = {}
    for group, (vertices, faces) in groups.items():
        if focus:
            # The full connector is retained in the placeable GLB. The work
            # detail crops its distant end to keep the station centred.
            keep = vertices[faces][:, :, 0].mean(axis=1) <= 110
            faces = faces[keep]
        mesh = trimesh.Trimesh(vertices=vertices, faces=faces, process=False)
        mesh.remove_unreferenced_vertices()
        mesh.visual = trimesh.visual.TextureVisuals(material=material(GROUPS[group][1]))
        scene.add_geometry(mesh, node_name=f"LunarStation_{group}", geom_name=group)
        stats[group] = {"vertices": len(mesh.vertices), "triangles": len(mesh.faces)}
    output.write_bytes(scene.export(file_type="glb"))
    return stats


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mesh-dir", required=True, type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--interior-min-feature", type=float, default=1.0,
                        help="Omit isolated interior details smaller than this size in metres")
    args = parser.parse_args()
    args.output_dir.mkdir(parents=True, exist_ok=True)
    groups, processing = {}, {}
    for group, (target, _) in GROUPS.items():
        data = np.load(args.mesh_dir / f"{group}.npz")
        raw_vertices, raw_faces = data["vertices"], data["triangles"]
        filtered_faces = raw_faces
        omitted = 0
        if group == "interior" and args.interior_min_feature > 0:
            spans = json.loads((args.mesh_dir / f"{group}-objects.json").read_text(encoding="utf-8"))
            selected = np.ones(len(raw_faces), dtype=bool)
            for item in spans:
                extent = np.asarray(item["max"]) - np.asarray(item["min"])
                if float(extent.max()) < args.interior_min_feature:
                    selected[item["start"]:item["start"] + item["count"]] = False
                    omitted += 1
            filtered_faces = raw_faces[selected]
        vertices, faces = optimize(raw_vertices, filtered_faces, target)
        # Preserve the original model's handedness with an orientation-
        # preserving Rhino Z-up -> glTF Y-up rotation.
        vertices = vertices[:, [0, 2, 1]].copy()
        vertices[:, 1] += 10
        vertices[:, 2] *= -1
        groups[group] = (vertices, faces)
        processing[group] = {"sourceVertices": len(raw_vertices), "sourceTriangles": len(raw_faces),
                             "omittedSmallObjects": omitted, "trianglesAfterDetailFilter": len(filtered_faces),
                             "vertices": len(vertices), "triangles": len(faces),
                             "boundsMin": vertices.min(axis=0).tolist(), "boundsMax": vertices.max(axis=0).tolist()}
        print(group, json.dumps(processing[group]), flush=True)
    full = export(groups, args.output_dir / "lunar_station_lowpoly.glb", False)
    focus = export(groups, args.output_dir / "focus_arch_lunar_station.glb", True)
    (args.output_dir / "optimization-report.json").write_text(
        json.dumps({"processing": processing, "full": full, "focus": focus}, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
