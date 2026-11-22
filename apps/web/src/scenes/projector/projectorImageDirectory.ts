export const PROJECTOR_IMAGE_DIRECTORY_PUBLIC_PATH = "/exhibits/projector-selection";
export const PROJECTOR_IMAGE_DIRECTORY_WORKSPACE_PATH =
  "apps/web/public/exhibits/projector-selection";

export type ProjectorImageCaption = { en: string; zh: string; date?: string };

export const PROJECTOR_IMAGE_CAPTIONS: Readonly<Record<string, ProjectorImageCaption>> = {
  "arch_treehabitat/optimized/FL-10.webp": { en: "Tower and city model", zh: "塔楼与城市模型" },
  "arch_treehabitat/optimized/FL-12.webp": { en: "Ground-level approach", zh: "地面入口与步道" },
  "arch_treehabitat/optimized/FL-9.webp": { en: "Structural sketches", zh: "结构手绘" },
  "arch_treehabitat/optimized/FL-13.webp": { en: "Structure and programme", zh: "塔楼结构与功能" },
  "arch_treehabitat/optimized/FL-17.webp": { en: "Typical structural cluster", zh: "典型结构单元" },
};

// Playback order. Paths are relative to the projector image directory.
export const PROJECTOR_IMAGE_FILES = [
  "arch_treehabitat/optimized/FL-10.webp",
  "arch_treehabitat/optimized/FL-12.webp",
  "arch_treehabitat/optimized/FL-9.webp",
  "arch_treehabitat/optimized/FL-13.webp",
  "arch_treehabitat/optimized/FL-17.webp",
] as const;
