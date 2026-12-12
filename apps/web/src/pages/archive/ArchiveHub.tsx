import { lazy, Suspense, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ScrollTrigger } from "../../scroll/scrollGsap";
import { getLizzardKevinProfile } from "../../content/lizzardKevinProfile";
import { getDevStories } from "../../content/devStories";
import { getScrollPagesCopy } from "../../content/scrollPagesCopy";
import { ScrollPageShell, type SpaceReturnHandler } from "../../scroll/ScrollPageShell";
import { usePageLanguage } from "../../scroll/usePageLanguage";
import { scrollBusJumpTo } from "../../scroll/scrollBus";
import { prefersReducedMotion } from "../../scroll/useLenisScroll";
import { AsciiContext } from "../../scroll/asciiContext";
import { archiveTransition, ASCII_EXIT_SECONDS } from "../../scroll/asciiTransition";
import { ProfileContent } from "../profile/ProfileContent";
import { DevStoriesContent } from "../devstories/DevStoriesContent";

const ProfileParticleHost = lazy(() => import("../profile/ProfileParticleHost")
  .then(module => ({ default: module.ProfileParticleHost })));

export type ArchiveHubTab = "profile" | "devstories";
const HIDDEN = { position: "absolute", inset: 0, visibility: "hidden", overflow: "hidden", pointerEvents: "none" } as const;

/** Route changes retain both panels, with one visible and accessible at a time. */
export default function ArchiveHub({ tab, onNavigateToSpace }: {
  tab: ArchiveHubTab; onNavigateToSpace: SpaceReturnHandler;
}) {
  const language = usePageLanguage();
  const copy = getScrollPagesCopy(language);
  const [view, setView] = useState({ visible: tab, phase: "enter" as "enter" | "exit", epoch: 0, profileVisited: tab === "profile" });
  const visibleRef = useRef(tab);
  const scrollPos = useRef<Record<ArchiveHubTab, number>>({ profile: 0, devstories: 0 });

  useLayoutEffect(() => {
    const from = visibleRef.current;
    if (from === tab) {
      setView(current => ({ ...current, phase: "enter", epoch: current.epoch + 1 }));
      return;
    }
    const scroller = document.querySelector<HTMLElement>(".ark-scroll");
    scrollPos.current[from] = scroller?.scrollTop ?? 0;
    const finish = () => {
      visibleRef.current = tab;
      setView(current => ({ ...archiveTransition(from, tab, ASCII_EXIT_SECONDS), epoch: current.epoch + 1,
        profileVisited: current.profileVisited || tab === "profile" }));
    };
    if (prefersReducedMotion()) { finish(); return; }
    setView(current => ({ ...current, ...archiveTransition(from, tab, 0) }));
    const timer = window.setTimeout(finish, ASCII_EXIT_SECONDS * 1000);
    return () => window.clearTimeout(timer);
  }, [tab]);

  useLayoutEffect(() => {
    scrollBusJumpTo(scrollPos.current[view.visible]);
    ScrollTrigger.refresh();
  }, [view.visible]);

  const anchors = useMemo(() => view.visible === "profile"
    ? [
        ...getLizzardKevinProfile(language).sections.map(section => ({
          id: section.id, label: section.number, title: section.title,
        })),
        { id: "profile-links", label: language === "zh" ? "联系" : "Contact", title: language === "zh" ? "联系" : "Contact" },
      ]
    : getDevStories(language).map(story => ({
        id: story.id, label: story.number, title: story.title,
      })), [view.visible, language]);
  const isProfile = view.visible === "profile";
  // Navigation follows the requested route, so a quick reversal cancels the pending exit.
  const switchTarget = tab === "profile"
    ? { href: "/devstories", label: copy.switchToDevStories, side: "right" as const }
    : { href: "/profile", label: copy.switchToProfile, side: "left" as const };

  return <ScrollPageShell accent={isProfile ? "teal" : "orange"}
    background={isProfile ? "none" : "dotgrid"}
    pageCode={isProfile ? copy.profile.pageCode : copy.devStories.pageCode}
    rememberScroll="archive" scrollReady={view.visible === tab && view.phase === "enter"}
    anchors={anchors} switchTarget={switchTarget} onNavigateToSpace={onNavigateToSpace}>
    {view.profileVisited ? <Suspense fallback={null}>
      <ProfileParticleHost active={isProfile} />
    </Suspense> : null}
    <div className="ark-hub" data-archive-phase={view.phase} data-archive-visible={view.visible}>
      {(["profile", "devstories"] as const).map(panel => {
        const active = view.visible === panel;
        const epoch = `${view.epoch}|${language}`;
        return <div key={panel} className="ark-hub__panel" style={active ? undefined : HIDDEN}
          inert={!active || view.phase === "exit"} aria-hidden={!active}>
          <AsciiContext.Provider value={{ phase: active ? view.phase : "hidden", epoch }}>
            {panel === "profile" ? <ProfileContent /> : <DevStoriesContent titleEpoch={active ? epoch : "hidden"} />}
          </AsciiContext.Provider>
        </div>;
      })}
    </div>
  </ScrollPageShell>;
}
