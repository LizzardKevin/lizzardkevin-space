import { generatedStartLobbyExhibitText } from "../generated/startLobbyExhibitText.generated.ts";
import { normalizeSupportedLanguage, type SupportedLanguage } from "../i18n/resolveInitialLanguage.ts";

type ExhibitHint = { exhibitId: string; title: string; subtitle: string };

// The lobby already ships both fields from the workbook. Index them once so
// changing targets never waits on a second render or a project-detail request.
function indexHints(language: SupportedLanguage) {
  const hints = new Map<string, ExhibitHint>();
  for (const { exhibitId, kind, text } of generatedStartLobbyExhibitText[language]) {
    if (kind !== "title" && kind !== "subtitle") continue;
    const hint = hints.get(exhibitId) ?? { exhibitId, title: "", subtitle: "" };
    hint[kind] = text;
    hints.set(exhibitId, hint);
  }
  return hints;
}

const hints = { en: indexHints("en"), zh: indexHints("zh") };

export function exhibitSummary(exhibitId: string, language: string | undefined): Readonly<ExhibitHint> | null {
  return hints[normalizeSupportedLanguage(language)].get(exhibitId) ?? null;
}
