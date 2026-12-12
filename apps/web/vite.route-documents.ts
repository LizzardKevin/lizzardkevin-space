import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";
import { previousWorkIds } from "./src/app/previousWorks.ts";
import { documentTitle, pagePath, previewTags, siteSections } from "./src/app/sitePreview.ts";

const escapeHtml = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

// Share targets are standalone documents even on a static host. The hashed
// application entry is shared and no preview image is downloaded by the app.
export function routeDocuments(): Plugin {
  let root = "";
  let base = "";
  return {
    name: "space-route-documents",
    apply: "build",
    configResolved(config) {
      root = resolve(config.root, config.build.outDir);
      base =
        config.base === "/lizzardkevin-space/" ? "https://lizzardkevin.github.io" + config.base : config.base;
    },
    closeBundle() {
      const template = readFileSync(resolve(root, "index.html"), "utf8");
      const documents = new Map<string, string>();
      const page = (id: string, title: string, text: string) => {
        if (!existsSync(resolve(root, "share", id + ".jpg"))) {
          throw new Error(`Missing link preview. Add public/share/${id}.jpg before publishing.`);
        }
        const heading = documentTitle(title);
        const { tags, url } = previewTags(id, heading, text, base);
        const social = Object.entries(tags).map(([property, value]) => {
          const kind = property.startsWith("og:") ? "property" : "name";
          return `<meta ${kind}="${property}" content="${escapeHtml(value)}" />`;
        });
        if (base.startsWith("https://")) social.push(`<link rel="canonical" href="${escapeHtml(url)}" />`);
        const html = template
          .replace(/<meta name="description"[^>]*>/, () =>
            [`<meta name="description" content="${escapeHtml(text)}" />`, ...social].join("\n    "),
          )
          .replace("<title>LizzardKevin SPACE</title>", () => `<title>${escapeHtml(heading)}</title>`);
        documents.set(id, html);
      };
      for (const [id, section] of Object.entries(siteSections)) page(id, section.title, section.en);
      const manifest = JSON.parse(readFileSync(resolve(root, "exhibits/manifest.json"), "utf8"));
      for (const { exhibitId } of manifest.exhibits) {
        if (!/^[a-z0-9_-]+$/i.test(exhibitId)) throw new Error("Invalid work route " + exhibitId);
        const content = JSON.parse(
          readFileSync(resolve(root, "exhibits", exhibitId, "content.json"), "utf8"),
        );
        page(exhibitId, content.title.en, content.overview.en);
      }
      const write = (route: string, id: string) => {
        const dir = resolve(root, route);
        const html = documents.get(id);
        if (!html) throw new Error(`Unknown route target ${id} for ${route}`);
        mkdirSync(dir, { recursive: true });
        writeFileSync(resolve(dir, "index.html"), html);
      };
      for (const id of documents.keys()) {
        write(pagePath(id), id);
      }
      write("space", "space");
      write("lizzardkevin", "profile");
      for (const [alias, id] of previousWorkIds) write("works/" + alias, id);
    },
  };
}
