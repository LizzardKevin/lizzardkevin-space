"""Extract station render meshes from the private original Rhino file.

Requires numpy and rhino3dm. Run with --source and --output-dir, then pass
that temporary directory to scripts/build-antarctic-station.mjs. The source
is read-only and the extraction contains render geometry, without source assets.
"""
from __future__ import annotations

import argparse
from hashlib import file_digest
import json
from pathlib import Path

import numpy as np
import rhino3dm as rhino


SOURCE_SHA256 = "f0f3821bfa19329365d75c95fd83067bbed62b63633412deed3510adfeb4f435"
METRES_PER_FOOT = 0.3048

# The render and remote working copies share the same material names. These
# bounds select the rendered campus in Rhino feet without the snow panorama.
CAMPUS_MIN = np.array([-250, -360, 460])
CAMPUS_MAX = np.array([600, 900, 650])

FINISHES = {
    "/Steel Brushed white": "silver_buildings",
    "/Metal Painted Bumpy Blue 5cm": "blue_roofs",
    "/strip facade": "blush_facade",
    "/Concrete Simple D01 200cm": "foundations",
    "/Carpaint Matte Black": "supports",
    "/Steel Polished": "steel_details",
    "/Carpaint Simple White": "station_details",
    "/Carpaint Matte White Pearl": "station_details",
    "/Glass": "windows",
    "/Glass_Window_Neutral": "windows",
    "/plastic film": "glazed_panels",
    "": "station_details",
}


def render_parts(geometry):
    if isinstance(geometry, rhino.Brep):
        return [face.GetMesh(rhino.MeshType.Render) for face in geometry.Faces]
    return [geometry.GetMesh(rhino.MeshType.Render)]


def mesh_arrays(parts):
    positions, triangles = [], []
    offset = 0
    for part in parts:
        if part is None:
            raise ValueError("Missing saved Rhino render mesh")
        vertices = np.array([(point.X, point.Y, point.Z) for point in part.Vertices], dtype=np.float64)
        if not len(vertices) or not len(part.Faces):
            continue
        quad = np.asarray(part.Faces, dtype=np.uint32).reshape(-1, 4)
        triangles.append(np.concatenate((quad[:, :3], quad[quad[:, 2] != quad[:, 3]][:, [0, 2, 3]])) + offset)
        positions.append(vertices)
        offset += len(vertices)

    vertices = np.concatenate(positions) * METRES_PER_FOOT
    faces = np.concatenate(triangles)
    # Weld the independently cached Brep face seams and remove coincident faces.
    vertices, remap = np.unique(np.round(vertices, 5), axis=0, return_inverse=True)
    faces = remap[faces]
    distinct = (faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])
    faces = faces[distinct]
    _, unique = np.unique(np.sort(faces, axis=1), axis=0, return_index=True)
    faces = faces[np.sort(unique)]
    used, remap = np.unique(faces, return_inverse=True)
    return vertices[used], remap.reshape(-1, 3)


def extract(source, output):
    with source.open("rb") as stream:
        source_hash = file_digest(stream, "sha256").hexdigest()
    if source_hash != SOURCE_SHA256:
        raise ValueError("The campus selection requires the original proposed station render revision")
    document = rhino.File3dm.Read(str(source))
    if document is None or document.Settings.ModelUnitSystem != rhino.UnitSystem.Feet:
        raise ValueError("Expected a readable Rhino document in feet")
    layers = {layer.Index: layer for layer in document.Layers}
    positions, triangles, spans = [], [], []
    vertex_start = triangle_start = 0
    for item in document.Objects:
        attributes = item.Attributes
        geometry = item.Geometry
        # The truck is a render prop. The actual buildings use Breps/extrusions.
        if not isinstance(geometry, (rhino.Brep, rhino.Extrusion)):
            continue
        if not attributes.Visible or not layers[attributes.LayerIndex].Visible:
            continue
        center = geometry.GetBoundingBox().Center
        center = np.array([center.X, center.Y, center.Z])
        if np.any(center < CAMPUS_MIN) or np.any(center > CAMPUS_MAX):
            continue
        index = attributes.MaterialIndex
        material = document.Materials[index].Name if index >= 0 else ""
        if material == "/Advanced Snow":
            continue

        points, faces = mesh_arrays(render_parts(geometry))
        positions.append(points)
        triangles.append(faces)
        spans.append({
            "id": str(attributes.Id), "material": material, "finish": FINISHES[material],
            "vertexStart": vertex_start, "vertices": len(points),
            "triangleStart": triangle_start, "triangles": len(faces),
        })
        vertex_start += len(points)
        triangle_start += len(faces)

    output.mkdir(parents=True, exist_ok=True)
    np.concatenate(positions).astype("<f4").tofile(output / "positions.bin")
    np.concatenate(triangles).astype("<u4").tofile(output / "triangles.bin")
    (output / "source.json").write_text(json.dumps({
        "file": source.name, "sha256": source_hash, "rhino3dm": rhino.__version__, "objects": spans,
    }, indent=2) + "\n", encoding="utf-8")
    print(f"Extracted {len(spans):,} station objects with {triangle_start:,} source triangles")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    args = parser.parse_args()
    extract(args.source, args.output_dir)
