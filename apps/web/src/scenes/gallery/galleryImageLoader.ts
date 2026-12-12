import { ImageBitmapLoader, Loader, SRGBColorSpace, Texture } from "three";

// Decode away from the walking frame. Both renderer backends receive the
// same pre-oriented pixels. Light maps keep their linear data channels.
export const galleryBitmapOptions: ImageBitmapOptions = {
  imageOrientation: "flipY",
  premultiplyAlpha: "none",
  colorSpaceConversion: "none",
};

// Replaceable pages belong to the book or projector, so the decoded
// pixels can be released immediately after the last face lets go of them.
export async function loadGalleryPage(url: string, signal: AbortSignal, width?: number) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Cannot read gallery page " + url);
  const pixels = await createImageBitmap(
    await response.blob(),
    width ? { ...galleryBitmapOptions, resizeWidth: width, resizeQuality: "high" } : galleryBitmapOptions,
  );
  if (signal.aborted) {
    pixels.close();
    throw signal.reason;
  }
  const texture = new Texture(pixels);
  texture.name = url;
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.needsUpdate = true;
  texture.addEventListener("dispose", () => pixels.close());
  return texture;
}

export class GalleryMapLoader extends Loader<Texture> {
  override load(...[url, onLoad, onProgress, onError]: Parameters<Loader<Texture>["load"]>) {
    const decoder = new ImageBitmapLoader(this.manager).setOptions(galleryBitmapOptions);
    decoder.load(
      url,
      (bitmap) => {
        const image = new Texture(bitmap);
        image.name = url;
        image.flipY = false;
        image.needsUpdate = true;
        onLoad(image);
      },
      onProgress,
      onError,
    );
  }
}

// Gallery photographs stay in the loader cache across deferred mounts.
export class GalleryImageLoader extends GalleryMapLoader {
  override load(...[url, onLoad, onProgress, onError]: Parameters<Loader<Texture>["load"]>) {
    super.load(
      url,
      (image) => {
        image.colorSpace = SRGBColorSpace;
        image.anisotropy = 8;
        onLoad(image);
      },
      onProgress,
      onError,
    );
  }
}
