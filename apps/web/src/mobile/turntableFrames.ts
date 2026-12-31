import targets from "./turntable-points.json" with { type: "json" };
import { catalogue } from "./studioCatalogue.ts";
import type { View } from "./studioView.ts";

// The two sheets are renders of the actual desk at 17 yaw angles and three
// elevations. Each row of the map holds projected coordinates in thousandths
// for the tree, journal, screen, two ends of the LP rack and the card tray.
export const homeFrame = 25;
export function frameFor(view: View) {
  const row = Math.max(0, Math.min(2, 1 + Math.round(view.pitch / 12)));
  return 17 * row + 8 + Math.round(view.yaw / 8);
}

const records = catalogue.filter(item => item.medium === "vinyl" && item.number.endsWith("A"));
const cards = catalogue.filter(item => item.medium !== "vinyl");
export function pickTurntable(index: number, x: number, y: number, preview = "") {
  const [tx, ty, bx, by, sx, sy, left, top, right, bottom, mx, my] = targets[index];
  if (Math.abs(x - bx) < 122 && Math.abs(y - by) < 114) return "journal";
  const dx = right - left, dy = bottom - top;
  const position = Math.max(0, Math.min(1, ((x - left) * dx + (y - top) * dy) / (dx * dx + dy * dy)));
  // At oblique angles the tray passes in front of the tree and screen.
  // Resolve overlapping touch margins by proximity to the projected object.
  const tree = Math.hypot(tx - x, ty - y);
  const tray = Math.hypot(mx - x, my - y);
  const rack = Math.hypot(x - left - position * dx, y - top - position * dy);
  const screen = Math.hypot(sx - x, sy - y);
  if (tree < 57 && tree <= Math.min(tray, rack, screen)) return "profile";
  if (tray < 68 && tray <= Math.min(rack, screen)) {
    return cards[Math.min(cards.length - 1, Math.floor((x - mx + 68) * cards.length / 136))].id;
  }
  if (rack < 77 && rack <= screen) return records[Math.round(position * (records.length - 1))].id;
  if (Math.abs(x - sx) < 190 && Math.abs(y - sy) < 140) return preview || catalogue[0].id;
  if (x > 250 && x < 775 && y > 210 && y < 800) return preview || catalogue[0].id;
}
