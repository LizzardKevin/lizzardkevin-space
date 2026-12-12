// Measured bass changes in the gallery edit of Clerestory Walk.
// The edit skips a subdivision after 10.92 s. Re-anchor to the recording at each change.
const chords = [
  [0.11, 3], [4.43, 8], [6.60, 0], [8.77, 3], [10.92, 7], [11.64, 7],
  [15.96, 8], [18.11, 0], [20.27, 7], [24.57, 8], [26.73, 0], [28.89, 3],
  [33.20, 5], [35.37, 0], [37.52, 3], [41.84, 5], [44.00, 0], [46.16, 7],
  [50.48, 5], [54.80, 0], [59.12, 5], [63.43, 0], [67.75, 8], [72.06, 3],
  [76.39, 5], [80.71, 7], [85.03, 8], [87.20, 0],
] as const;
const duration = 89.248;
const pulse = 1.079;

function chordIndex(seconds: number) {
  return chords.findLastIndex(([start]) => start <= seconds + 0.03);
}

export function nextPulse(seconds: number | null) {
  if (seconds === null) return 0;
  const index = chordIndex(seconds);
  const start = chords[index]?.[0] ?? chords[0][0];
  const boundary = chords[index + 1]?.[0] ?? duration + chords[0][0];
  const beat = start + Math.max(0, Math.ceil((seconds - start - 0.03) / pulse)) * pulse;
  return Math.max(0, Math.min(beat, boundary) - seconds);
}

export function bassRatio(seconds: number | null, offset: number, semitones: number) {
  const index = seconds === null ? -1 : chordIndex((seconds + offset) % duration);
  const root = chords[index]?.[1] ?? 0;
  return 2 ** ((root + semitones) / 12);
}
