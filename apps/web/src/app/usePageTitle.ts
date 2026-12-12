import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import { resolveAppRoute } from "./routeConfig";
import { documentTitle, previewTags, siteSections } from "./sitePreview";

export function usePageTitle(page?: string, work?: { id: string; description?: string }) {
  const { pathname } = useLocation();
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage === "zh" ? "zh" : "en";
  const route = resolveAppRoute(pathname);
  const section =
    route.kind === "profile" || route.kind === "works" || route.kind === "devstories" ? route.kind : "space";
  const id = work?.id ?? section;
  const title = documentTitle(page);
  const description = work?.description || siteSections[section][language];
  // The active work page owns its metadata as soon as its content is ready.
  const pending = route.kind === "work" && !page;

  useEffect(() => {
    if (pending) return;
    document.title = title;
    const base = new URL(import.meta.env.BASE_URL, window.location.origin).href;
    const { tags, url } = previewTags(id, title, description, base, language);
    const set = (property: string, value: string) => {
      const key = property.startsWith("og:") ? "property" : "name";
      const tag = document.head.querySelector<HTMLMetaElement>(`meta[${key}="${property}"]`);
      if (tag) tag.content = value;
    };
    set("description", description);
    for (const [property, value] of Object.entries(tags)) set(property, value);
    const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical) canonical.href = url;
  }, [pending, title, description, language, id]);
}
