import { Box2, Vector2, Vector3 } from "three";
import type { Font } from "three/addons/loaders/FontLoader.js";
import { createCenteredLobbyTextGeometry } from "./startLobbyGlyphCuts.ts";

/** Retain the font's advances and baseline unless the word specifies optical spacing. */
export function createLobbyLetterLayout(
  text: string, font: Font, size: number, letterGap?: number,
  pairGapAdjustments?: Readonly<Record<string, number>>,
) {
  let cursor = 0;
  const lineBounds = new Box2();
  const glyphCenter = new Vector3();
  const corner = new Vector2();
  const letters = Array.from(text, (character, index) => {
    const geometry = createCenteredLobbyTextGeometry(character, font, size, 0.32, glyphCenter);
    const bounds = geometry.boundingBox!;
    const x = cursor + (letterGap === undefined ? glyphCenter.x : -bounds.min.x);
    const y = letterGap === undefined ? glyphCenter.y : 0;
    lineBounds.expandByPoint(corner.set(x + bounds.min.x, y + bounds.min.y));
    lineBounds.expandByPoint(corner.set(x + bounds.max.x, y + bounds.max.y));
    if (letterGap === undefined) {
      cursor += font.data.glyphs[character].ha * size / font.data.resolution;
    } else {
      const pair = character + (text[index + 1] ?? "");
      cursor += bounds.max.x - bounds.min.x + letterGap + (pairGapAdjustments?.[pair] ?? 0);
    }
    return { character, geometry, x, y };
  });
  const center = lineBounds.getCenter(corner);
  for (const letter of letters) {
    letter.x -= center.x;
    letter.y -= center.y;
  }
  return letters;
}
