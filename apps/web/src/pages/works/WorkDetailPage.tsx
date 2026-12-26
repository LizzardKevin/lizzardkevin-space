import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { generatedExhibitLabels } from "../../generated/exhibitLabels.generated";
import { formatExhibitIdFallback, type ExhibitContent } from "../../exhibits/exhibitContent";
import { leadingDrawing, workCover } from "../../content/workCover";
import { getScrollPagesCopy } from "../../content/scrollPagesCopy";
import { NotFound } from "../../app/appRoutes";
import { workVideoPoster } from "./workVideoPoster";
import {
  ScrollPageShell,
  type ScrollPageAnchor,
  type SpaceReturnHandler,
} from "../../scroll/ScrollPageShell";
import { usePageLanguage } from "../../scroll/usePageLanguage";
import { useScrubSections } from "../../scroll/useScrubSections";
import { Reveal } from "../../scroll/Reveal";
import { ImageLightbox } from "../../scroll/ImageLightbox";
import { useGallerySelection } from "../../scroll/useGallerySelection";
import { DataStrip, SectionHeader } from "../../scroll/primitives";
import { gsap } from "../../scroll/scrollGsap";
import { useFilmSound } from "./useFilmSound";
import { ConcertPlayer } from "./ConcertPlayer";
import { WorkTitleText } from "./WorkTitleText";
import { WorkReel } from "./WorkReel";
import { VoXnipDemo, VoXnipLinks, VoXnipTitle } from "./VoXnip";
import { RecordingLink } from "./RecordingLink";
import { usePageTitle } from "../../app/usePageTitle";
import { useWorkDetail } from "./useWorkDetail";
import { useGalleryAutoFlow } from "./useGalleryAutoFlow";
import { WorkParticleHost } from "./WorkParticleHost";
import { WorkEdgeNav } from "./WorkEdgeNav";
import { LunarStationStory } from "./LunarStationStory";
import { StorybookCoverDots } from "./StorybookCoverDots";
import { STORYBOOK_EXHIBIT_ID, storybookIsCover } from "../../storybook/storybookAssets";
import "../../styles/storybook.css";

/**
 * /works/:exhibitId 作品详情页:两段式结构——
 * a 段 hero(标题/简介/粒子模型展台),b 段 #work-media(视频 + 图集等多媒体材料)。
 * 无多媒体数据时 b 段隐藏,解构 morph 锚点在宿主内退化为页尾。
 * 项目简介与年份/角色来自 content.json；媒体保留独立阅读段。
 */

/** hero 标题下滚时缩小淡出（与壳层 mini-title 接力吸附左上）。 */
function useHeroTitleShrink(
  titleRef: React.RefObject<HTMLDivElement | null>,
  heroId: string,
  deps: readonly unknown[],
) {
  useLayoutEffect(() => {
    const el = titleRef.current;
    const scroller = document.querySelector<HTMLElement>(".ark-scroll");
    if (!scroller || !el) return undefined;
    const ctx = gsap.context(() => {
      gsap.to(el, {
        scale: 0.32,
        autoAlpha: 0,
        transformOrigin: "left bottom",
        ease: "none",
        scrollTrigger: {
          trigger: `#${heroId}`,
          scroller,
          start: "bottom 82%",
          end: "bottom 18%",
          scrub: true,
        },
      });
    }, scroller);
    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps 由调用方声明
  }, [heroId, ...deps]);
}

function resolveWorkTitle(
  exhibitId: string,
  content: Partial<ExhibitContent> | null,
  language: "zh" | "en",
) {
  if (content?.title) return content.title;
  const label = generatedExhibitLabels[exhibitId as keyof typeof generatedExhibitLabels];
  return label?.[language] ?? label?.en ?? formatExhibitIdFallback(exhibitId);
}

/** 媒体段内编号:有视频时图集后移一位(01 video → 02 gallery,无视频时图集 01)。 */
function sectionNo(hasVideo: boolean, base: number): string {
  return String(hasVideo ? base + 1 : base).padStart(2, "0");
}

export default function WorkDetailPage({
  onNavigateToSpace,
}: {
  onNavigateToSpace: SpaceReturnHandler;
}) {
  const { exhibitId: requestedId } = useParams<{ exhibitId: string }>();
  const language = usePageLanguage();
  const copy = getScrollPagesCopy(language);
  const state = useWorkDetail(requestedId, language);
  const exhibitId = state.status === "ready" ? state.exhibit.exhibitId : requestedId;
  usePageTitle(language, state.status === "ready" ? resolveWorkTitle(state.exhibit.exhibitId, state.content, language)
    : state.status === "not-found" ? (language === "zh" ? "找不到作品" : "Work not found") : undefined,
    state.status === "ready"
      ? { id: state.exhibit.exhibitId, description: state.content?.overview ?? state.content?.subtitle }
      : undefined);
  const inlineFilm = useFilmSound(
    state.status === "ready" && state.exhibit.type !== "video"
      ? state.exhibit.media?.videoUrl : undefined,
  );
  const heroTitleRef = useRef<HTMLDivElement | null>(null);
  const { selection: selectedImage, openImage, closeImage } = useGallerySelection(exhibitId);
  // 粒子宿主失败按展品 id 记录：切到下一个展品（同路由换参数）时自动重置重试。
  const [particleFailedId, setParticleFailedId] = useState<string | null>(null);
  const handleParticleReady = useCallback(() => setParticleFailedId(null), []);
  const handleParticleError = useCallback(
    (message: string) => {
      if (import.meta.env.DEV) console.warn("[WorkDetailPage] particle host failed:", message);
      setParticleFailedId(exhibitId ?? null);
    },
    [exhibitId],
  );

  const renderings = exhibitId === "arch_mongolia_new_city" || exhibitId === "arch_waterfront_complex";
  const anchors: ScrollPageAnchor[] = useMemo(() => {
    if (state.status !== "ready") return [];
    const label = renderings
      ? (language === "zh" ? "效果图" : "Renderings")
      : state.exhibit.exhibitId === STORYBOOK_EXHIBIT_ID
      ? (language === "zh" ? "故事书" : "Storybook")
      : state.exhibit.type === "video"
      ? (language === "zh" ? "剧照" : "Stills")
      : state.exhibit.media?.videoUrl
      ? (language === "zh" ? "视频" : "Video")
      : (language === "zh" ? "图纸" : "Drawings");
    return (state.exhibit.type !== "video" && state.exhibit.media?.videoUrl) || state.exhibit.media?.imageUrls?.length
      ? [{ id: "work-media", label }]
      : [];
  }, [language, renderings, state]);

  const ready = state.status === "ready" && !state.pending;
  const galleryImageCount =
    state.status === "ready" ? (state.exhibit.media?.imageUrls ?? []).length : 0;
  const { galleryRef, galleryCopies, edges } = useGalleryAutoFlow({
    itemCount: galleryImageCount,
    identity: state.status === "ready" ? state.exhibit.exhibitId : undefined,
    paused: Boolean(selectedImage),
  });
  useScrubSections(
    [
      { selector: ".ark-wgallery", drift: 48, minHeightRatio: 0.4 },
      { selector: ".ark-section", drift: 40, minHeightRatio: 0.3 },
    ],
    [ready, exhibitId],
  );
  useHeroTitleShrink(heroTitleRef, "work-hero", [ready, exhibitId]);

  // dev-only 测试钩子:?wpGoto=<sectionId> 直接跳到目标分节(无头截图/调试用)。
  useEffect(() => {
    if (!import.meta.env.DEV || !ready) return;
    const target = new URLSearchParams(window.location.search).get("wpGoto");
    if (!target) return;
    const timer = window.setTimeout(() => {
      document.getElementById(target)?.scrollIntoView({ behavior: "instant", block: "start" });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [ready, exhibitId]);

  if (!exhibitId || state.status === "not-found") return <NotFound />;

  if (state.status === "loading") {
    return (
      <ScrollPageShell
        accent="yellow"
        pageCode={copy.work.pageCode}
        anchors={[]}
        scrollReady={false}
        rememberScroll
        background="none"
        blankDoubleClickToSpace
        onNavigateToSpace={onNavigateToSpace}
      >
        <section className="ark-hero">
          <p className="ark-hero__eyebrow">{copy.work.eyebrow}</p>
          <h1 className="ark-hero__title">
            <WorkTitleText title={resolveWorkTitle(exhibitId, null, language)} />
          </h1>
        </section>
      </ScrollPageShell>
    );
  }

  const { exhibit, content, works, index } = state;
  const images = exhibit.media?.imageUrls ?? [];
  const drawing = leadingDrawing(exhibit.exhibitId, images);
  const reel = exhibit.type === "video" ? exhibit.media?.videoUrl : undefined;
  const videoUrl = reel ? undefined : exhibit.media?.videoUrl;
  const videoPoster = workVideoPoster(exhibitId);
  const hasMedia = Boolean(videoUrl) || images.length > 0;
  // model3d 展品由全页粒子点云承担；失败时保留媒体区与无视频作品的静态图。
  const particleFailed = particleFailedId === exhibitId;
  const showParticles = exhibit.type === "model3d";
  const isStorybook = exhibitId === STORYBOOK_EXHIBIT_ID;
  const isVoXnip = exhibitId === "tool_voxnip";

  const title = resolveWorkTitle(exhibitId, content, language);
  const galleryAlt = (index: number) => content?.imageCaptions?.[index] ?? `${title} — ${index + 1}`;
  const subtitle = content?.subtitle;
  const metadata = content?.metadata ?? [];
  const credits = metadata.filter(item => ["Year", "Role", "年份", "角色"].includes(item.label));
  const heroMetadata = credits.length && !isVoXnip ? credits : metadata.slice(0, 2);

  const prevWork = works.length > 1 ? works[(index - 1 + works.length) % works.length] : null;
  const nextWork = works.length > 1 ? works[(index + 1) % works.length] : null;
  const prevTarget = prevWork ? { id: prevWork.exhibitId, title: resolveWorkTitle(prevWork.exhibitId, null, language), hint: copy.work.prevWork } : null;
  const nextTarget = nextWork ? { id: nextWork.exhibitId, title: resolveWorkTitle(nextWork.exhibitId, null, language), hint: copy.work.nextWork } : null;

  return (
    <ScrollPageShell
      accent="yellow"
      pageCode={`${copy.work.pageCode} / ${String(index + 1).padStart(2, "0")}`}
      anchors={anchors}
      rememberScroll
      scrollReady={ready}
      background="none"
      footerMeta={[title, `${index + 1} / ${works.length}`]}
      miniTitle={exhibitId === "arch_lunar_station" ? undefined : title}
      miniTitleAfterId={exhibitId === "arch_lunar_station" ? undefined : "work-hero"}
      blankDoubleClickToSpace
      onNavigateToSpace={onNavigateToSpace}
    >
      <WorkParticleHost exhibitId={showParticles ? exhibitId : undefined}
        nextId={nextWork?.type === "model3d" ? nextWork.exhibitId : undefined}
        prevId={prevWork?.type === "model3d" ? prevWork.exhibitId : undefined}
        onReady={handleParticleReady} onError={handleParticleError} />
      {exhibitId !== "arch_lunar_station" ? <WorkEdgeNav prev={prevTarget} next={nextTarget} /> : null}
      {/* 粒子背景下的去框体样式作用域(display:contents 不改变布局) */}

      <div
        className="ark-work-page"
        style={{ display: "contents" }}
      >
      <section className="ark-hero" id="work-hero" data-work-id={exhibitId} lang={language}>

        {isStorybook ? <StorybookCoverDots /> : null}
        {particleFailed && (
          <div className="work-drawing" data-work-particle-state="failed" role="status">
            <img src={workCover(exhibitId)} alt={copy.work.modelFailed} />
          </div>
        )}
        {drawing && (
          <button className="work-drawing" type="button" onClick={event => openImage(event.currentTarget)}
            aria-label={`${language === "zh" ? "放大" : "Enlarge"} ${galleryAlt(drawing.index)}`}>
            <img src={drawing.url} alt={galleryAlt(drawing.index)} draggable={false} />
          </button>
        )}
        {reel && (exhibitId === "music_peekaboo_live" ?
          <ConcertPlayer key={exhibitId} source={reel} poster={videoPoster} title={title} language={language} /> :
          <div className="work-reel">
            {isVoXnip ? <VoXnipDemo source={reel} language={language} /> :
              <WorkReel key={exhibitId} source={reel} poster={videoPoster} title={title} />}
          </div>)}
        <div className="ark-work-reading">
          <p className="ark-hero__eyebrow">
            {copy.work.eyebrow}
          </p>
          <div ref={heroTitleRef}>
            <h1 key={exhibitId} className="ark-hero__title">
              {isVoXnip ? <VoXnipTitle title={title} /> : <WorkTitleText title={title} />}
            </h1>
          </div>
          {subtitle ? <p className="ark-hero__subtitle">{subtitle}</p> : null}
          {heroMetadata.length || content?.overview ? (
            <div className="ark-reading-zone ark-work-details">
              <DataStrip className="ark-hero__meta" items={heroMetadata} />
              {content?.overview ? <p className="ark-work-summary">{content.overview}</p> : null}
              {isVoXnip && <p className="ark-work-summary">{content?.storyHtml}</p>}
            </div>
          ) : null}
          {isVoXnip && <VoXnipLinks language={language} />}
        </div>
        <span className="ark-hero__scrollHint">{copy.scrollHint}</span>

      </section>

      {/* b 段:项目多媒体材料(视频 + 图集合并为一个 #work-media 分节);
          无多媒体数据的作品隐藏该段,粒子宿主的解构 morph 锚点退化为页尾。 */}
      {hasMedia && exhibitId === "arch_lunar_station" ? (
        <LunarStationStory
          images={images}
          captions={content?.imageCaptions}
          language={language}
          galleryRef={galleryRef}
          galleryCopies={galleryCopies}
          edges={edges}
          onOpenImage={openImage}
        />
      ) : hasMedia ? (
        <section className="ark-wmedia" id="work-media">
          {videoUrl ? (
            <section className="ark-section" id="work-video">
              <Reveal>
                <SectionHeader number="01" title={isStorybook ? (language === "zh" ? "翻页 · 装帧模型" : "Turning the pages") : copy.work.videoLabel} />
              </Reveal>
              <Reveal>
                <div className="ark-wvideo" style={{ marginTop: "3vh" }}>
                  <video
                    ref={inlineFilm}
                    className="ark-wvideo__player"
                    key={videoUrl}
                    aria-label={title}
                    src={videoUrl}
                    poster={videoPoster}
                    controls
                    playsInline
                    preload="metadata"
                  />
                  {exhibitId === "game_detective_study" ? <RecordingLink language={language} /> : null}
                  {exhibitId === "arch_3d_printing_architecture" ? (
                    <p className="ark-work-media-note">
                      {language === "zh" ? "每一层升起，打印头和吊车的声音跟着模型的位置移动。" : "The sound follows the print head and the crane as the house rises."}
                    </p>
                  ) : null}
                </div>
              </Reveal>
            </section>
          ) : null}

          {images.length >= 2 ? (
            <div className="ark-wgallery-zone">
              <section className="ark-wgallery" id="work-gallery">
                <div className="ark-wgallery__head">
                  <SectionHeader number={sectionNo(Boolean(videoUrl), 1)} title={reel || exhibitId === "game_shenzhen_waters" ? (language === "zh" ? "剧照" : "Stills") : exhibitId === "game_detective_study" ? (language === "zh" ? "书房 · 重新布光" : "Study · Relit in Blender") : isStorybook ? (language === "zh" ? "故事书" : "Storybook") : renderings ? (language === "zh" ? "效果图" : "Renderings") : copy.work.galleryLabel} />
                  <div className="ark-wgallery__tools">
                    <span className="ark-wgallery__hint">
                      {images.length} {isStorybook ? (language === "zh" ? "幅 · 拖动浏览 / 点击放大" : "plates · Drag / Select to enlarge") : (language === "zh" ? "张 · 拖动浏览 / 点击放大" : "images · Drag to explore / Select to enlarge")}
                    </span>
                  </div>
                </div>
                <div className="ark-wgallery__track" ref={galleryRef} data-gallery-edges data-fade-left={edges.left} data-fade-right={edges.right}>
                  {/* 自动流:内容按份复制实现无缝循环,复制份仅视觉用(aria-hidden) */}
                  {Array.from({ length: galleryCopies }, (_, copyIndex) =>
                    images.map((url, i) => (
                      <figure
                        className={`ark-wgallery__item${isStorybook ? " storybook-gallery__item" : ""}`}
                        data-book-cover={isStorybook && storybookIsCover(i) || undefined}
                        key={`${copyIndex}:${url}`}
                        aria-hidden={copyIndex > 0 || undefined}
                      >
                        <button
                          type="button"
                          className="ark-wgallery__zoom"
                          aria-label={`${language === "zh" ? "放大" : "Enlarge"} ${galleryAlt(i)}`}
                          tabIndex={copyIndex > 0 ? -1 : 0}
                          onClick={event => openImage(event.currentTarget)}
                        >
                        <img
                          src={url}
                          alt={galleryAlt(i)}
                          loading="lazy"
                          draggable={false}
                          style={{ cursor: "zoom-in" }}
                        />
                        </button>
                      </figure>
                    )),
                  )}
                </div>
              </section>
            </div>
          ) : images.length === 1 ? (
            <section className="ark-wgallery" id="work-gallery">
              <div className="ark-wgallery__single">
                <button
                  type="button"
                  className="ark-wgallery__zoom"
                  aria-label={`${language === "zh" ? "放大" : "Enlarge"} ${title}`}
                  onClick={event => openImage(event.currentTarget)}
                >
                <img
                  src={images[0]}
                  alt={content?.imageCaptions?.[0] ?? title}
                  loading="lazy"
                  draggable={false}
                  style={{ cursor: "zoom-in" }}
                />
                </button>
              </div>
            </section>
          ) : null}
        </section>
      ) : null}

      {selectedImage ? (
        <ImageLightbox
          {...selectedImage}
          language={language}
          showOriginal={Boolean(content?.imageCaptions?.length)}
          onClose={closeImage}
        />
      ) : null}
      </div>

      <WorkEdgeNav prev={prevTarget} next={nextTarget} placement="end" />
    </ScrollPageShell>
  );
}
