import { useEffect, useMemo } from "react";

import { readMotion, setGaitPreview } from "../../space/spaceMotionSettings";

type KeysState = Record<string, boolean>;

export function useKeyboard() {
  const state = useMemo<KeysState>(() => ({}), []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey) return;
      if (!document.pointerLockElement && e.target instanceof Element &&
          e.target.closest("input:not([type=range]), textarea, [contenteditable=true]")) return;
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") {
        if (!e.repeat && readMotion().values.tapRun) state.runLatched = !state.runLatched;
      }
      if (e.code.startsWith("Arrow")) {
        if (!document.pointerLockElement || e.altKey) return;
        e.preventDefault();
      }
      state[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      state[e.code] = false;
    };
    const onBlur = () => {
      setGaitPreview(null);
      Object.keys(state).forEach((code) => {
        state[code] = false;
      });
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    document.addEventListener("pointerlockchange", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("pointerlockchange", onBlur);
    };
  }, [state]);

  return state;
}
