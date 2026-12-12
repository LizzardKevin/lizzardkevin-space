import { useMemo } from "react";
import { JournalFrame, JournalPlate } from "../../components/JournalPlate";
import { ArkGlassTile } from "../../components/ArkGlassTile";
import { getDevStories } from "../../content/devStories";
import { getScrollPagesCopy } from "../../content/scrollPagesCopy";
import { usePageLanguage } from "../../scroll/usePageLanguage";
import { useSectionReadProgress } from "../../scroll/useSectionReadProgress";
import { AsciiText } from "../../scroll/AsciiText";
import { MosaicTitle } from "../../scroll/MosaicTitle";
import { DataStrip, TagRow } from "../../scroll/primitives";

/**
 * 开发日志内容（ArchiveHub 的 devstories 面板）。
 * 数据全部来自 generatedDevStoriesByLanguage（xlsx 内容管线生成）。
 */
export function DevStoriesContent({ titleEpoch = "initial" }: { titleEpoch?: string }) {
  const language = usePageLanguage();
  const copy = getScrollPagesCopy(language);
  const stories = useMemo(() => getDevStories(language), [language]);

  const firstPeriod = stories.at(-1)?.period ?? "";
  const lastPeriod = stories[0]?.period ?? "";

  useSectionReadProgress(".ark-dentry", ".ark-dentry__railBar", [stories]);

  return (
    <>
      <section className="ark-hero" id="devstories-hero">
        <div className="ark-journal-intro">
          <p className="ark-hero__eyebrow"><AsciiText text={copy.devStories.eyebrow} /></p>
          <MosaicTitle key={titleEpoch} accent="#e8d44d" text="Dev Stories" className="ark-hero__title" as="h1" />
          <p className="ark-hero__subtitle">
            <AsciiText text={language === "zh"
              ? "我在浏览器里建了一座展厅。这些手记从第一面墙写到天窗下的光。"
              : "Building a gallery in the browser, from the first wall to the light under the skylight."} />
          </p>
          <DataStrip
            className="ark-hero__meta"
            items={[
              { label: copy.devStories.entriesLabel, value: String(stories.length) },
              { label: copy.devStories.spanLabel, value: `${firstPeriod} — ${lastPeriod}` },
            ]}
          />
        </div>
        <JournalPlate language={language} />
      </section>

      {stories.map((story) => (
        <section className="ark-dentry" id={story.id} key={story.id}>
          <div className="ark-dentry__index">
            <div className="ark-dentry__indexInner">
              <span className="ark-dentry__number"><AsciiText text={story.number} /></span>
              <span className="ark-dentry__period"><AsciiText text={story.period} /></span>
              <span className="ark-dentry__railBar" aria-hidden="true" />
            </div>
          </div>

          <div className="ark-dentry__body">
            <div className="ark-dentry__main">
              <h2 className="ark-dentry__title"><AsciiText text={story.title} /></h2>
              <p className="ark-dentry__summary">{story.summary}</p>
              <div className="ark-dentry__tags">
                <TagRow tags={story.tags} />
              </div>
            </div>

            <div className="ark-dentry__grid">
              <JournalFrame id={story.id} />
              <ArkGlassTile className="ark-dentry__panel" variant="panel">
                {[...story.built, ...story.trouble, story.next].map(line => <p key={line}>{line}</p>)}
              </ArkGlassTile>
            </div>
          </div>
        </section>
      ))}
    </>
  );
}
