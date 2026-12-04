"""Export the full-size Lunar Rhino surface reference for local gallery comparisons."""
import argparse
import json
from pathlib import Path
import struct

import numpy as np
import trimesh


REPO = Path(__file__).resolve().parents[1]
DISPLAY = REPO / "apps/web/public/exhibits/arch_lunar_station/space_arch_lunar_station.glb"
REPORT = REPO / "docs/assets/lunar-station/space-mesh-report.json"


def read_layout():
    """Only read the scene JSON for names, PBR factors and the selector A transform."""
    with DISPLAY.open("rb") as stream:
        magic, version, _, length, chunk = struct.unpack("<4sIIII", stream.read(20))
        if (magic, version, chunk) != (b"glTF", 2, 0x4E4F534A):
            raise ValueError("Expected a GLB with an initial JSON chunk")
        layout = json.loads(stream.read(length))
    return layout


def cabin_faces(staging, count):
    mask = np.zeros(count, dtype=bool)
    spans = json.loads((staging / "interior-objects.json").read_text(encoding="utf-8"))
    for span in spans:
        low, high = np.array(span["min"]), np.array(span["max"])
        x, y, z = (high + low) / 2
        if x > 0 and y < 0 and abs(np.hypot(x, y) - 70.7) < 2 and 6 < z < 11 and max(high - low) < 3:
            mask[span["start"]:span["start"] + span["count"]] = True
    return mask


def export_reference(staging, output):
    report = json.loads(REPORT.read_text(encoding="utf-8"))
    source = json.loads((staging / "source-report.json").read_text(encoding="utf-8"))
    if source["sourceSha256"] != report["sourceSha256"] or source["units"] != "metres":
        raise ValueError("The staged Rhino source differs from the reference asset report")
    if output.suffix.lower() != ".glb" or output.resolve() in {DISPLAY.resolve(), Path(source["source"]).resolve()}:
        raise ValueError("Choose a separate local reference output")
    layout = read_layout()
    parent = next(n for n in layout["nodes"] if n["name"] == "LunarStation_Placed_On_Plinth")
    scene = trimesh.Scene(base_frame=parent["name"])
    assignments = {}
    total = 0
    for child in parent["children"]:
        node = layout["nodes"][child]
        group = node["name"].removeprefix("LunarStation_")
        layer = "interior" if group == "cabins" else group
        attrs = source["groups"][layer]
        vertices = np.fromfile(staging / f"{layer}.positions", dtype="<f4").reshape(attrs["vertices"], 3)
        faces = np.fromfile(staging / f"{layer}.indices", dtype="<u4").reshape(attrs["triangles"], 3)
        if layer == "interior":
            cabin_mask = cabin_faces(staging, len(faces))
            faces = faces[cabin_mask if group == "cabins" else ~cabin_mask]
        vertices = vertices[:, [0, 2, 1]].copy()
        vertices[:, 1] += 10
        vertices[:, 2] *= -1
        mesh = trimesh.Trimesh(vertices=vertices, faces=faces, process=False)
        mesh.remove_unreferenced_vertices()
        scene.add_geometry(mesh, node_name=node["name"], geom_name=group)
        assignments[group] = layout["meshes"][node["mesh"]]["primitives"][0]["material"]
        total += len(faces)
    if total != report["sourceTriangles"]:
        raise ValueError(f"Expected all source triangles, found {total}")

    def apply_layout(tree):
        tree["materials"] = layout["materials"]
        for mesh in tree["meshes"]:
            for primitive in mesh["primitives"]:
                primitive["material"] = assignments[mesh["name"]]
        exported_scene = tree["scenes"][tree["scene"]]
        root = dict(parent, children=exported_scene["nodes"])
        exported_scene["nodes"] = [len(tree["nodes"])]
        tree["nodes"].append(root)

    glb = trimesh.exchange.gltf.export_glb(scene, include_normals=True, tree_postprocessor=apply_layout)
    output.write_bytes(glb)
    print(f"Wrote {total:,} source triangles in {len(assignments)} material groups to {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mesh-dir", type=Path, required=True, help="Output of the Rhino extractor with --space-buffers")
    parser.add_argument("--output", type=Path, required=True, help="Private reference GLB destination")
    args = parser.parse_args()
    export_reference(args.mesh_dir, args.output)
