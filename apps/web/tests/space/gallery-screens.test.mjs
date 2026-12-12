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

const {ARCHIVE_MODELS, cloudPicker} = await importSourceModule("scenes/gallery/archiveInstallation.ts");
const {packCloud} = await import("../../vite.point-clouds.ts");

test("the three architectural panels share their actual cached XYZ data with walk-around models on the lower floors", () => {
  const panels = GALLERY_SCREENS.map(([,id])=>id).filter(id=>id.startsWith("arch_"));
  assert.deepEqual(ARCHIVE_MODELS.map(model=>model.id).sort(), panels.sort());
  for (const {id,base:[x,y,z],radius,elevation,yaw} of ARCHIVE_MODELS) {
    const floorBounds = gallery.nodes
      .filter(node=>node.name?.startsWith("ARCH_FLOOR"))
      .map(node=>gallery.accessors[gallery.meshes[node.mesh].primitives[0].attributes.POSITION])
      .find(({min,max})=>Math.abs(max[1]-y)<.005 && min[0]<x-radius && max[0]>x+radius && min[2]<z-radius && max[2]>z+radius);
    assert.ok(floorBounds,id+" must stand clear of the floor edges");
    const bytes=packCloud(readFileSync(publicPath("particles",id+".particles.bin")),"work");
    const samples=new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength / 2);
    const pick=new THREE.Object3D();
    pick.position.set(x,y+elevation,z);
    pick.rotation.y=yaw;
    pick.updateMatrixWorld();
    pick.raycast=cloudPicker(samples,radius);
    const centre=pick.position.clone();
    const sample=new THREE.Vector3().fromArray(samples).multiplyScalar(radius/32767).applyMatrix4(pick.matrixWorld);
    const position=sample.clone().add(new THREE.Vector3(0,3,0));
    const cast=new THREE.Raycaster(position,new THREE.Vector3(0,-1,0));
    const [hit]=cast.intersectObject(pick);
    assert.ok(hit && hit.distance<3.3 && hit.object===pick,id);
    assert.ok(hit.point.distanceTo(centre)<radius*1.8);
  }
});

test("aiming through the open centre of a projection does not select an invisible box", () => {
  const pick=new THREE.Object3D();
  pick.raycast=cloudPicker(new Int16Array([-24576,0,0,19000,24576,0,0,19000]),2);
  const ray=new THREE.Raycaster(new THREE.Vector3(0,0,4),new THREE.Vector3(0,0,-1));
  assert.equal(ray.intersectObject(pick).length,0);
  ray.ray.origin.x=1.51;
  assert.ok(ray.intersectObject(pick).length);
  ray.far=2;
  assert.equal(ray.intersectObject(pick).length,0);
});

test("the light ribbons remain bounded, indexed one draw per installation and share the same shader inputs", async () => {
  const {archiveLighting}=await importSourceModule("scenes/gallery/archiveLighting.ts");
  const {landingLighting}=await importSourceModule("scenes/gallery/landingLighting.ts");
  const {entryInstallation,atriumMobile,hallLighting}=await importSourceModule("scenes/gallery/kineticLight.ts");
  for (const build of [archiveLighting,landingLighting,entryInstallation,atriumMobile,hallLighting]) {
    const geometry=build();
    const {position,radiance,drift}=geometry.attributes;
    assert.equal(radiance.count,position.count);
    assert.equal(drift.count,position.count);
    assert.ok(geometry.index.count%3===0 && geometry.index.array.every(i=>i<position.count));
    assert.ok(Number.isFinite(geometry.boundingSphere.radius));
    assert.ok(position.array.every(Number.isFinite)&&radiance.array.every(Number.isFinite));
    geometry.dispose();
  }
});

test("the construction preview sits above its maquette and keeps the full film on the work page", async () => {
  const {PRINTING_SCREEN:screen}=await importSourceModule("scenes/gallery/galleryScreenLayout.ts");
  const work=exhibits.find(item=>item.exhibitId===screen.id);
  assert.ok(work.scene);
  assert.match(work.media.videoUrl,/final-clip-without-bgm\.mp4$/);
  assert.ok(existsSync(publicPath("exhibits",screen.id,"video","assembly-loop.mp4")));
  const plinth=gallery.nodes.find(node=>node.name==="ARCH_WALL_PLASTER_WHITE_002");
  const box=gallery.accessors[gallery.meshes[plinth.mesh].primitives[0].attributes.POSITION];
  assert.ok(Math.abs(screen.position.x-(box.max[0]+box.min[0])*.5)<.005);
  assert.ok(screen.position.y-screen.height*.5>box.max[1]+.5);
  assert.equal(GALLERY_SCREENS.some(([,id])=>id===screen.id),false);
});

test("the book keeps its spine fixed, shows both faces in order and bends without stretching the printed sheet", async () => {
  const {createPhotoBook, LEAF_METRES}=await importSourceModule("storybook/bookLeaf.ts");
  const book=createPhotoBook();
  const [left,right,verso,recto]=book.group.children;
  const page=index=>({index,texture:new THREE.Texture()});
  const cover=page(0),start=page(1),next=page(2),end=page(14);
  book.settle(cover);
  assert.deepEqual(book.group.children.map(leaf=>leaf.visible),[false,true,false,false]);
  assert.equal(book.group.position.x,-LEAF_METRES*.5);
  book.settle(start);
  assert.deepEqual(book.group.children.map(leaf=>leaf.visible),[true,true,false,false]);
  for(const [a,b] of [[start,next],[next,start]]) {
    book.turn(a,b,.5);
    assert.equal(left.material.map,start.texture);
    assert.equal(right.material.map,next.texture);
    assert.equal(recto.material.map,start.texture);
    assert.equal(verso.material.map,next.texture);
    const {position,uv} = recto.geometry.attributes;
    assert.deepEqual(verso.geometry.attributes.position.array,position.array);
    assert.ok(Math.max(...position.array)>LEAF_METRES*.7);
    assert.equal(uv.getX(0),.5);
    let width=0;
    const prev=new THREE.Vector3();
    for(let i=0;i<position.count&&uv.getY(i)===0;i++){
      const v=new THREE.Vector3().fromBufferAttribute(position,i);
      if(i===0)assert.ok(Math.abs(v.x)+Math.abs(v.z)<1e-6);
      else width+=prev.distanceTo(v);
      prev.copy(v);
    }
    assert.ok(Math.abs(width-LEAF_METRES)<1e-5);
    book.settle(b);
    assert.equal(left.material.map,b.texture);
    assert.equal(right.material.map,b.texture);
    assert.equal(recto.material.map,null);
  }
  book.settle(end);
  assert.deepEqual(book.group.children.map(leaf=>leaf.visible),[true,false,false,false]);
  assert.equal(book.group.position.x,LEAF_METRES*.5);
  book.dispose();
});

test("enclosed views skip the far hall without changing picking, shadows or objects on the way back", async () => {
  const {galleryViewLayer, mountGalleryViewLayers, ALL_HALLS_MASK}=await importSourceModule("scenes/gallery/galleryViewLayers.ts");
  const scene=new THREE.Scene(),root=new THREE.Group(),camera=new THREE.PerspectiveCamera();
  const lamp=new THREE.DirectionalLight();
  const shadow=lamp.shadow.camera;
  shadow.layers.enable(1);
  scene.add(root,lamp);
  function add(name){
    const node=gallery.nodes.find(n=>n.name===name);
    const a=gallery.accessors[gallery.meshes[node.mesh].primitives[0].attributes.POSITION];
    const box=new THREE.Box3(new THREE.Vector3(...a.min),new THREE.Vector3(...a.max));
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(...box.getSize(new THREE.Vector3()).toArray()));
    mesh.position.copy(box.getCenter(new THREE.Vector3()));
    mesh.name=name;
    root.add(mesh);
    return mesh;
  }
  const entry=add("ARCH_FLOOR_PLASTER_WHITE_016");
  const stair=add("ARCH_STAIR_PLASTER_WHITE_063");
  const lower=add("ARCH_FLOOR_PLASTER_WHITE_008");
  const main=add("ARCH_WALL_PLASTER_WHITE_024");
  const collider=add("COL_FLOOR_016");collider.visible=false;
  const picker=new THREE.Raycaster();
  const cleanup=mountGalleryViewLayers(scene,root,camera);
  const go=(x,y,z)=>camera.layers.set(galleryViewLayer({x,y,z}));
  go(-.51,37.596,-36.87);
  assert.ok(camera.layers.test(entry.layers)&&camera.layers.test(stair.layers));
  assert.ok(!camera.layers.test(main.layers)&&!camera.layers.test(lower.layers));
  assert.ok(shadow.layers.test(main.layers)&&picker.layers.test(lower.layers));
  assert.ok(!camera.layers.test({mask:2}),"never show the shadow-only roof");
  assert.equal(lamp.layers.mask,ALL_HALLS_MASK);
  assert.equal(collider.layers.mask,1);
  go(-.55,31.5,-12.4);
  assert.ok(camera.layers.test(main.layers),"restore the hall before the stair exit");
  go(-7.91,14.97,6.1);
  assert.ok(camera.layers.test(lower.layers)&&camera.layers.test(lamp.layers));
  assert.ok(!camera.layers.test(main.layers)&&!camera.layers.test(entry.layers));
  go(-19.7,30.62,-15.4);
  assert.ok(camera.layers.test(main.layers),"never suppress the gallery beside the entrance");
  go(-.51,37.596,-36.87);
  cleanup();
  for(const obj of [camera,lamp,entry,stair,lower,main,collider])assert.equal(obj.layers.mask,1);
  assert.equal(shadow.layers.mask,3);
});

test("the actual boat, cabin lamps and game point cloud have the same physical proportions", async () => {
  const boat=readGlbJson(publicPath("exhibits/game_shenzhen_waters/vessel.glb"));
  const work=exhibits.find(item=>item.exhibitId==="game_shenzhen_waters");
  assert.equal(work.type,"model3d");
  assert.equal(boat.meshes.length,2);
  const bounds=new THREE.Box3();
  for(const mesh of boat.meshes)for(const p of mesh.primitives){
    const a=boat.accessors[p.attributes.POSITION];
    bounds.expandByPoint(new THREE.Vector3(...a.min));
    bounds.expandByPoint(new THREE.Vector3(...a.max));
    assert.equal(boat.accessors[p.attributes.COLOR_0].count,a.count);
  }
  const bytes=readFileSync(publicPath("particles/game_shenzhen_waters.particles.bin"));
  assert.equal(bytes.toString("ascii",0,4),"PVB1");
  const extents=[...bounds.min.toArray(),...bounds.max.toArray()];
  for(const [i,n] of extents.entries())assert.ok(Math.abs(bytes.readFloatLE(12+4*i)-n)<.02);
  assert.ok(bounds.getSize(new THREE.Vector3()).x*.205<1.93);
});
