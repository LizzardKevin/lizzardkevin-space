"""Apply prepared Rhino selector meshes to a copy of space_main.blend.

Run Blender with the existing source blend open, then pass the mesh JSON and
candidate output paths after --. Only the changed floor, plinth and selector
objects are touched; all other authored materials, meshes and markers survive.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

import bpy
from mathutils import Vector


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mesh_json", type=Path)
    parser.add_argument("blend_output", type=Path)
    parser.add_argument("glb_output", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    objects = json.loads(args.mesh_json.read_text(encoding="utf-8"))["objects"]

    for name in ("ARCH_WALL_PLASTER_WHITE_004", "COL_WALL_004"):
        obj = bpy.data.objects.get(name)
        if obj is None:
            raise ValueError(f"Expected the former Lunar plinth object: {name}")
        bpy.data.objects.remove(obj, do_unlink=True)

    existing_names = {
        "ARCH_FLOOR_PLASTER_WHITE_001", "COL_FLOOR_001",
        "ARCH_WALL_PLASTER_WHITE_003", "COL_WALL_003",
    }
    for name, source in objects.items():
        obj = bpy.data.objects.get(name)
        if name in existing_names and (obj is None or obj.type != "MESH"):
            raise ValueError(f"Expected existing scene mesh {name}")
        if name not in existing_names and obj is not None:
            raise ValueError(f"Selector name already exists: {name}")

        if obj is None:
            mesh = bpy.data.meshes.new(name + "_mesh")
            obj = bpy.data.objects.new(name, mesh)
            collection_name = "COLLISION_HELPERS" if name.startswith("COL_") else "VIS_ARCHITECTURE"
            bpy.data.collections[collection_name].objects.link(obj)
            material_name = "mat_collision_helper_transparent_red" if name.startswith("COL_") else "mat_arch_plaster_warm_white"
            mesh.materials.append(bpy.data.materials[material_name])
        else:
            old_mesh = obj.data
            mesh = bpy.data.meshes.new(name + "_rhino_selector")
            for material in old_mesh.materials:
                mesh.materials.append(material)
            obj.data = mesh
            if old_mesh.users == 0:
                bpy.data.meshes.remove(old_mesh)

        inverse = obj.matrix_world.inverted()
        vertices = [tuple(inverse @ Vector(point)) for point in source["vertices"]]
        mesh.from_pydata(vertices, [], source["faces"])
        mesh.update()
        if not name.startswith("COL_"):
            if source.get("uv"):
                uv = mesh.uv_layers.new(name="UVMap")
                for polygon, old_indices in zip(mesh.polygons, source["faces"]):
                    for loop_index, vertex_index in zip(polygon.loop_indices, old_indices):
                        uv.data[loop_index].uv = source["uv"][vertex_index]
            if source.get("normals"):
                for polygon in mesh.polygons:
                    polygon.use_smooth = True
                mesh.normals_split_custom_set_from_vertices(source["normals"])
        print(f"SELECTOR_MESH {name} vertices={len(mesh.vertices)} faces={len(mesh.polygons)}", flush=True)

    args.blend_output.parent.mkdir(parents=True, exist_ok=True)
    args.glb_output.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(args.blend_output))
    bpy.ops.export_scene.gltf(
        filepath=str(args.glb_output), export_format="GLB", export_materials="EXPORT",
        export_vertex_color="ACTIVE", export_vertex_color_name="Color", export_all_vertex_colors=False,
        export_lights=False, export_cameras=False, export_animations=False,
        export_draco_mesh_compression_enable=False, export_extras=True, export_yup=True,
        use_selection=False, use_visible=False, use_renderable=False, export_apply=False,
    )


if __name__ == "__main__":
    main()
