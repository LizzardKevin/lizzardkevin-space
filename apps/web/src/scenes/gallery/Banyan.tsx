import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { CanvasTexture, MathUtils, SRGBColorSpace, Vector3, type Group, type Mesh, type MeshBasicMaterial } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { banyanLabel } from "../../content/banyanLabel";
import { usePageLanguage } from "../../scroll/usePageLanguage";
import { ARCHIVE_FLOOR_Y, canSeeArchiveShelf } from "./archiveRoom";
import { banyanClay } from "./banyanClay";
import { useCanvasFamily } from "./useCanvasFamily";
import { inkLine } from "../../styles/spaceInk";

const shelf = new Vector3(-20.06, ARCHIVE_FLOOR_Y + 1.17, 4.83);
const focus = shelf.clone().add(new Vector3(-.05, .13, .09));

function surface(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const map = new CanvasTexture(canvas);
  map.anisotropy = 4;
  map.colorSpace = SRGBColorSpace;
  return map;
}

function shadows() {
  const map = surface(512, 256);
  const ctx = map.image.getContext("2d")!;
  function shade(x: number, y: number, w: number, h: number, opacity: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w, h);
    const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    fade.addColorStop(0, `rgba(24,23,27,${opacity})`);
    fade.addColorStop(1, "transparent");
    ctx.fillStyle = fade;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  shade(256, 128, 256, 128, .42);
  shade(256, 128, 162, 80, .62);
  return map;
}

function Engraving() {
  const language = usePageLanguage();
  const copy = banyanLabel[language];
  const family = useCanvasFamily();
  const texture = useRef<CanvasTexture>(null);
  const canvas = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1290;
    canvas.height = 780;
    return canvas;
  }, []);
  useLayoutEffect(() => {
    const ctx = canvas.getContext("2d")!;
    const zh = language === "zh";
    const steel = ctx.createLinearGradient(0, 0, 1290, 380);
    steel.addColorStop(0, "#b3b9bc");
    steel.addColorStop(.28, "#dce0df");
    steel.addColorStop(.8, "#c9cece");
    steel.addColorStop(1, "#bdc2c5");
    ctx.clearRect(0, 0, 1290, 780);
    ctx.beginPath();
    ctx.roundRect(0, 0, 1290, 780, 17);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = steel;
    ctx.fillRect(0, 0, 1290, 780);
    for (let i = 0; i < 780; i++) {
      ctx.fillStyle = Math.sin(i * 32.1) > 0 ? "#ffffff0c" : "#00000008";
      ctx.fillRect(0, i, 1290, 1);
    }
    ctx.fillStyle = "#343d42";
    inkLine(ctx, family, 49, copy.heading, 72, 97, 1146);
    ctx.fillRect(72, 137, 1146, 3);
    ctx.fillStyle = "#151a1d";
    inkLine(ctx, family, 94, copy.title, zh ? 30 : 70, 265, 1146);
    inkLine(ctx, family, zh ? 59 : 49, copy.size, 72, 370, 1146);
    inkLine(ctx, family, zh ? 59 : 49, copy.materials, 72, 449, 1146);
    inkLine(ctx, family, zh ? 59 : 49, copy.note, 72, 528, 1146);
    ctx.fillRect(72, 579, 56, 5);
    inkLine(ctx, family, zh ? 55 : 47, copy.invitation, 72, 686, 1146);
    ctx.restore();
    texture.current!.needsUpdate = true;
  }, [copy, language, family, canvas]);
  return <canvasTexture ref={texture} attach="map" args={[canvas]} colorSpace={SRGBColorSpace} anisotropy={4} />;
}

export default function Banyan({ active }: { active: boolean }) {
  const exhibit = useRef<Group>(null);
  const model = useMemo(() => banyanClay(), []);
  const board = useMemo(() => new RoundedBoxGeometry(.8, .023, .214, 2, .004), []);
  const plate = useMemo(() => new RoundedBoxGeometry(.43, .26, .009, 2, .004), []);
  const shadow = useMemo(() => shadows(), []);
  const motion = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)"), []);
  const eyes = useRef<Mesh>(null);
  const crown = useRef<Mesh>(null);
  const label = useRef<Group>(null);
  const face = useRef<MeshBasicMaterial>(null);
  const edge = useRef<MeshBasicMaterial>(null);
  const shade = useRef<MeshBasicMaterial>(null);
  const gaze = useMemo(() => new Vector3(), []);
  const toward = useMemo(() => new Vector3(), []);
  const state = useRef({ near: false, amount: 0, time: 0, blink: 0 });
  useEffect(() => () => {
    board.dispose();
    plate.dispose();
    shadow.dispose();
    model.trunk.dispose();
    model.foliage.dispose();
    model.eyes.dispose();
  }, [board, plate, shadow, model]);

  useFrame(({ camera }, delta) => {
    if (!active || document.hidden) return;
    exhibit.current!.visible = canSeeArchiveShelf(camera.position);
    if (!exhibit.current!.visible) return;
    const s = state.current;
    const distance = camera.position.distanceToSquared(focus);
    if (!s.near && !s.amount && distance > 1.75 ** 2) return;
    const facing = camera.getWorldDirection(gaze).dot(toward.subVectors(focus, camera.position).normalize());
    const near = s.near ? distance < 2 ** 2 && facing > .68 : distance < 1.75 ** 2 && facing > .8;
    if (!near && !s.amount) return;
    if (near && !s.near) {
      s.time = 0;
      s.blink = .46;
    }
    s.near = near;
    const still = motion.matches;
    const dt = Math.min(delta, .08);
    s.amount = still ? Number(near) : MathUtils.clamp(s.amount + (near ? dt : -dt) / .36, 0, 1);
    const opacity = MathUtils.smoothstep(s.amount, 0, 1);
    label.current!.visible = opacity > 0;
    label.current!.position.z = .055 - (still ? 0 : .009 * (1 - opacity));
    face.current!.opacity = edge.current!.opacity = opacity;
    shade.current!.opacity = opacity * .7;
    s.time += dt;
    const elapsed = s.time - s.blink;
    if (elapsed > .24) s.blink = s.time + 2.8 + Math.random() * 3.2;
    const blink = MathUtils.smoothstep(elapsed, 0, .085) - MathUtils.smoothstep(elapsed, .13, .24);
    eyes.current!.scale.y = still || !near ? 1 : 1 - .93 * blink;
    crown.current!.rotation.z = still ? 0 : .018 * Math.sin(s.time * 1.53) * opacity;
  });

  return (
    <group ref={exhibit} position={shelf} name="A Little Banyan">
      <mesh geometry={board} position={[0, -.0115, .106]}>
        <meshStandardMaterial color="#90989f" metalness={.21} roughness={.6} />
      </mesh>
      <mesh position={[0, -.055, .001]}>
        <planeGeometry args={[1.06, .219]} />
        <meshBasicMaterial map={shadow} transparent depthWrite={false} opacity={.54} />
      </mesh>
      <mesh position={[-.195, .119, .001]}>
        <planeGeometry args={[.48, .39]} />
        <meshBasicMaterial map={shadow} transparent depthWrite={false} opacity={.39} />
      </mesh>
      <mesh position={[-.216, .0006, .105]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[.355, .21]} />
        <meshBasicMaterial map={shadow} transparent depthWrite={false} />
      </mesh>
      <group position={[-.228, 0, .098]} scale={.001}>
        <mesh geometry={model.trunk}><meshBasicMaterial vertexColors /></mesh>
        <mesh ref={crown} geometry={model.foliage} position={[0, 125, 0]}>
          <meshBasicMaterial vertexColors />
        </mesh>
        <mesh ref={eyes} geometry={model.eyes} position={[0, 61, 31]}>
          <meshBasicMaterial color="#FFD287" toneMapped={false} />
        </mesh>
      </group>
      <group ref={label} visible={false} position={[.16, .126, .055]} rotation-x={-.31}>
        <mesh position={[.006, -.129, .005]} rotation-x={-Math.PI / 2 + .31} renderOrder={1}>
          <planeGeometry args={[.55, .14]} />
          <meshBasicMaterial ref={shade} map={shadow} transparent depthWrite={false} />
        </mesh>
        <mesh geometry={plate} renderOrder={2}>
          <meshBasicMaterial ref={edge} color="#7c8589" transparent depthWrite={false} />
        </mesh>
        <mesh position-z={.0046} renderOrder={3}>
          <planeGeometry args={[.43, .26]} />
          <meshBasicMaterial ref={face} transparent depthWrite={false} toneMapped={false}>
            <Engraving />
          </meshBasicMaterial>
        </mesh>
      </group>
    </group>
  );
}
