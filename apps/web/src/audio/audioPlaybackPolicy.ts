export type AudioLoopKind = "bgm" | "ambient";
export type AudioScene = "gallery" | "page" | "hidden";
export const PAGE_BGM_RATIO = 0.36;

export type AudioPlaybackPolicy = {
  scene: AudioScene;
  filmAudible: boolean;
  bgmDucked: boolean;
  ambientDucked: boolean;
};

const DUCK_RATIOS: Record<AudioLoopKind, number> = {
  bgm: 0.45,
  ambient: 0.35,
};

export function createAudioPlaybackPolicy(): AudioPlaybackPolicy {
  return { scene: "gallery", filmAudible: false, bgmDucked: false, ambientDucked: false };
}

export function setLoopDucked(
  policy: AudioPlaybackPolicy,
  kind: AudioLoopKind,
  ducked: boolean,
): AudioPlaybackPolicy {
  return kind === "bgm" ? { ...policy, bgmDucked: ducked } : { ...policy, ambientDucked: ducked };
}

export function effectiveLoopVolume(
  policy: AudioPlaybackPolicy,
  kind: AudioLoopKind,
  baseVolume: number,
) {
  if (kind === "bgm" && policy.scene === "page" && policy.filmAudible) return 0;
  const ducked = kind === "bgm" ? policy.bgmDucked : policy.ambientDucked;
  const pageGain = policy.scene === "page" && kind === "bgm" ? PAGE_BGM_RATIO : 1;
  return baseVolume * pageGain * (ducked ? DUCK_RATIOS[kind] : 1);
}

export function canStartAsyncAudio(policy: AudioPlaybackPolicy, kind: AudioLoopKind = "ambient") {
  return policy.scene === "gallery" || (kind === "bgm" && policy.scene === "page");
}

export function effectiveProceduralAmbientGain(
  policy: AudioPlaybackPolicy,
  masterVolume: number,
  ambientVolume: number,
) {
  return effectiveLoopVolume(policy, "ambient", masterVolume * ambientVolume);
}

export function resolveAmbientLoadErrorAction(
  policy: AudioPlaybackPolicy,
  isCurrentLoop: boolean,
): "ignore" | "defer-fallback" | "start-fallback" {
  if (!isCurrentLoop) return "ignore";
  return canStartAsyncAudio(policy) ? "start-fallback" : "defer-fallback";
}
