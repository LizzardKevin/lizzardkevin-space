"""Rebuild the gallery model from the detailed, support-free Mongolia City GLB.

Run with Blender in background mode:
  blender --background --python scripts/build-mongolia-city-blender.py -- detailed.glb output.glb

The source is the separately simplified visual-source GLB, from which the
added support was excluded before decimation. The asset is placed on the
gallery's ARCH_WALL_PLASTER_WHITE_003 plinth; its baked point cloud is separate.
"""
from __future__ import annotations

import argparse
from pathlib import Path
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector


def make_material(name, color, roughness, alpha=1.0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Alpha"].default_value = alpha
    material.diffuse_color = (*color, alpha)
    if alpha < 1:
        material.surface_render_method = "DITHERED"
    return material


def material_category(material):
    if not material:
        return 0
    name = material.name.lower()
    rgba = material.diffuse_color
    if any(part in name for part in ("glass", "glazing", "handrail", "core")) and (
        rgba[3] < .99 or "glaz" in name or "glass" in name
    ):
        return 1
    if name.startswith(("g1", "g2")) or (name.startswith("plaster") and rgba[0] > .9 and rgba[1] < .85):
        return 2
    if max(rgba[:3]) < .40 or "mullion dark" in name:
        return 3
    return 0


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    bpy.ops.import_scene.gltf(filepath=str(args.source))
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if len(meshes) != 1:
        raise ValueError(f"Expected the detailed single-mesh source, found {len(meshes)} meshes")
    obj = meshes[0]
    obj.name = "MongoliaCity_rebuilt"
    bpy.context.scene["exhibitHoverIntensity"] = .08
    mesh = obj.data

    # The supplied particle/visual source excludes the added support entirely.
    # Its original buildings still extend below the former support's top;
    # trim only that previously hidden portion so the visible city rests flat
    # on the display plinth. The original source GLB remains untouched.
    mesh.transform(obj.matrix_world)
    obj.parent = None
    obj.matrix_world = Matrix.Identity(4)
    support_top = 195.0664520263672 - 171.596416406452
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.bisect_plane(
        bm,
        geom=list(bm.verts) + list(bm.edges) + list(bm.faces),
        dist=1e-5,
        plane_co=(0, 0, support_top),
        plane_no=(0, 0, 1),
        clear_inner=True,
        clear_outer=False,
    )
    loose = [vertex for vertex in bm.verts if not vertex.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(mesh)
    bm.free()

    palette = [
        make_material("City_shell", (.84, .86, .83), .82),
        make_material("City_glazing", (.62, .70, .69), .48, .52),
        make_material("City_ground", (.68, .72, .69), .9),
        make_material("City_dark_details", (.47, .52, .50), .75),
    ]
    mapping = np.array([material_category(m) for m in mesh.materials], dtype=np.int32)
    indices = np.empty(len(mesh.polygons), dtype=np.int32)
    mesh.polygons.foreach_get("material_index", indices)
    remapped = mapping[indices]
    mesh.materials.clear()
    for material in palette:
        mesh.materials.append(material)
    mesh.polygons.foreach_set("material_index", remapped)
    mesh.update()

    # The previous view used +90° around Blender Z. Seen from above, rotating
    # a further 120° clockwise gives -30°. Refit the rotated footprint inside
    # the plinth and center it; this requires a small uniform scale reduction.
    mesh.transform(Matrix.Rotation(-np.pi / 6, 4, "Z"))
    coordinates = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get("co", coordinates)
    coordinates = coordinates.reshape(-1, 3)
    lower, upper = coordinates.min(axis=0), coordinates.max(axis=0)
    plinth_size = 3.9342727661132812
    scale = (plinth_size - .12) / max(upper[0] - lower[0], upper[1] - lower[1])
    center = (lower + upper) / 2
    # The saved 2026-12-01 Rhino update moves the city plinth to the middle.
    x, y, z = -19.763263702392578, 22.226776123046875, -9.197892427444458
    placement = Matrix.Translation(Vector((x - center[0] * scale, -z - center[1] * scale, y - lower[2] * scale)))
    mesh.transform(placement @ Matrix.Scale(scale, 4))
    mesh.update()
    print(f"CITY_REBUILD scale={scale:.9f} cut={support_top:.6f} triangles={len(mesh.polygons)}")
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    args.output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(args.output), export_format="GLB", use_selection=True,
                              export_apply=True, export_yup=True, export_materials="EXPORT", export_extras=True)


if __name__ == "__main__":
    main()
