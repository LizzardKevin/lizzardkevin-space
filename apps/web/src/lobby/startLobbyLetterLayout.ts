import { Box2, Vector2, Vector3 } from "three";
import title from "./spaceInkTitle.generated.json" with { type: "json" };
import { createCenteredLobbyTextGeometry, type InkGlyph } from "./startLobbyGlyphCuts.ts";
import type { LobbyOutline } from "./lobbyGlassProfiles.ts";

export type LobbyWord = keyof typeof title.rows;

/** Preserve the shaped advances and baseline. Extra tracking clears the physical white lip. */
export function createLobbyLetterLayout(text: LobbyWord, size: number, outline?: LobbyOutline) {
  const tracking = text === "SPACE" ? 18 : 41;
  const scale = size / title.cap;
  const lineBounds = new Box2();
  const glyphCenter = new Vector3();
  const corner = new Vector2();
  const letters = title.rows[text].map((entry, index) => {
    const key = entry.key as InkGlyph;
    const geometry = createCenteredLobbyTextGeometry(key, size, .32, glyphCenter, outline);
    const bounds = geometry.boundingBox!;
    const x = (entry.x + tracking * index) * scale + glyphCenter.x;
    const y = entry.y * scale + glyphCenter.y;
    lineBounds.expandByPoint(corner.set(x + bounds.min.x, y + bounds.min.y));
    lineBounds.expandByPoint(corner.set(x + bounds.max.x, y + bounds.max.y));
    return { key, geometry, x, y };
  });
  const center = lineBounds.getCenter(corner);
  for (const letter of letters) {
    letter.x -= center.x;
    letter.y -= center.y;
  }
  return letters;
}
