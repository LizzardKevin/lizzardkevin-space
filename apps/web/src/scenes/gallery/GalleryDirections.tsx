import { useEffect, useMemo } from "react";
import { useCanvasFamily } from "./useCanvasFamily";
import { usePageLanguage } from "../../scroll/usePageLanguage";
import {
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  SRGBColorSpace,
  Vector3,
  type Object3D,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { generatedExhibitLabels } from "../../generated/exhibitLabels.generated";
import type { SupportedLanguage } from "../../i18n/resolveInitialLanguage";
import { galleryLettering, hallTitle, hallNumbers } from "../../space/minimap/galleryWayfinding";
import { doorOpenings, hallGuides, mainHallReveal } from "./galleryGuides";
import { games, gamePlinths } from "./archiveRoom";
import { LIVE_SCREEN } from "./galleryScreenLayout";

type Openings = ReturnType<typeof doorOpenings>;
const stairSigns = hallGuides.filter((mark) => mark[6].startsWith("up-"));

function aluminium(openings: Openings) {
  const pieces: BoxGeometry[] = [];
  const box = (x: number, y: number, z: number, w: number, h: number, d: number) =>
    pieces.push(new BoxGeometry(w, h, d).translate(x, y, z));
  for (const { x, y, z, w, h } of openings) {
    const panels = w > 4 ? 5 : 1;
    for (const s of [-1, 1]) {
      box(x - 0.026, y + s * (h / 2 - 0.023), z, 0.082, 0.046, w);
      box(x - 0.026, y, z + s * (w / 2 - 0.023), 0.082, h - 0.09, 0.046);
    }
    for (let i = 1; i < panels; i++) box(x - 0.016, y, z - w / 2 + (i * w) / panels, 0.052, h - 0.09, 0.027);
    box(x - 0.009, y + h * 0.292, z, 0.041, 0.022, w - 0.06);
  }
  const geometry = mergeGeometries(pieces);
  pieces.forEach((p) => p.dispose());
  return geometry;
}

function stairBoards() {
  const pieces = stairSigns.map(([, x, y, z, angle, width]) =>
    new BoxGeometry(width + 0.08, width * 0.305, 0.024)
      .rotateY(angle)
      .translate(x - Math.sin(angle) * 0.019, y, z - Math.cos(angle) * .038),
  );
  const geometry = mergeGeometries(pieces);
  pieces.forEach((p) => p.dispose());
  return geometry;
}

function typeset(language: SupportedLanguage, openings: Openings, family: string) {
  const w = 768,
    h = 224;
  const count = hallGuides.length + openings.length + games.length + 1;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h * count;
  const ctx = canvas.getContext("2d")!;
  const vertices: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  function face(i: number, x: number, y: number, z: number, angle: number, width: number) {
    const side = new Vector3(Math.cos(angle) * width, 0, -Math.sin(angle) * width);
    const offset = vertices.length / 3;
    for (const v of [0, 1])
      for (const u of [0, 1]) {
        const point = new Vector3(x, y + ((0.5 - v) * width * h) / w, z).addScaledVector(side, u - 0.5);
        vertices.push(...point.toArray());
        uv.push(u, 1 - (i + v) / count);
      }
    indices.push(offset, offset + 2, offset + 1, offset + 2, offset + 3, offset + 1);
  }

  const ink = "#363a3d";
  hallGuides.forEach(([stop, x, y, z, angle, width, direction], i) => {
    const label = hallTitle(stop, language);
    ctx.save();
    ctx.translate(0, i * h);
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.89;
    ctx.font = "680 212px " + family;
    ctx.fillText(hallNumbers[stop], 8, 189, 262);
    ctx.fillRect(294, 36, 3, 152);
    ctx.font = "600 " + (language === "zh" ? 58 : 47) + "px " + family;
    ctx.textBaseline = "middle";
    if (ctx.measureText(label).width > 345 && label.includes(" ")) {
      const split = label.indexOf(" ");
      ctx.fillText(label.slice(0, split), 338, 88, 293);
      ctx.fillText(label.slice(split + 1), 338, 143, 293);
    } else ctx.fillText(label, 338, 117, 293);
    if (direction !== "none") {
      ctx.translate(711, 112);
      if (direction === "up-left") ctx.rotate(-Math.PI * 0.75);
      if (direction === "up-right") ctx.rotate(-Math.PI * 0.25);
      if (direction === "left") ctx.rotate(Math.PI);
      ctx.lineWidth = 10;
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.moveTo(-34, 0);
      ctx.lineTo(33, 0);
      ctx.moveTo(2, -32);
      ctx.lineTo(34, 0);
      ctx.lineTo(2, 32);
      ctx.stroke();
    }
    ctx.restore();
    face(i, x, y, z, angle, width);
  });
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = ink;
  let row: number = hallGuides.length;
  for (const door of openings) {
    ctx.font = "500 59px " + family;
    ctx.fillText(
      galleryLettering[language].construction,
      w / 2,
      row * h + h / 2,
      w * 0.91,
    );
    face(row++, door.x - 0.037, door.y - door.h / 2 + 1.57, door.z, -Math.PI / 2, door.w > 4 ? 1.84 : 1.62);
  }
  for (const id of games) {
    const { x, y, z, width, height, depth } = gamePlinths[id];
    ctx.font = "600 68px " + family;
    ctx.fillText(generatedExhibitLabels[id][language], w / 2, row * h + 85, 710);
    ctx.font = "500 38px " + family;
    ctx.fillText(id === "game_detective_study" ? "CiGA 2026 Game Jam" : galleryLettering[language].city, w / 2, row * h + 158);
    for (const side of [-1, 1]) {
      face(row, x, y + height * 0.6, z + side * (depth / 2 + 0.004), side > 0 ? 0 : Math.PI, width * 0.51);
    }
    row++;
  }
  const screen = LIVE_SCREEN;
  ctx.font = "600 58px " + family;
  ctx.fillText(generatedExhibitLabels[screen.id][language], w / 2, row * h + h / 2, w * 0.91);
  face(
    row,
    screen.position.x,
    screen.position.y - screen.height / 2 - 0.265,
    screen.position.z,
    screen.angle,
    1.76,
  );
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  return { geometry, canvas };
}

export function GalleryDirections({ root }: { root: Object3D }) {
  const language = usePageLanguage();
  const reveal = useMemo(() => mainHallReveal(), []);
  useEffect(() => () => reveal.dispose(), [reveal]);
  const openings = useMemo(() => doorOpenings(root), [root]);
  const frames = useMemo(() => aluminium(openings), [openings]);
  const signs = useMemo(() => stairBoards(), []);
  const family = useCanvasFamily("sign", hallNumbers.main + hallTitle("main", language));
  const { geometry, canvas } = useMemo(() => typeset(language, openings, family), [language, openings, family]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => frames.dispose(), [frames]);
  useEffect(() => () => signs.dispose(), [signs]);
  return (
    <>
      <mesh geometry={reveal} name="Main Hall reveal" receiveShadow raycast={() => null}>
        <meshStandardMaterial color="#90999f" vertexColors roughness={.44} metalness={.23} />
      </mesh>
      <mesh geometry={frames} name="Door frames" raycast={() => null}>
        <meshStandardMaterial color="#868d90" roughness={0.68} metalness={0.14} />
      </mesh>
      <mesh geometry={signs} name="Archive stair signs" raycast={() => null}>
        <meshStandardMaterial color="#d3d6d6" roughness={0.79} />
      </mesh>
      <mesh geometry={geometry} name="Hall directions" raycast={() => null} renderOrder={5}>
        <meshBasicMaterial transparent depthWrite={false} toneMapped={false}>
          <canvasTexture attach="map" args={[canvas]} colorSpace={SRGBColorSpace} anisotropy={4} />
        </meshBasicMaterial>
      </mesh>
    </>
  );
}
