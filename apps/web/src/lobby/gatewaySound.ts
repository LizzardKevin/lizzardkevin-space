import { Howler } from "howler";
import { CORRIDOR_LOCK, PASSAGE_MS } from "./galleryPassageMotion";
import { LOBBY_DIVE_MS } from "./startLobbyIntroShatter";
import { DIVE_MS, WHITE_MS } from "../space/roomMotion";

type Cue = "pulse" | "fracture" | "arrival" | "transfer" | "latch" | "focus" | "print" | "fold" | "release";

let preview: AudioContext | undefined;
const active = new WeakMap<AudioContext, { cue: Cue; at: number; stopped: boolean; stop(): void }>();
let texture: AudioBuffer | undefined;

// Different offsets give each grain its own texture without filling a new buffer per gesture.
function turbulence(ctx: AudioContext) {
  if (!texture) {
    texture = ctx.createBuffer(1, 48_000, 24_000);
    const noise = texture.getChannelData(0);
    for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1;
  }
  return texture;
}

/** One gesture owns the foreground. Works never unlock or resume the gallery context. */
export function playGatewaySound(cue: Cue, level: number, gallery = true) {
  if (!(level > 0) || !window.AudioContext || document.hidden) return;
  const shared = gallery && Howler.ctx;
  if (!shared && navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  const ctx = shared || (preview ??= new AudioContext());
  const now = ctx.currentTime;
  const previous = active.get(ctx);
  if (previous?.cue === cue && !previous.stopped && now - previous.at < .058) return;
  previous?.stop();
  if (ctx.state === "suspended") void ctx.resume();
  const start = now + .008;
  const bus = ctx.createGain();
  bus.gain.value = level;
  bus.connect(ctx.destination);
  // Two short wall returns, darker than the direct sound. The fade controls both.
  const dry = ctx.createGain();
  dry.connect(bus);
  const wall = ctx.createBiquadFilter();
  wall.type = "lowpass";
  wall.frequency.value = 1750;
  dry.connect(wall);
  for (const [time, side, amount] of [[.027, -.52, .17], [.049, .58, .115]]) {
    const delay = ctx.createDelay(.06);
    const gain = ctx.createGain();
    const pan = ctx.createStereoPanner();
    delay.delayTime.value = time;
    gain.gain.value = amount;
    pan.pan.value = side;
    wall.connect(delay).connect(gain).connect(pan).connect(bus);
  }
  const sources = new Set<AudioScheduledSourceNode>();
  const playing = { cue, at: now, stopped: false, stop };
  function stop() {
    if (playing.stopped || !sources.size) return;
    playing.stopped = true;
    const end = ctx.currentTime + .018;
    bus.gain.setValueAtTime(ctx.currentTime < start ? 0 : level, ctx.currentTime);
    bus.gain.linearRampToValueAtTime(0, end);
    for (const source of sources) source.stop(end);
  }
  active.set(ctx, playing);

  function voice(source: AudioScheduledSourceNode, output: AudioNode, offset: number,
    attack: number, release: number, gain: number, pan: number, to = pan) {
    const at = start + offset;
    const end = at + attack + release;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(gain, at + attack);
    env.gain.exponentialRampToValueAtTime(gain * .001, end);
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, at);
    if (pan !== to) panner.pan.linearRampToValueAtTime(to, at + attack + release * .18);
    output.connect(env).connect(panner).connect(dry);
    sources.add(source);
    source.onended = () => {
      panner.disconnect();
      sources.delete(source);
      if (sources.size) return;
      dry.disconnect();
      bus.disconnect();
      if (active.get(ctx) !== playing) return;
      active.delete(ctx);
      if (ctx === preview) {
        preview = undefined;
        void ctx.close();
      }
    };
    if (source instanceof AudioBufferSourceNode) {
      source.start(at, Math.random() * Math.max(0, source.buffer!.duration - attack - release));
    } else source.start(at);
    source.stop(end);
  }

  // A damped panel impulse. The initial bend is over before the material rings out.
  function knock(t: number, pan: number, hz: number, gain: number, decay: number, bend = 1) {
    const body = ctx.createOscillator();
    body.frequency.setValueAtTime(hz * bend, start + t);
    if (bend !== 1) body.frequency.setTargetAtTime(hz, start + t, .011);
    voice(body, body, t, hz < 160 ? .006 : .0016, decay, gain, pan);
  }

  function air(t: number, pan: number, attack: number, decay: number,
    from: number, peak: number, end: number, gain: number, to = pan, q = 1.1) {
    const source = ctx.createBufferSource();
    source.buffer = turbulence(ctx);
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.Q.value = q;
    band.frequency.setValueAtTime(from, start + t);
    band.frequency.exponentialRampToValueAtTime(peak, start + t + attack);
    band.frequency.exponentialRampToValueAtTime(end, start + t + attack + decay * .36);
    source.connect(band);
    voice(source, band, t, attack, decay, gain, pan, to);
  }

  function fleck(t: number, pan: number, hz: number, gain: number) {
    air(t, pan, .001, .047, hz, hz * 1.4, hz * .55, gain, pan, 1.9);
    knock(t + .002, pan, hz * .72, gain * .27, .123, 1.035);
  }

  if (cue === "pulse") {
    const tilt = Math.random() * .16 - .08;
    knock(0, tilt, 245, .19, .109, 1.45);
    fleck(.002, tilt, 1510 * (1 + tilt), .24);
    knock(.011, -.24, 746, .044, .223);
    knock(.024, .38, 758, .034, .209);
  } else if (cue === "fracture") {
    const crossing = LOBBY_DIVE_MS / 1000 * .73;
    knock(0, 0, 83, .41, .45, 2.2);
    air(0, 0, .003, .17, 660, 1360, 132, .56);
    for (const [t, pan, hz, gain] of [
      [.004, -.04, 1720, .43], [.014, .19, 2690, .36], [.037, -.48, 1260, .30],
      [.067, .58, 2010, .24], [.107, -.72, 3020, .18], [.166, .83, 1470, .14],
    ]) fleck(t, pan, hz, gain);
    // Offset the close passes and let the body cross just behind the glass.
    air(.024, 0, crossing - .09, .34, 104, 421, 74, .66, -.23);
    air(.13, -.13, crossing - .24, .28, 280, 1580, 210, .29, -.89);
    air(.23, .09, crossing - .21, .26, 320, 1270, 139, .34, .88);
    knock(crossing - .033, .03, 54, .15, .28, 1.4);
    fleck(crossing - .111, -.77, 2380, .17);
    fleck(crossing + .033, .66, 1540, .16);
  } else if (cue === "arrival") {
    const duration = PASSAGE_MS / 1000;
    const lock = duration * CORRIDOR_LOCK;
    air(0, .19, .57, .69, 127, 1020, 115, .32, .81);
    air(.16, -.04, .62, .63, 248, 1570, 133, .28, -.86);
    air(.12, 0, .84, .81, 88, 324, 61, .65);
    air(.66, -.42, lock - .7, .23, 108, 646, 140, .31, 0);
    // The lintel, ribs and two side walls fit together from far to near.
    for (const [phase, pan, gain] of [
      [.519, 0, .17], [.591, -.27, .21], [.632, .34, .20], [.698, -.58, .23],
      [.74, .68, .27], [.783, -.79, .31], [.805, .73, .33],
    ]) {
      const at = phase * duration;
      const hz = 315 - gain * 488;
      air(at, pan, .003, .117, 690, 1600 + pan * 460, 470, gain);
      knock(at + .005, pan, hz, .36 * gain, .149, 1.6);
    }
    air(lock - .006, 0, .005, .26, 480, 1150, 121, .44);
    knock(lock - .009, 0, 56, .51, .288, 2.25);
    knock(lock + .014, -.14, 186, .13, .19);
    fleck(lock + .037, .22, 980, .21);
  } else if (cue === "transfer") {
    // Brush past both edges of the lens, then let the white field swallow the motion.
    const through = DIVE_MS / 1000;
    air(0, 0, through * .81, .52, 76, 366, 60, .68);
    air(.058, -.05, through * .68, .35, 240, 1140, 105, .28, -.85);
    air(.113, .1, through * .78, .41, 280, 1750, 118, .26, .82);
    air(through * .81, .39, WHITE_MS / 1000 + .079, .42, 98, 569, 72, .33, 0);
    knock(through - .046, 0, 61, .16, .298, 1.47);
  } else if (cue === "latch") {
    knock(.001, 0, 94, .36, .27, 1.94);
    air(0, -.13, .002, .111, 488, 1300, 340, .52);
    knock(.019, .09, 311, .131, .132, 1.13);
    fleck(.032, .21, 1620, .26);
  } else if (cue === "focus") {
    // A field of grains resolves into a single point in the centre.
    air(0, -.88, .231, .17, 241, 926, 175, .25, 0);
    air(.02, .84, .219, .19, 388, 1460, 155, .18, 0);
    fleck(.027, -.63, 1340, .13);
    fleck(.132, .46, 1970, .14);
    fleck(.198, -.24, 1720, .12);
    knock(.239, 0, 155, .205, .298, 1.65);
    knock(.253, .04, 548, .064, .31);
  } else if (cue === "print") {
    // The paper slips under two register pins.
    fleck(0, -.21, 1250, .3);
    air(.004, -.49, .074, .206, 530, 1520, 510, .23, .52);
    air(.031, -.12, .047, .162, 970, 2740, 815, .11, .43, 2.2);
    knock(.086, .19, 277, .119, .124, 1.34);
    fleck(.092, .27, 1740, .23);
  } else if (cue === "fold") {
    air(0, .62, .108, .186, 1820, 730, 186, .31, -.27);
    fleck(.04, .26, 1350, .16);
    knock(.116, -.17, 182, .17, .171, 1.26);
    fleck(.124, -.22, 960, .27);
  } else {
    knock(0, 0, 158, .142, .207, 1.23);
    air(0, 0, .07, .425, 680, 1140, 168, .175, -.83);
    air(.014, .05, .092, .377, 450, 754, 121, .203, .74);
    fleck(.107, -.53, 1460, .10);
    fleck(.162, .63, 1720, .069);
  }

  return stop;
}
