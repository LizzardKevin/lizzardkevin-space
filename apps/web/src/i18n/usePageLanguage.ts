import { useSyncExternalStore } from "react";
import i18n from "./i18n";
import { normalizeSupportedLanguage } from "./resolveInitialLanguage";

function subscribe(notify: () => void) {
  i18n.on("languageChanged", notify);
  return () => i18n.off("languageChanged", notify);
}

function current() {
  return normalizeSupportedLanguage(i18n.resolvedLanguage ?? i18n.language);
}

// The translator can retain its identity across a language change.
export function usePageLanguage() {
  return useSyncExternalStore(subscribe, current);
}
