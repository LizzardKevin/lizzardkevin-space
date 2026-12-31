import type { Group } from "three";
import { resolveStartLobbyTilt } from "./startLobbyHandoff.ts";

export const LOBBY_REST_ROTATION: [number, number, number] = [-0.025, 0.035, 0];

function transitionFrom(art: Group, seconds: number) {
  return {
    pitch: art.rotation.x, yaw: art.rotation.y,
    x: art.position.x, y: art.position.y,
    seconds, elapsed: 0,
  };
}

export class LobbyTiltMotion {
  // Only a return from outside (null) needs a blend. The first move tracks immediately.
  private pointer?: ReturnType<typeof resolveStartLobbyTilt> | null;
  private transition: ReturnType<typeof transitionFrom> | null = null;

  get moving() { return this.transition !== null; }

  move(art: Group, x: number, y: number, width: number, height: number) {
    if (this.pointer === null) this.transition = transitionFrom(art, 0.18);
    this.pointer = resolveStartLobbyTilt(x, y, width, height);
    if (!this.transition) this.apply(art);
  }

  leave(art: Group) {
    if (!this.pointer) return;
    this.pointer = null;
    this.transition = transitionFrom(art, 0.48);
  }

  advance(art: Group, delta: number) {
    const from = this.transition;
    if (!from) return;
    // A demand-rendered frame can include all the time spent idle at the edge.
    from.elapsed += Math.min(delta, from.elapsed === 0 ? 1 / 60 : 0.05);
    if (from.elapsed >= from.seconds) {
      this.transition = null;
      this.apply(art);
      return;
    }
    const t = from.elapsed / from.seconds;
    this.apply(art, t * t * (3 - 2 * t));
  }

  private apply(art: Group, weight = 1) {
    const from = this.transition;
    const pitch = this.pointer?.x ?? LOBBY_REST_ROTATION[0];
    const yaw = this.pointer?.y ?? LOBBY_REST_ROTATION[1];
    const x = this.pointer ? yaw * art.scale.x : 0;
    const y = this.pointer ? pitch * 0.65 * art.scale.y : 0;
    if (from) {
      art.rotation.set(from.pitch + (pitch - from.pitch) * weight, from.yaw + (yaw - from.yaw) * weight, 0);
      art.position.set(from.x + (x - from.x) * weight, from.y + (y - from.y) * weight, 0);
    } else {
      art.rotation.set(pitch, yaw, 0);
      art.position.set(x, y, 0);
    }
  }
}
