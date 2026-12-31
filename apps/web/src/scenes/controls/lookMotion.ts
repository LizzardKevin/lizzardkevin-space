import type { MotionValues } from "../../space/spaceMotionSettings.ts";

function axis() {
  return { remaining: 0, lag: 0, velocity: 0 };
}

export function initialLookMotion(nowMs: number) {
  return { yaw: axis(), pitch: axis(), time: nowMs, turn: 0, bank: 0 };
}
type LookMotion = ReturnType<typeof initialLookMotion>;

// Solve the damped spring between mouse samples as well as frames. Lag is
// relative to the target, so a turn across ±π never interpolates the long way.
function settle(a: ReturnType<typeof axis>, dt: number, settings: MotionValues) {
  if (!a.lag && !a.velocity) return;
  const damping = 1 - 0.0045 * settings.rebound * settings.amount / 100;
  if (settings.delay === 0) {
    a.lag = a.velocity = 0;
    return;
  }
  const omega = 2000 * damping / settings.delay;
  const decay = damping * omega;
  const frequency = omega * Math.sqrt(1 - damping * damping);
  const envelope = Math.exp(-decay * dt);
  const cos = Math.cos(frequency * dt);
  const sin = frequency ? Math.sin(frequency * dt) / frequency : dt;
  const lag = a.lag;
  a.lag = envelope * (lag * cos + (a.velocity + decay * lag) * sin);
  a.velocity = envelope * (a.velocity * cos - (decay * a.velocity + omega * omega * lag) * sin);
  if (Math.abs(a.lag) < 1e-7 && Math.abs(a.velocity) < 1e-5) a.lag = a.velocity = 0;
}

export function advanceLook(state: LookMotion, time: number, settings: MotionValues) {
  const dt = (time - state.time) / 1000;
  state.time = time;
  settle(state.yaw, dt, settings);
  settle(state.pitch, dt, settings);
  // Two cascaded low-pass stages let the head lean into a quick turn, then level out.
  const elapsed = dt * 1000 / settings.leanTime;
  const decay = Math.exp(-elapsed);
  state.bank = (state.bank + state.turn * elapsed) * decay;
  state.turn *= decay;
}

function pushAxis(a: ReturnType<typeof axis>, delta: number, delay: number) {
  a.remaining += delta;
  // Only the last part of a fast flick trails the mouse. Never lose the excess.
  a.lag = delay ? Math.max(-0.32, Math.min(0.32, a.lag + delta)) : 0;
}

export function pushLook(
  state: LookMotion, yaw: number, pitch: number, currentPitch: number,
  minPitch: number, maxPitch: number, settings: MotionValues,
) {
  const target = currentPitch + state.pitch.remaining;
  pushAxis(state.pitch, Math.max(minPitch, Math.min(maxPitch, target + pitch)) - target, settings.delay);
  pushAxis(state.yaw, yaw, settings.delay);
  state.turn = Math.max(-1, Math.min(1, state.turn + yaw));
}

export function takePitch(state: LookMotion, pitch: number, min: number, max: number) {
  const next = pitch + takeRotation(state.pitch);
  const bounded = Math.max(min, Math.min(max, next));
  if (bounded !== next) {
    // Contact with a pitch limit absorbs the rebound, preserving the aim point.
    state.pitch.remaining += next - bounded;
    state.pitch.lag = state.pitch.remaining;
    state.pitch.velocity = 0;
  }
  return bounded;
}

export function takeRotation(a: ReturnType<typeof axis>) {
  const delta = a.remaining - a.lag;
  a.remaining = a.lag;
  return delta;
}
