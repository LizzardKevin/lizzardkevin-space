import { useLoader } from "@react-three/fiber";
import { publicAssetUrl } from "../../platform/publicAssets";
import { GalleryMapLoader } from "./galleryImageLoader";

const reflections = publicAssetUrl("/models/room-reflections.webp");
useLoader.preload(GalleryMapLoader, reflections);

export function useGalleryReflections() {
  return useLoader(GalleryMapLoader, reflections);
}
