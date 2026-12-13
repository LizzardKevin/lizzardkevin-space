import "../runtime/suppressThirdPartyDeprecationWarnings";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  createRoot,
  extend,
  unmountComponentAtNode,
  useFrame,
  useLoader,
  useThree,
  type RootStore,
} from "@react-three/fiber";
import {
  AmbientLight,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Fog,
  Group,
  Matrix4,
  Mesh,
  MeshToonMaterial,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
} from "three";
import { FontLoader } from "three/addons/loaders/FontLoader.js";
import helvetikerFontUrl from "three/examples/fonts/helvetiker_bold.typeface.json?url&inline";
import { createLobbyLetterLayout } from "./startLobbyLetterLayout";
import { LobbyTypeHover, poseLobbyHoverShard } from "./startLobbyTypeHover";
import { resolveStartLobbyTilt } from "./startLobbyHandoff";
import {
  START_LOBBY_INTRO_ASSEMBLED_CLOCK_S,
  planLobbyShardFlight,
  sampleLobbyShardFlight,
  setLobbyShardLocalPosition,
  type LobbyShatterClock,
} from "./startLobbyIntroShatter";
import {
  createCenteredLobbyTextGeometry,
  SIGNATURE_GLYPH_CUTS,
  SPACE_GLYPH_CUTS,
  splitLobbyGlyphGeometry,
} from "./startLobbyGlyphCuts";
import {
  createStartLobbyRootOwner,
  type StartLobbyRootOwner,
} from "./startLobbyRootOwner";
import { releaseStartLobbyRouteRenderer } from "./startLobbyRendererRelease";
import { syncStartLobbyViewport } from "./startLobbyViewport";
import { StartLobbyBarrage, type StartLobbyBarrageHandle } from "./StartLobbyBarrage";
import { StartLobbyIntro } from "./StartLobbyIntro";
import "./startLobby.css";

extend({
  AmbientLight,
  DirectionalLight,
  Fog,
  Group,
  Mesh,
  MeshToonMaterial,
});

type LobbyRoot = ReturnType<typeof createRoot>;

type StartLobbyProps = {
  disposing: boolean;
  onTrustedEnter: () => void;
  onDisposed: () => void;
  replayIntro: boolean;
  holdIntro: boolean;
};

type LobbyWordReady = (word: string) => void;

const START_LOBBY_WORD_COUNT = 2;
const LOBBY_SPACE_KERNING = { PA: -0.08, AC: -0.07 };
const LOBBY_SURFACE_COLORS = [new Color("#262521"), new Color("#756e61"), new Color("#a08768")];

// The extrusions have separate face vertices. Baking their three finishes keeps each moving piece to one draw.
function colorLobbySurface(geometry: BufferGeometry) {
  const positions = geometry.getAttribute("position");
  const colors = new Float32Array(positions.count * 3);
  const shadow = new Color("#141310");
  const face = new Color();
  for (const { start, count, materialIndex } of geometry.groups) {
    const color = LOBBY_SURFACE_COLORS[materialIndex ?? 0];
    for (let i = start; i < start + count; i++) {
      const shade = Math.max(0, Math.min(1, .34 - positions.getY(i) * .64));
      const surface = materialIndex === 0 ? face.copy(color).lerp(shadow, shade * .5) : color;
      surface.toArray(colors, i * 3);
    }
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
}

function useLobbyTypeMaterial() {
  const material = useMemo(() => new MeshToonMaterial({ vertexColors: true, transparent: true }), []);
  useEffect(() => () => material.dispose(), [material]);
  return material;
}

type LobbyLetterGeometry = {
  geometry: ReturnType<typeof createCenteredLobbyTextGeometry>;
  makePieces(): (ReturnType<typeof splitLobbyGlyphGeometry>[number] & { flight: ReturnType<typeof planLobbyShardFlight> })[];
  x: number;
  y: number;
};

function LobbyFlyingShard({ geometry }: { geometry: BufferGeometry }) {
  const material = useLobbyTypeMaterial();
  return <mesh geometry={geometry} material={material} visible={false} />;
}

function LobbySculpturalLetter({
  letter,
  shatterClock,
  hover,
}: {
  letter: LobbyLetterGeometry;
  shatterClock: LobbyShatterClock;
  hover: LobbyTypeHover;
}) {
  const material = useLobbyTypeMaterial();
  const letterRef = useRef<Group>(null);
  const assembledRef = useRef<Mesh<BufferGeometry, MeshToonMaterial>>(null);
  const cutsRef = useRef<Group>(null);
  const projection = useMemo(() => ({ home: new Vector3(), worldToLetter: new Matrix4() }), []);
  // A returning visitor only needs the cuts of letters they actually touch.
  const [needPieces, setNeedPieces] = useState(shatterClock.playIntro);
  const pieces = useMemo(() => needPieces ? letter.makePieces() : [], [letter, needPieces]);
  const landMs = useMemo(() => Math.max(0, ...pieces.map(({ flight }) => flight.endMs)), [pieces]);
  const strengthsRef = useRef<number[]>([]);
  const height = letter.geometry.boundingBox!.max.y - letter.geometry.boundingBox!.min.y;
  useLayoutEffect(() => hover.register(assembledRef.current!), [hover]);
  useEffect(() => () => pieces.forEach(({ geometry }) => geometry.dispose()), [pieces]);

  useFrame(({ camera, size, clock, invalidate }, delta) => {
    const group = letterRef.current;
    const assembled = assembledRef.current;
    const cuts = cutsRef.current;
    if (!group || !assembled || !cuts) return;
    const elapsedMs = shatterClock.value * 1000;
    const meshes = cuts.children as Mesh<BufferGeometry, MeshToonMaterial>[];
    if (elapsedMs >= landMs) {
      const strengths = strengthsRef.current;
      const contact = hover.surface === assembled ? hover.contact : null;
      if (contact && !needPieces) setNeedPieces(true);
      let open = false;
      if (hover.reducedMotion) strengths.fill(0);
      else if (contact || strengths.some(value => value > 0)) {
        for (const [i, mesh] of meshes.entries()) {
          strengths[i] = poseLobbyHoverShard(
            mesh, pieces[i].pivot, contact, height, i, strengths[i] ?? 0, delta, clock.elapsedTime,
          );
          mesh.visible = true;
          mesh.material.opacity = 1;
          if (strengths[i] > 0) open = true;
        }
      }
      assembled.visible = !open;
      cuts.visible = open;
      if (open) invalidate();
      return;
    }
    assembled.visible = false;
    cuts.visible = true;

    // Project the final pivot through the same live camera and tilt the complete word uses.
    camera.updateWorldMatrix(true, false);
    group.updateWorldMatrix(true, false);
    const { home, worldToLetter } = projection;
    worldToLetter.copy(group.matrixWorld).invert();
    const aspect = Math.max(1, size.width) / Math.max(1, size.height);
    for (const [i, piece] of meshes.entries()) {
      const { pivot, flight } = pieces[i];
      home.copy(pivot).applyMatrix4(group.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      const restDepth = home.z;
      home.applyMatrix4(camera.projectionMatrix);
      const pose = sampleLobbyShardFlight(flight, home, elapsedMs, aspect);
      if (pose.settled) piece.position.copy(pivot);
      else setLobbyShardLocalPosition(piece.position, pose, restDepth, camera, worldToLetter);
      piece.rotation.set(pose.pitch, pose.yaw, pose.roll);
      piece.material.opacity = pose.alpha;
      piece.visible = pose.alpha > 0;
    }
  });

  return (
    <group ref={letterRef} position={[letter.x, letter.y, 0]}>
      <mesh ref={assembledRef} geometry={letter.geometry} material={material} visible={!shatterClock.playIntro} />
      <group ref={cutsRef} visible={false}>
        {pieces.map(({ geometry }, i) => (
          <LobbyFlyingShard key={i} geometry={geometry} />
        ))}
      </group>
    </group>
  );
}

function LobbyFlyingWord({
  text,
  size,
  glyphCuts,
  letterGap,
  pairGapAdjustments,
  y,
  shatterClock,
  hover,
  onReady,
}: {
  text: string;
  size: number;
  glyphCuts: typeof SPACE_GLYPH_CUTS;
  letterGap?: number;
  pairGapAdjustments?: Readonly<Record<string, number>>;
  y: number;
  shatterClock: LobbyShatterClock;
  hover: LobbyTypeHover;
  onReady(): void;
}) {
  const font = useLoader(FontLoader, helvetikerFontUrl);
  const letters = useMemo(() => {
    return createLobbyLetterLayout(text, font, size, letterGap, pairGapAdjustments).map(({ character, geometry, x, y }, index) => {
      colorLobbySurface(geometry);
      const makePieces = () => splitLobbyGlyphGeometry(geometry, glyphCuts[character]).map((piece, i) => {
        colorLobbySurface(piece.geometry);
        const { x: px, y: py, z: pz } = piece.pivot;
        piece.geometry.translate(-px, -py, -pz);
        return { ...piece, flight: planLobbyShardFlight(index, i, piece.pivot, text.length, size) };
      });
      return { geometry, x, y, makePieces };
    });
  }, [font, glyphCuts, letterGap, pairGapAdjustments, size, text]);

  useEffect(
    () => () => letters.forEach(({ geometry }) => geometry.dispose()),
    [letters],
  );
  useEffect(() => onReady(), [onReady]);

  return (
    <group name={text} position={[0, y, 0]}>
      {letters.map((letter, index) => (
        <LobbySculpturalLetter key={index} letter={letter} shatterClock={shatterClock} hover={hover} />
      ))}
    </group>
  );
}

function LobbyTypography({
  artRef,
  shatterClock,
  hover,
  onWordReady,
}: {
  artRef: RefObject<Group | null>;
  shatterClock: LobbyShatterClock;
  hover: LobbyTypeHover;
  onWordReady: LobbyWordReady;
}) {
  const scale = useThree(({ size }) => Math.min(1, size.width / Math.max(1, size.height) / 1.18));
  const handleTitleReady = useCallback(() => onWordReady("title"), [onWordReady]);
  const handleSpaceReady = useCallback(() => onWordReady("space"), [onWordReady]);
  useFrame(({ camera, size }) => {
    if (shatterClock.value >= START_LOBBY_INTRO_ASSEMBLED_CLOCK_S) hover.pick(camera, size.width, size.height);
  }, -1);
  return (
    <group ref={artRef} rotation={[-0.025, 0.035, 0]} scale={scale}>
      <LobbyFlyingWord
        text="LIZZARDKEVIN"
        glyphCuts={SIGNATURE_GLYPH_CUTS}
        size={0.38}
        y={0.58}
        shatterClock={shatterClock}
        hover={hover}
        onReady={handleTitleReady}
      />
      <LobbyFlyingWord
        text="SPACE"
        glyphCuts={SPACE_GLYPH_CUTS}
        size={1.24}
        letterGap={0.1}
        pairGapAdjustments={LOBBY_SPACE_KERNING}
        y={-0.72}
        shatterClock={shatterClock}
        hover={hover}
        onReady={handleSpaceReady}
      />
    </group>
  );
}

function LobbyScene({
  artRef,
  shatterClock,
  hover,
  onWordReady,
}: {
  artRef: RefObject<Group | null>;
  shatterClock: LobbyShatterClock;
  hover: LobbyTypeHover;
  onWordReady: LobbyWordReady;
}) {
  return (
    <>
      <fog attach="fog" args={["#f2f0ea", 8, 18]} />
      <ambientLight intensity={2.15} />
      <directionalLight position={[-3, 5, 7]} intensity={3.05} />
      <directionalLight position={[6, -2, -4]} color="#fff8eb" intensity={1.7} />
      <Suspense fallback={null}>
        <LobbyTypography artRef={artRef} shatterClock={shatterClock} hover={hover} onWordReady={onWordReady} />
      </Suspense>
    </>
  );
}

const LOBBY_INTRO_SEEN_KEY = "spaceLobbyIntroSeen";

function shouldPlayLobbyIntro(replayIntro: boolean) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  if (replayIntro) return true;
  try {
    return sessionStorage.getItem(LOBBY_INTRO_SEEN_KEY) !== "1";
  } catch {
    return true;
  }
}

function markLobbyIntroSeen() {
  try {
    sessionStorage.setItem(LOBBY_INTRO_SEEN_KEY, "1");
  } catch {
    // A blocked session store should leave the lobby usable.
  }
}

export default function StartLobby({ disposing, onTrustedEnter, onDisposed, replayIntro, holdIntro }: StartLobbyProps) {
  const containerRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const barrageRef = useRef<StartLobbyBarrageHandle>(null);
  const artRef = useRef<Group>(null);
  const [hover] = useState(() => new LobbyTypeHover());
  const storeRef = useRef<RootStore | null>(null);
  const rendererRef = useRef<WebGLRenderer | null>(null);
  const rootOwnerRef = useRef<StartLobbyRootOwner<LobbyRoot> | null>(null);
  const effectMountedRef = useRef(false);
  const { t } = useTranslation();
  const routeCleanupStartedRef = useRef(false);
  const releaseStartedRef = useRef(false);
  const disposedRef = useRef(false);
  const initPromiseRef = useRef<Promise<void> | null>(null);
  const fadeReleaseRef = useRef<(() => void) | null>(null);
  const [introReplayed] = useState(replayIntro);
  const [introMounted, setIntroMounted] = useState(() => shouldPlayLobbyIntro(introReplayed));
  const shatterClockRef = useRef<LobbyShatterClock>({
    value: introMounted ? 0 : START_LOBBY_INTRO_ASSEMBLED_CLOCK_S,
    playIntro: introMounted,
  });
  const [introActive, setIntroActive] = useState(introMounted);
  const [typographyReady, setTypographyReady] = useState(false);
  const readyWordsRef = useRef<Set<string>>(new Set());
  const handleIntroSettled = useCallback(() => {
    markLobbyIntroSeen();
    setIntroActive(false);
  }, []);
  const handleIntroExited = useCallback(() => setIntroMounted(false), []);
  const handleWordReady = useCallback((word: string) => {
    const readyWords = readyWordsRef.current;
    if (readyWords.has(word)) return;
    readyWords.add(word);
    if (readyWords.size >= START_LOBBY_WORD_COUNT) setTypographyReady(true);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    effectMountedRef.current = true;

    rootOwnerRef.current ??= createStartLobbyRootOwner(
      () => createRoot(canvas),
      (_root, release) => {
        if (release.kind === "route-cleanup") {
          routeCleanupStartedRef.current = true;
          const renderer = rendererRef.current;
          rendererRef.current = null;
          storeRef.current = null;
          if (renderer) releaseStartLobbyRouteRenderer(renderer);
          unmountComponentAtNode(canvas);
          return;
        }
        unmountComponentAtNode(canvas, () => release.onReleased());
      },
    );
    const rootOwner = rootOwnerRef.current;

    try {
      const root = rootOwner.mount();
      initPromiseRef.current ??= root
        .configure({
          frameloop: "demand",
          dpr: [1, 1.25],
          shadows: false,
          camera: { fov: 34, near: 0.1, far: 40, position: [0, 0.1, 11.5] },
          gl: (properties) => {
            const renderer = new WebGLRenderer({
              canvas: properties.canvas as HTMLCanvasElement,
              antialias: true,
              alpha: true,
              powerPreference: "low-power",
            });
            renderer.setClearAlpha(0);
            if (routeCleanupStartedRef.current) releaseStartLobbyRouteRenderer(renderer);
            else rendererRef.current = renderer;
            return renderer;
          },
        })
        .then((configuredRoot) => {
          if (!effectMountedRef.current || releaseStartedRef.current) return;
          const store = configuredRoot.render(
            <LobbyScene
              artRef={artRef}
              shatterClock={shatterClockRef.current}
              hover={hover}
              onWordReady={handleWordReady}
            />,
          );
          storeRef.current = store;
          const bounds = containerRef.current?.getBoundingClientRect();
          if (bounds) syncStartLobbyViewport(store, bounds.width, bounds.height);
        })
        .catch(() => {
          storeRef.current = null;
        });
    } catch {
      initPromiseRef.current = Promise.resolve();
    }

    return () => {
      effectMountedRef.current = false;
      rootOwner.scheduleUnmount();
    };
  }, [handleWordReady, hover]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries.find((candidate) => candidate.target === container);
      if (!entry) return;
      syncStartLobbyViewport(storeRef.current, entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!disposing || releaseStartedRef.current) return;
    const finishDisposal = () => {
      if (disposedRef.current) return;
      disposedRef.current = true;
      storeRef.current = null;
      rendererRef.current = null;
      onDisposed();
    };

    const startRelease = () => {
      if (releaseStartedRef.current) return;
      releaseStartedRef.current = true;
      void (initPromiseRef.current ?? Promise.resolve()).then(() => {
        const rootOwner = rootOwnerRef.current;
        if (!rootOwner) finishDisposal();
        else rootOwner.dispose(finishDisposal);
      });
    };

    // 非弱化动效时先等 fade-to-white 动画播完再释放 R3F（main 的 onAnimationEnd 触发）；
    // 动画缺失（reduced-motion 等）时立即释放，避免卡在 disposing。
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      startRelease();
      return;
    }
    fadeReleaseRef.current = startRelease;
  }, [disposing, onDisposed]);

  const applyPointerTilt = useCallback((clientX: number, clientY: number, pointerType: string) => {
    if (disposing) return;
    barrageRef.current?.setPointer(clientX, clientY);
    if (hover.reducedMotion) return;
    if (pointerType === "touch") hover.clear();
    else hover.move(clientX, clientY);
    const art = artRef.current;
    const store = storeRef.current;
    if (!art || !store) return;
    const tilt = resolveStartLobbyTilt(clientX, clientY, window.innerWidth, window.innerHeight);
    art.rotation.set(tilt.x, tilt.y, 0);
    art.position.set(tilt.y * art.scale.x, tilt.x * 0.65 * art.scale.y, 0);
    store.getState().invalidate();
  }, [disposing, hover]);

  const resetPointerTilt = useCallback(() => {
    hover.clear();
    barrageRef.current?.resetPointer();
    const art = artRef.current;
    const store = storeRef.current;
    if (!art || !store) return;
    art.rotation.set(-0.025, 0.035, 0);
    art.position.set(0, 0, 0);
    store.getState().invalidate();
  }, [hover]);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => {
      hover.setReducedMotion(preference.matches);
      resetPointerTilt();
    };
    const resetWhenHidden = () => {
      if (document.hidden) resetPointerTilt();
    };
    syncMotion();
    preference.addEventListener("change", syncMotion);
    window.addEventListener("blur", resetPointerTilt);
    document.addEventListener("visibilitychange", resetWhenHidden);
    return () => {
      preference.removeEventListener("change", syncMotion);
      window.removeEventListener("blur", resetPointerTilt);
      document.removeEventListener("visibilitychange", resetWhenHidden);
    };
  }, [hover, resetPointerTilt]);

  return (
    <main
      ref={containerRef}
      className="start-lobby"
      data-disposing={disposing ? "true" : "false"}
      data-intro={introActive && !disposing ? "active" : "settled"}
      data-intro-replay={introReplayed ? "true" : undefined}
      onPointerMove={(event) => applyPointerTilt(event.clientX, event.clientY, event.pointerType)}
      onPointerDown={(event) => applyPointerTilt(event.clientX, event.clientY, event.pointerType)}
      onPointerLeave={resetPointerTilt}
      onPointerCancel={resetPointerTilt}
      onAnimationEnd={(event) => {
        if (event.animationName !== "startLobbyFadeToWhite") return;
        fadeReleaseRef.current?.();
      }}
    >
      <h1 className="start-lobby__accessible-title">LizzardKevin Space</h1>
      <StartLobbyBarrage ref={barrageRef} />
      <canvas ref={canvasRef} className="start-lobby__canvas" aria-hidden="true" />
      {introMounted && !disposing && !holdIntro ? (
        <StartLobbyIntro
          ready={typographyReady}
          clockRef={shatterClockRef}
          canvasRef={canvasRef}
          storeRef={storeRef}
          onSettled={handleIntroSettled}
          onExited={handleIntroExited}
        />
      ) : null}
      <button
        className="start-lobby__enter"
        type="button"
        disabled={disposing}
        onClick={() => {
          hover.clear();
          shatterClockRef.current.value = START_LOBBY_INTRO_ASSEMBLED_CLOCK_S;
          storeRef.current?.getState().invalidate();
          markLobbyIntroSeen();
          onTrustedEnter();
        }}
      >
        {t("route.enterSpace")}
      </button>
      {!disposing && <Link className="start-lobby__browse" to="/works">
        {t("route.browseWorks")} <span aria-hidden="true">↗</span>
      </Link>}
    </main>
  );
}
