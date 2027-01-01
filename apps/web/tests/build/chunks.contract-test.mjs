import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { webPath } from "../helpers/projectPaths.mjs";
import { previousWorkIds } from "../../src/app/previousWorks.ts";
import { pagePath, siteSections } from "../../src/app/sitePreview.ts";
import collection from "../../src/space/volume/collection.json" with { type: "json" };
import { music, soundPath } from "../../studio/Web/audio.mjs";
import { LIVE_SCREEN, PRINTING_SCREEN, VOXNIP_POSTER } from "../../src/scenes/gallery/galleryScreenLayout.ts";
import { STORYBOOK_PAGES, storybookPageUrl } from "../../src/storybook/storybookAssets.ts";

const distDir = webPath("dist");
const assetsDir = webPath("dist/assets");
const indexHtmlPath = webPath("dist/index.html");

const MAX_HTML_PRELOAD_JS_BYTES = 500 * 1024;

function readText(url) {
  assert(existsSync(url), `${url} must exist. Run npm run build first.`);
  return readFileSync(url, "utf8");
}

function assetPathFromHtmlPath(htmlPath) {
  const assetsIndex = htmlPath.indexOf("/assets/");
  if (assetsIndex >= 0) return htmlPath.slice(assetsIndex + 1);
  return htmlPath.replace(/^\.\//, "").replace(/^\//, "");
}

function staticJavaScriptImports(fileName) {
  const source = readText(join(assetsDir, fileName));
  return [...source.matchAll(/\bimport(?!\s*\()\s*(?:[^;"']*?\s*from\s*)?["']([^"']+)["']/g)]
    .map((match) => match[1])
    .filter((specifier) => specifier.startsWith("./") && specifier.endsWith(".js"))
    .map((specifier) => specifier.slice(2));
}

function findStaticImportPath(rootFile, targetPattern) {
  const queue = [[rootFile]];
  const visited = new Set();

  while (queue.length > 0) {
    const importPath = queue.shift();
    const fileName = importPath.at(-1);
    if (visited.has(fileName)) continue;
    visited.add(fileName);

    if (targetPattern.test(fileName)) return importPath;

    for (const dependency of staticJavaScriptImports(fileName)) {
      assert(assetFiles.includes(dependency), `${fileName} statically imports missing asset ${dependency}`);
      queue.push([...importPath, dependency]);
    }
  }

  return null;
}

const indexHtml = readText(indexHtmlPath);
assert(existsSync(assetsDir), "dist/assets must exist. Run npm run build first.");

for (const sourceOnly of [ "audio/README.md", "exhibits/projector-selection/README.md", "media/README.md", "models/.gitkeep", "models/gallery_main.glb" ]) {
  assert(!existsSync(join(distDir,sourceOnly)), "Keep authoring notes and obsolete scenes out of the visitor package: " + sourceOnly);
}
assert(existsSync(join(distDir,"fonts/ubuntu-mono/LICENSE.txt")), "Include the font license in the published gallery.");
const previewBase = indexHtml.includes('/lizzardkevin-space/assets/')
  ? 'https://lizzardkevin.github.io/lizzardkevin-space/' : '/';
const { exhibits } = JSON.parse(readText(join(distDir, "exhibits/manifest.json")));
const originals = JSON.parse(readText(webPath("public/exhibits/manifest.json"))).exhibits;
const visibleImages = new Set([
  ...Object.values(collection).flatMap(work => work.images),
  LIVE_SCREEN.poster, PRINTING_SCREEN.poster, VOXNIP_POSTER.poster,
  ...STORYBOOK_PAGES.map((_, i) => storybookPageUrl(i)),
]);
for (const url of visibleImages) assert(existsSync(join(distDir, url)), "Restore the visitor image " + url);
for (const { exhibitId, media } of originals) {
  if (!media?.imageUrls) continue;
  const packed = exhibits.find(work => work.exhibitId === exhibitId).media;
  const content = JSON.parse(readText(join(distDir, "exhibits", exhibitId, "content.json")));
  const select = (_, i) => visibleImages.has(media.imageUrls[i]);
  assert.deepEqual(packed.imageUrls, media.imageUrls.filter(select), exhibitId + " must only expose selected images.");
  for (const [lang, all] of Object.entries(media.imageCaptions ?? {})) {
    const labels = all.filter(select);
    assert.deepEqual(packed.imageCaptions[lang], labels, exhibitId + " has misaligned " + lang + " captions.");
    assert.deepEqual(content.imageCaptions[lang], labels, exhibitId + " must keep the same image order.");
  }
}
for (const {exhibitId, scene, media, focusGlbUrl} of exhibits) {
  for (const path of [scene?.modelUrl, focusGlbUrl, media?.videoUrl, media?.audioUrl, ...(media?.imageUrls ?? [])]) {
    if (path?.startsWith("/")) {
      assert(existsSync(join(distDir, decodeURIComponent(path))), exhibitId + " references a missing asset " + path);
    }
  }
}
const targets = [...Object.keys(siteSections), ...exhibits.map(work => work.exhibitId)];
const descriptions = new Set();
for (const key of targets) {
  const route = pagePath(key);
  const html = readText(join(distDir,route,"index.html"));
  const title = html.match(/<title>(.+?)<\/title>/)?.[1];
  const description = html.match(/name="description" content="([^"]+)"/)?.[1];
  assert.ok(title?.endsWith("LizzardKevin SPACE") && description, `Missing title or description for ${key}`);
  assert(!descriptions.has(description), `Write an individual description for ${key}`);
  descriptions.add(description);
  assert(html.includes(`property="og:title" content="${title}"`), `Social title does not match ${key}`);
  assert(html.includes(`property="og:url" content="${previewBase}${route}"`), `Wrong shared URL for ${key}`);
  const image = `share/${key}.jpg`;
  assert(existsSync(join(distDir, image)), `Missing link image for ${key}`);
  assert(html.includes(`property="og:image" content="${previewBase}${image}"`));
  assert(html.includes(`name="twitter:image" content="${previewBase}${image}"`));
  if (previewBase !== "/") assert(html.includes(`rel="canonical" href="${previewBase}${route}"`));
}
for(const [alias, id] of previousWorkIds) {
  const legacy = readText(join(distDir,"works",alias,"index.html"));
  assert.equal(legacy,readText(join(distDir,"works",id,"index.html")), `Legacy link ${alias} should open ${id}`);
}
assert.equal(readText(join(distDir,"space","index.html")),indexHtml);
assert.equal(readText(join(distDir,"lizzardkevin","index.html")),readText(join(distDir,"profile","index.html")));

const assetFiles = readdirSync(assetsDir).filter((file) => file.endsWith(".js"));
const rapierChunks = assetFiles.filter((file) => /^rapier-vendor-[\w.-]+\.js$/.test(file));

assert.equal(
  assetFiles.some((file) => /^ParticleCalibratorPage-[\w.-]+\.js$/.test(file)),
  false,
  "production build must not emit the dev-only particle calibrator route chunk",
);
for (const file of assetFiles) {
  assert.equal(
    readText(join(assetsDir, file)).includes("DEV / particle calibrator"),
    false,
    `production asset ${file} must not contain the dev-only particle calibrator`,
  );
}

assert.equal(rapierChunks.length, 1, "rapier-vendor must remain a single independent JS chunk");

const modulePreloadMatches = [...indexHtml.matchAll(/<link\b[^>]*rel="modulepreload"[^>]*href="([^"]+\.js)"[^>]*>/g)];
const htmlPreloadPaths = modulePreloadMatches.map((match) => match[1]);

assert(
  !htmlPreloadPaths.some((assetPath) => assetPath.includes("rapier-vendor")),
  "index.html must not modulepreload rapier-vendor",
);

for (const assetPath of htmlPreloadPaths) {
  const normalizedAssetPath = assetPathFromHtmlPath(assetPath);
  const preloadFilePath = join(distDir, normalizedAssetPath);
  const size = statSync(preloadFilePath).size;
  assert(
    size < MAX_HTML_PRELOAD_JS_BYTES,
    `${assetPath} is ${Math.round(size / 1024)}KB; HTML-preloaded JS chunks must stay below 500KB`,
  );
}

const entryScriptMatch = indexHtml.match(/<script\b[^>]*type="module"[^>]*src="([^"]*index-[^"]+\.js)"[^>]*>/);
assert(entryScriptMatch, "index.html must include a built index-*.js module entry");
assert.match(entryScriptMatch[1], /^\//,
  "Use a root or project-prefixed Vite base. Relative scripts break direct /works/:id visits.");

const entryAssetPath = assetPathFromHtmlPath(entryScriptMatch[1]);
const entryJs = readText(join(distDir, entryAssetPath));

for (const [id, { images, film }] of Object.entries(collection)) {
  for (const image of images) {
    const file = join(distDir, image);
    assert(existsSync(file) && statSync(file).size > 0,
      id + " is missing a selected image in the deployed files. Check vite.public-assets.ts for " + image);
  }
  if (film) {
    for (const clip of [film.preview, ...film.parts.map(part=>part.src)]) {
      assert(existsSync(join(distDir,clip)), id+" is missing a published film "+clip);
      assert(!indexHtml.includes(clip), "Do not preload a work's video in the lobby");
    }
  }
}
for(const file of ["studio/index.html","studio/touch.html","studio/desk.bin","studio/touch.bin",soundPath("foley"),soundPath("objects")]) {
  assert(existsSync(join(distDir,file)), "The public STUDIO needs "+file);
}
for (const [entry, file] of [["index","desk"],["touch","touch"]]) {
  const html=readText(join(distDir,"studio",entry+".html"));
  const models = [...html.matchAll(/href="[^"]*\/studio\/(\w+)\.bin"/g)].map(m=>m[1]);
  assert.deepEqual(models,[file],"Preload only the "+file+" assembly in studio/"+entry+".html");
}
// Loading a phone must not pull in either desktop-size instrument finish.
const mobileEntry = assetFiles.find(file => /^touch-[\w-]+\.js$/.test(file));
assert(mobileEntry);
for (const [name, target] of [["STR","Bass/coat.mjs"], ["Sugi","Sugi/grain.mjs"]]) {
  const original=(await import("../../studio/"+target)).default;
  const files=assetFiles.filter(file=>readText(join(assetsDir,file)).includes(original));
  assert.equal(files.length,1,"Include one intact desktop finish for "+name);
  assert(!findStaticImportPath(mobileEntry,{test:f=>f===files[0]}), "Do not bundle the desktop "+name+" skin on phones");
}
// The phone build may repack geometry and artwork, not omit any physical target.
function cabinet(name) {
  const bytes = gunzipSync(readFileSync(join(distDir, "studio", name)));
  const end = bytes.readUInt32LE(12) + 20;
  assert.equal(bytes.readUInt32LE(8), bytes.length, "Incomplete STUDIO assembly: "+name);
  return { gltf: JSON.parse(bytes.subarray(20, end)), data: bytes.subarray(end + 8) };
}
const { gltf: desk } = cabinet("desk.bin");
const { gltf: hand, data: artwork } = cabinet("touch.bin");
assert.equal(hand.nodes.length, desk.nodes.length);
hand.nodes.forEach((node,i) => assert.deepEqual(node, desk.nodes[i], "Keep the same physical transform for "+node.name));
assert.equal(hand.meshes.length, desk.meshes.length);
const indexCount = (model, i) => model.accessors[model.meshes[i].primitives[0].indices].count;
hand.meshes.forEach((mesh,i) => assert.equal(indexCount(hand,i),indexCount(desk,i),"Missing triangles in "+mesh.name));
assert.ok(hand.images.length);
for (const image of hand.images) {
  const { byteOffset = 0, byteLength } = hand.bufferViews[image.bufferView];
  const bytes = artwork.subarray(byteOffset,byteOffset+byteLength);
  assert.equal(bytes.toString("ascii",0,4),"RIFF");
  assert.equal(bytes.toString("ascii",8,12),"WEBP");
  assert.equal(bytes.readUInt32LE(4)+8,byteLength,"Emit one complete frame with image2pipe for "+image.name);
}
const previews = [...music.map(([id])=>id), "cabin", "knightMusic"].map(soundPath);
assert(!indexHtml.includes("studio/samples/"), "The lobby should never preload the record collection");
assert.deepEqual(readdirSync(join(distDir,"studio/samples")).map(name=>"studio/samples/"+name).sort(),
  previews.sort(), "Publish only the STUDIO excerpts, including the two hover tracks");
assert(!assetFiles.some(name=>/^(?:WorkDetailPage|ArchiveHub|ScrollPageShell|WorksIndex|ProfileParticleHost)-/.test(name)));
assert(!existsSync(join(distDir,"particles")));
assert(!existsSync(join(distDir,"clouds")));
assert(!indexHtml.includes("desk.glb"), "Load the model when visiting STUDIO");
const staticRapierImport =
  /(?:^|[;\n])\s*import(?!\()\s*(?:[\w*{}\s,$]+from\s*)?["'][^"']*rapier-vendor-[^"']+\.js["']/m;
assert(!staticRapierImport.test(entryJs), "main index-*.js must not statically import rapier-vendor");

assert(
  !entryJs.includes("rapier-vendor"),
  "main index-*.js must not eagerly reference rapier-vendor through preload metadata",
);

const startLobbyRoots = assetFiles.filter((file) => {
  const source = readText(join(assetsDir, file));
  return source.includes("route.enterSpace") && source.includes("route.enterStudio") &&
    source.includes("data-disposing");
});
assert(
  startLobbyRoots.length > 0,
  "production build must contain a chunk with the Desktop StartLobby implementation",
);

assert(!existsSync(join(distDir, "local-machine.html")), "Keep the private player outside the static distribution");
const appRoots = ["DesktopApp", "MobileApp"].map(name => {
  const file = assetFiles.find(asset => asset.startsWith(name + "-"));
  assert(file, "Expected a separate entry chunk for " + name);
  return file;
});
const preEnterRoots = [entryAssetPath.replace(/^assets\//, ""), ...appRoots, ...startLobbyRoots];

for (const rootFile of preEnterRoots) {
  const rapierImportPath = findStaticImportPath(rootFile, /^rapier-vendor-[\w.-]+\.js$/);
  assert(
    !rapierImportPath,
    `${rootFile} must not statically reach Rapier before Enter${
      rapierImportPath ? `: ${rapierImportPath.join(" -> ")}` : ""
    }`,
  );
}

console.log("build chunk contract tests passed");
