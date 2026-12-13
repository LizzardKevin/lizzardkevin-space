import { useEffect, useRef, useState } from "react";
import { usePageLanguage } from "../../scroll/usePageLanguage";
import { storybookPageUrl } from "../../storybook/storybookAssets";

/** Translate the real cover into a static photographic dot field. */
export function StorybookCoverDots() {
  const language = usePageLanguage();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (cancelled) return;
      const samples = 240;
      const source = document.createElement("canvas");
      source.width = samples;
      source.height = samples;
      const sampleContext = source.getContext("2d", { willReadFrequently: true });
      if (!sampleContext) { setFailed(true); return; }
      sampleContext.drawImage(image, 0, 0, samples, samples);
      const pixels = sampleContext.getImageData(0, 0, samples, samples).data;
      const step = canvas.width / samples;
      context.clearRect(0, 0, canvas.width, canvas.height);
      for (let y = 0; y < samples; y += 1) {
        for (let x = 0; x < samples; x += 1) {
          const i = (y * samples + x) * 4;
          const light = (pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722) / 255;
          if (light < 0.04) continue;
          const signal = light ** 0.55;
          const radius = step * (0.12 + signal * 0.38);
          context.fillStyle = `rgba(241, 242, 239, ${Math.min(1, 0.22 + signal * 0.78)})`;
          context.beginPath();
          context.arc((x + 0.5) * step, (y + 0.5) * step, radius, 0, Math.PI * 2);
          context.fill();
        }
      }
    };
    image.onerror = () => { if (!cancelled) setFailed(true); };
    image.src = storybookPageUrl(0);
    return () => { cancelled = true; image.onload = null; image.onerror = null; };
  }, []);

  return (
    <div className="storybook-cover-dots" role="img" aria-label={language === "zh" ? "Memory Capsule · 点云封面" : "Memory Capsule — photographic cover in dots"}>
      {failed ? <img src={storybookPageUrl(0)} alt="" /> : <canvas ref={canvasRef} width={1200} height={1200} />}
    </div>
  );
}
