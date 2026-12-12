import { useEffect, useMemo } from "react";

type KeysState = Record<string, boolean>;

export function useKeyboard() {
  const state = useMemo<KeysState>(() => ({}), []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code.startsWith("Arrow")) {
        if (!document.pointerLockElement || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        e.preventDefault();
      }
      state[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      state[e.code] = false;
    };
    const onBlur = () => {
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

