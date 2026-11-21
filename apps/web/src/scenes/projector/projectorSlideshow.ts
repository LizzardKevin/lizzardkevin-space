import type { Texture } from "three";
import {
  resolveProjectorNextState,
  resolveProjectorPreviousState,
  type ProjectorSlide,
  type ProjectorSlideCommand,
  type ProjectorSlideState,
} from "./projectorSlides.ts";
import {
  PROJECTOR_BLACK_END_MS,
  PROJECTOR_COLLAPSE_MS,
  PROJECTOR_STEADY_FRAME,
  PROJECTOR_TRANSITION_MS,
  projectorFrameAt,
  type ProjectorFrame,
} from "./projectorTransition.ts";

type Change = { state: ProjectorSlideState; texture: Texture };
type Transition = { elapsed: number; change: Change | null };
export type ProjectorPresentation = {
  draw: (frame: ProjectorFrame) => void;
  present: (slide: ProjectorSlide, texture: Texture, changed: boolean) => void;
  setInteractive: (slide: ProjectorSlide | null) => void;
  clear: () => void;
  playSound: () => void;
  stopSound: () => void;
};

export function createProjectorSlideshow(
  slides: ProjectorSlide[],
  view: ProjectorPresentation,
  loadTexture: (url: string, signal: AbortSignal) => Promise<Texture>,
  reducedMotion: () => boolean,
) {
  let state: ProjectorSlideState = { activeIndex: 0, history: [] };
  let current: Texture | null = null;
  let load: AbortController | null = null;
  let prepared: Change | null = null;
  let pending: ProjectorSlideCommand | null = null;
  let transition: Transition | null = null;
  let interactive = false;
  let hidden = false;

  function prepare(next: ProjectorSlideState, fallback?: () => void) {
    const controller = new AbortController();
    load = controller;
    void loadTexture(slides[next.activeIndex].imageUrl, controller.signal).then(
      (texture) => {
        if (load !== controller) {
          texture.dispose();
          return;
        }
        load = null;
        prepared = { state: next, texture };
      },
      () => {
        if (load !== controller) return;
        load = null;
        fallback?.();
        drain();
      },
    );
  }

  function prepareInitial(index: number) {
    if (index >= slides.length) return;
    prepare({ activeIndex: index, history: [] }, () => prepareInitial(index + 1));
  }

  function drain() {
    if (!pending || !current || transition || load || prepared || !interactive || hidden) return;
    const next = pending.direction === "next"
      ? resolveProjectorNextState(state.activeIndex, slides.length, state.history)
      : resolveProjectorPreviousState(state.activeIndex, slides.length, state.history);
    pending = null;
    if (next.activeIndex !== state.activeIndex) prepare(next);
  }

  function commit(change: Change) {
    const previous = current;
    current = change.texture;
    state = change.state;
    const slide = slides[state.activeIndex];
    view.setInteractive(interactive ? slide : null);
    view.present(slide, current, previous !== null);
    previous?.dispose();
  }

  function cancelChange() {
    pending = null;
    if (current) {
      const controller = load;
      load = null;
      controller?.abort();
      prepared?.texture.dispose();
      prepared = null;
    }
    transition?.change?.texture.dispose();
    transition = null;
    view.draw(PROJECTOR_STEADY_FRAME);
    view.stopSound();
  }

  prepareInitial(0);

  return {
    request(command: ProjectorSlideCommand) {
      if (!interactive || hidden) return;
      // A transition owns its decoded image. Keep only the most recent waiting request.
      pending = command;
      drain();
    },
    setInteractive(enabled: boolean) {
      interactive = enabled;
      if (!enabled) cancelChange();
      view.setInteractive(enabled && current ? slides[state.activeIndex] : null);
    },
    setHidden(value: boolean) {
      hidden = value;
      if (hidden) cancelChange();
    },
    advance(deltaMs: number) {
      if (hidden) return;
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
        view.playSound();
        if (reducedMotion()) {
          commit(change);
          drain();
          return;
        }
        transition = { elapsed: 0, change };
        view.draw(projectorFrameAt(0));
        return;
      }
      if (!transition) return;
      transition.elapsed += deltaMs;
      if (transition.change && transition.elapsed >= PROJECTOR_COLLAPSE_MS) {
        // Preserve a black frame even when a slow render skips the blackout interval.
        if (transition.elapsed >= PROJECTOR_BLACK_END_MS) transition.elapsed = PROJECTOR_COLLAPSE_MS;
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
      cancelChange();
      const controller = load;
      load = null;
      controller?.abort();
      prepared?.texture.dispose();
      view.clear();
      current?.dispose();
    },
  };
}
