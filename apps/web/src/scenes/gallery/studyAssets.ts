import { useGLTF } from "@react-three/drei";
import { useLoader } from "@react-three/fiber";
import { TextureLoader } from "three";
import { publicAssetUrl } from "../../platform/publicAssets";

export const studyUrl = publicAssetUrl("/exhibits/game_detective_study/study.glb");
export const shadeUrl = publicAssetUrl("/exhibits/game_detective_study/study-shadow.webp");

export function preloadStudy() {
  useGLTF.preload(studyUrl);
  useLoader.preload(TextureLoader, shadeUrl);
}
