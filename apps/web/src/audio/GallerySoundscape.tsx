import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Box3, Vector3, type Scene } from "three";
import type { ExhibitManifestItem } from "../exhibits/manifest";
import { ARCHIVE_MODELS } from "../scenes/gallery/archiveInstallation";
import { LIVE_SCREEN } from "../scenes/gallery/galleryScreenLayout";
import { PROJECTOR_LENS } from "../scenes/projector/projectorLayout";
import { games, gamePlinths } from "../scenes/gallery/archiveRoom";
import { GALLERY_SPAWN } from "../scenes/gallery/galleryConfig";
import { exhibitSelector, selectorExhibitSlot, SELECTOR_OPENING_CENTER } from "../scenes/gallery/exhibitSelectorMotion";
import { SPACE_DOWNHILL_CORRIDOR } from "../space/quests/spaceQuestSensors";
import { STORYBOOK_INITIAL_PAGE, STORYBOOK_PAGE_EVENT } from "../storybook/storybookAssets";
import { createGalleryAudio, type AcousticSite, type GalleryAudio } from "./galleryAcoustics";
import { useAudioDirector } from "./useAudioDirector";

function collectSites(scene: Scene, exhibits: ExhibitManifestItem[] | null) {
  const [x, y, z] = GALLERY_SPAWN;
  const ramp = SPACE_DOWNHILL_CORRIDOR;
  const sites: AcousticSite[] = [
    { kind: "entry", position: new Vector3(x + 1, y + 1, z + 0.6), reach: 16 },
    { kind: "entry", position: new Vector3(x - 1, y + 1, z + 0.6), reach: 16 },
    { kind: "vent", position: new Vector3(x + 1, y + 2, z + 4), reach: 15, pitch: 510 },
    { kind: "vent", position: new Vector3(ramp.minX, ramp.maxY + 1, ramp.minZ), reach: 13, pitch: 850 },
    { kind: "vent", position: new Vector3(ramp.maxX, ramp.minY + 4, ramp.maxZ), reach: 16, pitch: 275 },
    { kind: "selector", position: new Vector3(...SELECTOR_OPENING_CENTER), reach: 10, pitch: 330 },
  ];
  const notes = [660, 440, 330, 880];
  let index = 0;
  for (const { scene: placement, exhibitId } of exhibits ?? []) {
    if (!placement || selectorExhibitSlot(exhibitId) >= 0) continue;
    sites.push({
      kind: "exhibit", position: new Vector3(...placement.distanceCenter),
      reach: 6.6, pitch: notes[index++ % notes.length],
    });
  }
  const box = new Box3();
  const add = (name: string, kind: AcousticSite["kind"], reach: number, pitch: number) => {
    const object = scene.getObjectByName(name);
    if (!object) return;
    const position = box.setFromObject(object).getCenter(new Vector3());
    sites.push({ kind, position, reach, pitch });
  };
  add(PROJECTOR_LENS, "projector", 26, 375);
  add("NYC Storybook", "storybook", 8, 587);
  sites.push({kind: "stage", position: LIVE_SCREEN.position.clone(), reach: 10, pitch: notes[2]});
  for (const [i, id] of games.entries()) {
    const { x, y, z, height } = gamePlinths[id];
    sites.push({ kind: "exhibit", position: new Vector3(x, y + height + .35, z),
      reach: 4.65, pitch: notes[i * 2 + 1] });
  }
  for (const [i, model] of ARCHIVE_MODELS.entries()) {
    const [x, y, z] = model.base;
    const [width, height, depth] = model.size;
    sites.push({
      kind: "exhibit", position: new Vector3(x, y + height + 0.32, z),
      reach: Math.max(width, depth) / 2 + 3.1, pitch: notes[i],
    });
  }
  return sites;
}

export function GallerySoundscape({ exhibits }: { exhibits: ExhibitManifestItem[] | null }) {
  const director = useAudioDirector();
  const scene = useThree(state => state.scene);
  const room = useRef<GalleryAudio | null>(null);
  const forward = useRef(new Vector3());
  const top = useRef(new Vector3());

  useEffect(() => {
    const detach = director.mountGallery((ctx, sounds) => {
      const gallery = createGalleryAudio(ctx, sounds, collectSites(scene, exhibits), () => director.scorePosition());
      room.current = gallery;
      return gallery;
    });
    let page = STORYBOOK_INITIAL_PAGE;
    const onPage = (event: Event) => {
      const next = (event as CustomEvent<number>).detail;
      if (page !== next) room.current?.cue({ kind: "storybook", direction: next - page });
      page = next;
    };
    window.addEventListener(STORYBOOK_PAGE_EVENT, onPage);
    return () => {
      window.removeEventListener(STORYBOOK_PAGE_EVENT, onPage);
      room.current = null;
      detach();
    };
  }, [director, exhibits, scene]);

  useFrame(({ camera }) => {
    forward.current.set(0, 0, -1).applyQuaternion(camera.quaternion);
    top.current.set(0, 1, 0).applyQuaternion(camera.quaternion);
    room.current?.update(camera.position, forward.current, top.current, exhibitSelector.getSnapshot().phase);
  });
  return null;
}
