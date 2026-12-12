import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { BufferGeometry, Float32BufferAttribute, SRGBColorSpace, Vector3 } from "three";
import { generatedExhibitLabels } from "../../generated/exhibitLabels.generated";
import type { SupportedLanguage } from "../../i18n/resolveInitialLanguage";
import { ALL_HALLS_MASK } from "./galleryViewLayers";
import { galleryLocationName } from "../../space/minimap/galleryWayfinding";

// Mounted just above the plaster. Positive horizontal offsets run to the
// viewer's right when facing that wall.
const placements = [
  ["03", "main", -4.024, 30.72, -2.13, Math.PI / 2, 3.78, "right"],
  ["02", "screening", -0.68, 26.92, 21.469, Math.PI, 5.2, "right"],
  ["01", "detective", -1.03, 22.58, -1.008, 0, 3.34, "right"],
  ["B1", "lowerHall", -4.024, 22.67, 0.47, Math.PI / 2, 2.41, "down-left"],
  ["B1", "lowerHall", -0.55, 18.88, 9.19, Math.PI, 1.68, "right"],
] as const;

function typeset(language: SupportedLanguage) {
  const w = 768,
    h = 224;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h * placements.length;
  const ctx = canvas.getContext("2d")!;
  const vertices: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  placements.forEach(([level, stop, x, y, z, angle, width, turn], i) => {
    const color = stop === "detective" ? "#ff9463" : "#68ede7";
    const label =
      stop === "detective"
        ? generatedExhibitLabels.game_detective_study[language]
        : galleryLocationName(stop, language).split(" · ")[0];
    ctx.save();
    ctx.translate(0, i * h);
    ctx.fillStyle = "#ecf9f6";
    ctx.globalAlpha = 0.89;
    ctx.font = "900 212px Arial, sans-serif";
    ctx.fillText(level, 8, 189, 262);
    ctx.fillStyle = color;
    ctx.fillRect(294, 36, 3, 152);
    ctx.fillRect(298, 36, 21, 3);
    ctx.fillRect(298, 185, 21, 3);
    ctx.font = language === "zh" ? '700 56px "Microsoft YaHei", sans-serif' : "700 46px Arial, sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ecf9f6";
    if (ctx.measureText(label).width > 408 && label.includes(" ")) {
      const split = label.indexOf(" ");
      ctx.fillText(label.slice(0, split), 338, 88, 293);
      ctx.fillText(label.slice(split + 1), 338, 143, 293);
    } else ctx.fillText(label, 338, 117, 293);
    ctx.translate(711, 112);
    if (turn === "down-left") ctx.rotate(Math.PI * 0.75);
    ctx.lineWidth = 10;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(-34, 0);
    ctx.lineTo(33, 0);
    ctx.moveTo(2, -32);
    ctx.lineTo(34, 0);
    ctx.lineTo(2, 32);
    ctx.stroke();
    ctx.restore();
    const side = new Vector3(Math.cos(angle) * width, 0, -Math.sin(angle) * width);
    const offset = vertices.length / 3;
    for (const v of [0, 1])
      for (const u of [0, 1]) {
        const point = new Vector3(x, y + ((0.5 - v) * width * h) / w, z).addScaledVector(side, u - 0.5);
        vertices.push(...point.toArray());
        uv.push(u, 1 - (i + v) / placements.length);
      }
    indices.push(offset, offset + 2, offset + 1, offset + 2, offset + 3, offset + 1);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  return { geometry, canvas };
}

export function GalleryDirections() {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage === "zh" ? "zh" : "en";
  const { geometry, canvas } = useMemo(() => typeset(language), [language]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh layers-mask={ALL_HALLS_MASK} geometry={geometry} name="Floor numbers" raycast={() => null}>
      <meshBasicMaterial transparent depthWrite={false} toneMapped={false}>
        <canvasTexture attach="map" args={[canvas]} colorSpace={SRGBColorSpace} anisotropy={4} />
      </meshBasicMaterial>
    </mesh>
  );
}
