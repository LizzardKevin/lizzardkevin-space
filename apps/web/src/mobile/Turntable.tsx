import { useEffect, useEffectEvent, useRef, useState } from "react";
import { cabinetGesture } from "./cabinetGesture";
import { centre, combineView, type StudioView } from "./studioView";
import { frameFor, homeFrame, pickTurntable } from "./turntableFrames";
import lightSheet from "./turntable-light.webp";
import darkSheet from "./turntable-dark.webp";

const width = 376, height = 390;
type Pick = (x: number, y: number) => string | undefined;

export function Turntable({ view, dark, highlight, onSelect, onHold, onFirstFrame, onVisible, active, transfer, language }: {
  view: StudioView; dark: boolean; highlight: string; onSelect: (id: string) => void;
  onHold: (pressed: boolean) => void;
  onFirstFrame: (ready: boolean) => void;
  onVisible: (ready: boolean) => void;
  active: boolean; transfer: number; language: "en" | "zh";
}) {
  const surface = useRef<HTMLCanvasElement>(null);
  const sheetCanvas = useRef<HTMLCanvasElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const picker = useRef<Pick | null>(null);
  const shown = useRef<number | null>(null);
  const [angles, setAngles] = useState<string>();
  const [ready, setPainted] = useState(false);
  const [unavailable,setUnavailable] = useState(false);
  const pick = useEffectEvent((start: PointerEvent) => {
    if (document.querySelector(".studio-intro")) return null;
    const canvas = surface.current!;
    const bounds = canvas.getBoundingClientRect();
    const x = start.clientX - bounds.left, y = start.clientY - bounds.top;
    if (ready && picker.current) {
      return picker.current(x/bounds.width, y/bounds.height);
    } else if (shown.current !== null) {
      // The rendered sheet can be one or more frames behind the requested
      // angle while the network is slow. Use the visible frame and CSS pose.
      const pad = parseFloat(getComputedStyle(canvas).paddingTop);
      const scale = Math.min(bounds.width / width, (bounds.height - pad) / height);
      const { zoom = 1, panX = 0, panY = 0 } = view.pose;
      const u = (x - bounds.width * (.5 + panX)) / (scale * width * zoom);
      const v = (y - (bounds.height + pad * zoom) / 2 - bounds.height * panY) / (scale * height * zoom);
      return pickTurntable(shown.current, (u + .5) * 1000, (v + .5) * 1000, highlight);
    }
    return null;
  });
  const select = useEffectEvent((id: string | undefined) => {
    if (id) onSelect(id);
    else view.setHand(centre);
  });
  useEffect(() => {
    preview.current?.dispatchEvent(new Event("studio-paint"));
  }, [dark, highlight, active, transfer]);

  useEffect(() => {
    const canvas = preview.current!;
    const control = new AbortController();
    const lost = () => {
      control.abort();
      picker.current=null;
      setPainted(false);
      setUnavailable(true);
      onFirstFrame(true);
    };
    canvas.addEventListener("webglcontextlost", lost);
    void import("./cabinet").then(({ cabinet }) => cabinet(canvas, view, control.signal))
      .then(pick => {
        if (control.signal.aborted) return;
        picker.current=pick;
        setPainted(true);
        onVisible(true);
        onFirstFrame(true);
      })
      .catch(() => { if (!control.signal.aborted) lost(); });
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      picker.current=null;
      control.abort();
    };
  }, [view, onFirstFrame, onVisible]);

  useEffect(() => {
    const canvas = sheetCanvas.current!;
    if (ready) return;
    const stage = canvas.parentElement!;
    const poster = () => stage.querySelector<HTMLImageElement>(".studio-poster");
    const context = canvas.getContext("2d")!;
    let sheet: HTMLImageElement | undefined;
    let wanted = homeFrame;
    function paint() {
      if (!sheet?.naturalWidth || !sheet.complete) return;
      const still = poster();
      if (wanted === homeFrame && still?.complete && still.naturalWidth) {
        context.clearRect(0, 0, width, height);
      } else {
        context.drawImage(sheet, (wanted % 9) * width, Math.floor(wanted / 9) * height,
          width, height, 0, 0, width, height);
      }
      shown.current = wanted;
    }
    const warm = () => {
      if (sheet) return;
      sheet = new Image();
      sheet.fetchPriority = "high";
      sheet.onload = () => {
        paint();
        setAngles(dark ? darkSheet : lightSheet);
        onVisible(true);
      };
      sheet.onerror = () => onFirstFrame(true);
      sheet.src = dark ? darkSheet : lightSheet;
    };
    // The atlas is a substitute for a stalled or unavailable mesh. Fetching
    // both at once on a working slow link delays the first usable view.
    const mesh = preview.current!;
    let timeout: number;
    const postpone = () => {
      clearTimeout(timeout);
      timeout = window.setTimeout(warm, unavailable ? 0 : 1600);
    };
    postpone();
    mesh.addEventListener("studio-progress", postpone);
    stage.addEventListener("load",paint,true);
    const unsubscribe = view.subscribe((hand, tilt) => {
      const { zoom = 1, panX = 0, panY = 0 } = view.pose;
      const matrix = `translate3d(${panX*100}%,${panY*100}%,0) scale(${zoom})`;
      canvas.style.transform = matrix;
      const still = poster();
      if (still) still.style.transform = matrix;
      wanted = frameFor(combineView(hand, tilt));
      if (wanted !== shown.current) paint();
    });
    return () => {
      clearTimeout(timeout);
      unsubscribe();
      mesh.removeEventListener("studio-progress", postpone);
      stage.removeEventListener("load",paint,true);
      if (sheet) sheet.onload = sheet.onerror = null;
      context.clearRect(0, 0, width, height);
      canvas.style.transform = "";
      const still = poster();
      if (still) still.style.transform = "";
      shown.current = null;
    };
  }, [dark, view, ready, unavailable, onFirstFrame, onVisible]);

  useEffect(() => {
    const canvas = surface.current!;
    // The sheet and mesh have different camera projections. Keep the
    // visible target for this press, but only act after a confirmed tap.
    let target: string | undefined | null = null;
    const dispose=cabinetGesture(canvas, {
      enabled: () => true,
      start(event) {
        target = pick(event);
        onHold(true);
      },
      read: () => view.hand,
      framing: () => view.frame,
      change: view.setHand,
      hold: () => false,
      finish() {
        target = null;
        onHold(false);
      },
      tap() {
        if (target !== null) select(target);
        target = null;
        onHold(false);
      },
    });
    return () => { dispose(); onHold(false); };
  }, [view, onHold]);

  return <>
    <canvas ref={preview} data-night={dark} data-active={active} data-transfer={transfer}
      data-highlight={highlight} aria-hidden="true" data-cabinet={ready ? "mesh" : angles === (dark ? darkSheet : lightSheet) ? "angles" : "pending"}
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", zIndex: 2,
        pointerEvents: "none", visibility: ready ? "visible" : "hidden" }} />
    <canvas ref={sheetCanvas} className="studio-angle" aria-hidden="true" width={width} height={height} />
    <canvas className="studio-turntable" ref={surface} width={width} height={height}
      aria-label={language === "zh" ? "拖动机身转动视角，点屏幕看作品，点小树看简介，点手记看日志" : "Drag to rotate. Tap the screen, tree or journal to open it."} />
  </>;
}
