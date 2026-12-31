import { useGLTF } from "@react-three/drei";
import { useLoader } from "@react-three/fiber";
import { TextureLoader } from "three";
import { GalleryImageLoader } from "./galleryImageLoader";
import { publicAssetUrl } from "../../platform/publicAssets";

export const archivePlatesUrl = publicAssetUrl("/models/archive-prints.webp");
export const vesselUrl = publicAssetUrl("/exhibits/game_shenzhen_waters/vessel.glb");
export const studyUrl = publicAssetUrl("/exhibits/game_detective_study/study.glb");
export const shadeUrl = publicAssetUrl("/exhibits/game_detective_study/study-shadow.webp");
export const studyFloorUrl = publicAssetUrl("/exhibits/game_detective_study/study-floor.webp");

export function preloadArchive() {
  useGLTF.preload(studyUrl, false);
  useGLTF.preload(vesselUrl, false);
  useLoader.preload(GalleryImageLoader, archivePlatesUrl);
  useLoader.preload(TextureLoader, shadeUrl);
  useLoader.preload(GalleryImageLoader, studyFloorUrl);
}
