import { useEffect, useRef, useState } from "react";
import { centre, orientationAxes, relativeTilt, type StudioView } from "./studioView";

type Permission = "granted" | "denied";
type OrientationAPI = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<Permission> };
const sensor = window.DeviceOrientationEvent as OrientationAPI | undefined;
const screenAngle = () => screen.orientation?.angle ?? window.orientation ?? 0;

// Permission belongs to the top-level document. No sensor access or
// same-origin permission needs to be delegated to the player iframe.
export function StudioTilt({ view, active, zh }: { view: StudioView; active: boolean; zh: boolean }) {
  const [status, setStatus] = useState<"off" | "asking" | "on" | "denied" | "unavailable">("off");
  const enabled = status === "on";
  const granted = useRef(false);
  async function toggle() {
    if (enabled) { setStatus("off"); return; }
    if (sensor?.requestPermission && !granted.current) {
      try {
        setStatus("asking");
        const permission = await sensor.requestPermission();
        if (permission !== "granted") { setStatus("denied"); return; }
        granted.current = true;
      } catch {
        setStatus("unavailable");
        return;
      }
    }
    setStatus("on");
  }

  useEffect(() => {
    if (!enabled || !active) return;
    let zero: ReturnType<typeof orientationAxes> | undefined;
    let angle = screenAngle(), previous = centre;
    let frame = 0, latest = centre;
    const wait = window.setTimeout(() => {
      if (!zero && !document.hidden) setStatus("unavailable");
    }, 4000);
    const reset = () => {
      zero = undefined;
      previous = latest = centre;
      view.setTilt(centre);
    };
    const update = (event: DeviceOrientationEvent) => {
      const { alpha, beta, gamma } = event;
      if (document.hidden || beta === null || gamma === null || ![alpha ?? 0, beta, gamma].every(Number.isFinite)) return;
      const current = orientationAxes(alpha ?? 0, beta, gamma);
      const rotation = screenAngle();
      if (!zero || angle !== rotation) {
        reset();
        window.clearTimeout(wait);
        zero = current;
        angle = rotation;
        return;
      }
      latest = relativeTilt(zero, current, angle);
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (Math.hypot(latest.yaw - previous.yaw, latest.pitch - previous.pitch) < .22) return;
        previous = latest;
        view.setTilt(latest);
      });
    };
    window.addEventListener("deviceorientation", update);
    document.addEventListener("visibilitychange", reset);
    return () => {
      window.clearTimeout(wait);
      cancelAnimationFrame(frame);
      window.removeEventListener("deviceorientation", update);
      document.removeEventListener("visibilitychange", reset);
      view.setTilt(centre);
    };
  }, [active, enabled, view]);

  useEffect(() => {
    if (status !== "denied" && status !== "unavailable") return;
    const timer = window.setTimeout(() => setStatus("off"), 3200);
    return () => window.clearTimeout(timer);
  }, [status]);

  if (!active || !window.isSecureContext || !sensor) return null;
  const message = status === "denied" ? (zh ? "未允许使用陀螺仪，仍可拖动机箱" : "Motion access denied. Drag the player to turn it.")
    : status === "unavailable" ? (zh ? "没有收到动作，仍可拖动机箱" : "No motion detected. Drag the player to turn it.") : "";
  return <>
    <button type="button" className="studio-tilt" aria-pressed={enabled} disabled={status === "asking"}
      aria-label={zh ? "陀螺仪" : "Tilt to rotate"} onClick={toggle}>
      {zh ? "陀螺仪" : "Tilt"}
    </button>
    {message && <span className="studio-motion-status" role="status">{message}</span>}
  </>;
}
