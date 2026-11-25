/**
 * Web Audio 占位：当 Howl 资源缺失或加载失败时使用。
 * 音量由调用方传入（已含 master × 通道）。
 */

let sharedCtx: AudioContext | null = null;

function getAudioContextCtor() {
  return (
    globalThis.AudioContext ??
    (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  );
}

function getCtx(): AudioContext {
  const AudioContextCtor = getAudioContextCtor();
  if (!AudioContextCtor) throw new Error("Web Audio API is unavailable");
  if (!sharedCtx) sharedCtx = new AudioContextCtor();
  if (sharedCtx.state === "suspended") void sharedCtx.resume();
  return sharedCtx;
}

export function primeProceduralAudio() {
  try {
    getCtx();
  } catch {
    /* Web Audio is optional; footstep clips may still play natively. */
  }
}

function makeNoiseBuffer(ctx: AudioContext, seconds: number) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 0.35;
  }
  return buf;
}

export type ProceduralAmbientHandle = { setVolume: (gain: number) => void; stop: () => void };

export function startProceduralAmbient(gain: number): ProceduralAmbientHandle {
  const ctx = getCtx();
  const src = ctx.createBufferSource();
  src.buffer = makeNoiseBuffer(ctx, 2.4);
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 420;
  const g = ctx.createGain();
  g.gain.value = gain * 0.55;
  src.connect(filter);
  filter.connect(g);
  g.connect(ctx.destination);
  src.start();
  return {
    setVolume: (nextGain) => {
      g.gain.value = nextGain * 0.55;
    },
    stop: () => {
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
      src.disconnect();
      filter.disconnect();
      g.disconnect();
    },
  };
}

export function playProceduralFootstep(gain: number) {
  const ctx = getCtx();
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 0.16);
  const buf = ctx.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);
  let brown = 0;
  const thumpHz = 90 + Math.random() * 18;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const env = (1 - Math.exp(-t * 140)) * Math.exp(-t * 22);
    const white = Math.random() * 2 - 1;
    brown = (brown + 0.012 * white) / 1.012;
    const thump = Math.sin(2 * Math.PI * thumpHz * t) * Math.exp(-t * 30);
    data[i] = (thump * 0.28 + brown * 0.06) * env * 0.65;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 520;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(filter);
  filter.connect(g);
  g.connect(ctx.destination);
  src.start();
  src.onended = () => {
    src.disconnect();
    filter.disconnect();
    g.disconnect();
  };
}


let projectorSwitchBuffer: AudioBuffer | null = null;

export function playProceduralProjectorSwitch(
  gain: number,
  onEnded: () => void,
): ProceduralAmbientHandle | null {
  const ctx = sharedCtx;
  if (!ctx || ctx.state !== "running" || gain <= 0) return null;
  if (!projectorSwitchBuffer) {
    projectorSwitchBuffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.33), ctx.sampleRate);
    const samples = projectorSwitchBuffer.getChannelData(0);
    for (const [offset, pitch, level] of [[0, 215, 0.85], [0.25, 290, 0.55]]) {
      const start = Math.round(offset * ctx.sampleRate);
      const length = Math.round(0.075 * ctx.sampleRate);
      for (let i = 0; i < length; i++) {
        const time = i / ctx.sampleRate;
        const envelope = (1 - Math.exp(-time * 310)) * Math.exp(-time * 65);
        samples[start + i] = level * envelope * (
          0.75 * Math.sin(2 * Math.PI * pitch * time) +
          0.25 * Math.sin(2 * Math.PI * pitch * 2.17 * time)
        );
      }
    }
  }

  const source = ctx.createBufferSource();
  const output = ctx.createGain();
  source.buffer = projectorSwitchBuffer;
  output.gain.value = gain;
  source.connect(output);
  output.connect(ctx.destination);
  let active = true;
  function disconnect() {
    if (!active) return;
    active = false;
    source.disconnect();
    output.disconnect();
    source.onended = null;
    onEnded();
  }
  source.onended = disconnect;
  source.start();
  return {
    setVolume: (next) => { output.gain.value = next; },
    stop: () => {
      if (!active) return;
      source.stop();
      disconnect();
    },
  };
}
