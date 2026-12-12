import * as THREE from "three";
import { loadGalleryPage } from "../gallery/galleryImageLoader";

export async function loadProjectorImageTexture(imageUrl: string, signal: AbortSignal) {
  const request = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
  const texture = await loadGalleryPage(imageUrl, request);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.x = -1;
  texture.offset.x = 1;
  return texture;
}
