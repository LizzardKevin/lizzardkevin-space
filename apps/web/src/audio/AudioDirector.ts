import { Howl, Howler } from "howler";
import {
  AUDIO_PATHS,
  DEFAULT_VOLUMES,
  FOOTSTEP_SFX_GAIN,
  JUMP_SFX_GAIN,
  SPACE_BGM_FADE_IN_DELAY_MS,
  SPACE_BGM_FADE_IN_MS,
} from "./audioConfig";
import { prepareGallerySounds, primeSpaceAudioOnGesture, type GallerySounds } from "./audioUnlock";
import { chooseFootstepUrl } from "./footstepPlayer";
import type { ExhibitCue } from "./proceduralAudio";
import type { GalleryAudio } from "./galleryAcoustics";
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
  private gallery: GalleryAudio | null = null;
  private sounds?: Promise<GallerySounds | null>;
  private clips = new Map<string, AudioBuffer>();
  private bgmStartTimer: ReturnType<typeof setTimeout> | null = null;
  private lastFootstepUrl: string | undefined;
  private playbackPolicy = createAudioPlaybackPolicy();

  constructor(config: AudioDirectorConfig) {
    this.zoneBgmUrls = config.zoneBgmUrls;
    this.zoneAmbientUrls = config.zoneAmbientUrls;
    this.footstepUrls = config.footstepUrls ?? AUDIO_PATHS.footstepUrls;
    this.jumpStartUrl = config.jumpStartUrl ?? AUDIO_PATHS.jumpStartUrl;
    this.jumpLandUrl = config.jumpLandUrl ?? AUDIO_PATHS.jumpLandUrl;
    this.volumes = {
      ...DEFAULT_VOLUMES,
      ...config.defaultVolumes,
    };
  }

  isUnlocked() {
    return this.unlocked;
  }

  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    // The gallery owns this context even when Howler sees only the streamed score.
    // Its automatic unlock may replace a non-44.1 kHz context after the first gesture.
    Howler.autoUnlock = false;
    Howler.autoSuspend = false;
    Howler.volume(this.volumes.master);
    if (!Howler.ctx) return;
    const shortSfxUrls = [
      ...this.footstepUrls,
      ...(this.jumpStartUrl ? [this.jumpStartUrl] : []),
      ...(this.jumpLandUrl ? [this.jumpLandUrl] : []),
    ];
    this.clips = primeSpaceAudioOnGesture(Howler.ctx, shortSfxUrls);
    this.sounds = prepareGallerySounds(Howler.ctx);
  }

  private galleryContext() {
    return this.unlocked ? Howler.ctx : null;
  }

  scorePosition() {
    const music = this.bgm?.howl;
    return music?.playing() ? music.seek() : null;
  }

  mountGallery(create: (ctx: AudioContext, sounds: GallerySounds) => GalleryAudio) {
    let mounted = true;
    let gallery: GalleryAudio | undefined;
    void this.sounds?.then(sounds => {
      if (!mounted || !sounds) return;
      gallery = create(Howler.ctx, sounds);
      this.gallery = gallery;
      this.syncGalleryMix();
    });
    return () => {
      mounted = false;
      gallery?.dispose();
      if (this.gallery === gallery) this.gallery = null;
    };
  }

  private syncGalleryMix() {
    this.gallery?.setMix(this.playbackPolicy.scene === "gallery" ? {
      sfx: this.channelVolume("sfx"),
      ambient: this.ambient ? 0 : effectiveProceduralAmbientGain(this.playbackPolicy, this.volumes.master, this.volumes.ambient),
      music: effectiveLoopVolume(this.playbackPolicy, "bgm", this.channelVolume("bgm")),
    } : null);
  }

  getVolume(key: VolumeKey) {
    return this.volumes[key];
  }

  channelVolume(key: Exclude<VolumeKey, "master">) {
    return this.volumes.master * this.volumes[key];
  }

  setVolume(key: VolumeKey, value: number) {
    this.volumes[key] = clamp01(value);
    if (key === "master" && this.unlocked) Howler.volume(this.volumes.master);
    this.syncGalleryMix();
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
    this.syncGalleryMix();
    const ctx = this.galleryContext();
    if (ctx && scene === "gallery") void ctx.resume();
    else if (ctx) void ctx.suspend();

    if (scene === "hidden") {
      if (this.bgm && !this.bgm.starting) this.bgm.howl.pause();
    } else if (this.bgm && !this.bgmStartTimer && this.unlocked) {
      if (this.bgm.howl.playing()) this.fadeBgmToMix();
      else this.startLoop("bgm", this.bgm, 420);
    }

    if (scene !== "gallery") {
      if (previous !== "gallery") return;
      if (this.ambient && !this.ambient.starting) this.ambient.howl.pause();
      return;
    }

    if (this.unlocked && this.ambient) this.startLoop("ambient", this.ambient, 220);
  }

  setFilmAudible(audible: boolean) {
    if (this.playbackPolicy.filmAudible === audible) return;
    this.playbackPolicy = { ...this.playbackPolicy, filmAudible: audible };
    this.fadeBgmToMix();
  }

  duckBgm(duck: boolean) {
    this.playbackPolicy = setLoopDucked(this.playbackPolicy, "bgm", duck);
    this.syncGalleryMix();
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
    this.syncGalleryMix();
  }

  playFootstep() {
    if (!this.unlocked || !canStartAsyncAudio(this.playbackPolicy)) return;
    const url = chooseFootstepUrl(this.footstepUrls, this.lastFootstepUrl);
    this.lastFootstepUrl = url;
    this.gallery?.step(url ? this.clips.get(url) : undefined, FOOTSTEP_SFX_GAIN, true);
  }

  playJumpStart() {
    if (this.jumpStartUrl) this.gallery?.step(this.clips.get(this.jumpStartUrl), JUMP_SFX_GAIN, false);
  }

  playJumpLand() {
    if (this.jumpLandUrl) this.gallery?.step(this.clips.get(this.jumpLandUrl), JUMP_SFX_GAIN, false);
  }

  playExhibitCue(cue: ExhibitCue) {
    this.gallery?.cue(cue);
  }

  stopExhibitCue(kind?: ExhibitCue["kind"]) {
    this.gallery?.stopCue(kind);
  }

  private clearBgmStartTimer() {
    if (!this.bgmStartTimer) return;
    clearTimeout(this.bgmStartTimer);
    this.bgmStartTimer = null;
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

    if (!url) {
      if (current) {
        current.howl.fade(current.howl.volume(), 0, 450);
        setTimeout(() => current.howl.unload(), 500);
      }
      if (kind === "bgm") this.bgm = null;
      else {
        this.ambient = null;
        this.syncGalleryMix();
      }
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
        // The room tone follows the same visibility policy as its spatial emitters.
        this.syncGalleryMix();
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
      this.syncGalleryMix();
    }
  }
}
