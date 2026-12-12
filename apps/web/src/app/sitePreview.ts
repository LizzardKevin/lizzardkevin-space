export const SITE_NAME = "LizzardKevin SPACE";

export const siteSections = {
  space: {
    title: "LizzardKevin SPACE",
    en: "Walk through Tianyi Wang’s gallery of architectural models, photography, live music and games.",
    zh: "走进王天奕的三维展厅，看看建筑模型、摄影书、乐队现场和游戏里的空间。",
  },
  works: {
    title: "Works",
    en: "Selected work by Tianyi Wang, from a branching tower on Shenzhen Bay to a detective game in a snowbound manor.",
    zh: "王天奕的作品选，从深圳湾的分叉塔楼到雪夜庄园里的侦探游戏。",
  },
  profile: {
    title: "Profile",
    en: "Tianyi Wang, architectural designer and visual artist in Shenzhen. Education, practice, independent projects and contact details.",
    zh: "王天奕，建筑设计师、视觉创作者，现居深圳。浏览教育经历、职业实践、个人创作与联系方式。",
  },
  devstories: {
    title: "Dev Stories",
    en: "How I built SPACE, from the first wall and the invisible staircase to the light under the skylight.",
    zh: "我在浏览器里建了一座展厅。这些手记从第一面墙和隐形楼梯，写到天窗下的光。",
  },
} as const;

export function documentTitle(title?: string) {
  return title && title !== SITE_NAME ? `${title} · ${SITE_NAME}` : SITE_NAME;
}

export function pagePath(id: string) {
  return id === "space" ? "" : Object.hasOwn(siteSections, id) ? `${id}/` : `works/${id}/`;
}

export function previewTags(id: string, title: string, description: string, base: string, language = "en") {
  const image = `${base}share/${id}.jpg`;
  const url = base + pagePath(id);
  const tags: Record<string, string> = {
    "og:type": id === "profile" ? "profile" : "website",
    "og:site_name": SITE_NAME,
    "og:locale": language === "zh" ? "zh_CN" : "en_US",
    "og:title": title,
    "og:description": description,
    "og:url": url,
    "og:image": image,
    "og:image:type": "image/jpeg",
    "og:image:width": "1200",
    "og:image:height": "630",
    "og:image:alt": title,
    "twitter:card": "summary_large_image",
    "twitter:title": title,
    "twitter:description": description,
    "twitter:image": image,
    "twitter:image:alt": title,
  };
  return { tags, url };
}
