import { useLayoutEffect } from "react";
import { getDevStories } from "../content/devStories";
import type { MobileTerminalLanguage } from "./mobileArchiveData";
import { JournalFrame, JournalPlate } from "../components/JournalPlate";
import { PocketCloud } from "./PocketCloud";

// A phone receiving a shared desktop journal URL stays in the terminal.
export default function BuildJournal({ language, storyId }: { language: MobileTerminalLanguage; storyId?: string }) {
  const stories = getDevStories(language);
  const selected = stories.find(story => story.id === storyId) ?? stories[0];
  useLayoutEffect(() => {
    if (!storyId) return;
    document.getElementById(storyId)?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [storyId]);
  return (
    <article className="mobile-terminal-document mobile-terminal-section mobile-journal" lang={language}>
      <h1>{language === "zh" ? "开发日志" : "Dev Stories"}</h1>
      <PocketCloud id="arch_sky_village" />
      {stories.map((story) => (
        <details key={story.id} open={story.id === selected?.id} id={story.id}>
          <summary>
            <span>
              {story.number} / {story.period}
            </span>
            <strong>{story.title}</strong>
          </summary>
          <p>{story.summary}</p>
          {story.id === "devlog-13" ? <JournalPlate language={language} archive /> : <JournalFrame id={story.id} />}
          {[...story.built, ...story.trouble].map((line) => <p key={line}>{line}</p>)}
          <p>{story.next}</p>
        </details>
      ))}
    </article>
  );
}
