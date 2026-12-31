import "../runtime/suppressThirdPartyDeprecationWarnings";
import { useAudioDirector } from "../audio/useAudioDirector";
import { playGatewaySound } from "./gatewaySound";
import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  createRoot,
  extend,
  unmountComponentAtNode,
  useFrame,
  useThree,
  type RootStore,
} from "@react-three/fiber";
import {
  Group,
  Matrix4,
  Mesh,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type ShaderMaterial,
} from "three";
import { createLobbyLetterLayout, type LobbyWord } from "./startLobbyLetterLayout";
import { LobbyTypeHover } from "./startLobbyTypeHover";
import { createLobbyGlass, mapLobbyGlass } from "./lobbyGlass";
import type { LobbyOutline } from "./lobbyGlassProfiles";
import { LOBBY_REST_ROTATION, LobbyTiltMotion } from "./startLobbyTilt";
import {
  START_LOBBY_INTRO_ASSEMBLED_CLOCK_S,
  LOBBY_DIVE_MS,
  lobbyDiveDistance,
  sampleLobbyDive,
  planLobbyShardFlight,
  sampleLobbyShardFlight,
  setLobbyShardLocalPosition,
  LobbyShatterClock,
} from "./startLobbyIntroShatter";
import {
  createCenteredLobbyTextGeometry,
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
import { LobbyAperture } from "./LobbyAperture";
import "./startLobby.css";

extend({
  Group,
  Mesh,
});

type LobbyRoot = ReturnType<typeof createRoot>;

type StartLobbyProps = {
  disposing: boolean;
  onTrustedEnter: () => void;
  onGalleryCovered: () => void;
  onStudioCovered: () => void;
  onDisposed: () => void;
};

type LobbyWordReady = (word: string) => void;

const START_LOBBY_WORD_COUNT = 2;
function useLobbyTypeMaterial(hover: LobbyTypeHover) {
  const material = useMemo(() => createLobbyGlass(hover), [hover]);
  useEffect(() => () => material.dispose(), [material]);
  return material;
}

type LobbyLetterGeometry = {
  geometry: ReturnType<typeof createCenteredLobbyTextGeometry>;
  makePieces(): (ReturnType<typeof splitLobbyGlyphGeometry>[number] & { flight: ReturnType<typeof planLobbyShardFlight> })[];
  x: number;
  y: number;
};

function LobbyFlyingShard({ geometry, hover }: { geometry: BufferGeometry; hover: LobbyTypeHover }) {
  const material = useLobbyTypeMaterial(hover);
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
  const material = useLobbyTypeMaterial(hover);
  const letterRef = useRef<Group>(null);
  const assembledRef = useRef<Mesh<BufferGeometry, ShaderMaterial>>(null);
  const cutsRef = useRef<Group>(null);
  const projection = useMemo(() => ({ home: new Vector3(), worldToLetter: new Matrix4() }), []);
  const pieces = useMemo(() => letter.makePieces(), [letter]);
  const landMs = useMemo(() => Math.max(0, ...pieces.map(({ flight }) => flight.endMs)), [pieces]);
  useLayoutEffect(() => hover.register(assembledRef.current!), [hover]);
  useEffect(() => () => pieces.forEach(({ geometry }) => geometry.dispose()), [pieces]);

  useFrame(({ camera, size }) => {
    const group = letterRef.current;
    const assembled = assembledRef.current;
    const cuts = cutsRef.current;
    if (!group || !assembled || !cuts) return;
    const elapsedMs = shatterClock.value * 1000;
    const meshes = cuts.children as Mesh<BufferGeometry, ShaderMaterial>[];
    const progress = shatterClock.dive;
    if (progress !== null) {
      assembled.visible = false;
      cuts.visible = true;
      for (let i = 0; i < meshes.length; i++) {
        const mesh = meshes[i];
        const { pivot, flight } = pieces[i];
        const pose = sampleLobbyDive(flight, pivot, letter.x, progress);
        mesh.position.set(pivot.x + pose.x, pivot.y + pose.y, pivot.z + pose.z);
        mesh.rotation.set(pose.pitch, pose.yaw, pose.roll);
        mesh.material.uniforms.alpha.value = 1;
        mesh.visible = true;
      }
      return;
    }
    if (elapsedMs >= landMs) {
      assembled.visible = true;
      cuts.visible = false;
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
    for (let i = 0; i < meshes.length; i++) {
      const piece = meshes[i];
      const { pivot, flight } = pieces[i];
      home.copy(pivot).applyMatrix4(group.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      const restDepth = home.z;
      home.applyMatrix4(camera.projectionMatrix);
      const pose = sampleLobbyShardFlight(flight, home, elapsedMs, aspect);
      if (pose.settled) piece.position.copy(pivot);
      else setLobbyShardLocalPosition(piece.position, pose, restDepth, camera, worldToLetter);
      piece.rotation.set(pose.pitch, pose.yaw, pose.roll);
      piece.material.uniforms.alpha.value = pose.alpha;
      piece.visible = pose.alpha > 0;
    }
  });

  return (
    <group ref={letterRef} position={[letter.x, letter.y, 0]}>
      <mesh ref={assembledRef} geometry={letter.geometry} material={material} visible={!shatterClock.playIntro} />
      <group ref={cutsRef} visible={false}>
        {pieces.map(({ geometry }, i) => (
          <LobbyFlyingShard key={i} geometry={geometry} hover={hover} />
        ))}
      </group>
    </group>
  );
}

function LobbyFlyingWord({
  text,
  size,
  y,
  outline,
  shatterClock,
  hover,
  onReady,
}: {
  text: LobbyWord;
  size: number;
  y: number;
  outline?: LobbyOutline;
  shatterClock: LobbyShatterClock;
  hover: LobbyTypeHover;
  onReady(): void;
}) {
  const row = y;
  const letters = useMemo(() => {
    return createLobbyLetterLayout(text, size, outline).map(({ key, geometry, x, y }, index) => {
      mapLobbyGlass(geometry, x, y + row);
      const makePieces = () => splitLobbyGlyphGeometry(geometry, key, size).map((piece, i) => {
        mapLobbyGlass(piece.geometry, x, y + row);
        const { x: px, y: py, z: pz } = piece.pivot;
        piece.geometry.translate(-px, -py, -pz);
        return { ...piece, flight: planLobbyShardFlight(index, i, piece.pivot, text.length, size) };
      });
      return { geometry, x, y, makePieces };
    });
  }, [row, size, text, outline]);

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

type LobbySceneProps = {
  artRef: RefObject<Group | null>;
  tilt?: LobbyTiltMotion;
  barrageRef: RefObject<StartLobbyBarrageHandle | null>;
  shatterClock: LobbyShatterClock;
  hover: LobbyTypeHover;
  onWordReady: LobbyWordReady;
  outline?: LobbyOutline;
};

function LobbyTypography({ artRef, tilt, shatterClock, hover, onWordReady, outline }: LobbySceneProps) {
  const scale = useThree(({ size }) => Math.min(1, size.width / Math.max(1, size.height) / 1.18));
  const handleTitleReady = useCallback(() => onWordReady("title"), [onWordReady]);
  const handleSpaceReady = useCallback(() => onWordReady("space"), [onWordReady]);
  useFrame(({ camera, size, invalidate }, delta) => {
    hover.resize(size.width, size.height);
    // Priority -1 runs before every letter (0) and the composite (1).
    const t = shatterClock.sampleDive();
    if (t !== null) {
      camera.position.z = 11.5 - lobbyDiveDistance(t);
      camera.rotation.z = -0.045 * t * t;
      if (t < 1) invalidate();
      return;
    }
    const art = artRef.current;
    if (!art) return;
    const moving = tilt?.moving;
    if (moving) {
      tilt.advance(art, delta);
      if (tilt.moving) invalidate();
    }
    if (shatterClock.value >= START_LOBBY_INTRO_ASSEMBLED_CLOCK_S) {
      hover.pick(camera, size.width, size.height, moving);
      if (hover.update(delta, performance.now())) invalidate();
    }
  }, -1);
  return (
    <group ref={artRef} rotation={LOBBY_REST_ROTATION} scale={scale}>
      <LobbyFlyingWord
        text="LizzardKevin"
        size={0.38}
        y={0.58}
        outline={outline}
        shatterClock={shatterClock}
        hover={hover}
        onReady={handleTitleReady}
      />
      <LobbyFlyingWord
        text="SPACE"
        size={1.24}
        y={-0.72}
        outline={outline}
        shatterClock={shatterClock}
        hover={hover}
        onReady={handleSpaceReady}
      />
    </group>
  );
}

export function LobbyScene(props: LobbySceneProps) {
  return (
    <>
      <LobbyAperture clock={props.shatterClock} hover={props.hover} barrage={props.barrageRef} />
      <LobbyTypography {...props} />
    </>
  );
}

const LOBBY_INTRO_SEEN_KEY = "spaceLobbyIntroSeen";

function shouldPlayLobbyIntro() {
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

export default function StartLobby({ disposing, onTrustedEnter, onGalleryCovered, onDisposed, onStudioCovered }: StartLobbyProps) {
  const audio = useAudioDirector();
  const [enteringStudio, setEnteringStudio] = useState(false);
  const [covered, setCovered] = useState(false);
  const leaving = disposing || enteringStudio;
  const containerRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const barrageRef = useRef<StartLobbyBarrageHandle>(null);
  const artRef = useRef<Group>(null);
  const [tilt] = useState(() => new LobbyTiltMotion());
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
  const [introMounted, setIntroMounted] = useState(shouldPlayLobbyIntro);
  const shatterClockRef = useRef(new LobbyShatterClock(introMounted));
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
              tilt={tilt}
              barrageRef={barrageRef}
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
  }, [handleWordReady, hover, tilt]);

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
    if (!covered || !disposing || releaseStartedRef.current) return;
    releaseStartedRef.current = true;
    onGalleryCovered();
    const finishDisposal = () => {
      if (disposedRef.current) return;
      disposedRef.current = true;
      storeRef.current = null;
      rendererRef.current = null;
      onDisposed();
    };

    void (initPromiseRef.current ?? Promise.resolve()).then(() => {
      const rootOwner = rootOwnerRef.current;
      if (!rootOwner) finishDisposal();
      else rootOwner.dispose(finishDisposal);
    });
  }, [covered, disposing, onGalleryCovered, onDisposed]);

  const applyPointerTilt = useCallback((clientX: number, clientY: number, pointerType: string) => {
    if (leaving) return;
    barrageRef.current?.setPointer(clientX, clientY);
    if (pointerType === "touch") hover.clear();
    else hover.move(clientX, clientY);
    const art = artRef.current;
    const store = storeRef.current;
    if (!art || !store) return;
    tilt.move(art, clientX, clientY, window.innerWidth, window.innerHeight);
    store.getState().invalidate();
  }, [leaving, hover, tilt]);

  const resetPointerTilt = useCallback(() => {
    if (shatterClockRef.current.diveStart !== null) return;
    hover.clear();
    barrageRef.current?.resetPointer();
    const art = artRef.current;
    const store = storeRef.current;
    if (!art || !store) return;
    tilt.leave(art);
    store.getState().invalidate();
  }, [hover, tilt]);

  useEffect(() => {
    const resetWhenHidden = () => {
      if (document.hidden) resetPointerTilt();
    };
    resetPointerTilt();
    window.addEventListener("blur", resetPointerTilt);
    document.addEventListener("visibilitychange", resetWhenHidden);
    return () => {
      window.removeEventListener("blur", resetPointerTilt);
      document.removeEventListener("visibilitychange", resetWhenHidden);
    };
  }, [resetPointerTilt]);

  function depart(destination: "gallery" | "studio") {
    if (leaving) return;
    hover.reset();
    barrageRef.current?.resetPointer();
    markLobbyIntroSeen();
    const clock = shatterClockRef.current;
    clock.value = START_LOBBY_INTRO_ASSEMBLED_CLOCK_S;
    clock.diveStart = Number(document.timeline.currentTime);
    storeRef.current?.getState().invalidate();
    if (destination === "gallery") {
      onTrustedEnter();
    } else {
      setEnteringStudio(true);
    }
    playGatewaySound("fracture", audio.channelVolume("sfx"), destination === "gallery");
  }

  return (
    <main
      ref={containerRef}
      className="start-lobby"
      data-ready={typographyReady || undefined}
      data-disposing={leaving ? "true" : "false"}
      style={{ animationDuration: LOBBY_DIVE_MS + "ms" }}
      data-intro={introActive && !leaving ? "active" : "settled"}
      onPointerMove={(event) => applyPointerTilt(event.clientX, event.clientY, event.pointerType)}
      onPointerDown={(event) => {
        applyPointerTilt(event.clientX, event.clientY, event.pointerType);
        const state = storeRef.current?.getState();
        const art = artRef.current;
        if (state && art && !leaving && !introActive && event.isPrimary && event.button === 0 && event.target === event.currentTarget) {
          hover.move(event.clientX, event.clientY);
          if (hover.press(art, state.camera, state.size.width, state.size.height, performance.now())) {
            playGatewaySound("pulse", audio.channelVolume("sfx"), false);
          }
          if (event.pointerType === "touch") hover.clear();
        }
      }}
      onPointerLeave={resetPointerTilt}
      onPointerCancel={resetPointerTilt}
      onAnimationEnd={(event) => {
        if (!leaving || event.target !== event.currentTarget) return;
        if (event.animationName !== "startLobbyFadeToWhite") return;
        if (enteringStudio) onStudioCovered();
        else setCovered(true);
      }}
    >
      <h1 className="start-lobby__accessible-title">LizzardKevin SPACE</h1>
      {!covered && <StartLobbyBarrage ref={barrageRef} />}
      {covered && disposing && (
        <div className="start-lobby-handoff__status" role="status">{t("space.loadingGallery")}</div>
      )}
      <canvas ref={canvasRef} className="start-lobby__canvas" aria-hidden="true" />
      {introMounted && !leaving ? (
        <StartLobbyIntro
          ready={typographyReady}
          clockRef={shatterClockRef}
          storeRef={storeRef}
          onSettled={handleIntroSettled}
          onExited={handleIntroExited}
        />
      ) : null}
      <div className="start-lobby__entries">
        <button type="button" className="start-lobby__enter" data-room="space" disabled={leaving} onClick={() => depart("gallery")}>
          <span>{t("route.enterSpace")}</span>
          <small aria-hidden="true">{t("route.spaceIntro")}</small>
        </button>
        <button type="button" className="start-lobby__enter" data-room="studio" disabled={leaving} onClick={() => depart("studio")}>
          <span>{t("route.enterStudio")}</span>
          <small aria-hidden="true">{t("route.studioIntro")}</small>
        </button>
      </div>
    </main>
  );
}
