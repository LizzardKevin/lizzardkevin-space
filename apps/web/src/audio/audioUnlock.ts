import type { renderGallerySounds } from "./proceduralAudio.ts";

type Rendered = ReturnType<typeof renderGallerySounds>;
export type GallerySounds = Record<keyof Rendered["voices"] | "response", AudioBuffer>;

// Start alongside the gallery download and reuse the same samples on quality changes.
export function prepareGallerySounds(ctx: AudioContext) {
  const worker = new Worker(new URL("./gallerySound.worker.ts", import.meta.url), { type: "module" });
  return new Promise<GallerySounds | null>((resolve) => {
    worker.onmessage = ({ data }: MessageEvent<Rendered>) => {
      worker.terminate();
      const sounds = {} as GallerySounds;
      for (const key of Object.keys(data.voices) as (keyof Rendered["voices"])[]) {
        const samples = data.voices[key];
        const clip = ctx.createBuffer(1, samples.length, data.rate);
        clip.copyToChannel(samples, 0);
        sounds[key] = clip;
      }
      sounds.response = ctx.createBuffer(2, data.response[0].length, ctx.sampleRate);
      data.response.forEach((samples, channel) => sounds.response.copyToChannel(samples, channel));
      resolve(sounds);
    };
    worker.onerror = () => {
      worker.terminate();
      resolve(null);
    };
    worker.postMessage(ctx.sampleRate);
  });
}

/** Resume on the trusted Enter gesture. A short sound is never queued for late playback. */
export function primeSpaceAudioOnGesture(ctx: AudioContext, shortSfxUrls: readonly string[]) {
  if (ctx.state === "suspended") void ctx.resume();
  const clips = new Map<string, AudioBuffer>();
  for (const url of new Set(shortSfxUrls)) {
    void fetch(url)
      .then((response) => response.arrayBuffer())
      .then((data) => ctx.decodeAudioData(data))
      .then((buffer) => clips.set(url, buffer))
      .catch(() => { /* The live floor resonator can make the whole step. */ });
  }
  return clips;
}
