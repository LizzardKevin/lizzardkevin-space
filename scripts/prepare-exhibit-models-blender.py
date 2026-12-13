"""Generate SPACE and Focus exhibit GLBs with Blender Decimate.

Called by scripts/prepare-exhibit-models.mjs:

  blender --background --python scripts/prepare-exhibit-models-blender.py -- source.glb exhibit_id out_dir
"""

from __future__ import annotations

import json
import math
import re
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector


MODEL_TARGET_TRIANGLES = {
    "space": 50_000,
    "focus": 150_000,
}

TREEHABITAT_SHARED_MATERIAL_EXHIBIT_IDS = {
    "arch_treehabitat",
    "arch_uabb_exhibit",
    "arch_3d_printing_architecture",
}
METAL_NODES = re.compile(r"MODEL_METAL_\d+")
SPACE_DETAIL_SLOTS = {
    "arch_uabb_exhibit": ("Exhibit_metal", METAL_NODES),
    "arch_3d_printing_architecture": ("Exhibit_metal", METAL_NODES),
}
TREEHABITAT_GLASS_NAMES = (
    "model glass",
    "model_glass",
    "model-glass",
    "glass",
    "window",
    "glazing",
    "pane",
    "transparent",
    "translucent",
)

TREEHABITAT_MATERIAL_SPECS = {
    "mat_treehabitat_white_matte": {
        "base_color": (0.96, 0.96, 0.94, 1.0),
        "metallic": 0.0,
        "roughness": 0.82,
        "alpha": 1.0,
        "blend_method": "OPAQUE",
    },
    "mat_treehabitat_glass_frosted": {
        "base_color": (0.68, 0.70, 0.70, 0.40),
        "metallic": 0.0,
        "roughness": 0.68,
        "alpha": 0.40,
        "blend_method": "BLEND",
    },
}
DEFAULT_MATTE_MATERIAL_SPEC = {
    "base_color": (0.88, 0.88, 0.86, 1.0),
    "metallic": 0.0,
    "roughness": 0.78,
    "alpha": 1.0,
    "blend_method": "OPAQUE",
}


def clear_scene() -> None:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for collection in (
        bpy.data.meshes,
        bpy.data.materials,
        bpy.data.images,
        bpy.data.lights,
        bpy.data.cameras,
    ):
        for item in list(collection):
            if item.users == 0:
                collection.remove(item)


def import_source(source: Path) -> None:
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=str(source))


def mesh_objects() -> list[bpy.types.Object]:
    return [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]


def set_input(bsdf: bpy.types.Node, name: str, value) -> None:
    input_socket = bsdf.inputs.get(name)
    if input_socket is None:
        return
    for link in list(input_socket.links):
        bsdf.id_data.links.remove(link)
    input_socket.default_value = value


def ensure_principled_material(name: str, spec: dict) -> bpy.types.Material:
    material = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = material.node_tree.nodes.new(type="ShaderNodeBsdfPrincipled")
        output = material.node_tree.nodes.get("Material Output")
        if output is not None:
            material.node_tree.links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])

    set_input(bsdf, "Base Color", spec["base_color"])
    set_input(bsdf, "Metallic", spec["metallic"])
    set_input(bsdf, "Roughness", spec["roughness"])
    set_input(bsdf, "Alpha", spec["alpha"])

    material.diffuse_color = spec["base_color"]
    material.metallic = spec["metallic"]
    material.roughness = spec["roughness"]
    material.blend_method = spec["blend_method"]
    material.show_transparent_back = False
    if hasattr(material, "use_screen_refraction"):
        material.use_screen_refraction = False
    return material


def replace_object_material(obj: bpy.types.Object, material: bpy.types.Material) -> None:
    obj.data.materials.clear()
    obj.data.materials.append(material)


def normalized_name_text(obj: bpy.types.Object) -> str:
    material_names = " ".join(material.name for material in obj.data.materials if material)
    text = f"{obj.name} {obj.data.name} {material_names}".lower()
    return text.replace(".", " ").replace("-", " ").replace("_", " ")


def contains_any(text: str, needles: tuple[str, ...]) -> bool:
    normalized = " ".join(text.split())
    return any(" ".join(needle.replace("-", " ").replace("_", " ").split()) in normalized for needle in needles)


def assign_treehabitat_materials(exhibit_id: str, variant: str) -> dict[str, int | bool]:
    if exhibit_id not in TREEHABITAT_SHARED_MATERIAL_EXHIBIT_IDS:
        return {
            "whiteAssigned": 0,
            "glassAssigned": 0,
            "fallbackWhiteAssigned": 0,
            "matchedNamedMeshes": False,
        }

    white = ensure_principled_material(
        "mat_treehabitat_white_matte",
        TREEHABITAT_MATERIAL_SPECS["mat_treehabitat_white_matte"],
    )
    glass = ensure_principled_material(
        "mat_treehabitat_glass_frosted",
        TREEHABITAT_MATERIAL_SPECS["mat_treehabitat_glass_frosted"],
    )

    detail_slot = SPACE_DETAIL_SLOTS.get(exhibit_id) if variant == "space" else None
    detail_material = None
    if detail_slot:
        detail_material = ensure_principled_material(
            detail_slot[0], TREEHABITAT_MATERIAL_SPECS["mat_treehabitat_white_matte"],
        )
    detail_assigned = 0
    white_assigned = 0
    glass_assigned = 0
    for obj in mesh_objects():
        name_text = normalized_name_text(obj)
        if contains_any(name_text, TREEHABITAT_GLASS_NAMES):
            replace_object_material(obj, glass)
            glass_assigned += 1
        elif detail_slot and detail_slot[1].fullmatch(obj.name):
            replace_object_material(obj, detail_material)
            detail_assigned += 1
        else:
            replace_object_material(obj, white)
            white_assigned += 1

    matched_named_meshes = white_assigned + glass_assigned + detail_assigned > 0
    fallback_white_assigned = 0
    if not matched_named_meshes:
        for obj in mesh_objects():
            replace_object_material(obj, white)
            fallback_white_assigned += 1

    return {
        "whiteAssigned": white_assigned,
        "glassAssigned": glass_assigned,
        **({detail_slot[0]: detail_assigned} if detail_slot else {}),
        "fallbackWhiteAssigned": fallback_white_assigned,
        "matchedNamedMeshes": matched_named_meshes,
    }


def assign_default_material_if_missing(exhibit_id: str) -> dict[str, int | bool]:
    meshes = mesh_objects()
    needs_default = [obj for obj in meshes if len(obj.data.materials) == 0]
    if not needs_default:
        return {"defaultAssigned": 0, "hadMissingMaterials": False}

    material = ensure_principled_material(
        f"mat_{exhibit_id}_default_matte",
        DEFAULT_MATTE_MATERIAL_SPEC,
    )
    for obj in needs_default:
        replace_object_material(obj, material)

    return {"defaultAssigned": len(needs_default), "hadMissingMaterials": True}


def triangle_count(obj: bpy.types.Object) -> int:
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


def count_mesh_stats() -> dict[str, int]:
    meshes = mesh_objects()
    return {
        "meshCount": len(meshes),
        "materialCount": len(bpy.data.materials),
        "vertexCount": sum(len(obj.data.vertices) for obj in meshes),
        "faceCount": sum(len(obj.data.polygons) for obj in meshes),
        "triangleCount": sum(triangle_count(obj) for obj in meshes),
    }


def join_mesh_objects_for_variant(exhibit_id: str, variant: str) -> None:
    meshes = mesh_objects()
    if len(meshes) <= 1:
        return

    bpy.ops.object.select_all(action="DESELECT")
    active = meshes[0]
    bpy.context.view_layer.objects.active = active
    for obj in meshes:
        obj.select_set(True)
    bpy.ops.object.join()
    joined = bpy.context.object
    joined.name = f"{exhibit_id}_{variant}_visual"
    joined.data.name = f"{exhibit_id}_{variant}_visual_mesh"
    bpy.ops.object.select_all(action="DESELECT")


def apply_limited_dissolve(angle_degrees: float) -> None:
    for obj in mesh_objects():
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        modifier = obj.modifiers.new(name=f"model_planar_dissolve_{angle_degrees:.1f}", type="DECIMATE")
        modifier.decimate_type = "DISSOLVE"
        modifier.angle_limit = math.radians(angle_degrees)
        modifier.use_dissolve_boundaries = False
        try:
            bpy.ops.object.modifier_apply(modifier=modifier.name)
        finally:
            obj.select_set(False)


def apply_collapse_decimate(ratio: float) -> None:
    safe_ratio = max(0.01, min(1.0, ratio))
    if safe_ratio >= 0.999:
        return
    for obj in mesh_objects():
        if triangle_count(obj) <= 12:
            continue
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        modifier = obj.modifiers.new(name=f"model_collapse_{safe_ratio:.3f}", type="DECIMATE")
        modifier.decimate_type = "COLLAPSE"
        modifier.ratio = safe_ratio
        modifier.use_collapse_triangulate = True
        try:
            bpy.ops.object.modifier_apply(modifier=modifier.name)
        finally:
            obj.select_set(False)


def reduce_to_triangle_budget(target_triangles: int) -> list[dict[str, int | float | str]]:
    steps: list[dict[str, int | float | str]] = []
    before = count_mesh_stats()["triangleCount"]
    apply_limited_dissolve(1.5)
    after_dissolve = count_mesh_stats()["triangleCount"]
    steps.append({"type": "limited-dissolve", "angleDegrees": 1.5, "before": before, "after": after_dissolve})

    current = after_dissolve
    attempt = 0
    while current > target_triangles and attempt < 5:
        ratio = (target_triangles / current) * 0.965
        apply_collapse_decimate(ratio)
        next_count = count_mesh_stats()["triangleCount"]
        steps.append({"type": "collapse", "ratio": ratio, "before": current, "after": next_count})
        if next_count >= current:
            break
        current = next_count
        attempt += 1

    final_count = count_mesh_stats()["triangleCount"]
    if final_count > target_triangles:
        ratio = (target_triangles / final_count) * 0.92
        apply_collapse_decimate(ratio)
        steps.append({"type": "final-collapse", "ratio": ratio, "before": final_count, "after": count_mesh_stats()["triangleCount"]})

    return steps


def export_glb(output: Path) -> None:
    bpy.ops.export_scene.gltf(
        filepath=str(output),
        export_format="GLB",
        export_materials="EXPORT",
        export_lights=False,
        export_cameras=False,
        export_animations=False,
        export_draco_mesh_compression_enable=False,
        export_extras=True,
        export_yup=True,
        use_selection=False,
        use_visible=False,
        use_renderable=False,
        export_apply=False,
    )


# The ground plan and the column feet are keyed to ARCH_FLOOR_PLASTER_WHITE_001.
# The glTF importer converts world (X, Y, Z) to Blender (X, -Z, Y).
UABB_FLOOR_Y = 21.976776
UABB_PLAN_CLEARANCE = 0.003
UABB_SPACE_TRIANGLE_TARGET = 136_000
UABB_PLAN = "UABB_Plan"
UABB_COLUMNS = "UABB_Column_Grey"
# The three adjacent round parts (720 to 722) form one column group.
UABB_COLUMN_NAMES = {f"MODEL_WHITE_{index:03d}" for index in range(715, 727)}


def make_uabb_floor_graphic(objects: list[bpy.types.Object]) -> bpy.types.Object:
    size = 2048
    triangles = []
    for obj in objects:
        obj.data.calc_loop_triangles()
        points = np.array([tuple((obj.matrix_world @ v.co).to_2d()) for v in obj.data.vertices])
        triangles.extend(points[list(loop.vertices)] for loop in obj.data.loop_triangles)
    source = np.asarray(triangles)
    lo = source.min(axis=(0, 1))
    hi = source.max(axis=(0, 1))
    border = (hi - lo) / size * 2
    lo -= border
    hi += border
    pixels = (source - lo) / (hi - lo) * size
    # Rasterize the projected union at 2x, then downsample its coverage. Stacked
    # source faces produce one texel, with no competing depth or blend layers.
    coverage = np.zeros((size * 2, size * 2), dtype=np.bool_)
    for tri in pixels * 2:
        low = np.maximum(0, np.floor(tri.min(axis=0)).astype(int))
        high = np.minimum(size * 2, np.ceil(tri.max(axis=0)).astype(int))
        if np.any(high <= low):
            continue
        x, y = np.meshgrid(np.arange(low[0], high[0]) + 0.5, np.arange(low[1], high[1]) + 0.5)
        edges = [(v[0]-u[0])*(y-u[1]) - (v[1]-u[1])*(x-u[0])
                 for u, v in zip(tri, np.roll(tri, -1, axis=0))]
        area = (tri[1, 0]-tri[0, 0])*(tri[2, 1]-tri[0, 1]) - (tri[1, 1]-tri[0, 1])*(tri[2, 0]-tri[0, 0])
        if abs(area) > 1e-8:
            coverage[low[1]:high[1], low[0]:high[0]] |= np.all(np.sign(area) * np.asarray(edges) >= 0, axis=0)

    image = bpy.data.images.new("UABB plan coverage", width=size, height=size, alpha=True)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[:, :, 3] = coverage.reshape(size, 2, size, 2).mean(axis=(1, 3))
    image.pixels.foreach_set(rgba.ravel())
    image.pack()

    material = ensure_principled_material(UABB_PLAN, {
        **DEFAULT_MATTE_MATERIAL_SPEC,
        "base_color": (0.13, 0.17, 0.21, 1),
        "blend_method": "BLEND",
    })
    lookup = material.node_tree.nodes.new("ShaderNodeTexImage")
    lookup.image = image
    surface = material.node_tree.nodes.get("Principled BSDF")
    material.node_tree.links.new(lookup.outputs["Alpha"], surface.inputs["Alpha"])

    z = UABB_FLOOR_Y + UABB_PLAN_CLEARANCE
    mesh = bpy.data.meshes.new("UABB floor drawing")
    mesh.from_pydata([(lo[0], lo[1], z), (hi[0], lo[1], z), (hi[0], hi[1], z), (lo[0], hi[1], z)],
                     [], [(0, 1, 2, 3)])
    uv_layer = mesh.uv_layers.new()
    for index, uv in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        uv_layer.uv[index].vector = uv
    mesh.update()
    mesh.materials.append(material)
    return bpy.data.objects.new("UABB floor drawing", mesh)


def prepare_uabb_floor() -> tuple[list[bpy.types.Object], dict]:
    plan_objects = []
    columns = []
    old_base = bpy.data.objects.get("MODEL_WHITE_005")
    if not old_base or old_base.type != "MESH":
        raise ValueError("UABB source is missing the original base MODEL_WHITE_005")
    bpy.data.objects.remove(old_base, do_unlink=True)

    for obj in mesh_objects():
        if obj.name in UABB_COLUMN_NAMES:
            columns.append(obj)
            continue
        top = max((obj.matrix_world @ Vector(corner)).z for corner in obj.bound_box)
        if top < 22.001:
            plan_objects.append(obj)
    if len(columns) != len(UABB_COLUMN_NAMES) or not plan_objects:
        raise ValueError("Expected the UABB source's twelve column meshes and floor diagram")

    graphic = make_uabb_floor_graphic(plan_objects)
    for obj in plan_objects:
        bpy.data.objects.remove(obj, do_unlink=True)

    column_finish = ensure_principled_material(UABB_COLUMNS, {
        **DEFAULT_MATTE_MATERIAL_SPEC,
        "base_color": (0.43, 0.43, 0.43, 1),
    })
    for obj in columns:
        replace_object_material(obj, column_finish)
        for collection in list(obj.users_collection):
            collection.objects.unlink(obj)
    return [graphic, *columns], {
        "planSourceObjects": len(plan_objects),
        "planTriangles": triangle_count(graphic),
        "columnMeshes": len(columns),
        "columnGroups": 10,
        "floorClearanceMetres": UABB_PLAN_CLEARANCE,
    }


def repair_uabb_normals(obj: bpy.types.Object) -> None:
    # Some tiny source faces collapse at float32 precision. Retain the
    # imported split normals everywhere else, including the rounded kiosks.
    mesh = obj.data
    points = np.array([v.co[:] for v in mesh.vertices])
    indices = np.array([face.vertices[:] for face in mesh.polygons])
    normals = np.array([n.vector[:] for n in mesh.corner_normals]).reshape(-1, 3, 3)
    a, b, c = points[indices].transpose(1, 0, 2)
    cross = np.cross(b - a, c - a)
    length = np.linalg.norm(cross, axis=1)
    keep = length > 0
    bad = np.einsum("ijk,ik->ij", normals, cross).min(axis=1) <= 0
    if not np.any(bad):
        return
    repair = bad & keep
    normals[repair] = (cross[repair] / length[repair, None])[:, None]
    fixed = bpy.data.meshes.new(obj.name)
    fixed.from_pydata(points.tolist(), [], indices[keep].tolist())
    fixed.shade_smooth()
    fixed.normals_split_custom_set(normals[keep].reshape(-1, 3).tolist())
    fixed.materials.append(mesh.materials[0])
    obj.data = fixed


def check_uabb_contacts(columns: list[bpy.types.Object]) -> None:
    display = mesh_objects()[0]
    points = np.array([display.matrix_world @ v.co for v in display.data.vertices])
    for column in columns:
        bounds = np.array([column.matrix_world @ Vector(c) for c in column.bound_box])
        lo, hi = bounds.min(axis=0), bounds.max(axis=0)
        lo[2] = hi[2]
        if not np.any(np.all((points >= lo - 0.0001) & (points <= hi + 0.0001), axis=1)):
            raise ValueError(f"Restore the UABB model on top of {column.name} before exporting")


def prepare_uabb_displays() -> dict:
    # The source extrusion is a quarter of the cap height. Its side walls
    # close counters at an angle, so retain just the original front faces.
    ink = ensure_principled_material("UABB_Lettering", {
        **DEFAULT_MATTE_MATERIAL_SPEC,
        "base_color": (0.009, 0.092, 0.084, 1),
    })
    letters = triangles = 0
    for obj in mesh_objects():
        if obj.name.startswith("MODEL_WHITE_"):
            repair_uabb_normals(obj)
        if not METAL_NODES.fullmatch(obj.name):
            continue
        if max((obj.matrix_world @ Vector(c)).y for c in obj.bound_box) > -1.3:
            continue
        mesh = obj.data
        front = max(v.co.y for v in mesh.vertices)
        vertices = [v for v in mesh.vertices if abs(v.co.y - front) < 1e-5]
        remap = {v.index: i for i, v in enumerate(vertices)}
        faces = [[remap[i] for i in face.vertices] for face in mesh.polygons
                 if all(i in remap for i in face.vertices)]
        if not faces:
            raise ValueError(f"Missing front outline for {obj.name}")
        glyph = bpy.data.meshes.new(obj.name)
        glyph.from_pydata([v.co[:] for v in vertices], [], faces)
        obj.data = glyph
        replace_object_material(obj, ink)
        letters += 1
        triangles += len(faces)
    if letters != 759 or triangles != 19205:
        raise ValueError(
            f"Check UABB wall lettering: expected 759 glyphs and 19205 front triangles, "
            f"found {letters} and {triangles}"
        )
    return {"type": "retain-glyph-fronts", "glyphs": letters, "frontTriangles": triangles}


def output_name(exhibit_id: str, variant: str) -> str:
    return f"{variant}_{exhibit_id}.glb"


def main() -> None:
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if len(args) != 3:
        raise SystemExit("Usage: -- source.glb exhibit_id output_dir")

    source = Path(args[0]).resolve()
    exhibit_id = args[1]
    output_dir = Path(args[2]).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)

    # The tower's SPACE mesh is built from TOWER.3dm by build-tree-habitat-space.py.
    # Keep its independent provenance when the legacy GLB is used to refresh Focus.
    report_path = output_dir / f"{exhibit_id}.report.json"
    focus_only = exhibit_id == "arch_treehabitat"
    previous_report = {}
    if focus_only and report_path.is_file():
        previous_report = json.loads(report_path.read_text(encoding="utf8"))
    outputs = [item for item in previous_report.get("outputs", []) if item["variant"] == "space"]
    variants = {"focus": MODEL_TARGET_TRIANGLES["focus"]} if focus_only else MODEL_TARGET_TRIANGLES
    for variant, target_triangles in variants.items():
        import_source(source)
        material_assignment = assign_treehabitat_materials(exhibit_id, variant)
        default_material_assignment = assign_default_material_if_missing(exhibit_id)
        before = count_mesh_stats()
        is_uabb_space = exhibit_id == "arch_uabb_exhibit" and variant == "space"
        if is_uabb_space:
            target_triangles = UABB_SPACE_TRIANGLE_TARGET
            preserved, floor_report = prepare_uabb_floor()
            lettering = prepare_uabb_displays()
        join_mesh_objects_for_variant(exhibit_id, variant)
        joined = count_mesh_stats()
        if is_uabb_space:
            reserved = sum(triangle_count(obj) for obj in preserved)
            # Preserve the authored normals and tessellation of the curved kiosks.
            if joined["triangleCount"] + reserved > target_triangles:
                raise ValueError("Check the UABB source before simplifying the curved displays")
            reduction_steps = [lettering]
            graphic, *columns = preserved
            check_uabb_contacts(columns)
            for obj in columns:
                bpy.context.scene.collection.objects.link(obj)
            join_mesh_objects_for_variant(exhibit_id, variant)
            # Only the floor drawing has a texture. Keep it separate so
            # Blender does not export unused UVs on every solid surface.
            display = mesh_objects()[0]
            for layer in list(display.data.uv_layers):
                display.data.uv_layers.remove(layer)
            bpy.context.scene.collection.objects.link(graphic)
        else:
            reduction_steps = reduce_to_triangle_budget(target_triangles)
        after = count_mesh_stats()
        output = output_dir / output_name(exhibit_id, variant)
        export_glb(output)
        outputs.append(
            {
                "variant": variant,
                **({"source": str(source)} if focus_only else {}),
                "path": str(output),
                "targetTriangles": target_triangles,
                **({"floorGraphic": floor_report} if is_uabb_space else {}),
                "reductionSteps": reduction_steps,
                "materialAssignment": material_assignment,
                "defaultMaterialAssignment": default_material_assignment,
                "before": before,
                "joined": joined,
                "after": after,
                "fileSizeBytes": output.stat().st_size,
                "manualReviewRequired": variant == "space",
            }
        )

    report = {
        "source": str(source),
        "method": "blender-decimate",
        "outputs": outputs,
        "nextStep": "Inspect SPACE silhouettes and Focus detail loss around thin rods, windows, model edges, and stair-stepped details.",
    }
    if previous_report:
        report = {**previous_report, "outputs": outputs}
    report_path.write_text(json.dumps(report, indent=2), encoding="utf8")
    print("MODEL_REPORT_JSON=" + json.dumps(report, ensure_ascii=False))


if __name__ == "__main__":
    main()
