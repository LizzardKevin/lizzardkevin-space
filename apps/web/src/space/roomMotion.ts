export const MACHINE_NAME = "STUDIO";
export const MACHINE_HASH = "#" + MACHINE_NAME.toLowerCase();
export const DIVE_MS = 760;
export const WHITE_MS = 145;
export const APPROACH_MS = 1850;
export const WITHDRAW_MS = 1140;
export const RETURN_MS = 1080;
export const DOLLY_METRES = 1.8;

function unit(x: number) {
  return Math.min(1, Math.max(0, x));
}

function smooth(lo: number, hi: number, value: number) {
  const t = unit((value - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
}

export function sampleGalleryDive(ms: number, drift = 0) {
  const t = unit(ms / DIVE_MS);
  const travel = drift + (1 - drift) * t * t * (.82 + .18 * t);
  const zoom = 1 + travel * 1.12;
  // Relative change of magnification over a 22 ms exposure. The centre
  // stays still and the periphery streaks in the direction of the dolly.
  const shutter = 22 * 1.12 * (1 - drift) * t * (1.64 + .54 * t) / (DIVE_MS * zoom);
  return {
    distance: travel * DOLLY_METRES,
    zoom,
    shutter,
    exposure: smooth(.26, .92, t),
    defocus: smooth(.035, .625, t),
  };
}

/** The gallery and the white field sample the same clock. If the model has
 * just changed, ease forward while it prepares. Only cross white once the
 * destination has actually drawn (or has an actionable error to show). */
export function createRoomDeparture(start: number) {
  let launch: number | null = null;
  return {
    returning: false,
    launch(now: number) {
      launch ??= Math.max(start, now);
    },
    sample(now: number) {
      const elapsed = launch === null ? 0 : now - launch;
      const wait = Math.max(0, (launch ?? now) - start);
      const drift = .18 * (1 - Math.exp(-wait / 1100));
      return { ...sampleGalleryDive(elapsed, drift), complete: elapsed >= DIVE_MS };
    },
  };
}

/** Resume at full white and let the gallery's first real frame start the
 * reverse move. Waking the suspended renderer must not eat into the shot. */
export function createGalleryReturn() {
  let firstFrame: number | null = null;
  return {
    returning: true,
    launch(now: number) {
      firstFrame ??= now;
    },
    sample(now: number) {
      const t = firstFrame === null ? 0 : unit((now - firstFrame - WHITE_MS) / RETURN_MS);
      const pose = sampleGalleryDive((1 - t) * DIVE_MS);
      return { ...pose, shutter: -pose.shutter * DIVE_MS / RETURN_MS, complete: t === 1 };
    },
  };
}

export type GalleryDeparture = ReturnType<typeof createRoomDeparture>;

/** A dolly in metres, relative to the camera fit of the current viewport.
 * At the join both the camera velocity and the defocus velocity are zero. */
export function sampleMachineApproach(ms: number) {
  const t = unit(ms / APPROACH_MS);
  const apparent = 1 - .918 * (1 - t) ** 2.22;
  return {
    distanceRatio: 1 / apparent,
    turn: -5.6 * (1 - t) ** 2.4,
    lift: 3.7 * (1 - t) ** 2.3,
    blur: 17 * (1 - smooth(.02, .84, t)) ** 1.6,
    exposure: 1 - smooth(.025, .37, t),
    settled: t === 1,
  };
}

export function sampleMachineWithdrawal(ms: number) {
  const t = unit(ms / WITHDRAW_MS);
  return { ...sampleMachineApproach((1 - t) * APPROACH_MS), settled: t === 1 };
}
