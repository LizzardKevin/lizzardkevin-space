import "../runtime/suppressThirdPartyDeprecationWarnings";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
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
  PerspectiveCamera,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
} from "three";
import { FontLoader } from "three/addons/loaders/FontLoader.js";
import helvetikerFontUrl from "three/examples/fonts/helvetiker_bold.typeface.json?url";
import { resolveStartLobbyTilt } from "./startLobbyHandoff";
import {
  START_LOBBY_INTRO_ASSEMBLED_CLOCK_S,
  applyLobbySignatureScale,
  planLobbyShardFlight,
  sampleLobbyShardFlight,
  sampleLobbySignatureIntro,
  setLobbyShardLocalPosition,
  type LobbyShatterClock,
} from "./startLobbyIntroShatter";
import {
  createCenteredLobbyTextGeometry,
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
import { createLobbySignatureFocus, SIGNATURE_CAPTURE_LAYER } from "./startLobbySignatureFocus";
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
const LOBBY_LIGHT_LAYER_MASK = 1 | (1 << SIGNATURE_CAPTURE_LAYER);
const LOBBY_SPACE_KERNING = { PA: -0.08, AC: -0.07 };
const LOBBY_SURFACE_COLORS = [new Color("#f3f0e7"), new Color("#182b2d"), new Color("#77b3a4")];

// The extrusions have separate face vertices. Baking their three finishes keeps each moving piece to one draw.
function colorLobbySurface(geometry: BufferGeometry) {
  const colors = new Float32Array(geometry.getAttribute("position").count * 3);
  for (const { start, count, materialIndex } of geometry.groups) {
    const color = LOBBY_SURFACE_COLORS[materialIndex ?? 0];
    for (let i = start; i < start + count; i++) color.toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
}

function useLobbyTypeMaterial() {
  const material = useMemo(() => new MeshToonMaterial({ vertexColors: true, transparent: true }), []);
  useEffect(() => () => material.dispose(), [material]);
  return material;
}

function LobbyWord({
  text,
  size,
  y,
  shatterClock,
  onReady,
}: {
  text: string;
  size: number;
  y: number;
  shatterClock: LobbyShatterClock;
  onReady(): void;
}) {
  const font = useLoader(FontLoader, helvetikerFontUrl);
  const geometry = useMemo(() => {
    const word = createCenteredLobbyTextGeometry(text, font, size, 0.32);
    colorLobbySurface(word);
    return word;
  }, [font, size, text]);
  const material = useLobbyTypeMaterial();
  const wordRef = useRef<Mesh<BufferGeometry, MeshToonMaterial>>(null);
  const focus = useMemo(() => shatterClock.playIntro ? createLobbySignatureFocus() : null, [shatterClock.playIntro]);
  const bounds = geometry.boundingBox;
  const centerDepth = bounds ? (bounds.min.z + bounds.max.z) / 2 : 0;
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => focus?.dispose(), [focus]);
  useEffect(() => onReady(), [onReady]);

  useFrame(({ gl, scene, camera, size: viewport }) => {
    const word = wordRef.current;
    if (!word) return;
    const { alpha, scale, defocus } = sampleLobbySignatureIntro(shatterClock.value * 1000);
    word.visible = alpha > 0;
    applyLobbySignatureScale(word, y, centerDepth, scale);
    word.material.opacity = alpha;
    if (focus && camera instanceof PerspectiveCamera) {
      const radius = Math.min(9, Math.min(viewport.width, viewport.height) * 0.009) * defocus;
      focus.render(gl, scene, camera, word, viewport.width, viewport.height, radius, alpha);
    }
  });

  return (
    <>
      <mesh ref={wordRef} geometry={geometry} material={material} position={[0, y, 0]} visible={!shatterClock.playIntro} />
      {focus && <primitive object={focus.quad} />}
    </>
  );
}

type LobbyLetterGeometry = {
  geometry: ReturnType<typeof createCenteredLobbyTextGeometry>;
  pieces: (ReturnType<typeof splitLobbyGlyphGeometry>[number] & { flight: ReturnType<typeof planLobbyShardFlight> })[];
  x: number;
  landMs: number;
};

function LobbyFlyingShard({ geometry }: { geometry: BufferGeometry }) {
  const material = useLobbyTypeMaterial();
  return <mesh geometry={geometry} material={material} visible={false} />;
}

function LobbySculpturalLetter({
  letter,
  shatterClock,
}: {
  letter: LobbyLetterGeometry;
  shatterClock: LobbyShatterClock;
}) {
  const material = useLobbyTypeMaterial();
  const letterRef = useRef<Group>(null);
  const assembledRef = useRef<Mesh<BufferGeometry, MeshToonMaterial>>(null);
  const cutsRef = useRef<Group>(null);
  const projection = useMemo(() => ({ home: new Vector3(), worldToLetter: new Matrix4() }), []);

  useFrame(({ camera, size }) => {
    const group = letterRef.current;
    const assembled = assembledRef.current;
    const cuts = cutsRef.current;
    if (!group || !assembled || !cuts) return;
    const elapsedMs = shatterClock.value * 1000;
    const landed = elapsedMs >= letter.landMs;
    assembled.visible = landed;
    cuts.visible = !landed;
    if (landed) return;

    // Project the final pivot through the same live camera and tilt the complete word uses.
    camera.updateWorldMatrix(true, false);
    group.updateWorldMatrix(true, false);
    const { home, worldToLetter } = projection;
    worldToLetter.copy(group.matrixWorld).invert();
    const aspect = Math.max(1, size.width) / Math.max(1, size.height);
    const pieces = cuts.children as Mesh<BufferGeometry, MeshToonMaterial>[];
    for (const [i, piece] of pieces.entries()) {
      const { pivot, flight } = letter.pieces[i];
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
    <group ref={letterRef} position={[letter.x, 0, 0]}>
      <mesh ref={assembledRef} geometry={letter.geometry} material={material} visible={letter.pieces.length === 0} />
      <group ref={cutsRef} visible={false}>
        {letter.pieces.map(({ geometry }, i) => (
          <LobbyFlyingShard key={i} geometry={geometry} />
        ))}
      </group>
    </group>
  );
}

function LobbyEvenlySpacedWord({
  text,
  size,
  letterGap,
  pairGapAdjustments,
  y,
  shatterClock,
  onReady,
}: {
  text: string;
  size: number;
  letterGap: number;
  pairGapAdjustments?: Readonly<Record<string, number>>;
  y: number;
  shatterClock: LobbyShatterClock;
  onReady(): void;
}) {
  const font = useLoader(FontLoader, helvetikerFontUrl);
  const playIntro = shatterClock.playIntro;
  const letters = useMemo(() => {
    const geometries = Array.from(text, (letter) =>
      createCenteredLobbyTextGeometry(letter, font, size, 0.32),
    );
    const widths = geometries.map((geometry) => {
      const bounds = geometry.boundingBox;
      return bounds ? bounds.max.x - bounds.min.x : size;
    });
    const gaps = Array.from({ length: Math.max(0, text.length - 1) }, (_, index) => {
      const pair = `${text[index]}${text[index + 1]}`;
      return letterGap + (pairGapAdjustments?.[pair] ?? 0);
    });
    const totalWidth =
      widths.reduce((sum, width) => sum + width, 0) +
      gaps.reduce((sum, gap) => sum + gap, 0);
    let cursor = -totalWidth / 2;

    return geometries.map((geometry, index) => {
      const width = widths[index] ?? size;
      const x = cursor + width / 2;
      cursor += width + (gaps[index] ?? 0);
      colorLobbySurface(geometry);
      if (!playIntro) return { geometry, x, pieces: [], landMs: 0 };
      const pieces = splitLobbyGlyphGeometry(geometry, SPACE_GLYPH_CUTS[text[index]]).map((piece, i) => {
        colorLobbySurface(piece.geometry);
        const { x: px, y: py, z: pz } = piece.pivot;
        piece.geometry.translate(-px, -py, -pz);
        return { ...piece, flight: planLobbyShardFlight(index, i, piece.pivot) };
      });
      const landMs = Math.max(...pieces.map(({ flight }) => flight.endMs));
      return { geometry, x, pieces, landMs };
    });
  }, [font, letterGap, pairGapAdjustments, playIntro, size, text]);

  useEffect(
    () => () => {
      for (const { geometry, pieces } of letters) {
        geometry.dispose();
        pieces.forEach(({ geometry: pieceGeometry }) => pieceGeometry.dispose());
      }
    },
    [letters],
  );
  useEffect(() => onReady(), [onReady]);

  return (
    <group position={[0, y, 0]}>
      {letters.map((letter, index) => (
        <LobbySculpturalLetter key={index} letter={letter} shatterClock={shatterClock} />
      ))}
    </group>
  );
}

function LobbyTypography({
  artRef,
  shatterClock,
  onWordReady,
}: {
  artRef: RefObject<Group | null>;
  shatterClock: LobbyShatterClock;
  onWordReady: LobbyWordReady;
}) {
  const scale = useThree(({ size }) => Math.min(1, size.width / Math.max(1, size.height) / 1.18));
  const handleTitleReady = useCallback(() => onWordReady("title"), [onWordReady]);
  const handleSpaceReady = useCallback(() => onWordReady("space"), [onWordReady]);
  return (
    <group ref={artRef} rotation={[-0.025, 0.035, 0]} scale={scale}>
      <LobbyWord
        text="LIZZARDKEVIN"
        size={0.38}
        y={0.58}
        shatterClock={shatterClock}
        onReady={handleTitleReady}
      />
      <LobbyEvenlySpacedWord
        text="SPACE"
        size={1.24}
        letterGap={0.1}
        pairGapAdjustments={LOBBY_SPACE_KERNING}
        y={-0.72}
        shatterClock={shatterClock}
        onReady={handleSpaceReady}
      />
    </group>
  );
}

function LobbyScene({
  artRef,
  shatterClock,
  onWordReady,
}: {
  artRef: RefObject<Group | null>;
  shatterClock: LobbyShatterClock;
  onWordReady: LobbyWordReady;
}) {
  return (
    <>
      <fog attach="fog" args={["#69827e", 8, 18]} />
      <ambientLight intensity={1.9} layers-mask={LOBBY_LIGHT_LAYER_MASK} />
      <directionalLight position={[-3, 5, 7]} intensity={2.4} layers-mask={LOBBY_LIGHT_LAYER_MASK} />
      <Suspense fallback={null}>
        <LobbyTypography artRef={artRef} shatterClock={shatterClock} onWordReady={onWordReady} />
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
  const storeRef = useRef<RootStore | null>(null);
  const rendererRef = useRef<WebGLRenderer | null>(null);
  const rootOwnerRef = useRef<StartLobbyRootOwner<LobbyRoot> | null>(null);
  const effectMountedRef = useRef(false);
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
  }, [handleWordReady]);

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

  const applyPointerTilt = useCallback((clientX: number, clientY: number) => {
    barrageRef.current?.setPointer(clientX, clientY);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const art = artRef.current;
    const store = storeRef.current;
    if (!art || !store) return;
    const tilt = resolveStartLobbyTilt(clientX, clientY, window.innerWidth, window.innerHeight);
    art.rotation.set(tilt.x, tilt.y, 0);
    store.getState().invalidate();
  }, []);

  const resetPointerTilt = useCallback(() => {
    barrageRef.current?.resetPointer();
    const art = artRef.current;
    const store = storeRef.current;
    if (!art || !store || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    art.rotation.set(-0.025, 0.035, 0);
    store.getState().invalidate();
  }, []);

  return (
    <main
      ref={containerRef}
      className="start-lobby"
      data-disposing={disposing ? "true" : "false"}
      data-intro={introActive && !disposing ? "active" : "settled"}
      data-intro-replay={introReplayed ? "true" : undefined}
      onPointerMove={(event) => applyPointerTilt(event.clientX, event.clientY)}
      onPointerDown={(event) => applyPointerTilt(event.clientX, event.clientY)}
      onPointerLeave={resetPointerTilt}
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
          shatterClockRef.current.value = START_LOBBY_INTRO_ASSEMBLED_CLOCK_S;
          storeRef.current?.getState().invalidate();
          markLobbyIntroSeen();
          onTrustedEnter();
        }}
      >
        Enter
      </button>
    </main>
  );
}
