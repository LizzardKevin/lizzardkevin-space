export type GalleryImage = {
  source: HTMLImageElement;
  sequence?: HTMLImageElement[];
  src: string;
  alt: string;
};

export function readGalleryImage(button: HTMLButtonElement): GalleryImage {
  const source = button.querySelector("img")!;
  button.focus({ preventScroll: true });
  const rail = button.closest(".ark-wgallery__track, .mobile-project-detail__imageRail");
  const sequence = rail ? Array.from(rail.querySelectorAll<HTMLImageElement>("button img"))
    .filter(img => !img.closest('[aria-hidden="true"]')) : undefined;
  return { source, src: source.currentSrc || source.src, alt: source.alt, sequence };
}

// Map the full drawing onto its thumbnail, including the crop at the edge of the rail.
export function thumbnailFrame(source: HTMLImageElement, stage: HTMLElement): Keyframe | null {
  const target = stage.getBoundingClientRect();
  const tile = source.getBoundingClientRect();
  if (!source.isConnected || !target.width || !target.height || !tile.width || !tile.height) return null;
  const fit = getComputedStyle(source).objectFit === "cover" ? Math.max : Math.min;
  const scale = fit(tile.width / target.width, tile.height / target.height);
  const width = target.width * scale, height = target.height * scale;
  const left = tile.left + (tile.width - width) / 2, top = tile.top + (tile.height - height) / 2;
  const rail = source.closest("[data-flow-period]")?.getBoundingClientRect();
  const inset = [
    Math.max(tile.top, rail?.top ?? tile.top, 0) - top,
    left + width - Math.min(tile.right, rail?.right ?? tile.right, window.innerWidth),
    top + height - Math.min(tile.bottom, rail?.bottom ?? tile.bottom, window.innerHeight),
    Math.max(tile.left, rail?.left ?? tile.left, 0) - left,
  ].map(distance => Math.max(0, distance) / scale);
  const frame = source.closest("figure") ?? source;
  const radius = (parseFloat(getComputedStyle(frame).borderTopLeftRadius) || 0) / scale;
  return {
    transform: `translate(${left - target.left}px, ${top - target.top}px) scale(${scale})`,
    clipPath: `inset(${inset.map(n => `${n}px`).join(" ")} round ${radius}px)`,
  };
}
