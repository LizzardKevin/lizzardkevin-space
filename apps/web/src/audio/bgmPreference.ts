const preferenceKey = "spaceBgmMuted";

export function readBgmMuted(): boolean {
  try {
    return localStorage.getItem(preferenceKey) === "true";
  } catch {
    return false;
  }
}

export function storeBgmMuted(muted: boolean) {
  try {
    localStorage.setItem(preferenceKey, String(muted));
  } catch {
    // The live audio channel still honors the choice when storage is unavailable.
  }
}
