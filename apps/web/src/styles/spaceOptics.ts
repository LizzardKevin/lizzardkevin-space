// Approved player enclosure, Tree-14 / Brief / OPT2, bank B, finish 0.
// The display matrix belongs to a separate device, never to the resin.
export const SPACE_SMOKE = {
  absorb: 0x85919c,
  ior: 1.75,
  wall: 11,
  transmission: 1,
  roughness: .10,
  dispersion: 12,
  coat: .89,
  aberration: 1,
  pattern: 0,
  haze: .20,
} as const;

/** Apply the enclosure haze once, just as on the player's clear shell. */
export function shellTransmission(material: { transmission: number; haze: number }) {
  return material.transmission * (1 - .77 * material.haze);
}
