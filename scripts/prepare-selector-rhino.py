"""Prepare the saved SPACE selector for Blender without editing the source 3dm.

The object IDs are from the user's 2026-12-01 SPACE.3dm. They deliberately
identify only the newly authored, in-place NURBS, not the original NURBS
studies parked elsewhere in the document. The saved Rhino render meshes
already preserve the curved silhouettes at a small face count.

  python scripts/prepare-selector-rhino.py SOURCE.3dm PROCESSED.3dm MESHES.json
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import rhino3dm as rhino


# The four individual supports have different rest extensions. A starts raised.
PARTS = {
    "bad96547-dcb4-44a4-90a0-2640b054c534": ("ARCH_SELECTOR_CASING_001", "COL_SELECTOR_CASING_001"),
    "677ccea3-e6a0-464f-953c-0fdfd9d38fc0": ("ARCH_SELECTOR_PLATFORM_A_001", "COL_SELECTOR_MOVING_A_001"),
    "3ed5d1d0-c580-4d60-b37e-7e8a0d8386d8": ("ARCH_SELECTOR_PLATFORM_B_001", "COL_SELECTOR_MOVING_B_001"),
    "ef17b20f-79ec-474e-8936-2da9abaddea1": ("ARCH_SELECTOR_PLATFORM_C_001", "COL_SELECTOR_MOVING_C_001"),
    "0d03374e-4ae9-4a27-835d-07b1f7b2be8d": ("ARCH_SELECTOR_PLATFORM_D_001", "COL_SELECTOR_MOVING_D_001"),
    "fff8b65c-a3f6-4a59-8a3c-a9eeb07ee1f5": ("ARCH_SELECTOR_ROTOR_001", "COL_SELECTOR_MOVING_ROTOR_001"),
    "3736e37b-09bf-4746-981b-54a051b25471": ("ARCH_FLOOR_PLASTER_WHITE_001", "COL_FLOOR_001"),
}
MONGOLIA_PLINTH_ID = "b76b73e9-d31e-4aae-a5ca-1a463927d863"
MONGOLIA_COLLIDER_ID = "9b9f6fab-9315-4350-a8d0-276d099bb0ba"


def render_mesh(geometry):
    if isinstance(geometry, rhino.Brep):
        parts = [face.GetMesh(rhino.MeshType.Render) for face in geometry.Faces]
    elif isinstance(geometry, rhino.Extrusion):
        parts = [geometry.GetMesh(rhino.MeshType.Render)]
    elif isinstance(geometry, rhino.Mesh):
        return geometry.Duplicate()
    else:
        raise TypeError(f"Unsupported selector geometry: {type(geometry).__name__}")
    if not parts or any(part is None for part in parts):
        raise ValueError("A selector surface is missing its saved Rhino render mesh")
    mesh = rhino.Mesh()
    for part in parts:
        mesh.Append(part)
    mesh.Compact()
    if not mesh.IsValid or len(mesh.Faces) == 0:
        raise ValueError("Rhino produced an invalid or empty selector mesh")
    return mesh


def attributes_from(source, name, layer_index, source_id):
    attrs = rhino.ObjectAttributes()
    attrs.Name = name
    attrs.LayerIndex = layer_index
    attrs.ObjectColor = source.ObjectColor
    attrs.ColorSource = source.ColorSource
    attrs.MaterialIndex = source.MaterialIndex
    attrs.MaterialSource = source.MaterialSource
    for group in source.GetGroupList() or []:
        attrs.AddToGroup(group)
    attrs.SetUserString("space_source_object_id", source_id)
    return attrs


def mesh_data(mesh):
    vertices = [[v.X, v.Y, v.Z] for v in mesh.Vertices]
    faces = [list(face[:3]) if face[2] == face[3] else list(face) for face in mesh.Faces]
    normals = [[n.X, n.Y, n.Z] for n in mesh.Normals] if len(mesh.Normals) == len(vertices) else []
    uv = [[t.X, t.Y] for t in mesh.TextureCoordinates] if len(mesh.TextureCoordinates) == len(vertices) else []
    return {"vertices": vertices, "faces": faces, "normals": normals, "uv": uv}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("mesh_json", type=Path)
    args = parser.parse_args()
    if args.source.resolve() == args.output.resolve():
        raise ValueError("The source 3dm must be preserved; use a different output path")
    model = rhino.File3dm.Read(str(args.source))
    if model is None:
        raise ValueError("Could not open the saved SPACE 3dm")
    layers = {layer.FullPath: layer.Index for layer in model.Layers}
    objects = {str(obj.Attributes.Id): obj for obj in model.Objects}
    required = set(PARTS) | {MONGOLIA_PLINTH_ID, MONGOLIA_COLLIDER_ID}
    missing = required - objects.keys()
    if missing:
        raise ValueError(f"Saved SPACE geometry has changed; inspect missing object IDs: {sorted(missing)}")

    output_meshes = {}
    for source_id, (visual_name, collision_name) in PARTS.items():
        obj = objects[source_id]
        mesh = render_mesh(obj.Geometry)
        attrs = attributes_from(obj.Attributes, visual_name, obj.Attributes.LayerIndex, source_id)
        collision_layer = layers["COL::FLOOR"] if collision_name == "COL_FLOOR_001" else layers["COL::OTHERS"]
        collision_attrs = attributes_from(obj.Attributes, collision_name, collision_layer, source_id)
        model.Objects.Delete(obj.Attributes.Id)
        model.Objects.AddMesh(mesh, attrs)
        model.Objects.AddMesh(mesh.Duplicate(), collision_attrs)
        output_meshes[visual_name] = mesh_data(mesh)
        output_meshes[collision_name] = mesh_data(mesh)

    # The user moved the existing Mongolia collider and created its new plinth.
    # Restore its stable, unique production name instead of the duplicate 024.
    plinth = objects[MONGOLIA_PLINTH_ID]
    plinth_mesh = render_mesh(plinth.Geometry)
    plinth_attrs = attributes_from(plinth.Attributes, "ARCH_WALL_PLASTER_WHITE_003", plinth.Attributes.LayerIndex, MONGOLIA_PLINTH_ID)
    model.Objects.Delete(plinth.Attributes.Id)
    model.Objects.AddMesh(plinth_mesh, plinth_attrs)
    output_meshes["ARCH_WALL_PLASTER_WHITE_003"] = mesh_data(plinth_mesh)
    output_meshes["COL_WALL_003"] = mesh_data(render_mesh(objects[MONGOLIA_COLLIDER_ID].Geometry))

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.mesh_json.parent.mkdir(parents=True, exist_ok=True)
    if not model.Write(str(args.output), 8):
        raise RuntimeError(f"Could not write {args.output}")
    args.mesh_json.write_text(json.dumps({"objects": output_meshes}, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({"processed": str(args.output), "objects": {
        name: {"vertices": len(data["vertices"]), "faces": len(data["faces"])}
        for name, data in output_meshes.items()
    }}, ensure_ascii=False))


if __name__ == "__main__":
    main()
