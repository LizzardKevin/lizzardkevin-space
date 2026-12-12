import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { canonicalWorkId, resolveAppRoute } from "../app/routeConfig";
import { profileEmailAddress } from "../content/profileContacts";
import { getScrollPagesCopy, type ScrollPageAccent } from "../content/scrollPagesCopy";
import type { SupportedLanguage } from "../i18n/resolveInitialLanguage";
import Magnet from "../components/react-bits/Magnet";
import { ScrollPageContext } from "./scrollPageContext";
import { useLenisScroll, prefersReducedMotion } from "./useLenisScroll";
import { usePageLanguage } from "./usePageLanguage";
import { useEscapeToSpace } from "./useEscapeToSpace";
import { useScrollTriggerRefresh } from "./useScrollTriggerRefresh";
import { DotGridAttractCanvas } from "./DotGridAttractCanvas";
import "../styles/work-edge-nav.css";
import { CursorDot } from "./CursorDot";
import { gsap } from "./scrollGsap";
import { useRouteScrollPosition } from "./useRouteScrollPosition";
import { useProfileWheelSnap } from '../pages/profile/useProfileWheelSnap';

export type ScrollPageAnchor = { id: string; label: string; title?: string };
export type SpaceReturnHandler = (options?: { fromEscape?: boolean }) => void;

export type ScrollPageSwitchTarget = {
  href: string;
  label: string;
  /** Profile points right to Dev Stories, which points back to the left. */
  side: "left" | "right";
};

/** 与 --ark-accent / 切换条 halo 同源的色值。 */
const PAGE_ACCENT_COLORS: Record<ScrollPageAccent, string> = {
  teal: "#67c2be",
  orange: "#ef8b61",
  yellow: "#e8d44d",
};


function writeStoredLanguage(language: SupportedLanguage) {
  try {
    localStorage.setItem("lang", language);
  } catch {
    // 语言持久化失败不应阻塞可见的语言切换。
  }
}

function LanguageSwitch() {
  const { i18n } = useTranslation();
  const language = usePageLanguage();
  const [pending, setPending] = useState(false);

  const switchTo = useCallback(
    async (next: SupportedLanguage) => {
      if (pending || next === language) return;
      setPending(true);
      try {
        await i18n.changeLanguage(next);
        writeStoredLanguage(next);
        document.documentElement.lang = next;
      } finally {
        setPending(false);
      }
    },
    [i18n, language, pending],
  );

  return (
    <div className="ark-top__lang" role="group" aria-label="Language">
      <button
        type="button"
        aria-pressed={language === "en"}
        disabled={pending}
        onClick={() => void switchTo("en")}
      >
        EN
      </button>
      <button
        type="button"
        aria-pressed={language === "zh"}
        disabled={pending}
        onClick={() => void switchTo("zh")}
      >
        中
      </button>
    </div>
  );
}

/**
 * 滚动流三页共享壳层：
 * 顶栏（标识 / 页码 / 章节锚点 / 语言 / 返回 SPACE）+ 独立滚动容器 + 底栏黑条。
 * 页面绝对定位覆盖在常驻但暂停渲染的 SpaceHost 之上。
 */
export function ScrollPageShell({
  accent,
  pageCode,
  anchors,
  footerMeta,
  switchTarget,
  miniTitle,
  miniTitleAfterId,
  blankDoubleClickToSpace = false,
  background = "dotgrid",
  scrollReady = true,
  rememberScroll = false,
  onNavigateToSpace,
  children,
}: {
  accent: ScrollPageAccent;
  pageCode: string;
  anchors: ScrollPageAnchor[];
  footerMeta?: string[];
  /** profile ↔ devstories 互切目标；不传则不渲染切换条 */
  switchTarget?: ScrollPageSwitchTarget;
  /** 滚过 miniTitleAfterId 后左上常驻的迷你标题（works 展品名） */
  miniTitle?: string;
  miniTitleAfterId?: string;
  /** 双击页面空白处返回 SPACE（works 详情页启用）；交互元素不触发 */
  blankDoubleClickToSpace?: boolean;
  /** 背景层：默认点阵；"none" 时不挂 DotGrid（works 详情页背景由全页粒子点云承担） */
  background?: "dotgrid" | "none";
  scrollReady?: boolean;
  rememberScroll?: boolean | "archive";
  onNavigateToSpace: SpaceReturnHandler;
  children: ReactNode;
}) {
  const language = usePageLanguage();
  const copy = useMemo(() => getScrollPagesCopy(language), [language]);
  const { hash, pathname } = useLocation();
  const route = resolveAppRoute(pathname);
  const navigation = useNavigationType();
  const navigate = useNavigate();
  const pageRef = useRef<HTMLDivElement | null>(null);
  const chapterIndexToggleRef = useRef<HTMLButtonElement | null>(null);
  const chapterIndexId = useId();
  const leavingRef = useRef(false);
  const magnetOff = prefersReducedMotion();

  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  const lenisRef = useLenisScroll(scroller, content);
  useProfileWheelSnap(scroller, lenisRef, !magnetOff && anchors.some(anchor => anchor.id === "profile-education"));
  useRouteScrollPosition(scroller, rememberScroll && scrollReady, rememberScroll === "archive");
  const [activeAnchor, setActiveAnchor] = useState<string | null>(null);
  const [miniTitleVisible, setMiniTitleVisible] = useState(false);
  const [chapterIndexOpen, setChapterIndexOpen] = useState(false);

  useScrollTriggerRefresh(scroller);

  const leaveToSpace = useCallback(
    (options?: { fromEscape?: boolean; immediate?: boolean }) => {
      if (leavingRef.current) return;
      leavingRef.current = true;
      const returnOptions = options?.fromEscape ? { fromEscape: true } : undefined;
      // ESC 与受信任的页面手势：立刻回 SPACE 并接管指针锁；延迟会丢失浏览器的用户激活。
      if (options?.fromEscape || options?.immediate || prefersReducedMotion() || switchTarget) {
        onNavigateToSpace(returnOptions);
        return;
      }
      const root = pageRef.current;
      if (!root) {
        onNavigateToSpace(returnOptions);
        return;
      }
      const chrome = root.querySelectorAll<HTMLElement>(".ark-top, .ark-footer");
      if (chrome.length === 0) {
        onNavigateToSpace(returnOptions);
        return;
      }
      gsap.to(chrome, {
        autoAlpha: 0,
        duration: 0.12,
        ease: "power1.out",
        onComplete: () => onNavigateToSpace(returnOptions),
      });
    },
    [onNavigateToSpace, switchTarget],
  );

  useEffect(() => {
    if (!chapterIndexOpen) return;
    const toggle = chapterIndexToggleRef.current;
    const container = toggle?.parentElement;
    if (!toggle || !container) return;

    const closeOutside = (event: Event) => {
      if (event.target instanceof Node && !container.contains(event.target)) setChapterIndexOpen(false);
    };
    const handleIndexKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key === "Escape") {
        event.preventDefault();
        setChapterIndexOpen(false);
        toggle.focus({ preventScroll: true });
        return;
      }
      if (!(event.target instanceof HTMLElement) || !container.contains(event.target)) return;
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      const items = Array.from(container.querySelectorAll<HTMLButtonElement>("nav button"));
      const current = items.findIndex(item => item === event.target);
      const last = items.length - 1;
      const next = event.key === "Home" ? 0 : event.key === "End" ? last
        : event.key === "ArrowDown" ? Math.min(last, current + 1) : current < 1 ? last : current - 1;
      event.preventDefault();
      items[next]?.focus();
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", handleIndexKey);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", handleIndexKey);
    };
  }, [chapterIndexOpen]);

  useEscapeToSpace(leaveToSpace);

  // 双击空白返回 SPACE:仅启用的页面(works 详情);链接/按钮/媒体/图片/顶底栏不算空白。
  // dblclick 自带用户激活；同步交给 DesktopApp，确保指针锁请求仍在同一手势内。
  useEffect(() => {
    if (!blankDoubleClickToSpace) return undefined;
    const root = pageRef.current;
    if (!root) return undefined;
    const onDoubleClick = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      if (document.querySelector("[data-ark-lightbox]")) return;
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(
          "a, button, input, select, textarea, video, canvas, img, [role='button'], .ark-top, .ark-footer",
        )
      ) {
        return;
      }
      event.preventDefault();
      leaveToSpace({ immediate: true });
    };
    root.addEventListener("dblclick", onDoubleClick);
    return () => root.removeEventListener("dblclick", onDoubleClick);
  }, [blankDoubleClickToSpace, leaveToSpace]);


  const scrollToTarget = useCallback(
    (target: string | HTMLElement) => {
      const el =
        typeof target === "string" ? document.getElementById(target) : target;
      if (!el) return;
      const lenis = lenisRef.current;
      if (target === "profile-hero") {
        if (lenis) lenis.scrollTo(0, { duration: 1 });
        else scroller?.scrollTo({top: 0, behavior: "instant"});
        return;
      }
      const profileStage = el.hasAttribute('data-profile-stage');
      if (lenis) {
        const offset = profileStage ? Math.max(0, (el.clientHeight - (scroller?.clientHeight ?? el.clientHeight)) / 2) : -72;
        lenis.scrollTo(el, { offset, duration: 1.2 });
      } else {
        el.scrollIntoView({ block: profileStage ? "center" : "start" });
      }
    },
    [lenisRef, scroller],
  );

  useEffect(() => {
    if (!scroller || !scrollReady) return;
    if (navigation === "POP" && scroller.scrollTop > 0) return;
    const anchorHash = hash === "#skills" ? "#profile-architecture" : hash;
    const section = anchors.find((anchor) => "#" + encodeURIComponent(anchor.id) === anchorHash);
    if (section) scrollToTarget(section.id);
  }, [anchors, hash, navigation, scroller, scrollReady, scrollToTarget]);

  function jumpToChapter(id: string) {
    const chapterHash = "#" + encodeURIComponent(id);
    if (chapterHash === hash) scrollToTarget(id);
    else void navigate({ hash: chapterHash }, { replace: true });
  }

  const activeSection = anchors.find((anchor) => anchor.id === activeAnchor);

  // Scrollspy：以滚动容器为 root 观察各锚点 section。
  useEffect(() => {
    if (!scroller || anchors.length === 0) return undefined;
    const sections = anchors
      .map((anchor) => document.getElementById(anchor.id))
      .filter((el): el is HTMLElement => el !== null);
    if (sections.length === 0) return undefined;

    const inReadingBand = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) inReadingBand.add(entry.target.id);
          else inReadingBand.delete(entry.target.id);
        }
        setActiveAnchor(inReadingBand.values().next().value ?? null);
      },
      { root: scroller, rootMargin: "-30% 0px -60% 0px", threshold: 0 },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [scroller, anchors]);

  const contextValue = useMemo(
    () => ({ scroller }),
    [scroller],
  );

  // 迷你标题：滚过指定 section 后左上常驻。
  useEffect(() => {
    if (!scroller || !miniTitleAfterId) return undefined;
    const anchorSection = document.getElementById(miniTitleAfterId);
    if (!anchorSection) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setMiniTitleVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0);
        }
      },
      { root: scroller, threshold: 0 },
    );
    observer.observe(anchorSection);
    return () => observer.disconnect();
  }, [scroller, miniTitleAfterId]);

  return (
    <ScrollPageContext.Provider value={contextValue}>
      <div className="ark-page" data-accent={accent} ref={pageRef}>
        {background === "dotgrid" ? (
          <DotGridAttractCanvas
            className="ark-dotgrid-canvas"
            accentColor={PAGE_ACCENT_COLORS[accent]}
          />
        ) : null}
        <CursorDot />
        <header className="ark-top">
          <Link to="/profile" className="ark-top__brand" aria-label={language === "zh" ? "LizzardKevin 个人档案" : "LizzardKevin profile"}
            onClick={event => {
              if (route.kind === "profile" && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                event.preventDefault();
                if (hash) void navigate({hash:""}, {replace:true});
                scrollToTarget("profile-hero");
              }
            }}>
            <span className="ark-top__brandMain">{copy.brandMain}</span>
            <span className="ark-top__brandSub">{copy.brandSub}</span>
          </Link>
          <span className="ark-top__pageCode">{pageCode}</span>
          {switchTarget ? (
            <div className="ark-chapter-index" data-expanded={chapterIndexOpen}>
              <button
                ref={chapterIndexToggleRef}
                type="button"
                className="ark-chapter-index__toggle"
                aria-expanded={chapterIndexOpen}
                aria-controls={chapterIndexId}
                onClick={() => setChapterIndexOpen(open => !open)}
              >
                {copy.indexLabel}<span className="ark-chapter-index__chevron" aria-hidden="true">⌄</span>
              </button>
              <nav id={chapterIndexId} aria-label={copy.indexLabel} aria-hidden={!chapterIndexOpen} inert={!chapterIndexOpen}>
                {anchors.map((anchor) => (
                  <button
                    key={anchor.id}
                    type="button"
                    aria-current={activeAnchor === anchor.id ? "location" : undefined}
                    onClick={() => {
                      setChapterIndexOpen(false);
                      chapterIndexToggleRef.current?.focus({ preventScroll: true });
                      jumpToChapter(anchor.id);
                    }}
                  >
                    {anchor.title === anchor.label
                      ? <span className="ark-chapter-index__label">{anchor.label}</span>
                      : <><span className="ark-chapter-index__number">{anchor.label}</span><span>{anchor.title}</span></>}
                  </button>
                ))}
              </nav>
            </div>
          ) : (
            <nav className="ark-top__anchors" aria-label={copy.indexLabel}>
              {anchors.map((anchor) => (
                <button
                  key={anchor.id}
                  type="button"
                  data-active={activeAnchor === anchor.id || undefined}
                  aria-current={activeAnchor === anchor.id ? "location" : undefined}
                  onClick={() => scrollToTarget(anchor.id)}
                >
                  {anchor.label}
                </button>
              ))}
            </nav>
          )}
          {activeSection?.title ? <span className="ark-top__currentSection">{activeSection.title}</span> : null}
          <div className="ark-top__right">
            {route.kind !== "works" && <Link to="/works" className="ark-top__index"
              state={route.kind === "work" ? { previewWork: canonicalWorkId(route.exhibitId) } : undefined}>
              {language === "zh" ? "全部作品" : "All works"}
            </Link>}
            <LanguageSwitch />
            <button
              type="button"
              className="ark-top__back"
              onClick={() => leaveToSpace()}
            >
              <span aria-hidden="true">←</span> {copy.backToSpace}
            </button>
          </div>
        </header>

        <main className="ark-scroll" ref={setScroller}>
          <div className="ark-scroll__content" ref={setContent}>
            {children}

            <footer className="ark-footer">
              <div className="ark-footer__row">
                <div className="ark-footer__meta">
                  <span>{copy.brandMain} {copy.brandSub}</span>
                  <a className="ark-footer__email" href={"mailto:" + profileEmailAddress(language)}>
                    {profileEmailAddress(language)} <span aria-hidden="true">↗</span>
                  </a>
                  {(footerMeta ?? []).map((line) => (
                    <span key={line}>{line}</span>
                  ))}
                </div>
                {switchTarget ? (
                  <div className="ark-footer__actions">
                    <Link to={switchTarget.href}>{switchTarget.label} <span aria-hidden="true">↗</span></Link>
                  </div>
                ) : null}
                <Magnet disabled={magnetOff} wrapperClassName="ark-magnet">
                  <button
                    type="button"
                    className="ark-footer__cta"
                    onClick={() => leaveToSpace()}
                  >
                    {copy.backToSpace} <span aria-hidden="true">→</span>
                  </button>
                </Magnet>
              </div>
            </footer>
          </div>
        </main>

        {switchTarget ? (
          <nav className="work-navigation work-navigation--edge" aria-label={copy.switchAriaPrefix}>
            <Link to={switchTarget.href} className={"work-navigation-link work-navigation-link--" + switchTarget.side}>
              <span className="work-navigation-link__direction" aria-hidden="true">{switchTarget.side === "left" ? "←" : "→"}</span>
              <span className="work-navigation-link__name">{switchTarget.label}</span>
            </Link>
          </nav>
        ) : null}

        {miniTitle ? (
          <div className="ark-minititle" data-visible={miniTitleVisible || undefined}>
            <span className="ark-minititle__name">{miniTitle}</span>
          </div>
        ) : null}
      </div>
    </ScrollPageContext.Provider>
  );
}
