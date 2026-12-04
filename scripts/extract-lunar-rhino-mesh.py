"""Extract the saved render meshes from the Lunar Station Rhino source.

The source is opened read-only. Output is one mesh archive per source layer,
in Rhino world coordinates (metres, Z up), and a reproducibility report.
Requires rhino3dm and numpy. No Rhino document is opened or modified.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import time

import numpy as np
import rhino3dm as rhino

GROUPS = {
    "exterior shell": "shell",
    "glass": "glass",
    "interior wall+path": "interior",
    "默认值": "other",
    "图层 01": "layer01",
    "ECO section": "ecology",
    "RSD section": "residence",
    "MFT section": "manufacture",
    "SCN section": "science",
}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def mesh_parts(geometry):
    if isinstance(geometry, rhino.Brep):
        return [face.GetMesh(rhino.MeshType.Render) for face in geometry.Faces]
    if isinstance(geometry, rhino.Extrusion):
        return [geometry.GetMesh(rhino.MeshType.Render)]
    if isinstance(geometry, rhino.Mesh):
        return [geometry]
    return []


def extract(source: Path, out: Path, space_buffers: bool = False) -> None:
    started = time.monotonic()
    original_hash = sha256(source)
    model = rhino.File3dm.Read(str(source))
    if model is None:
        raise RuntimeError(f"Could not read {source}")
    if str(model.Settings.ModelUnitSystem) != "UnitSystem.Meters":
        raise RuntimeError(f"Expected metres, found {model.Settings.ModelUnitSystem}")
    layers = {layer.Index: layer for layer in model.Layers}
    if len(model.InstanceDefinitions):
        raise RuntimeError("This extractor requires expanded geometry; instance definitions found")
    groups = {name: {"vertices": [], "faces": [], "offset": 0, "triangleCount": 0,
                     "objects": 0, "parts": 0, "objectSpans": []}
              for name in GROUPS.values()}
    for index, obj in enumerate(model.Objects):
        if not obj.Attributes.Visible:
            continue
        layer = layers[obj.Attributes.LayerIndex]
        if not layer.Visible:
            continue
        parts = mesh_parts(obj.Geometry)
        if not parts:
            continue
        if layer.Name not in GROUPS:
            raise RuntimeError(f"Unexpected geometry layer: {layer.Name}")
        group = groups[GROUPS[layer.Name]]
        group["objects"] += 1
        start = group["triangleCount"]
        bounds_min = np.full(3, np.inf)
        bounds_max = np.full(3, -np.inf)
        for mesh in parts:
            if mesh is None:
                raise RuntimeError(f"Missing saved render mesh in object {obj.Attributes.Id}")
            vertex_count = len(mesh.Vertices)
            if not vertex_count or not len(mesh.Faces):
                continue
            vertices = np.fromiter((v for point in mesh.Vertices for v in (point.X, point.Y, point.Z)),
                                   dtype=np.float32, count=vertex_count * 3).reshape(-1, 3)
            quad = np.asarray(mesh.Faces, dtype=np.uint32).reshape(-1, 4)
            triangles = np.concatenate((quad[:, :3], quad[quad[:, 2] != quad[:, 3]][:, [0, 2, 3]]))
            if not np.isfinite(vertices).all():
                raise RuntimeError(f"Non-finite geometry in object {obj.Attributes.Id}")
            group["vertices"].append(vertices)
            group["faces"].append(triangles + group["offset"])
            group["offset"] += vertex_count
            group["triangleCount"] += len(triangles)
            group["parts"] += 1
            bounds_min = np.minimum(bounds_min, vertices.min(axis=0))
            bounds_max = np.maximum(bounds_max, vertices.max(axis=0))
        if group["triangleCount"] > start:
            group["objectSpans"].append({"id": str(obj.Attributes.Id), "start": start,
                                         "count": group["triangleCount"] - start,
                                         "min": bounds_min.tolist(), "max": bounds_max.tolist()})
        if index and index % 400 == 0:
            print(f"Processed {index}/{len(model.Objects)} objects", flush=True)
    out.mkdir(parents=True, exist_ok=True)
    report = {"source": str(source), "sourceSha256": original_hash, "sourceBytes": source.stat().st_size,
              "units": "metres", "sourceAxes": "Rhino X/Y horizontal, Z up", "rhino3dm": rhino.__version__,
              "documentObjects": len(model.Objects), "layers": [layer.Name for layer in model.Layers],
              "groups": {}}
    for name, group in groups.items():
        if not group["vertices"]:
            raise RuntimeError(f"Expected nonempty group {name}")
        vertices = np.concatenate(group["vertices"])
        faces = np.concatenate(group["faces"])
        if space_buffers:
            vertices.astype("<f4", copy=False).tofile(out / f"{name}.positions")
            faces.astype("<u4", copy=False).tofile(out / f"{name}.indices")
        else:
            np.savez_compressed(out / f"{name}.npz", vertices=vertices, triangles=faces)
        (out / f"{name}-objects.json").write_text(json.dumps(group["objectSpans"], indent=2), encoding="utf-8")
        source_layer = next(layer for layer, alias in GROUPS.items() if alias == name)
        report["groups"][name] = {"layer": source_layer, "objects": group["objects"], "parts": group["parts"],
                                   "vertices": len(vertices), "triangles": len(faces),
                                   "min": vertices.min(axis=0).tolist(), "max": vertices.max(axis=0).tolist()}
        print(name, json.dumps(report["groups"][name]), flush=True)
    if sha256(source) != original_hash:
        raise RuntimeError("Source changed during extraction")
    report["elapsedSeconds"] = round(time.monotonic() - started, 2)
    (out / "source-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--space-buffers", action="store_true",
                        help="Write raw little-endian arrays for build-lunar-space-from-rhino.mjs")
    args = parser.parse_args()
    extract(args.source, args.output_dir, args.space_buffers)
