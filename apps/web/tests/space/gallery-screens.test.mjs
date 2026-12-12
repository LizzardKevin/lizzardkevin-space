import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import * as THREE from "three";
import { readGlbJson } from "../helpers/glb.mjs";
import { importSourceModule, publicPath } from "../helpers/projectPaths.mjs";

const { GALLERY_SCREENS, galleryScreenLayout } = await importSourceModule("scenes/gallery/galleryScreenLayout.ts");
const gallery = readGlbJson(publicPath("models/space_main.glb"));
const openings = gallery.nodes.filter(node => node.name?.startsWith("TEMP_BLOCKER_"));
const {exhibits} = JSON.parse(readFileSync(publicPath("exhibits/manifest.json"),"utf8"));

test("every inset opening has a distinct published work with a local cover and detail media", () => {
  assert.deepEqual(GALLERY_SCREENS.map(([name]) => name).sort(), openings.map(node => node.name).sort());
  assert.equal(new Set(GALLERY_SCREENS.map(([,id]) => id)).size, openings.length);
  for (const [,id] of GALLERY_SCREENS) {
    const work = exhibits.find(item=>item.exhibitId===id);
    assert.ok(work, id);
    assert.ok(existsSync(publicPath("covers",id+".webp")),id);
    assert.ok(work.media.imageUrls?.length, id);
    if (work.type === "model3d") assert.ok(existsSync(publicPath("particles",id+".particles.bin")),id);
    if (work.media.videoUrl) assert.ok(existsSync(publicPath(work.media.videoUrl)),id);
  }
});

test("screens sit inside their real openings, face the public floor and accept front-side hits", () => {
  const root=new THREE.Group();
  for(const node of openings) {
    const a=gallery.accessors[gallery.meshes[node.mesh].primitives[0].attributes.POSITION];
    const bounds=new THREE.Box3(new THREE.Vector3(...a.min),new THREE.Vector3(...a.max));
    const obj=new THREE.Mesh(new THREE.BoxGeometry(...bounds.getSize(new THREE.Vector3()).toArray()));
    obj.position.copy(bounds.getCenter(new THREE.Vector3()));
    obj.name=node.name;
    root.add(obj);
  }
  const screens=galleryScreenLayout(root);
  assert.equal(screens.length,6);
  for(const s of screens){
    const surface=new THREE.Mesh(new THREE.PlaneGeometry(s.width,s.height));
    surface.position.copy(s.position);
    surface.rotation.y=s.angle;
    surface.updateMatrixWorld();
    assert.ok(s.position.dot(s.direction)<0);
    const visitor=s.position.clone().addScaledVector(s.direction,2);
    const ray=new THREE.Raycaster(visitor,s.direction.clone().negate());
    assert.ok(ray.intersectObject(surface)[0]?.distance<2.01,s.id);
    assert.equal(s.width>s.height,s.id==="music_peekaboo_live");
  }
});
