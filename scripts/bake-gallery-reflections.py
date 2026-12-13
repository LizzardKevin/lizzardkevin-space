"""Bake the four local room probes used by galleryReflections.ts."""
from pathlib import Path
import runpy
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

bake = runpy.run_path(str(Path(__file__).with_name("bake-gallery-daylight.py")))
models = bake["MODELS"]
# Same order as the box projections. The first strip is at the texture's top.
centres = [(-19.76, 24.5, -5.66), (-.5, 37.5, -34), (-.35, 30.6, -5.7), (-19.76, 34.3, 11.5)]


def capture():
    world = bake["read_building"](models / "space_main.glb")
    props, _ = bake["extras"](bake["layout"]())
    opaque = [o for o in world if bake["solid"](o[0]) or o[0].startswith(
        ("METAL_", "TEMP_BLOCK", "EXHIBITS_", "LIGHT_GENERIC"))]
    names, p, faces, _, ends = bake["group"](opaque + props)
    scene = bake["rtcore_scene"].EmbreeScene()
    model = bake["TriangleMesh"](scene, p, faces.astype(np.int32))
    triangles = p[faces]
    n = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-8)
    # Luminance is encoded in the red channel. The second lobe is convolved
    # for satin metal and polished concrete. Blue carries only emitter energy.
    power = np.array([1.0 if s.startswith("LIGHT_GENERIC") else
                      .04 if s.startswith(("METAL_", "ARCH_STAIR")) else
                      .23 if bake["solid"](s) else .08 for s in names])
    h = 640
    v, u = np.meshgrid((.5 - (np.arange(h) + .5) / h) * np.pi,
                       ((np.arange(2*h) + .5)/h - 1) * np.pi, indexing="ij")
    rays = np.stack((np.cos(u)*np.cos(v), np.sin(v), np.sin(u)*np.cos(v)), -1)
    rays = np.ascontiguousarray(rays.reshape(-1, 3), np.float32)
    atlas = []
    for centre in centres:
        result = scene.run(np.full_like(rays, centre), rays, output=1)
        ids = result["primID"]
        surface = power[np.searchsorted(ends, ids, "right") - 1]
        light = surface == 1
        diffuse = surface * (.58 + .42 * np.abs(n[ids] @ np.array([.46, .68, -.57])))
        energy = np.where(light, 1, np.where(ids < 0, .045, diffuse))
        energy = energy.reshape(h, 2*h)
        def lobe(field, width):
            return gaussian_filter(field, width, mode=("nearest", "wrap")).reshape(h//2,2,h,2).mean((1,3))
        atlas.append(np.stack((lobe(energy, .8), lobe(energy, 6.5),
                               lobe(light.reshape(h, 2*h).astype(float), 2.2)), -1))
    pixels = np.rint(np.vstack(atlas)*255).astype("u1")
    Image.fromarray(pixels).save(models / "room-reflections.webp", lossless=True, method=6)
    print("Reflection atlas", pixels.shape, len(names), "meshes")
    del model


if __name__ == "__main__":
    capture()
