// The StrictMode rehearsal and the real effect share one DOM canvas. Opening
// two WebGL contexts on it lets the discarded renderer destroy the live one.
export function mountMapAfterCommit(install: () => (() => void) | undefined) {
  let cancelled = false;
  let release: (() => void) | undefined;
  queueMicrotask(() => {
    if (!cancelled) release = install();
  });
  return () => {
    cancelled = true;
    release?.();
  };
}
