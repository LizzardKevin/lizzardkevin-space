import { renderGallerySounds } from "./proceduralAudio.ts";

self.onmessage = ({ data: sampleRate }: MessageEvent<number>) => {
  const sounds = renderGallerySounds(sampleRate);
  const channels = [...Object.values(sounds.voices), ...sounds.response];
  self.postMessage(sounds, { transfer: channels.map(channel => channel.buffer) });
};
