// The player lives in an opaque iframe. WebKit can play an MP4 there but
// rejects it as a texture. Decode on the site that owns the file and transfer
// origin-clean frames. Only a public catalogue ID crosses from the player.
const request = "studio-projection-clip";

export function connectProjection(port: MessagePort) {
  window.addEventListener(request, e => {
    const { id, receiver } = (e as CustomEvent<{ id: string; receiver: MessagePort }>).detail;
    port.postMessage({ type: request, id }, [receiver]);
  });
}

export function acceptProjection(port: MessagePort) {
  let stop: (() => void) | undefined;
  function receive({ data, ports }: MessageEvent) {
    if (data?.type !== request || typeof data.id !== "string" || !ports[0]) return;
    stop?.();
    stop = decode(data.id, ports[0]);
  }
  port.addEventListener("message", receive);
  return () => {
    port.removeEventListener("message", receive);
    stop?.();
  };
}

function decode(id: string, frames: MessagePort) {
  const player = document.createElement("video");
  player.muted = player.defaultMuted = true;
  player.playsInline = true;
  player.preload = "none";
  player.inert = true;
  player.setAttribute("aria-hidden", "true");
  player.dataset.projection = id;
  // Keep a real layout box. Detached decoders can report valid but empty frames.
  player.style.cssText = "position:fixed;inset:0 auto auto 0;opacity:0;pointer-events:none;z-index:-1";

  let playing = true, disposed = false;
  let frame = 0, last = -1, sent = -1, fps = 0, pending = 0;
  function stop() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    frames.close();
    player.onerror = player.onended = null;
    player.pause();
    player.removeAttribute("src");
    player.load();
    player.remove();
  }
  function finish() {
    if (disposed) return;
    frames.postMessage(null);
    stop();
  }
  function sample() {
    frame = 0;
    if (disposed || !playing || player.ended) return;
    frame = requestAnimationFrame(sample);
    const tick = Math.floor(player.currentTime * fps);
    // At most two outstanding frames, regardless of host and renderer speeds.
    if (tick === last || player.readyState < 2 || pending >= 2) return;
    last = tick;
    pending++;
    createImageBitmap(player).then(bitmap => {
      if (disposed || !playing || tick <= sent) {
        bitmap.close();
        pending--;
        return;
      }
      sent = tick;
      frames.postMessage(bitmap, [bitmap]);
    }).catch(finish);
  }
  function sync() {
    if (disposed || !fps) return;
    if (!playing) {
      player.pause();
      cancelAnimationFrame(frame);
      frame = 0;
      return;
    }
    void player.play().catch(e => { if (e.name !== "AbortError") finish(); });
    if (!frame) frame = requestAnimationFrame(sample);
  }
  frames.onmessage = ({ data }) => {
    if (data === "stop") return stop();
    if (data === "painted") { pending--; return; }
    if (typeof data !== "boolean" || playing === data) return;
    playing = data;
    sync();
  };

  void import("../space/volume/collection.json").then(({default: items}) => {
    if (disposed) return;
    const item = Object.hasOwn(items, id) && items[id as keyof typeof items];
    if (!item || !("film" in item) || !globalThis.createImageBitmap) return finish();
    // The small projection is encoded at 30 fps. Fullscreen playback is
    // independent, so a 60 fps master should not double the bitmap transfers.
    fps = Math.min(30, item.film.fps);
    player.onerror = player.onended = finish;
    player.src = import.meta.env.BASE_URL + item.film.preview.slice(1);
    document.body.append(player);
    sync();
  }).catch(finish);
  return stop;
}
