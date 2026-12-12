import * as THREE from "three";
import { galleryBitmapOptions } from "../gallery/galleryImageLoader";

export async function loadProjectorImageTexture(imageUrl: string, signal: AbortSignal) {
  const request = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
  const response = await fetch(imageUrl, { signal: request });
  if (!response.ok) throw new Error("Cannot read projector image " + imageUrl);
  const pixels = await createImageBitmap(await response.blob(), galleryBitmapOptions);
  if (request.aborted) {
    pixels.close();
    throw request.reason;
  }
  const texture = new THREE.Texture(pixels);
  texture.addEventListener("dispose", () => pixels.close());
  texture.name = imageUrl;
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.x = -1;
  texture.offset.x = 1;
  texture.needsUpdate = true;
  return texture;
}
