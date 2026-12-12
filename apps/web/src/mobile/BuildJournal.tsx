import { getDevStories } from "../content/devStories";
import type { MobileTerminalLanguage } from "./mobileArchiveData";
import { PocketCloud } from "./PocketCloud";

// A phone receiving a shared desktop journal URL stays in the terminal.
export default function BuildJournal({ language }: { language: MobileTerminalLanguage }) {
  const stories = getDevStories(language).slice().reverse();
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
          <ul>
            {[...story.built, ...story.trouble].map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p>{story.next}</p>
        </details>
      ))}
    </article>
  );
}
