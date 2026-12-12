import { SRGBColorSpace, TextureLoader } from "three";

// Prints and film stills share the loader's lifetime. A suspended component
// can remount while an earlier frame still has the image in its bind group.
export class GalleryImageLoader extends TextureLoader {
  override load(...args: Parameters<TextureLoader["load"]>) {
    const image = super.load(...args);
    image.colorSpace = SRGBColorSpace;
    image.anisotropy = 8;
    return image;
  }
}
