import * as THREE from "three";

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
        cleanup();
        const texture = new THREE.Texture(image);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.generateMipmaps = false;
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.wrapS = THREE.RepeatWrapping;
        texture.repeat.x = -1;
        texture.offset.x = 1;
        texture.needsUpdate = true;
        resolve(texture);
      }, cancel);
    };
    image.src = imageUrl;
  });
}
