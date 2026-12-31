// Both builders return {instrument, pluck(i), tick(dt)}. At identity the lowest
// strap button is at (0,0,0), X=0 runs through the strings' centre, Y is up,
// +Z faces the audience. Z=0 bisects the body's thickness. Child geometry in
// metres. The two basses are 1:4.25, i.e. a 34" scale measures 203.2 mm.
export const SCALE = 1 / 4.25
export const MM = SCALE * .001
// Miniatures sit front-to-back on the exposed strip to the right of Carry_Tray.
export const DECK = .38086275
export const DESK = -.022
export const DISPLAY = .42
export const BASE = [.38617, DECK, -.1115]
export const SUGI_BASE = [.38617, DECK, -.04625]
export const BASS_SHOT = [[385,437,-79],[1.45,.31,.083],159,151]
export const LEAN = -.18
export const YAW = 1.53

// bindBass(a, fx, { create: createSugi, id: 'sugi', position: [x, y, z], yaw })
// Hit ids are id and id+'Stand'. A shared scene automatically links free stands.
// mountedOn identifies the supporting stand by id, occupiedBy its current bass.
// Short taps retain pose. The sound player calls pluck(0..4) in G D A E B order.
