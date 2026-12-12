import type { ParticleCacheData } from "../../particles/particleCacheLoader.ts";
import { DEFAULT_PARTICLE_PRESENTATION, type ParticlePresentation } from "../../particles/particlePresentation.ts";

const UABB_PRESENTATION: ParticlePresentation = { scale: 1.5, rotationY: Math.PI };
const MONGOLIA_PRESENTATION: ParticlePresentation = { scale: 1.25, rotationY: -Math.PI / 6 };
const ANTARCTIC_PRESENTATION: ParticlePresentation = { scale: 1.25, rotationY: Math.PI / 2.5, elevation: 0.45 };
const VOICES_PRESENTATION: ParticlePresentation = { scale: 1.08, rotationY: -Math.PI / 5, elevation: 0.55 };

function presentationForWork(id: string): ParticlePresentation {
  if (id === "arch_uabb_exhibit") return UABB_PRESENTATION;
  if (id === "arch_mongolia_new_city") return MONGOLIA_PRESENTATION;
  if (id === "arch_antarctic_station") return ANTARCTIC_PRESENTATION;
  if (id === "arch_sovereignty_of_voices") return VOICES_PRESENTATION;
  if (id === "arch_lunar_station") return { scale: 1.24, rotationY: .35, elevation: .49 };
  if (id === "arch_3d_printing_architecture") return { scale: 1.06, rotationY: -.55, elevation: .44 };
  if (id === "arch_the_home_alive") return { scale: 1.08, rotationY: .52, elevation: .43 };
  if (id === "arch_sky_village") return { scale: 1.05, rotationY: .44, elevation: .61 };
  if (id === "arch_storyline_studio") return { scale: 1, rotationY: 1.85, elevation: .21 };
  if (id === "arch_waterfront_complex") return { scale: 1.09, rotationY: -.57, elevation: .58 };
  if (id === "game_shenzhen_waters") return { scale: 1.07, rotationY: -.48, elevation: .32 };
  if (id === "game_detective_study") return { scale: 1.17, rotationY: .24, elevation: .48 };
  return DEFAULT_PARTICLE_PRESENTATION;
}

type TransitionRenderer = {
  whenSettled(): Promise<void>;
  prepareTransition(data: ParticleCacheData, presentation: ParticlePresentation): Promise<void>;
  cancelPreparedTransition(): void;
  startIntro(): void;
  update(dt: number): void;
};

/** Latest request wins; GPU mutations are serial even when fetches finish out of order. */
export class WorkParticleSession {
  private generation = 0;
  private disposed = false;
  private loadController: AbortController | null = null;
  private commits: Promise<void> = Promise.resolve();
  private renderer: TransitionRenderer;
  private load: (id: string, signal: AbortSignal) => Promise<ParticleCacheData>;
  private initialized: Promise<unknown>;
  private notify: (id: string, state: "pending" | "ready" | "failed", message?: string) => void;
  constructor(
    renderer: TransitionRenderer,
    load: (id: string, signal: AbortSignal) => Promise<ParticleCacheData>,
    initialized: Promise<unknown>,
    notify: (id: string, state: "pending" | "ready" | "failed", message?: string) => void,
  ) { this.renderer = renderer; this.load = load; this.initialized = initialized; this.notify = notify; }

  request(id: string) {
    if (this.disposed) return;
    this.loadController?.abort();
    const controller = new AbortController();
    this.loadController = controller;
    const generation = ++this.generation;
    const current = () => !this.disposed && generation === this.generation;
    this.notify(id, "pending");
    void Promise.all([this.initialized, this.load(id, controller.signal)]).then(([, data]) => {
      if (!current()) return;
      this.commits = this.commits.then(async () => {
        await this.renderer.whenSettled();
        if (!current()) return;
        await this.renderer.prepareTransition(data, presentationForWork(id));
        if (!current()) { this.renderer.cancelPreparedTransition(); return; }
        // Compilation and the last outgoing zero-opacity frame are independent
        // conditions. No duration timer can stand in for either completion.
        await this.renderer.whenSettled();
        if (!current()) { this.renderer.cancelPreparedTransition(); return; }
        this.renderer.startIntro();
        this.renderer.update(0);
        this.notify(id, "ready");
      }).catch(error => {
        this.renderer.cancelPreparedTransition();
        if (current()) this.notify(id, "failed", error instanceof Error ? error.message : String(error));
      });
    }).catch(error => {
      if (current()) this.notify(id, "failed", error instanceof Error ? error.message : String(error));
    });
  }

  dispose() { this.disposed = true; this.generation++; this.loadController?.abort(); }
}
