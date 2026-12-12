// Browser tests exercise the gallery's input transitions locally. Never ask
// the desktop to move, hide or capture the user's physical mouse.
export function localPointerLock() {
  let current = null;
  const change = (element) => {
    if (current === element) return;
    current = element;
    queueMicrotask(() => document.dispatchEvent(new Event("pointerlockchange")));
  };
  Object.defineProperty(document, "pointerLockElement", { get: () => current });
  Element.prototype.requestPointerLock = async function () { change(this); };
  document.exitPointerLock = () => change(null);
}
