import { useCallback, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Vector3, type Group } from "three";
import { LobbyScene } from "../../../src/lobby/StartLobby";
import { StartLobbyBarrage, type StartLobbyBarrageHandle } from "../../../src/lobby/StartLobbyBarrage";
import { StartLobbyIntro } from "../../../src/lobby/StartLobbyIntro";
import { LOBBY_DIVE_MS, LobbyShatterClock } from "../../../src/lobby/startLobbyIntroShatter";
import { resolveStartLobbyTilt } from "../../../src/lobby/startLobbyHandoff";
import type { LobbyOutline } from "../../../src/lobby/lobbyGlassProfiles";
import type { LobbyTypeHover } from "../../../src/lobby/startLobbyTypeHover";

export type Flight = "still" | "assembly" | number;
type StageProps = {
  hover: LobbyTypeHover;
  outline: LobbyOutline;
  finish: number;
  angle: number;
  detail: boolean;
  auto: boolean;
  round: number;
  manual: () => void;
  flight: Flight;
  setFlight: (next: Flight) => void;
};

type Input = {
  x: number; y: number; active: boolean; auto: boolean; takeover: boolean;
};
type View = { repaint(): void; press(): void };

function StudyType({ hover, outline, angle, detail, ready, input, barrage, view, round, finish, clock }: StageProps & {
  clock: LobbyShatterClock;
  ready: () => void;
  view: React.RefObject<View | null>;
  input: React.RefObject<Input>;
  barrage: React.RefObject<StartLobbyBarrageHandle | null>;
}) {
  const art = useRef<Group>(null);
  const [target] = useState(() => new Vector3());
  const track = useRef({ start: 0, fired: false });
  const get = useThree(state => state.get);
  const invalidateView = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    hover.setFinish(finish);
    invalidateView();
    if (finish === 0) return;
    const tick = window.setInterval(invalidateView, 1000 / 30);
    return () => window.clearInterval(tick);
  }, [angle, detail, outline, finish, hover, invalidateView, clock]);
  useLayoutEffect(() => { track.current.start = 0; }, [round, detail]);
  useImperativeHandle(view, () => ({
    repaint: invalidateView,
    press() {
      const { camera, size } = get();
      if (art.current) hover.press(art.current, camera, size.width, size.height, performance.now());
    },
  }), [get, invalidateView, hover]);

  useFrame(({ camera, size, invalidate }) => {
    const pointer = input.current;
    const group = art.current;
    if (!group) return;
    const now = performance.now();
    const { width, height } = size;
    const scale = group.scale.x;
    const tilt = pointer.active
      ? resolveStartLobbyTilt(pointer.x, pointer.y, width, height)
      : { x: -.025, y: .035 };
    group.rotation.set(tilt.x, tilt.y + angle * Math.PI / 180, 0);
    group.position.set(tilt.y * scale, tilt.x * .65 * scale, 0);
    camera.position.y = detail ? -.87 * scale : .1;
    if (clock.diveStart === null) {
      camera.position.z = 11.5;
      camera.rotation.z = 0;
    }
    camera.zoom = detail ? 1.77 : 1;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    if (!pointer.auto) return;
    invalidate();

    const demo = track.current;
    if (!demo.start || now - demo.start > 1730 + hover.duration) {
      demo.start = now;
      demo.fired = false;
    }
    const t = now - demo.start;
    const u = Math.min(1, t / 1050);
    const path = 1 - u * u * (3 - 2 * u);
    // Follow the left stroke of the actual A at either zoom and every viewport size.
    group.localToWorld(target.set(-.02 - path * .32, -.22 - path * .91, .33)).project(camera);
    const x = (target.x + 1) * width / 2, y = (1 - target.y) * height / 2;
    barrage.current?.setPointer(x, y);
    hover.move(x, y);
    if (t >= 1190 && !demo.fired) {
      demo.fired = true;
      hover.press(group, camera, width, height, now);
    }
  }, -2);
  return <LobbyScene artRef={art} barrageRef={barrage} shatterClock={clock} hover={hover} outline={outline} onWordReady={ready}/>;
}

export function StudyStage(props: StageProps) {
  const input = useRef<Input>({ x: 0, y: 0, active: false, auto: true, takeover: false });
  const view = useRef<View>(null);
  const { hover, auto, angle, detail, round, manual } = props;
  const { flight, setFlight } = props;
  const clock = useMemo(() => ({
    current: new LobbyShatterClock(flight === "assembly", typeof flight === "number" ? flight : null),
  }), [flight]);
  const store = useMemo(() => ({
    current: { getState: () => ({ invalidate: () => view.current?.repaint() }) },
  }), []);
  const barrage = useRef<StartLobbyBarrageHandle>(null);
  const [loaded, setLoaded] = useState(false);
  const ready = useCallback(() => setLoaded(true), []);
  useLayoutEffect(() => {
    const state = input.current;
    state.auto = auto;
    if (!auto && state.takeover) {
      state.takeover = false;
    } else {
      hover.reset();
      state.active = false;
      barrage.current?.resetPointer();
    }
    view.current?.repaint();
  }, [hover, auto, round, angle, detail, flight]);

  function move(e: React.PointerEvent<HTMLElement>) {
    if (flight !== "still") return;
    const bounds = e.currentTarget.getBoundingClientRect();
    const state = input.current;
    const x = e.clientX - bounds.left, y = e.clientY - bounds.top;
    if (state.auto && e.type !== "pointerdown" && Math.abs(y / bounds.height - .54) > .27) return;
    if (state.auto) {
      state.auto = false;
      state.takeover = true;
      manual();
    }
    state.x = x;
    state.y = y;
    state.active = true;
    barrage.current?.setPointer(x, y);
    hover.move(x, y);
    if (e.type === "pointerdown" && e.button === 0 && e.isPrimary) view.current?.press();
    view.current?.repaint();
  }

  function leave() {
    const state = input.current;
    if (state.auto) return;
    state.active = false;
    hover.clear();
    barrage.current?.resetPointer();
    view.current?.repaint();
  }

  return <main className="start-lobby" data-ready={loaded} aria-label="LizzardKevin SPACE"
    data-disposing={typeof flight === "number"} data-intro={flight === "assembly" ? "active" : "settled"}
    style={{ animationDuration: LOBBY_DIVE_MS+"ms" }}
    onAnimationEnd={e => { if (e.animationName === "startLobbyFadeToWhite") setFlight("assembly"); }}
    onPointerMove={move} onPointerDown={move} onPointerLeave={leave} onPointerCancel={leave}>
    <StartLobbyBarrage ref={barrage} />
    <Canvas className="start-lobby__canvas" frameloop="demand" dpr={[1, 1.25]}
      camera={{ fov: 34, near: .1, far: 40, position: [0, .1, 11.5] }}
      gl={{ powerPreference: "low-power", antialias: true, alpha: true }}>
      <StudyType {...props} clock={clock.current} input={input} view={view} barrage={barrage} ready={ready}/>
    </Canvas>
    {flight === "assembly" && <StartLobbyIntro ready={loaded} clockRef={clock} storeRef={store}
      onSettled={() => setFlight("still")} onExited={() => setFlight("still")}/>}
  </main>;
}
