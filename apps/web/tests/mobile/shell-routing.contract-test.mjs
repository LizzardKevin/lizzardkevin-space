import assert from "node:assert/strict";
import { files, mobileData } from "../helpers/mobileContractFixture.mjs";

assert(
  files.app.includes('lazy(() => import("./app/DesktopApp"))'),
  "App must lazy-load the desktop shell",
);
assert(
  files.app.includes('lazy(() => import("./app/MobileApp"))'),
  "App must lazy-load the mobile shell",
);
assert(
  files.mobileApp.includes('from "../pages/MobileExperience"'),
  "MobileApp must statically own the mobile experience",
);
assert(
  files.mobileApp.includes('from "../mobile/MobileStartMenu"'),
  "MobileApp must statically own the DOM-only mobile start menu",
);
assert(files.mobileApp.includes("useState(false)"), "MobileApp must own the document-lifetime mobile start latch");
assert(files.mobileApp.includes("setMobileStarted(true)"), "MobileApp Enter must irreversibly start the terminal experience");
assert(!files.mobileApp.includes("EntrySplash"), "MobileApp must not reuse the desktop entry splash");
assert(!files.mobileApp.includes("useEntryTransition"), "MobileApp must not reuse the desktop entry transition state");
assert(!files.mobileApp.includes("useAudioDirector"), "MobileApp must not initialize desktop audio from its start menu");
assert(!files.mobileExperience.includes("EntryTransition"), "MobileExperience must begin booting on first mount after Enter");

assert(
  files.desktopApp.includes('lazy(() => import("../pages/SpacePage"))'),
  "DesktopApp must lazy-load the entry-only SpacePage",
);
assert(
  files.desktopApp.includes('const loadSpaceHost = () => import("../space/SpaceHost")') &&
  files.desktopApp.includes('const SpaceHost = lazy(loadSpaceHost)') &&
    !files.spacePage.includes("SpaceDesktopExperience"),
  "DesktopApp must lazy-load the 3D host only after trusted entry",
);

assert(!files.mobileExperience.includes("content/devStories"), "the journal must not load on ordinary terminal visits");
assert(files.mobileExperience.includes('lazy(() => import("../mobile/BuildJournal"))'), "shared journal links load their own phone view");
assert(!mobileData.includes("DevStories"), "mobile archive data must not reference DevStories");
assert(files.mobileExperience.includes("mobileTabs"), "mobile experience must use the four mobile tab data");
assert(files.mobileExperience.includes("open={onNavigateToProject}"), "mobile experience must render project data");
assert(files.mobileExperience.includes("mobileSkillEntries"), "mobile experience must render skill data");
assert(!files.mobileExperience.includes("lizzardKevinSections"), "mobile Soul.md view must use mobile-localized copy");
assert(files.mobileExperience.includes("LizzardKevin's"), "mobile header must include LizzardKevin's");
assert(files.mobileExperience.includes("Space"), "mobile header must include the Space title");
assert(files.mobileExperience.includes("$ space-cli boot --mode mobile"), "mobile boot view must include the space-cli boot command");
assert(files.mobileExperience.includes("loading terminal session..."), "mobile boot view must include terminal loading copy");
assert(files.mobileExperience.includes("BOOT_MIN_DURATION_MS = 0"), "mobile boot must not add an artificial minimum delay");
assert(files.mobileExperience.includes("BOOT_MAX_DURATION_MS = 10000"), "mobile boot maximum duration must be 10000ms");
assert(files.mobileExperience.includes("FONT_LOAD_MAX_RETRIES = 3"), "mobile font loading must retry at most three times");
assert(files.mobileExperience.includes("fontStatus"), "mobile boot must track font loading status");
assert(files.mobileExperience.includes("loadTerminalFonts"), "mobile boot must wait for configured web fonts");
assert(files.mobileExperience.includes("document.fonts.load"), "mobile boot must use the browser font loading API");
assert(files.mobileExperience.includes("mobile-terminal-bootDots"), "mobile boot must split the trailing loading dots into an animated span");
assert(files.mobileExperience.includes('zh: []'), "Chinese mode must not configure a downloaded web font");
assert(!files.mobileExperience.includes("BOOT_DURATION_MS"), "mobile boot must not use a fixed 3000ms timeout");
assert(files.mobileExperience.includes("mobileTerminalLanguage"), "mobile language preference must use localStorage");
assert(files.mobileExperience.includes("mobileTerminalTheme"), "mobile theme preference must use localStorage");
assert(files.mobileExperience.includes("safeReadStorageItem"), "mobile terminal storage reads must be guarded");
assert(files.mobileExperience.includes("safeWriteStorageItem"), "mobile terminal storage writes must be guarded");
assert(files.mobileExperience.includes('const THEME_STORAGE_KEY = "mobileTerminalThemeV2"'), "mobile theme preference must ignore the legacy dark-mode storage key");
assert(!files.mobileExperience.includes('const THEME_STORAGE_KEY = "mobileTerminalTheme";'), "mobile theme preference must not keep reading the legacy theme key");
assert(files.mobileExperience.includes("aria-label={copy.aria.settings}"), "mobile settings button must expose a localized accessible label");
assert(files.mobileExperience.includes('aria-pressed={theme === "light"}'), "settings panel must expose a Light theme toggle");
assert(files.mobileExperience.includes('aria-pressed={theme === "dark"}'), "settings panel must expose a Dark theme toggle");
assert(
  !files.mobileExperience.includes(`            {settingsOpen ? (
              <TerminalSettings`),
  "settings panel must not render inside the animated header because header clip-path clips the theme row",
);
assert(
  /<header[\s\S]*<\/header>\s*\{\s*settingsOpen\s*\?\s*\(\s*<TerminalSettings/.test(files.mobileExperience),
  "settings panel must render as an overlay sibling outside the animated header",
);
assert(files.mobileExperience.includes("mobileTerminalCopy"), "mobile experience must use localized terminal copy");
assert(
  /import\s*\{[^}]*readInitialLanguage[^}]*\}\s*from "\.\.\/i18n\/resolveInitialLanguage"/.test(files.mobileExperience) &&
    files.mobileExperience.indexOf('safeReadStorageItem("lang")') <
      files.mobileExperience.indexOf("safeReadStorageItem(LANGUAGE_STORAGE_KEY)") &&
    files.mobileExperience.includes("readInitialLanguage()"),
  "mobile terminal language must follow the shared initial language fallback",
);
assert(files.mobileExperience.includes('DEFAULT_TERMINAL_THEME: MobileTerminalTheme = "light"'), "mobile terminal theme must default to light mode");
assert(files.mobileExperience.includes("terminalRootRef"), "mobile experience must keep a root ref for scroll-driven CSS variables");
assert(files.mobileExperience.includes("--terminal-collapse"), "mobile scroll must write the terminal collapse CSS variable");
assert(files.mobileExperience.includes("applyTerminalScrollState"), "mobile scroll must share the measured chrome layout helper");
assert(files.mobileExperience.includes("--terminal-content-scroll-y"), "mobile scroll must let document content move one-to-one while the header collapses");
assert(files.mobileExperience.includes("--terminal-nav-scroll-y"), "mobile scroll must keep navigation transform ownership explicit during collapse");
assert(files.mobileExperience.includes("HEADER_COLLAPSE_DISTANCE_PX = 36"), "mobile Space title must collapse over a shorter 36px scroll distance");
assert(files.mobileExperience.includes("header.getBoundingClientRect().height"), "terminal layout must measure the actual header including safe-area padding");
assert(/nav\??\.getBoundingClientRect\(\)\.height/.test(files.mobileExperience), "terminal layout must measure navigation after font and row reflow");
assert(files.mobileExperience.includes('"--terminal-shell-top", `${headerHeight + navHeight}px`'), "the sole scroll shell must start below both measured chrome sections");
assert(files.mobileExperience.includes("const contentScrollY = Math.max(0, expandedHeaderHeight - headerHeight)"), "document movement must compensate actual header shrink without a fixed shell offset");
assert(files.mobileExperience.includes("useLayoutEffect"), "terminal chrome geometry must be initialized before paint");
assert(files.mobileExperience.includes("new ResizeObserver(updateLayout)"), "terminal layout must react to chrome size changes");
for (const element of ["header", "nav"]) {
  assert(files.mobileExperience.includes(`observer.observe(${element}, { box: "border-box" })`),
    "measure the full header and tab bar including their safe-area padding on route changes");
}
assert(files.mobileExperience.includes("observer.disconnect()"), "terminal layout must release its size observer on cleanup");
assert(files.mobileExperience.includes("className=\"mobile-terminal-loadLayer mobile-terminal-document--loading\""), "terminal text-load animation must run on an inner load layer");
assert(files.mobileExperience.includes("className=\"mobile-terminal-loadLayer mobile-terminal-document--loading mobile-project-detail__loadLayer\""), "project detail text-load animation must run on an inner load layer");
assert(!files.mobileExperience.includes("className={`mobile-terminal-document mobile-terminal-document--loading"), "terminal document scroll compensation element must not carry the text-load animation class");
assert(!files.mobileExperience.includes("className=\"mobile-project-detail mobile-terminal-document--loading\""), "project detail scroll compensation element must not carry the text-load animation class");
assert(!files.mobileExperience.includes("pinnedScroll"), "mobile scroll must not keep the document visually pinned during header collapse");
assert(files.mobileExperience.includes("SPACE_INLINE_OFFSET_X_PX = 90"), "collapsed Space x-offset must sit closer to the small brand label");
assert(files.mobileExperience.includes("SPACE_INLINE_OFFSET_Y_PX = -16"), "collapsed Space y-offset must align with the small brand label");
assert(!files.mobileExperience.includes("Preparing mobile SPACE"), "mobile entry must skip the preparing placeholder and show the terminal boot view instead");
assert(!files.mobileExperience.includes("<i aria-hidden=\"true\" />"), "mobile terminal boot view must not render the vertical cursor");
assert(files.mobileExperience.includes("animateTerminalCollapseTo"), "project navigation must animate to the nearest header collapse state");
assert(files.mobileExperience.includes("snapTerminalCollapseToNearest"), "all mobile view switches must share the nearest collapse snap helper");
assert(files.mobileExperience.includes("terminalCollapseRef"), "project navigation must remember the current header collapse progress");
assert(files.mobileExperience.includes("targetProgress = terminalCollapseRef.current >= 0.5 ? 1 : 0"), "project navigation must snap midway progress to the nearest state");
assert(!files.mobileExperience.includes("terminalCollapseRef.current = 0;\n    terminalShellRef.current?.scrollTo({ top: 0 });\n    applyTerminalCollapse"), "tab switching must not force the header open");
assert(!files.mobileExperience.includes("headerCompact"), "mobile header collapse must not be a boolean threshold state");
assert(!files.mobileExperience.includes("mobile-terminal-header--compact"), "mobile header collapse must not use the old compact class");
assert(files.mobileExperience.includes("SKILL_CATEGORY_META"), "Skills.md must wrap categories with terminal-style metadata");
assert(files.mobileExperience.includes("skills/ai-workflows.md"), "AI skills must be named as a readable terminal document");
assert(files.mobileExperience.includes("mobile-skill-module__prompt"), "Skills.md must render a terminal prompt for each category");
assert(files.mobileExperience.includes("themeReveal"), "theme switching must create a reveal state");
assert(files.mobileExperience.includes("--terminal-reveal-x"), "theme reveal must originate from the clicked control x coordinate");
assert(files.mobileExperience.includes("--terminal-reveal-y"), "theme reveal must originate from the clicked control y coordinate");
assert(files.mobileExperience.includes("nextTheme: next"), "theme reveal must store the next theme while the circular reveal runs");
assert(files.mobileExperience.includes("themeRevealTimeoutRef.current = window.setTimeout"), "theme switching must delay the real theme swap until the circular reveal starts");
assert(files.mobileExperience.includes("setThemeState(next);"), "theme switching must apply the requested theme after the reveal animation");
assert(
  files.mobileExperience.includes('routeView.kind === "work"') &&
    files.mobileExperience.includes('routeView.kind === "profile"'),
  "mobile terminal must derive its active view from canonical route props without remounting",
);
assert(files.mobileExperience.includes('data-active-tab={activeTab ?? "idle"}'), "mobile terminal must expose an idle state before a tab is opened");
assert(files.mobileExperience.includes("viewLoadKey"), "mobile terminal must key changed document text for reload animation");
assert(files.mobileExperience.includes("setViewLoadKey((key) => key + 1)"), "tab switches must trigger the document text load animation");
assert(files.mobileExperience.includes("if (activeTab === tabId && selectedProjectId === null)"), "same-tab clicks must not reload unchanged document text");
assert(files.mobileExperience.includes("MobileTerminalIdle"), "mobile terminal must render a blank idle document area before the first tab");
assert(files.mobileExperience.includes("mobile-terminal-chromeLoad"), "mobile terminal chrome must animate into the console after boot");
assert(files.mobileExperience.includes("mobile-terminal-document--loading"), "changed document text must use the terminal load animation class");


console.log("mobile shell routing contract tests passed");
