import type { SelectorPhase } from "../scenes/gallery/exhibitSelectorMotion.ts";
import { beatSeconds, nextPulse, roomTuning } from "./galleryScore.ts";
import type { ExhibitCue } from "./proceduralAudio.ts";
import type { GallerySounds } from "./audioUnlock.ts";

type Point = { x: number; y: number; z: number };
type Mix = { ambient: number; music: number; sfx: number };
export type AcousticSite = {
  kind: "entry" | "vent" | "exhibit" | "stage" | ExhibitCue["kind"];
  position: Point;
  reach: number;
  pitch?: number;
};

// The gallery has several open floors. Attenuate across a slab faster than along a walk.
export function siteLevel(site: AcousticSite, eye: Point) {
  const { position: p, reach } = site;
  const distance = Math.hypot(p.x - eye.x, (p.y - eye.y) * 1.45, p.z - eye.z);
  const near = Math.max(0, Math.min(1, (reach - distance) / (reach * 0.84)));
  return near * near * (3 - 2 * near);
}

function spatialInput(ctx: AudioContext, position: Point, output: AudioNode) {
  const pan = ctx.createPanner();
  pan.panningModel = "HRTF";
  pan.rolloffFactor = 0; // Each site has a finite, floor-aware attenuation curve.
  pan.positionX.value = position.x;
  pan.positionY.value = position.y;
  pan.positionZ.value = position.z;
  pan.connect(output);
  return pan;
}

type Site = AcousticSite & {
  level: number;
  input?: PannerNode;
  effect?: PannerNode;
  gain?: GainNode;
  air?: AudioBufferSourceNode;
};

export type GalleryAudio = ReturnType<typeof createGalleryAudio>;

export function createGalleryAudio(
  ctx: AudioContext,
  sounds: GallerySounds,
  locations: AcousticSite[],
  scorePosition: () => number | null,
) {
  const sites: Site[] = locations.map(site => ({ ...site, level: 0 }));
  const sources = new Set<AudioBufferSourceNode>();
  const ambient = ctx.createGain();
  const music = ctx.createGain();
  const sfx = ctx.createGain();
  const floor = ctx.createGain();
  const reverb = ctx.createConvolver();
  const wet = ctx.createGain();
  reverb.normalize = false;
  reverb.buffer = sounds.response;
  wet.gain.value = .31;
  floor.connect(sfx);
  floor.connect(reverb).connect(wet).connect(sfx);
  for (const bus of [ambient, music, sfx]) {
    bus.gain.value = 0;
    bus.connect(ctx.destination);
  }

  let mix: Mix | null = null;
  let side = 0.14;
  let phase: SelectorPhase = "idle";
  const platform = sites.find(site => site.kind === "selector");
  let motor: { source: AudioBufferSourceNode; level: GainNode } | undefined;
  let lastCue: { kind: ExhibitCue["kind"]; source: AudioBufferSourceNode; level: GainNode } | undefined;
  let lastFoot = -1;
  let lastAction = -1;
  let nextPhrase = 0;
  let lastSite: Site | undefined;
  let entered = false;
  let lastUpdate = -1;
  const lastEye = { x: NaN, y: NaN, z: NaN };
  const lastForward = { x: NaN, y: NaN, z: NaN };
  const listener = ctx.listener;

  function play(buffer: AudioBuffer, output: AudioNode, volume: number, rate = 1, delay = 0, loop = false) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.loop = loop;
    const level = ctx.createGain();
    level.gain.value = volume;
    source.connect(level).connect(output);
    sources.add(source);
    source.onended = () => {
      source.disconnect();
      level.disconnect();
      sources.delete(source);
      if (source === lastCue?.source) lastCue = undefined;
    };
    source.start(ctx.currentTime + delay);
    return { source, level };
  }

  function effectInput(site: Site) {
    return site.effect ??= spatialInput(ctx, site.position, floor);
  }

  function stopCue(kind?: ExhibitCue["kind"]) {
    if (!lastCue || (kind && lastCue.kind !== kind)) return;
    const end = ctx.currentTime + .014;
    lastCue.level.gain.setValueAtTime(lastCue.level.gain.value, ctx.currentTime);
    lastCue.level.gain.linearRampToValueAtTime(0, end);
    lastCue.source.stop(end);
    lastCue = undefined;
  }

  function cue(cue: ExhibitCue) {
    if (!mix?.sfx || ctx.state !== "running") return;
    if (lastCue?.kind === cue.kind && ctx.currentTime - lastAction < .035) return;
    lastAction = ctx.currentTime;
    stopCue();
    const site = sites.find(site => site.kind === cue.kind);
    const output = site ? effectInput(site) : floor;
    const rate = cue.kind === "selector" ? 2 ** ([0, 2, 4, 5][cue.slot] / 12) :
      cue.kind === "storybook" && cue.direction < 0 ? 0.86 : 1;
    const volume = (site ? .15 + site.level * .09 : .18) * (cue.kind === "storybook" ? .79 : 1);
    lastCue = { kind: cue.kind, ...play(sounds[cue.kind], output, volume, rate) };
  }

  function step(buffer: AudioBuffer | undefined, gain: number, walking: boolean) {
    if (!mix?.sfx || ctx.state !== "running") return;
    if (walking && ctx.currentTime - lastFoot < .075) return;
    if (walking) {
      lastFoot = ctx.currentTime;
      side *= -1;
    }
    const pan = ctx.createStereoPanner();
    pan.pan.value = walking ? side : 0;
    pan.connect(floor);
    const rate = .968 + .064 * Math.random();
    play(buffer ?? sounds.impact, pan, gain, rate);
    play(sounds.sole, pan, gain * (walking ? .82 + Math.random() * .2 : 1.18), rate);
    const roll = walking ? .052 + Math.random() * .026 : .024;
    play(sounds.toe, pan, gain * (walking ? .67 + Math.random() * .39 : 1.08), 1.08 - Math.random() * .16, roll);
  }

  function updateMotor(next: SelectorPhase) {
    if (!platform) return;
    if (next === "idle" || !platform.level) {
      if (motor) {
        motor.level.gain.setTargetAtTime(0, ctx.currentTime, 0.025);
        motor.source.stop(ctx.currentTime + 0.14);
        motor = undefined;
        if (next === "idle" && platform.level) {
          play(sounds.latch, effectInput(platform), .19 * platform.level);
        }
      }
      return;
    }
    const starting = !motor;
    if (!motor) {
      const level = ctx.createGain();
      level.gain.value = 0;
      level.connect(effectInput(platform));
      motor = { source: play(sounds.motor, level, 0.29, 0.6, 0, true).source, level };
    }
    motor.level.gain.setTargetAtTime(platform.level, ctx.currentTime, 0.12);
    if (starting || phase !== next) {
      motor.source.playbackRate.setTargetAtTime(
        next === "rotating" ? 1.4 : next === "lowering" ? 0.84 : 1.03, ctx.currentTime, 0.25,
      );
    }
  }

  function updateSite(site: Site, eye: Point) {
    const level = siteLevel(site, eye);
    if (level === site.level) return;
    site.level = level;
    if (level === 0) {
      site.air?.stop();
      site.air = undefined;
      site.input?.disconnect();
      site.input = undefined;
      return;
    }
    if (!site.input) {
      const room = site.kind === "vent" || site.kind === "projector";
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(room ? ambient : music);
      site.gain = gain;
      site.input = spatialInput(ctx, site.position, gain);
      if (site.kind === "projector") {
        site.air = play(sounds.reel, site.input, 0.92, 1, 0, true).source;
      } else if (room) {
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = site.pitch ?? 440;
        filter.Q.value = 1.1;
        filter.connect(site.input);
        site.air = play(sounds.air, filter, 0.35, 0.85, 0, true).source;
      }
    }
    site.gain?.gain.setTargetAtTime(level, ctx.currentTime, 0.055);
  }

  // Only the nearest instrument answers. Time each response from the actual playhead.
  function phrase() {
    const now = ctx.currentTime;
    if (!mix?.music || now < nextPhrase) return;
    let nearest: Site | undefined;
    for (const site of sites) {
      if (!site.input || site.kind === "projector" || site.kind === "vent") continue;
      if (site.level > (nearest?.level ?? 0.26)) nearest = site;
    }
    if (!nearest?.input) return;
    if (nearest.kind === "entry") {
      if (entered) return;
      entered = true;
      if (scorePosition() !== null) return;
      const answer = sites.find(site => site !== nearest && site.kind === "entry");
      play(sounds.halo, nearest.input, 0.76, roomTuning * .5);
      if (answer?.input) play(sounds.halo, answer.input, 0.58, roomTuning * .75, beatSeconds / 2);
      for (const [beat, semitones, strength, reply] of [
        [0, -12, 0.67, 0], [1, -5, 0.54, 0], [3, 2, 0.4, 1], [4, 3, 0.47, 1],
        [7, -5, 0.52, 0], [9, 0, 0.48, 1], [10, 7, 0.33, 1],
      ]) {
        const input = reply ? answer?.input : nearest.input;
        if (input) play(sounds.glass, input, strength, roomTuning * 2 ** (semitones / 12), beat * beatSeconds / 2);
      }
      nextPhrase = now + 8;
      return;
    }
    if (lastSite === nearest && nearest.kind !== "stage") return;
    const score = scorePosition();
    const delay = nextPulse(score);
    if (nearest.kind === "stage") {
      for (const [beat, semitones, strength] of [
        [0, -12, 0.86], [4, 0, 0.44], [6, -5, 0.52], [11, 0, 0.29],
        [12, -12, 0.74], [20, 7, 0.28], [21, 0, 0.42],
      ]) {
        const offset = delay + beat * beatSeconds / 4;
        // The recorded kick and low F already fill the centre while the track plays.
        play(sounds.bass, nearest.input, strength * (score === null ? 1 : .59),
          roomTuning * 2 ** (semitones / 12), offset);
      }
      nextPhrase = now + delay + beatSeconds * 9.5;
    } else {
      const pitch = roomTuning * (nearest.pitch ?? 440) / 440;
      play(sounds.glass, nearest.input, .32, pitch, delay);
      play(sounds.glass, nearest.input, .15, pitch / 2, delay + beatSeconds / 2);
      nextPhrase = now + delay + beatSeconds * 5;
    }
    lastSite = nearest;
  }

  function update(eye: Point, forward: Point, top: Point, selector: SelectorPhase) {
    const now = ctx.currentTime;
    if (!mix || now - lastUpdate < 1 / 32) return;
    lastUpdate = now;
    const moved = eye.x !== lastEye.x || eye.y !== lastEye.y || eye.z !== lastEye.z;
    if (moved) {
      Object.assign(lastEye, eye);
      listener.positionX.setTargetAtTime(eye.x, now, 0.018);
      listener.positionY.setTargetAtTime(eye.y, now, 0.018);
      listener.positionZ.setTargetAtTime(eye.z, now, 0.018);
      for (const site of sites) updateSite(site, eye);
    }
    if (forward.x !== lastForward.x || forward.y !== lastForward.y || forward.z !== lastForward.z) {
      Object.assign(lastForward, forward);
      listener.forwardX.setTargetAtTime(forward.x, now, 0.018);
      listener.forwardY.setTargetAtTime(forward.y, now, 0.018);
      listener.forwardZ.setTargetAtTime(forward.z, now, 0.018);
      listener.upX.setTargetAtTime(top.x, now, 0.018);
      listener.upY.setTargetAtTime(top.y, now, 0.018);
      listener.upZ.setTargetAtTime(top.z, now, 0.018);
    }
    if (moved || selector !== phase) updateMotor(selector);
    phase = selector;
    phrase();
  }

  function setMix(next: Mix | null) {
    mix = next;
    for (const [bus, volume] of [[ambient, mix?.ambient], [sfx, mix?.sfx], [music, mix?.music]] as const) {
      const param = bus.gain;
      param.cancelScheduledValues(ctx.currentTime);
      if (volume) param.setTargetAtTime(volume, ctx.currentTime, 0.055);
      else param.setValueAtTime(0, ctx.currentTime);
    }
    if (!next) {
      for (const source of sources) source.stop();
      sources.clear();
      for (const site of sites) {
        site.input?.disconnect();
        site.input = undefined;
        site.air = undefined;
        site.level = 0;
      }
      lastCue = undefined;
      lastFoot = -1;
      motor = undefined;
      phase = "idle";
      lastUpdate = -1;
      lastEye.x = NaN;
    }
  }

  return {
    setMix, update, step, cue, stopCue,
    dispose() {
      setMix(null);
      for (const site of sites) site.effect?.disconnect();
      for (const bus of [ambient, sfx, music, floor, reverb, wet]) bus.disconnect();
    },
  };
}
