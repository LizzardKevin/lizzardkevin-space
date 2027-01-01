import targets from "./turntable-points.json" with { type: "json" };
import { catalogue } from "./studioCatalogue.ts";
import type { View } from "./studioView.ts";

// The home poster and the two sheets use the same 376 x 390 composition.
export const homeFrame = 25;
export function frameFor(view: View) {
  const row = Math.max(0, Math.min(2, 1 + Math.round(view.pitch / 12)));
  return 17 * row + 8 + Math.max(-8, Math.min(8, Math.round(view.yaw / 8)));
}

const records = catalogue.filter(item => item.medium === "vinyl" && item.number.endsWith("A"));
const cards = catalogue.filter(item => item.medium !== "vinyl");
export function cabinetTarget(slot: number, preview = "") {
  if (slot === 13) return preview || catalogue[0].id;
  if (slot === 12) return "journal";
  if (slot === 11) return "profile";
  if (slot >= 7) return cards[slot - 7]?.id;
  if (!slot) return;
  const raised = catalogue.find(item => item.id === preview);
  if (raised?.medium === "vinyl" && parseInt(raised.number, 10) === slot) return preview;
  return records[slot - 1]?.id;
}

export function pickTurntable(index: number, x: number, y: number, preview = "") {
  // Visible contours from tools/bake-turntable-points.mjs, in half pixels.
  // Toggle each crossing so holes stay empty. Reject ambiguous shared edges.
  const u = x * .752, v = y * .78;
  let mask = 0;
  for (const ring of targets[index]) {
    for (let i = 1, j = ring.length-2; i < ring.length; j = i, i += 2) {
      const ax = ring[j], ay = ring[j+1], bx = ring[i], by = ring[i+1];
      if ((ay > v) !== (by > v) && u < ax + (bx-ax)*(v-ay)/(by-ay)) mask ^= 1 << ring[0];
    }
  }
  if (mask && !(mask & (mask-1))) return cabinetTarget(Math.log2(mask), preview);
}
