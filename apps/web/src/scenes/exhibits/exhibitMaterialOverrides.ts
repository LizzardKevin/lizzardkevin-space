import * as THREE from "three";

type Finish = Readonly<{
  color: number; // Display sRGB. Color.setHex converts to Three's linear working space.
  roughness: number;
  opacity?: number;
  metalness?: number;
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
      mat_treehabitat_white_matte: { color: 0xcdd4e1, roughness: 0.78 },
      TreeHabitat_structure: { color: 0x65788e, roughness: 0.71 },
      mat_treehabitat_glass_frosted: { color: 0x91aec7, roughness: 0.38, opacity: 0.51 },
    },
  },
  arch_uabb_exhibit: {
    slots: {
      mat_treehabitat_white_matte: { color: 0xd8b9ca, roughness: 0.84 },
      Exhibit_metal: { color: 0x756b80, roughness: 0.64, metalness: 0.12 },
      mat_treehabitat_glass_frosted: { color: 0x8ca3bc, roughness: 0.44, opacity: 0.49 },
    },
  },
  arch_3d_printing_architecture: {
    slots: {
      mat_treehabitat_white_matte: { color: 0xc8cdd4, roughness: 0.91 },
      Exhibit_metal: { color: 0x71899e, roughness: 0.56, metalness: 0.17 },
      mat_treehabitat_glass_frosted: { color: 0x709ab2, roughness: 0.3, opacity: 0.52 },
    },
  },
  arch_mongolia_new_city: {
    slots: {
      City_shell: { color: 0xdfe2eb, roughness: 0.78 },
      City_ground: { color: 0x8691a8, roughness: 0.94 },
      City_dark_details: { color: 0x9e879d, roughness: 0.83 },
      City_glazing: { color: 0x91a9c1, roughness: 0.36, opacity: 0.56 },
    },
  },
  arch_lunar_station: {
    slots: {
      Shell: { color: 0xd1d9e6, roughness: 0.73 },
      Glazing: { color: 0x839fba, roughness: 0.23, opacity: 0.37 },
    },
    shellNodes: {
      LunarStation_ecology: { color: 0x91a5b5, roughness: 0.74 },
      LunarStation_residence: { color: 0xa996b2, roughness: 0.74 },
      LunarStation_science: { color: 0x8295b7, roughness: 0.74 },
      LunarStation_manufacture: { color: 0xb48da4, roughness: 0.74 },
      LunarStation_interior: { color: 0x677285, roughness: 0.8 },
    },
  },
};

export function sceneExhibitHoverIntensity(exhibitId: string) {
  if (exhibitId === "arch_the_home_alive") return 0.08;
  if (Object.hasOwn(palettes, exhibitId)) return 0.12;
  return undefined;
}

/** Give each mounted exhibit its own hover state. Geometry and textures stay in useGLTF's cache. */
export function mountExhibitMaterials(root: THREE.Object3D, exhibitId: string) {
  const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const variants = new Map<THREE.Material, Map<Finish | undefined, THREE.Material>>();
  const palette = Object.hasOwn(palettes, exhibitId) ? palettes[exhibitId] : undefined;

  function materialFor(mesh: THREE.Mesh, source: THREE.Material) {
    const standard = source as THREE.MeshStandardMaterial;
    let finish: Finish | undefined;
    const hasAuthoredColor = standard.map || standard.vertexColors || mesh.geometry.hasAttribute("color");
    if (standard.isMeshStandardMaterial && !hasAuthoredColor && palette && Object.hasOwn(palette.slots, source.name)) {
      finish = palette.slots[source.name];
      const nodes = palette.shellNodes;
      if (source.name === "Shell" && nodes && Object.hasOwn(nodes, mesh.name)) finish = nodes[mesh.name];
    }
    let byFinish = variants.get(source);
    if (!byFinish) {
      byFinish = new Map();
      variants.set(source, byFinish);
    }
    const existing = byFinish.get(finish);
    if (existing) return existing;

    const clone = source.clone();
    if (finish) {
      const material = clone as THREE.MeshStandardMaterial;
      material.color.setHex(finish.color);
      material.roughness = finish.roughness;
      if (finish.metalness !== undefined) material.metalness = finish.metalness;
      if (finish.opacity !== undefined && material.transparent) {
        material.opacity = finish.opacity;
        material.depthWrite = false;
      }
    }
    byFinish.set(finish, clone);
    return clone;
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
