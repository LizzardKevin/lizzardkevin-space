/** Each entry loads just its own input and camera bridge. */
export function studioUrl(touch: boolean) {
  return import.meta.env.BASE_URL + (touch ? "studio/touch.html" : "studio/index.html");
}

// WebKit can deliver the iframe load event before the port the child already
// posted. Detect a missing document only after load. A connected frame owns
// its own GPU readiness, even if the assembly takes much longer to arrive.
export function watchStudioConnection(frame: HTMLIFrameElement, unavailable: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const loaded = () => {
    clearTimeout(timer);
    timer = setTimeout(unavailable, 3000);
  };
  frame.addEventListener("load", loaded);
  return () => {
    frame.removeEventListener("load", loaded);
    clearTimeout(timer);
  };
}
