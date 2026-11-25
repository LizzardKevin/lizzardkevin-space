import * as THREE from "three";

const GLOW_MASK_LONG_EDGE = 384;
const GLOW_START_LUMINANCE = 194;
const GLOW_FULL_LUMINANCE = 248;
const GLOW_BLUR_PX = 3;
const GLOW_STRENGTH = 0.15;

function addHighlightGlow(image: HTMLImageElement): HTMLImageElement | HTMLCanvasElement {
  const { naturalWidth: width, naturalHeight: height } = image;
  const scale = Math.min(1, GLOW_MASK_LONG_EDGE / Math.max(width, height));
  const mask = document.createElement("canvas");
  mask.width = Math.max(1, Math.round(width * scale));
  mask.height = Math.max(1, Math.round(height * scale));
  const maskContext = mask.getContext("2d", { willReadFrequently: true });
  if (!maskContext) return image;

  maskContext.drawImage(image, 0, 0, mask.width, mask.height);
  let highlights: ImageData;
  try {
    highlights = maskContext.getImageData(0, 0, mask.width, mask.height);
  } catch (error) {
    if (error instanceof DOMException && error.name === "SecurityError") return image;
    throw error;
  }

  // Extract bright pixels before blurring so shadows and midtones do not contribute.
  const pixels = highlights.data;
  let hasHighlights = false;
  for (let i = 0; i < pixels.length; i += 4) {
    const luminance = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
    const weight = THREE.MathUtils.smoothstep(luminance, GLOW_START_LUMINANCE, GLOW_FULL_LUMINANCE);
    pixels[i] = pixels[i + 1] = pixels[i + 2] = 255;
    pixels[i + 3] *= weight;
    hasHighlights ||= pixels[i + 3] > 0;
  }
  if (!hasHighlights) return image;
  maskContext.putImageData(highlights, 0, 0);

  const glow = document.createElement("canvas");
  glow.width = mask.width;
  glow.height = mask.height;
  const glowContext = glow.getContext("2d");
  if (!glowContext || !("filter" in glowContext)) return image;
  glowContext.filter = `blur(${GLOW_BLUR_PX}px)`;
  glowContext.drawImage(mask, 0, 0);

  // Bake the soft light once during decode, keeping the photo's full-resolution detail.
  const composite = document.createElement("canvas");
  composite.width = width;
  composite.height = height;
  const context = composite.getContext("2d");
  if (!context) return image;
  context.drawImage(image, 0, 0);
  context.globalCompositeOperation = "screen";
  context.globalAlpha = GLOW_STRENGTH;
  context.drawImage(glow, 0, 0, width, height);
  return composite;
}

// The slideshow owns the texture. Decode before starting the transition so a
// slow or missing image cannot extend the black field or clear the active slide.
export function loadProjectorImageTexture(imageUrl: string, signal: AbortSignal) {
  return new Promise<THREE.Texture>((resolve, reject) => {
    const image = new Image();
    const timeout = window.setTimeout(cancel, 8000);

    function cleanup() {
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
      image.onload = null;
      image.onerror = null;
    }

    function cancel() {
      cleanup();
      image.removeAttribute("src");
      reject(new Error("Projector image load cancelled or timed out"));
    }

    if (signal.aborted) {
      cancel();
      return;
    }
    signal.addEventListener("abort", cancel, { once: true });
    image.onerror = cancel;
    image.onload = () => {
      void image.decode().then(() => {
        if (!image.onload) return;
        const texture = new THREE.Texture(addHighlightGlow(image));
        cleanup();
        texture.name = imageUrl;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.generateMipmaps = false;
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.wrapS = THREE.RepeatWrapping;
        texture.repeat.x = -1;
        texture.offset.x = 1;
        texture.needsUpdate = true;
        resolve(texture);
      }).catch(cancel);
    };
    image.src = imageUrl;
  });
}
