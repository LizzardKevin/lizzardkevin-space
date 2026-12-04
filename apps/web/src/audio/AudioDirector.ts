import { Howl, Howler } from "howler";
import {
  AUDIO_PATHS,
  FOOTSTEP_SFX_GAIN,
  JUMP_SFX_GAIN,
  SPACE_BGM_FADE_IN_DELAY_MS,
  SPACE_BGM_FADE_IN_MS,
} from "./audioConfig";
import { primeSpaceAudioOnGesture } from "./audioUnlock";
import { chooseFootstepUrl, playFootstepClip, preloadFootstepClips } from "./footstepPlayer";
import {
  playProceduralFootstep,
  playProceduralExhibitCue,
  startProceduralAmbient,
  type ProceduralAmbientHandle,
  type ExhibitCue,
} from "./proceduralAudio";
import {
  canStartAsyncAudio,
  createAudioPlaybackPolicy,
  effectiveLoopVolume,
  effectiveProceduralAmbientGain,
  resolveAmbientLoadErrorAction,
  setLoopDucked,
  type AudioScene,
} from "./audioPlaybackPolicy";

export type VolumeKey = "master" | "bgm" | "ambient" | "sfx" | "exhibit";

export type AudioDirectorConfig = {
  zoneBgmUrls: Partial<Record<string, string>>;
  zoneAmbientUrls: Partial<Record<string, string>>;
  footstepUrls?: readonly string[];
  jumpStartUrl?: string;
  jumpLandUrl?: string;
  defaultVolumes?: Partial<Record<VolumeKey, number>>;
};

type Playing = { zone: string; howl: Howl; starting: boolean };

function clamp01(n: number) {
  return Math.max(0, Math.min(1, n));
}

export class AudioDirector {
  private unlocked = false;
  private volumes: Record<VolumeKey, number>;
  private zoneBgmUrls: Partial<Record<string, string>>;
  private zoneAmbientUrls: Partial<Record<string, string>>;
  private footstepUrls: readonly string[];
  private jumpStartUrl: string | undefined;
  private jumpLandUrl: string | undefined;
  private bgm: Playing | null = null;
  private ambient: Playing | null = null;
  private proceduralAmbient: ProceduralAmbientHandle | null = null;
  private exhibitCue: { kind: ExhibitCue["kind"]; handle: ProceduralAmbientHandle } | null = null;
  private bgmStartTimer: ReturnType<typeof setTimeout> | null = null;
  private lastFootstepUrl: string | undefined;
  private useProceduralFootsteps = false;
  private footstepClipsReady = false;
  private playbackPolicy = createAudioPlaybackPolicy();
  private resumeProceduralAmbientAfterRoute = false;

  constructor(config: AudioDirectorConfig) {
    this.zoneBgmUrls = config.zoneBgmUrls;
    this.zoneAmbientUrls = config.zoneAmbientUrls;
    this.footstepUrls = config.footstepUrls ?? AUDIO_PATHS.footstepUrls;
    this.jumpStartUrl = config.jumpStartUrl ?? AUDIO_PATHS.jumpStartUrl;
    this.jumpLandUrl = config.jumpLandUrl ?? AUDIO_PATHS.jumpLandUrl;
    this.volumes = {
      master: 0.9,
      bgm: 0.6,
      ambient: 0.6,
      sfx: 0.35,
      exhibit: 0.8,
      ...config.defaultVolumes,
    };
    Howler.volume(this.volumes.master);
    if (this.footstepUrls.length === 0) this.useProceduralFootsteps = true;
  }

  isUnlocked() {
    return this.unlocked;
  }

  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    const shortSfxUrls = [
      ...this.footstepUrls,
      ...(this.jumpStartUrl ? [this.jumpStartUrl] : []),
      ...(this.jumpLandUrl ? [this.jumpLandUrl] : []),
    ];
    primeSpaceAudioOnGesture(shortSfxUrls);
    if (!this.footstepClipsReady && this.footstepUrls.length > 0) {
      preloadFootstepClips(shortSfxUrls);
      this.footstepClipsReady = true;
    }
  }

  getVolume(key: VolumeKey) {
    return this.volumes[key];
  }

  channelVolume(key: Exclude<VolumeKey, "master">) {
    return this.volumes.master * this.volumes[key];
  }

  setVolume(key: VolumeKey, value: number) {
    this.volumes[key] = clamp01(value);
    if (key === "master") Howler.volume(this.volumes.master);
    if (key === "master" || key === "sfx") {
      this.exhibitCue?.handle.setVolume(this.exhibitCueGain());
    }
    if ((key === "master" || key === "ambient") && this.proceduralAmbient) {
      this.proceduralAmbient.setVolume(this.proceduralAmbientVolume());
    }
    if (key === "bgm" && this.bgm?.howl.playing() && !this.bgm.starting) {
      this.bgm.howl.volume(effectiveLoopVolume(this.playbackPolicy, "bgm", this.volumes.bgm));
    }
    if (key === "ambient" && this.ambient?.howl.playing() && !this.ambient.starting) {
      this.ambient.howl.volume(effectiveLoopVolume(this.playbackPolicy, "ambient", this.volumes.ambient));
    }
  }

  async setZone(zone: string) {
    if (!this.unlocked) return;
    await Promise.all([
      this.swapLoop("bgm", zone, this.zoneBgmUrls[zone]),
      this.swapLoop("ambient", zone, this.zoneAmbientUrls[zone]),
    ]);
  }

  setListeningScene(scene: AudioScene) {
    const previous = this.playbackPolicy.scene;
    if (scene === previous) return;
    this.playbackPolicy = { ...this.playbackPolicy, scene };

    if (scene === "hidden") {
      if (this.bgm && !this.bgm.starting) this.bgm.howl.pause();
    } else if (this.bgm && !this.bgmStartTimer && this.unlocked) {
      if (this.bgm.howl.playing()) this.fadeBgmToMix();
      else this.startLoop("bgm", this.bgm, 420);
    }

    if (scene !== "gallery") {
      if (previous !== "gallery") return;
      this.stopExhibitCue();
      if (this.ambient && !this.ambient.starting) this.ambient.howl.pause();
      this.resumeProceduralAmbientAfterRoute = this.proceduralAmbient !== null;
      this.stopProceduralAmbient();
      return;
    }

    if (!this.unlocked) return;
    if (this.ambient) {
      this.startLoop("ambient", this.ambient, 220);
    } else if (this.resumeProceduralAmbientAfterRoute) {
      this.startProceduralAmbientFallback();
    }
    this.resumeProceduralAmbientAfterRoute = false;
  }

  duckBgm(duck: boolean) {
    this.playbackPolicy = setLoopDucked(this.playbackPolicy, "bgm", duck);
    this.fadeBgmToMix();
  }

  private fadeBgmToMix() {
    if (!this.bgm?.howl.playing() || this.bgm.starting || !canStartAsyncAudio(this.playbackPolicy, "bgm")) return;
    const target = effectiveLoopVolume(this.playbackPolicy, "bgm", this.volumes.bgm);
    const current = this.bgm.howl.volume();
    if (current === target) this.bgm.howl.volume(target);
    else this.bgm.howl.fade(current, target, 420);
  }

  duckAmbient(duck: boolean) {
    this.playbackPolicy = setLoopDucked(this.playbackPolicy, "ambient", duck);
    if (!canStartAsyncAudio(this.playbackPolicy)) return;
    const target = effectiveLoopVolume(this.playbackPolicy, "ambient", this.volumes.ambient);
    if (this.ambient?.howl.playing() && !this.ambient.starting) {
      this.ambient.howl.fade(this.ambient.howl.volume(), target, 220);
    }
    this.proceduralAmbient?.setVolume(this.proceduralAmbientVolume());
  }

  playFootstep() {
    if (!this.unlocked || !canStartAsyncAudio(this.playbackPolicy)) return;
    const vol = this.channelVolume("sfx") * FOOTSTEP_SFX_GAIN;
    if (this.useProceduralFootsteps || this.footstepUrls.length === 0) {
      playProceduralFootstep(vol);
      return;
    }
    const url = chooseFootstepUrl(this.footstepUrls, this.lastFootstepUrl);
    if (!url) {
      playProceduralFootstep(vol);
      return;
    }
    this.lastFootstepUrl = url;
    playFootstepClip(url, vol);
  }

  playJumpStart() {
    if (!this.unlocked || !canStartAsyncAudio(this.playbackPolicy) || !this.jumpStartUrl) return;
    playFootstepClip(this.jumpStartUrl, this.channelVolume("sfx") * JUMP_SFX_GAIN);
  }

  playJumpLand() {
    if (!this.unlocked || !canStartAsyncAudio(this.playbackPolicy) || !this.jumpLandUrl) return;
    playFootstepClip(this.jumpLandUrl, this.channelVolume("sfx") * JUMP_SFX_GAIN);
  }

  playExhibitCue(cue: ExhibitCue) {
    if (!this.unlocked || !canStartAsyncAudio(this.playbackPolicy) || document.hidden) return;
    this.stopExhibitCue();
    const handle = playProceduralExhibitCue(cue, this.exhibitCueGain(), () => {
      this.exhibitCue = null;
    });
    if (handle) this.exhibitCue = { kind: cue.kind, handle };
  }

  stopExhibitCue(kind?: ExhibitCue["kind"]) {
    if (kind && this.exhibitCue?.kind !== kind) return;
    this.exhibitCue?.handle.stop();
  }

  private exhibitCueGain() {
    return this.channelVolume("sfx") * 0.055;
  }

  private stopProceduralAmbient() {
    this.proceduralAmbient?.stop();
    this.proceduralAmbient = null;
  }

  private clearBgmStartTimer() {
    if (!this.bgmStartTimer) return;
    clearTimeout(this.bgmStartTimer);
    this.bgmStartTimer = null;
  }

  private startProceduralAmbientFallback() {
    if (!canStartAsyncAudio(this.playbackPolicy) || this.proceduralAmbient || this.ambient) return;
    this.proceduralAmbient = startProceduralAmbient(this.proceduralAmbientVolume());
  }

  private proceduralAmbientVolume() {
    return effectiveProceduralAmbientGain(
      this.playbackPolicy,
      this.volumes.master,
      this.volumes.ambient,
    );
  }

  private startLoop(kind: "bgm" | "ambient", loop: Playing, fadeMs: number) {
    const { howl } = loop;
    if (loop.starting || howl.playing() || !canStartAsyncAudio(this.playbackPolicy, kind)) return;
    loop.starting = true;
    if (howl.state() === "loaded") howl.volume(0);

    // HTML5 play() is asynchronous. A fade issued while Howler holds its
    // play lock can stay queued forever, leaving the first visit silent.
    const onPlay = () => {
      howl.off("playerror", onError);
      loop.starting = false;
      if (this[kind] !== loop || !canStartAsyncAudio(this.playbackPolicy, kind)) {
        howl.pause();
        return;
      }
      const target = effectiveLoopVolume(this.playbackPolicy, kind, this.volumes[kind]);
      if (target > 0) howl.fade(0, target, fadeMs);
    };
    const onError = () => {
      howl.off("play", onPlay);
      loop.starting = false;
    };
    howl.once("play", onPlay);
    howl.once("playerror", onError);
    howl.play();
  }

  private async swapLoop(
    kind: "bgm" | "ambient",
    zone: string,
    url: string | undefined,
  ) {
    const current = kind === "bgm" ? this.bgm : this.ambient;
    if (current?.zone === zone) return;

    if (kind === "bgm") this.clearBgmStartTimer();
    if (kind === "ambient") this.stopProceduralAmbient();

    if (!url) {
      if (current) {
        current.howl.fade(current.howl.volume(), 0, 450);
        setTimeout(() => current.howl.unload(), 500);
      }
      if (kind === "bgm") this.bgm = null;
      else this.ambient = null;
      return;
    }

    const next = new Howl({
      src: [url],
      loop: true,
      volume: 0,
      html5: true,
    });

    next.once("loaderror", () => {
      const isCurrentLoop = (kind === "ambient" ? this.ambient : this.bgm)?.howl === next;
      next.unload();
      if (kind === "ambient") {
        const action = resolveAmbientLoadErrorAction(this.playbackPolicy, isCurrentLoop);
        if (action === "ignore") return;
        this.ambient = null;
        if (action === "start-fallback") {
          this.startProceduralAmbientFallback();
        } else {
          this.resumeProceduralAmbientAfterRoute = true;
        }
      } else {
        if (!isCurrentLoop) return;
        this.clearBgmStartTimer();
        this.bgm = null;
      }
    });

    if (current) {
      current.howl.fade(current.howl.volume(), 0, 650);
      setTimeout(() => current.howl.unload(), 700);
    }

    const playing: Playing = { zone, howl: next, starting: false };
    if (kind === "bgm") {
      this.bgm = playing;
      this.bgmStartTimer = setTimeout(() => {
        this.bgmStartTimer = null;
        if (this.bgm?.howl !== next) return;
        this.startLoop("bgm", playing, SPACE_BGM_FADE_IN_MS);
      }, SPACE_BGM_FADE_IN_DELAY_MS);
    } else {
      this.ambient = playing;
      this.startLoop("ambient", playing, 650);
      this.stopProceduralAmbient();
    }
  }
}
