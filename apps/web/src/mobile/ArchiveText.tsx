import { useLayoutEffect, useRef } from "react";
import type { SupportedLanguage } from "../i18n/resolveInitialLanguage";
import { generatedDevStoriesByLanguage } from "../generated/devStories.generated";
import { generatedProfileByLanguage } from "../generated/profile.generated";

// Text remains readable in the same projection area if graphics are unavailable.
export default function ArchiveText({ section, anchor, language }: {
  section: "profile" | "journal"; anchor?: string; language: SupportedLanguage;
}) {
  const paper = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = paper.current!;
    const entry = anchor && el.querySelector<HTMLElement>('[id="' + anchor + '"]');
    if (entry) entry.scrollIntoView({ block: "start" });
    else el.scrollTop = 0;
  }, [section, anchor]);
  const profile = generatedProfileByLanguage[language];
  return <article className="studio-text" ref={paper} tabIndex={0}>
    {section === "profile" ? <>
      <h2>{profile.identity.displayName}</h2>
      <p>{profile.identity.bio}</p>
      {profile.sections.map(entry => <section key={entry.id} id={entry.id}>
        <h3>{entry.title}</h3>
        <p>{entry.summary}</p>
      </section>)}
    </> : generatedDevStoriesByLanguage[language].toReversed().map(entry => <section key={entry.id} id={entry.id}>
      <small>{entry.number} · {entry.period}</small>
      <h3>{entry.title}</h3>
      <p>{entry.summary}</p>
      {entry.built.concat(entry.trouble).map(line => <p key={line}>{line}</p>)}
      <p>{entry.next}</p>
    </section>)}
  </article>;
}
