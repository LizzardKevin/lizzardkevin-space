import { useState } from "react";
import { publicAssetUrl } from "../../platform/publicAssets";
import { ImageLightbox } from "../../scroll/ImageLightbox";

export default function WorkZoom({ photos, index, title, language, source, onClose }: {
  photos: string[];
  index: number;
  title: string;
  language: "zh" | "en";
  source?: HTMLImageElement;
  onClose: () => void;
}) {
  const [sequence] = useState(() => photos.map((file, i) => {
    if (source && i === index) return source;
    const image = new Image();
    image.alt = title + " " + (i + 1);
    image.src = publicAssetUrl(file);
    return image;
  }));
  const first = sequence[index];
  return <ImageLightbox src={first.src} alt={title} source={first} sequence={sequence}
    language={language} showOriginal onClose={onClose} />;
}
