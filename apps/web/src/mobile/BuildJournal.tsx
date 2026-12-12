import { getDevStories } from "../content/devStories";
import type { MobileTerminalLanguage } from "./mobileArchiveData";
import { JournalFrame, JournalPlate } from "../components/JournalPlate";
import { PocketCloud } from "./PocketCloud";

// A phone receiving a shared desktop journal URL stays in the terminal.
export default function BuildJournal({ language }: { language: MobileTerminalLanguage }) {
  const stories = getDevStories(language);
  return (
    <article className="mobile-terminal-document mobile-terminal-section mobile-journal" lang={language}>
      <h1>{language === "zh" ? "开发日志" : "Dev Stories"}</h1>
      <PocketCloud id="arch_sky_village" />
      {stories.map((story, i) => (
        <details key={story.id} open={i === 0} id={story.id}>
          <summary>
            <span>
              {story.number} / {story.period}
            </span>
            <strong>{story.title}</strong>
          </summary>
          <p>{story.summary}</p>
          {i === 0 ? <JournalPlate language={language}/> : <JournalFrame id={story.id}/>}
          {[...story.built, ...story.trouble].map((line) => <p key={line}>{line}</p>)}
          <p>{story.next}</p>
        </details>
      ))}
    </article>
  );
}
