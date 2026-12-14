import { useEffect, useRef, useState } from "react";
import { canonicalWorkId } from "../../app/routeConfig";
import {
  loadManifest,
  type ExhibitManifestItem,
} from "../../exhibits/manifest";
import {
  loadExhibitContentPartial,
  type ExhibitContent,
} from "../../exhibits/exhibitContent";
import { isKnownExhibitId } from "../../content/lightweightExhibitIndex";
import type { SupportedLanguage } from "../../i18n/resolveInitialLanguage";

export type WorkDetailReady = {
  status: "ready";
  pending?: boolean;
  exhibit: ExhibitManifestItem;
  /** null = manifest-only 模式（content.json 缺失或解析失败） */
  content: Partial<ExhibitContent> | null;
  works: ExhibitManifestItem[];
  index: number;
};

export type WorkDetailState =
  | { status: "loading" }
  | { status: "not-found" }
  | WorkDetailReady;

type LoadedWorkDetail = {
  key: string;
  value: WorkDetailState;
};

/**
 * 作品详情页数据 hook：自 fetch manifest + content.json（不依赖 space boot）。
 * - exhibitId 不在已知清单 / 不在 manifest → not-found
 * - content.json 缺失 → content 为 null（manifest-only 降级）
 * - works 为 manifest 中全部已知展品，用于上一件/下一件循环导航
 */
export function useWorkDetail(
  exhibitId: string | undefined,
  language: SupportedLanguage,
): WorkDetailState {
  const canonicalId = exhibitId && canonicalWorkId(exhibitId);
  const validId = canonicalId && isKnownExhibitId(canonicalId) ? canonicalId : null;
  const key = `${validId}|${language}`;
  const catalogue = useRef<ExhibitManifestItem[] | null>(null);
  const [loaded, setLoaded] = useState<LoadedWorkDetail | null>(null);

  useEffect(() => {
    if (validId === null) return undefined;

    let cancelled = false;
    void (async () => {
      try {
        const [works, content] = await Promise.all([
          catalogue.current ?? loadManifest().then(manifest =>
            manifest.exhibits.filter(item => isKnownExhibitId(item.exhibitId)),
          ),
          loadExhibitContentPartial(validId, language),
        ]);
        if (cancelled) return;
        catalogue.current = works;
        const index = works.findIndex((item) => item.exhibitId === validId);
        const value: WorkDetailState =
          index === -1
            ? { status: "not-found" }
            : { status: "ready", exhibit: works[index], content, works, index };
        setLoaded({ key: `${validId}|${language}`, value });
      } catch {
        if (!cancelled) {
          setLoaded({ key: `${validId}|${language}`, value: { status: "not-found" } });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [validId, language]);

  if (validId === null) return { status: "not-found" };
  if (loaded?.key === key) return loaded.value;
  // Keep the same work mounted during a language fetch to preserve reading position.
  if (loaded?.key.split("|")[0] === validId) return loaded.value;
  if (loaded?.value.status === "ready") {
    // Resolve both arrows and the particle request from the route immediately.
    // A slow description must not keep pointing repeated clicks at the same ID.
    const { works } = loaded.value;
    const index = works.findIndex(item => item.exhibitId === validId);
    if (index >= 0) return { status: "ready", pending: true, exhibit: works[index], works, index, content: null };
    return { ...loaded.value, pending: true };
  }
  return { status: "loading" };
}
