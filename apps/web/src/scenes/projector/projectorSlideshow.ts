import type { Texture } from "three";
import { createProjectorPlaylist, type ProjectorPlaylistTarget } from "./projectorPlaylist.ts";
import type { ProjectorSlide, ProjectorSlideCommand } from "./projectorSlides.ts";
import {
  PROJECTOR_UNLIT_END_MS,
  PROJECTOR_COLLAPSE_MS,
  PROJECTOR_STEADY_FRAME,
  PROJECTOR_TRANSITION_MS,
  projectorFrameAt,
  type ProjectorFrame,
} from "./projectorTransition.ts";

type Change = { target: ProjectorPlaylistTarget; texture: Texture };
type Transition = { elapsed: number; change: Change | null };
type Loading = { controller: AbortController; target: ProjectorPlaylistTarget };

export type ProjectorPresentation = {
  draw: (frame: ProjectorFrame) => void;
  present: (slide: ProjectorSlide, texture: Texture, changed: boolean, index: number) => void;
  clear: () => void;
  playSound: () => void;
  stopSound: () => void;
};

export function createProjectorSlideshow(
  slides: readonly ProjectorSlide[],
  view: ProjectorPresentation,
  loadTexture: (url: string, signal: AbortSignal) => Promise<Texture>,
  random = Math.random,
) {
  const playlist = createProjectorPlaylist(slides.length, random);
  let current: Texture | null = null;
  let loading: Loading | null = null;
  let cached: Change | null = null;
  let desired: ProjectorPlaylistTarget | null = null;
  let desiredDirection: ProjectorSlideCommand["direction"] = "next";
  let prepared: Change | null = null;
  let pending: ProjectorSlideCommand | null = null;
  let transition: Transition | null = null;
  let interactive = false;
  let hidden = false;
  let disposed = false;

  function cancelLoad() {
    const previous = loading;
    loading = null;
    previous?.controller.abort();
  }

  function clearCached() {
    cached?.texture.dispose();
    cached = null;
  }

  function startLoad(target: ProjectorPlaylistTarget) {
    const job: Loading = { target, controller: new AbortController() };
    loading = job;
    void loadTexture(slides[target.index].imageUrl, job.controller.signal).then(
      (texture) => {
        if (disposed || loading !== job) {
          texture.dispose();
          return;
        }
        loading = null;
        if (!current || desired?.index === target.index) {
          prepared = { target: desired ?? target, texture };
          desired = null;
        } else {
          clearCached();
          cached = { target, texture };
        }
        drain();
      },
      () => {
        if (disposed || loading !== job) return;
        loading = null;
        playlist.reject(target);
        if (!current) {
          const next = playlist.next();
          if (next) startLoad(next);
        } else if (desired?.index === target.index) {
          desired = null;
          pending = { nonce: 0, direction: desiredDirection };
          drain();
        } else {
          drain();
        }
      },
    );
  }

  function commit(change: Change) {
    const previous = current;
    current = change.texture;
    playlist.commit(change.target);
    view.present(slides[change.target.index], current, previous !== null, change.target.index);
    if (previous) view.playSound();
    previous?.dispose();
  }

  function prefetchNext() {
    if (!current || hidden || !interactive || loading || cached || prepared || desired || disposed) return;
    const target = playlist.next();
    if (target) startLoad(target);
  }

  function drain() {
    if (disposed || !interactive || hidden || !current || transition) return;
    if (!pending) {
      prefetchNext();
      return;
    }

    prepared?.texture.dispose();
    prepared = null;
    const command = pending;
    pending = null;
    const target = command.direction === "next" ? playlist.next() : playlist.previous();
    if (!target) {
      desired = null;
      prefetchNext();
      return;
    }

    desired = target;
    desiredDirection = command.direction;
    if (cached?.target.index === target.index) {
      prepared = { target, texture: cached.texture };
      cached = null;
      desired = null;
      return;
    }
    clearCached();
    if (loading?.target.index === target.index) return;
    cancelLoad();
    startLoad(target);
  }

  function cancelChange() {
    // A foreground work pauses the projector. Keep its one reserved slide,
    // but never carry a pending navigation, hidden-tab job or disposed texture.
    const keepPrefetch = !interactive && !hidden && !disposed && !desired;
    pending = null;
    desired = null;
    if (!keepPrefetch) {
      if (current || disposed) cancelLoad();
      clearCached();
    }
    // Keep the first decoded image while the tab is hidden or controls are
    // disabled. It will be presented when the renderer resumes.
    if (current || disposed) {
      prepared?.texture.dispose();
      prepared = null;
    }
    transition?.change?.texture.dispose();
    transition = null;
    view.draw(PROJECTOR_STEADY_FRAME);
    view.stopSound();
  }

  const initial = playlist.next();
  if (initial) startLoad(initial);

  return {
    request(command: ProjectorSlideCommand) {
      if (!interactive || hidden || disposed) return;
      pending = command;
      drain();
    },
    setInteractive(enabled: boolean) {
      interactive = enabled;
      if (!enabled) cancelChange();
      else drain();
    },
    setHidden(value: boolean) {
      hidden = value;
      if (hidden) cancelChange();
      else drain();
    },
    advance(deltaMs: number) {
      if (hidden || disposed) return;
      if (prepared && !transition) {
        const change = prepared;
        prepared = null;
        if (!current) {
          commit(change);
          drain();
          return;
        }
        if (!interactive) {
          change.texture.dispose();
          return;
        }
        transition = { elapsed: 0, change };
        view.draw(projectorFrameAt(0));
        return;
      }
      if (!transition) return;
      transition.elapsed += deltaMs;
      if (transition.change && transition.elapsed >= PROJECTOR_COLLAPSE_MS) {
        // Keep an unlit frame even when a slow render skips the entire gap.
        if (transition.elapsed >= PROJECTOR_UNLIT_END_MS) transition.elapsed = PROJECTOR_COLLAPSE_MS;
        view.draw(projectorFrameAt(transition.elapsed));
        commit(transition.change);
        transition.change = null;
      }
      view.draw(projectorFrameAt(transition.elapsed));
      if (transition.elapsed >= PROJECTOR_TRANSITION_MS) {
        transition = null;
        drain();
      }
    },
    dispose() {
      disposed = true;
      cancelChange();
      view.clear();
      current?.dispose();
      current = null;
    },
  };
}
