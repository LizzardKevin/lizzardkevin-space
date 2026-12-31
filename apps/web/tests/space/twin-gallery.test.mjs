import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, openSync, readSync, closeSync } from "node:fs";
import test from "node:test";
import { publicPath, webPath } from "../helpers/projectPaths.mjs";
import { readGlbJson } from "../helpers/glb.mjs";
import { readVolume } from "../helpers/volume.mjs";
import collection from "../../src/space/volume/collection.json" with { type: "json" };
import shelf from "../../studio/shelf.json" with { type: "json" };
import assembly from "../../studio/assembly.json" with { type: "json" };
import { hasSideB } from "../../studio/Motion/graphics.mjs";
import { resolveDesktopRoute } from "../../src/desktop/desktopRoute.ts";
import { resolveMobileRouteView } from "../../src/mobile/mobileRouteView.ts";
import { resolveAppRoute } from "../../src/app/routeConfig.ts";

const twin = "game_twin_gallery";
const item = collection[twin];
const {film} = item;

test("both sides of every printed LP agree with the player and mobile catalogue", () => {
  const order=Object.keys(collection);
  assert.deepEqual(shelf.map(work=>work.id),order);
  assert.deepEqual(shelf.filter(work=>work.slot===5).map(work=>work.id),["arch_sky_village",twin]);
  const model=readGlbJson(webPath("studio/models/SPACE-B.glb"));
  const nodes=new Map(model.nodes.map(node=>[node.name,node]));
  assert.equal(nodes.get("SPACE_Tree").extras.works,shelf.length);
  assert.equal(nodes.get("SPACE_Tree").extras.worksOnVinyl,shelf.filter(work=>work.slot<6).length);
  for (const [i,disc] of assembly.vinyl.discs.entries()) {
    const sides=shelf.filter(work=>work.slot===i);
    assert.equal(hasSideB(i),sides.some(side=>side.side===1));
    assert.deepEqual(disc.project.sides.map(side=>side.projectId),sides.map(side=>side.id));
    for (const work of sides) {
      const n=String(i+1).padStart(2,"0");
      const face=work.side?"B":"A";
      assert.equal(collection[work.id].number,n+face);
      const title=nodes.get("VR_Title_"+face+"_"+n);
      assert.ok(title, work.id + " needs a physical title");
      assert.ok(!nodes.get("VR_Face_"+face+"_"+n).extras?.reserved);
    }
  }
  for (const kind of ["VR_Title","VR_Stamp","VD_Stamp","VD_Arc"]) {
    assert.equal(nodes.get(kind+"_B_06").extras.exhibit,twin);
  }
  for (const i of [6,10,11,12,13,14,15]) assert.equal(hasSideB(i),false);
});

test("the shared 06B link opens the same work on desktop and mobile", () => {
  const path="/works/"+twin+"/";
  assert.equal(resolveDesktopRoute(path,"").selection,twin);
  assert.equal(resolveMobileRouteView(resolveAppRoute(path)).work.id,twin);
  assert.ok(readVolume(twin).count>=50000);
  const content=JSON.parse(readFileSync(publicPath("exhibits",twin,"content.json")));
  const manifest=JSON.parse(readFileSync(publicPath("exhibits","manifest.json"))).exhibits.find(e=>e.exhibitId===twin);
  assert.deepEqual(manifest.media.imageUrls,item.images);
  assert.equal(manifest.media.videoUrl,film.parts[0].src);
  const plates=["irena-koval.webp","lida.webp"];
  assert.deepEqual(item.images.map(x=>x.split("/").pop()),plates);
  assert.deepEqual(readdirSync(publicPath("exhibits",twin,"img")).sort(),plates);
  for (const lang of ["en","zh"]) {
    const names=content.imageCaptions[lang];
    assert.equal(names.length,item.images.length);
    assert.ok(names.every(name=>/Concept art|概念设定/.test(name)));
    assert.match(names[0], /Irena Koval|伊蕾娜·科瓦尔/);
    assert.match(names[1], /Lida|莉妲/);
  }
});

function clip(url) {
  const file=publicPath(url), size=statSync(file).size;
  // Use only the fast-start header, without decoding the video in CI.
  const bytes=Buffer.alloc(Math.min(size,512*1024)),fd=openSync(file,"r");
  try { readSync(fd,bytes); } finally { closeSync(fd); }
  const header=bytes.indexOf("mvhd");
  const stsz=bytes.indexOf("stsz");
  assert.ok(header>0 && stsz>0 && header<bytes.indexOf("mdat"),url+" must be a fast-start MP4");
  assert.ok(bytes.includes("avc1"),url+" must play as H.264");
  return {size,frames:bytes.readUInt32BE(stsz+12),seconds:bytes.readUInt32BE(header+20)/bytes.readUInt32BE(header+16)};
}

test("06B opens with the 36-second changeover and offers only the selected three captures",()=>{
  assert.equal(film.fps,60);
  const preview=clip(film.preview);
  assert.ok(preview.size<3*1024*1024,"Keep the selected projection below 3 MiB");
  assert.equal(preview.frames,1080);
  assert.equal(preview.seconds,36);
  const files=film.parts.map(part=>part.src.split("/").pop());
  assert.deepEqual(files,["black-market.mp4","plotter.mp4","row-six.mp4"]);
  assert.deepEqual(readdirSync(publicPath("exhibits",twin,"video")).sort(),[...files,film.preview.split("/").pop()].sort());
  for (const [i,part] of film.parts.entries()) {
    const media=clip(part.src);
    assert.ok(media.size<22*1024*1024);
    if(i===0)assert.equal(media.frames,preview.frames*2);
    if(i===1)assert.equal(media.frames,684);
    if(i===2)assert.ok(media.seconds>50,"Show the whole approach to row six");
    assert.ok(Math.abs(media.frames/film.fps-media.seconds)<.04);
    assert.equal(part.cues[0].frame,0);
    assert.ok(part.cues.every((cue,n)=>cue.zh && cue.en && cue.frame<media.frames && (!n||cue.frame>part.cues[n-1].frame)));
  }
});
