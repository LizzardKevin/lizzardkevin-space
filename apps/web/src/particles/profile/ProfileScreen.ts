import {
  CanvasTexture,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from "three";
import { publicAssetUrl } from "../../platform/publicAssets.ts";
import { workCover } from "../../content/workCover.ts";
import type { ProfileUniforms } from "./profileParticleMaterial.ts";
import { profileBreathingOffset } from "./profileSceneDecorations.ts";

const gameView = {
  width: 3.65,
  aspect: 16 / 9,
  world: new Matrix4().makeRotationY(0.71).setPosition(0.55, 2.11, 0.12),
};
const films = {
  stage: {
    id: "music_peekaboo_live",
    width: 1.46,
    aspect: 1296 / 544,
    world: new Matrix4().makeTranslation(-0.02, 0.428, -1.16),
  },
  water: { ...gameView, id: "game_shenzhen_waters" },
  study: { ...gameView, id: "game_detective_study" },
};
type Film = keyof typeof films;

// The two projections use the same saved camera and parallax as the particles.
// The digital screen has a slight cylindrical bow and a staggered LED mask.
export class ProfileScreen {
  readonly screen: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly canvas = document.createElement("canvas");
  private readonly context = this.canvas.getContext("2d")!;
  private readonly texture: CanvasTexture;
  private readonly mask: CanvasPattern;
  private readonly transform = new Matrix4();
  private clip?: HTMLVideoElement;
  private poster?: HTMLImageElement;
  private current?: Film;
  private running = false;
  private lastFrame = -1;
  private age = 0;
  private playing = false;
  private blocked = false;

  private readonly onStillReady?: () => void;

  constructor(onStillReady?: () => void) {
    this.onStillReady = onStillReady;
    const geometry = new PlaneGeometry(1, 1, 48, 1);
    const points = geometry.getAttribute("position");
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i);
      points.setZ(i, x * x * 0.17);
    }
    this.canvas.width = 768;
    this.canvas.height = 432;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.minFilter = LinearFilter;
    this.texture.generateMipmaps = false;
    const tile = document.createElement("canvas");
    tile.width = tile.height = 4;
    const lines = tile.getContext("2d")!;
    lines.fillStyle = "rgba(0,0,0,.65)";
    lines.fillRect(0, 0, 4, 1);
    lines.fillRect(0, 1, 1, 3);
    this.mask = this.context.createPattern(tile, "repeat")!;
    this.screen = new Mesh(
      geometry,
      new MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        map: this.texture,
        toneMapped: false,
      }),
    );
    this.screen.visible = false;
    this.screen.frustumCulled = false;
    this.screen.matrixAutoUpdate = false;
  }

  private draw(image: CanvasImageSource) {
    const ctx = this.context,
      w = this.canvas.width,
      h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(image, 0, 0, w, h);
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = this.mask;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
    this.texture.needsUpdate = true;
  }

  private release(keepFrame = false) {
    this.pause();
    if (this.clip) {
      this.clip.removeAttribute("src");
      this.clip.load();
      this.clip = undefined;
    }
    if (this.poster) {
      this.poster.onload = null;
      this.poster = undefined;
    }
    this.lastFrame = -1;
    this.age = 0;
    this.blocked = false;
    if (!keepFrame) {
      this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.texture.needsUpdate = true;
    }
    this.current = undefined;
  }

  pause() {
    this.running = false;
    this.playing = false;
    this.clip?.pause();
  }

  update(u: ProfileUniforms, progress: number, dt: number, reduced: boolean, game: string) {
    const experiment = game === films.study.id ? "study" : "water";
    const chapter: Film | undefined =
      Math.abs(progress - 3) < 0.37 ? "stage" : progress > 4.65 ? experiment : undefined;
    const visible = chapter && u.cloudVisibility.value > 0.01 && u.availableA.value === 1;
    this.screen.visible = Boolean(visible);
    if (!chapter || !visible) {
      if (this.running) this.pause();
      return;
    }
    const film = films[chapter];
    if (this.current !== chapter) {
      this.release(this.current !== undefined && this.current !== "stage" && chapter !== "stage");
      this.current = chapter;
      const cover = new Image();
      cover.onload = () => {
        if (this.lastFrame < 0) {
          this.draw(cover);
          this.onStillReady?.();
        }
      };
      cover.src = workCover(film.id);
      this.poster = cover;
    }
    this.running = true;
    this.age += dt;
    if (reduced) {
      if (this.playing) this.pause();
    } else if (this.age > 0.35 && !this.playing && !this.blocked) {
      if (!this.clip) {
        const clip = document.createElement("video");
        clip.muted = true;
        clip.loop = true;
        clip.playsInline = true;
        clip.src = publicAssetUrl(`/exhibits/${film.id}/video/reel.mp4`);
        this.clip = clip;
      }
      const clip = this.clip;
      this.playing = true;
      void clip.play().catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (this.clip === clip && this.running) this.blocked = true;
      });
    }
    if (
      this.clip &&
      this.clip.readyState >= 2 &&
      this.playing &&
      this.lastFrame !== Math.floor(this.clip.currentTime * 24)
    ) {
      this.lastFrame = Math.floor(this.clip.currentTime * 24);
      this.draw(this.clip);
    }
    const lens = u.projectionA.value,
      fixed = u.fixedProjection.value;
    const [bx, by] = profileBreathingOffset(u.time.value);
    const m = this.transform.set(
      lens.x / fixed.x,
      0,
      (lens.z - u.offset.value - bx) / fixed.x,
      0,
      0,
      lens.y / fixed.y,
      (lens.w - by) / fixed.y,
      0,
      0,
      0,
      1,
      0,
      0,
      0,
      0,
      1,
    );
    this.screen.matrix.copy(m).multiply(u.viewA.value).multiply(film.world);
    const e = this.screen.matrix.elements;
    for (let j = 0; j < 12; j++) e[j] *= j >= 4 && j < 8 ? film.width / film.aspect : film.width;
    this.screen.matrixWorldNeedsUpdate = true;
    const edge = chapter === "stage" ? Math.abs(progress - 3) : 5 - progress;
    this.screen.material.opacity = Math.min(1, Math.max(0, (0.35 - edge) * 5)) * u.cloudVisibility.value;
  }

  dispose() {
    this.release();
    this.texture.dispose();
    this.screen.geometry.dispose();
    this.screen.material.dispose();
  }
}
