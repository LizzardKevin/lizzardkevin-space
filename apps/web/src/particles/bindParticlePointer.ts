export function bindParticlePointer(host: HTMLElement, callbacks: {
  move: (x: number, y: number, time: number) => void;
  leave: () => void;
  reset: () => void;
  motion: (reduced: boolean) => void;
}) {
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const motion = () => {
    callbacks.motion(media.matches);
    if (media.matches) callbacks.reset();
  };
  const move = (event: PointerEvent) => {
    if (media.matches) return;
    if (event.pointerType !== 'mouse' && !(event.pointerType === 'pen' && event.buttons === 0)) {
      callbacks.leave();
      return;
    }
    const bounds = host.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const x = 2 * (event.clientX - bounds.left) / bounds.width - 1;
    const y = 1 - 2 * (event.clientY - bounds.top) / bounds.height;
    if (Math.abs(x) > 1 || Math.abs(y) > 1) callbacks.leave();
    else callbacks.move(x, y, event.timeStamp);
  };
  const hide = () => { if (document.hidden) callbacks.reset(); };
  window.addEventListener('pointermove', move, { passive: true });
  document.documentElement.addEventListener('pointerleave', callbacks.leave);
  window.addEventListener('pointercancel', callbacks.leave);
  window.addEventListener('blur', callbacks.reset);
  document.addEventListener('visibilitychange', hide);
  media.addEventListener('change', motion);
  motion();
  return () => {
    window.removeEventListener('pointermove', move);
    document.documentElement.removeEventListener('pointerleave', callbacks.leave);
    window.removeEventListener('pointercancel', callbacks.leave);
    window.removeEventListener('blur', callbacks.reset);
    document.removeEventListener('visibilitychange', hide);
    media.removeEventListener('change', motion);
  };
}
