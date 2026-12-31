import records from "../../studio/records.json" with { type: "json" };

// The opaque player cannot access storage. Store only track numbers on its
// existing private channel, never track names, file paths or audio.
const key = "studio-records";
const edition = "studio-gallery-records-" + records.length;

export function rememberRecords(port: MessagePort) {
  port.addEventListener("message", ({ data }) => {
    if (data?.type !== key) return;
    try {
      if (data.progress) {
        const { last, left } = data.progress;
        if (Array.isArray(left) && left.length < records.length && [last, ...left].every(i => Number.isInteger(i) && i >= 0 && i < records.length)) {
          localStorage.setItem(edition, JSON.stringify({ last, left }));
        }
      } else {
        port.postMessage({ type: key, progress: JSON.parse(localStorage.getItem(edition) ?? "null") });
      }
    } catch { /* The current round still works when storage is unavailable. */ }
  });
}

export function connectRecords(port: MessagePort) {
  window.addEventListener("studio-load", () => port.postMessage({ type: key }), { once: true });
  window.addEventListener("studio-record", event =>
    port.postMessage({ type: key, progress: (event as CustomEvent).detail }));
  port.addEventListener("message", ({ data }) => {
    if (data?.type === key) window.dispatchEvent(new CustomEvent("studio-restore", { detail: data.progress }));
  });
}
