import { Fragment, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { Link, useLocation } from "react-router-dom";
import { archiveMentions } from "../content/archiveMentions";
import { workRoute } from "../app/routeConfig";
import type { SupportedLanguage } from "../i18n/resolveInitialLanguage";
import { generatedDevStoriesByLanguage } from "../generated/devStories.generated";
import { generatedProfileByLanguage } from "../generated/profile.generated";

type Section = "profile" | "journal";
type Position = { anchor?: string; id: string; fraction: number };
export type ArchiveBookmarks = RefObject<Map<Section, Position>>;

export default function ArchiveText({ section, anchor, language, positions }: {
  positions: ArchiveBookmarks;
  section: Section; anchor?: string; language: SupportedLanguage;
}) {
  const paper = useRef<HTMLElement>(null);
  const { search } = useLocation();

  // Keep the current paragraph in view as its translation reflows.
  useLayoutEffect(() => {
    const el = paper.current!;
    const saved = positions.current.get(section);
    const position = saved?.anchor === anchor ? saved : anchor && { id: anchor, fraction: 0 };
    const entry = position && el.querySelector<HTMLElement>("#" + CSS.escape(position.id));
    if (!entry || !position) {
      el.scrollTop = 0;
      return;
    }
    const restore = () => {
      el.scrollTop = entry.offsetTop - (el.firstElementChild as HTMLElement).offsetTop
        + entry.offsetHeight * position.fraction;
    };
    restore();
    const top = el.scrollTop;
    let active = true;
    void document.fonts.ready.then(() => {
      if (active && el.scrollTop === top) restore();
    });
    return () => { active = false; };
  }, [section, anchor, language, positions]);

  return <article className="projection-copy" ref={paper} tabIndex={0}
    aria-label={section === "profile" ? (language === "zh" ? "个人简介" : "Profile") : (language === "zh" ? "开发日志" : "Dev Log")}
    onScroll={({ currentTarget: el }) => {
      const entries = Array.from(el.children) as HTMLElement[];
      const top = el.scrollTop + entries[0].offsetTop;
      const entry = entries.findLast(item => item.offsetTop <= top + 1) ?? entries[0];
      positions.current.set(section, { anchor, id: entry.id, fraction: (top - entry.offsetTop) / entry.offsetHeight });
    }}>
    {section === "profile" ? <Profile language={language} /> :
      generatedDevStoriesByLanguage[language].toReversed().map(entry =>
        <section key={entry.id} id={entry.id}>
          <small>{entry.number} / {entry.period}</small>
          <h3>{entry.title}</h3>
          {[entry.summary, ...entry.built, ...entry.trouble, entry.next].filter(Boolean)
            .map((line, i) => <p key={i}>{linkWorks(line, language, "journal", search)}</p>)}
        </section>)}
  </article>;
}

function linkWorks(text: string, language: SupportedLanguage, section: Section, search: string) {
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const { id, start, end } of archiveMentions(text, language, section)) {
    parts.push(text.slice(cursor, start), <Link key={start} to={{ pathname: workRoute(id), search }}
      state={{ fromStudio: true }}>{text.slice(start, end)}</Link>);
    cursor = end;
  }
  return [...parts, text.slice(cursor)];
}

function Profile({ language }: { language: SupportedLanguage }) {
  const { search } = useLocation();
  const { identity, sections, links } = generatedProfileByLanguage[language];
  const [name, nick] = identity.displayName.split(" / ");
  const zh = language === "zh";

  return <>
    <section id="profile-identity">
      <h2>{name}{nick && <span>{nick}</span>}</h2>
      <p>{identity.bio}</p>
    </section>
    {sections.map(entry => <section key={entry.id} id={entry.id}>
      <h3 id={entry.id === "profile-architecture" ? "skills" : undefined}>{entry.title}</h3>
      <p>{linkWorks(entry.summary, language, "profile", search)}</p>
      {entry.details.map((detail, i) => <p key={i}>{detail}</p>)}
    </section>)}
    <section id="profile-links">
      <h3>{zh ? "联系方式" : "Contact"}</h3>
      <dl>{links.map(link => <Fragment key={link.value}>
        <dt>{link.label}</dt>
        <dd>{link.href ? <a href={link.href}>{link.value}</a> : link.value}</dd>
      </Fragment>)}</dl>
    </section>
  </>;
}
