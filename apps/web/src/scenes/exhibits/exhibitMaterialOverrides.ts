import * as THREE from "three";
import { architecturalGlass } from "../gallery/galleryReflections.ts";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { texture } from "three/tsl";
import palette from "./homeAliveFinishes.json" with { type: "json" };

type Finish = Readonly<{
  color: string; // Authored sRGB, before lighting.
  roughness: number;
  opacity?: number;
}>;

type ExhibitPalette = {
  slots: Readonly<Record<string, Finish>>;
  // Older Lunar exports share Shell between named Rhino layers.
  shellNodes?: Readonly<Record<string, Finish>>;
};

const palettes: Readonly<Record<string, ExhibitPalette>> = {
  // Newly exported Rhino assets carry their own finishes. Match only the legacy slots.
  arch_treehabitat: {
    slots: {
      mat_treehabitat_white_matte: palette.finishes.blush,
      TreeHabitat_structure: palette.finishes.jade,
      mat_treehabitat_glass_frosted: palette.finishes.frostedGlass,
    },
  },
  arch_uabb_exhibit: {
    slots: {
      mat_treehabitat_white_matte: palette.finishes.blush,
      Exhibit_metal: palette.finishes.jade,
      mat_treehabitat_glass_frosted: palette.finishes.frostedGlass,
    },
  },
  arch_3d_printing_architecture: {
    slots: {
      mat_treehabitat_white_matte: palette.finishes.paleBlue,
      Exhibit_metal: palette.finishes.coral,
      mat_treehabitat_glass_frosted: palette.finishes.frostedGlass,
    },
  },
  arch_mongolia_new_city: {
    slots: {
      City_shell: palette.finishes.white,
      City_ground: palette.finishes.mint,
      City_dark_details: palette.finishes.coral,
      City_glazing: palette.finishes.clearGlass,
    },
  },
  arch_lunar_station: {
    slots: {
      Shell: palette.finishes.paleBlue,
      Glazing: palette.finishes.clearGlass,
    },
    shellNodes: {
      LunarStation_ecology: palette.finishes.mint,
      LunarStation_residence: palette.finishes.blush,
      LunarStation_science: palette.finishes.jade,
      LunarStation_manufacture: palette.finishes.blue,
      LunarStation_interior: palette.finishes.blush,
    },
  },
};

export function sceneExhibitHoverIntensity(exhibitId: string) {
  if (["arch_the_home_alive", "arch_antarctic_station", "arch_sovereignty_of_voices"].includes(exhibitId)) return 0.08;
  if (Object.hasOwn(palettes, exhibitId)) return 0.12;
  return undefined;
}

/** Give each mounted exhibit its own hover state. Geometry and textures stay in useGLTF's cache. */
export function mountExhibitMaterials(root: THREE.Object3D, exhibitId: string, reflections?: THREE.Texture) {
  const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const variants = new Map<THREE.Material, Map<Finish | undefined, THREE.Material>>();
  const exhibit = Object.hasOwn(palettes, exhibitId) ? palettes[exhibitId] : undefined;

  function materialFor(mesh: THREE.Mesh, source: THREE.Material) {
    const standard = source as THREE.MeshStandardMaterial;
    let finish: Finish | undefined;
    const hasAuthoredColor = standard.map || standard.vertexColors || mesh.geometry.hasAttribute("color");
    if (standard.isMeshStandardMaterial && !hasAuthoredColor && exhibit && Object.hasOwn(exhibit.slots, source.name)) {
      finish = exhibit.slots[source.name];
      const nodes = exhibit.shellNodes;
      if (source.name === "Shell" && nodes && Object.hasOwn(nodes, mesh.name)) finish = nodes[mesh.name];
    }
    let byFinish = variants.get(source);
    if (!byFinish) {
      byFinish = new Map();
      variants.set(source, byFinish);
    }
    const existing = byFinish.get(finish);
    if (existing) return existing;

    if (exhibitId === "arch_uabb_exhibit" && source.name === "UABB_Plan" && standard.map) {
      // Match the Tree Habitat core. Preserve thin lines at grazing angles and during selection.
      standard.map.anisotropy = 8;
      const ink = new MeshBasicNodeMaterial({
        name: source.name, color: palette.finishes.blue.color, transparent: true,
        depthWrite: false, toneMapped: false, side: THREE.FrontSide,
      });
      ink.opacityNode = texture(standard.map).a.pow(.64);
      byFinish.set(finish, ink);
      return ink;
    }

    const clone = source.clone();
    // Each perforated screen is a single sheet. Both faces share the same
    // alpha mask and never need a separate back-to-front transparency pass.
    if (exhibitId === "arch_the_home_alive" && clone.name === "Green-moving parts / perforated") {
      clone.forceSinglePass = true;
    }
    if (finish) {
      const material = clone as THREE.MeshStandardMaterial;
      material.color.set(finish.color);
      material.roughness = finish.roughness;
      material.metalness = 0;
      if (finish.opacity !== undefined && material.transparent) {
        material.opacity = finish.opacity;
        material.depthWrite = false;
      }
    }
    const mounted = reflections && clone instanceof THREE.MeshStandardMaterial &&
      /glass|glaz|windows/i.test(clone.name) ? architecturalGlass(clone, reflections, true) : clone;
    byFinish.set(finish, mounted);
    return mounted;
  }

  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    originals.set(mesh, mesh.material);
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map((source) => materialFor(mesh, source))
      : materialFor(mesh, mesh.material);
  });

  return () => {
    originals.forEach((source, mesh) => { mesh.material = source; });
    variants.forEach((byFinish) => byFinish.forEach((material) => material.dispose()));
    originals.clear();
    variants.clear();
  };
}
