import type { ParticleCacheData } from "../../particles/particleCacheLoader.ts";
import { views } from "../../mobile/cloudSource.ts";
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
  if (id === "arch_lunar_station") return { scale: 1.24, rotationY: -.67, elevation: .3 };
  if (id === "arch_3d_printing_architecture") return { scale: 1.06, rotationY: -.55, elevation: .44 };
  if (id === "arch_the_home_alive") return { scale: 1.08, rotationY: .52, elevation: .43 };
  if (id === "arch_sky_village") return { scale: 1.05, rotationY: .44, elevation: .61 };
  if (id === "arch_waterfront_complex") return { scale: 1.09, rotationY: -.57, elevation: .58 };
  if (id === "game_shenzhen_waters") {
    const [rotationY, elevation] = views[id];
    return { scale: 1.12, rotationY, elevation };
  }
  if (id === "game_detective_study") return { scale: 1.17, rotationY: .24, elevation: .48 };
  return DEFAULT_PARTICLE_PRESENTATION;
}

type TransitionRenderer = {
  prepareTransition(data: ParticleCacheData, presentation: ParticlePresentation): Promise<void>;
  preloadField(data: ParticleCacheData, presentation: ParticlePresentation): Promise<void>;
  cancelPreparedTransition(): void;
  commitTransition(): void;
  startIntro(): void;
  update(dt: number): void;
};

type Connection = { saveData?: boolean; effectiveType?: string; downlink?: number };

function canSpeculate() {
  const connection = (navigator as Navigator & { connection?: Connection }).connection;
  return !document.hidden && !connection?.saveData &&
    !["slow-2g", "2g", "3g"].includes(connection?.effectiveType ?? "") &&
    (connection?.downlink == null || connection.downlink >= 1.5);
}

type Loader = (id: string, signal: AbortSignal, priority: RequestPriority) => Promise<ParticleCacheData>;

/** At most one speculative download or density worker, and only the actual
 * arrow targets. An image/video entry can warm these without starting a GPU. */
export function warmNeighbours(adjacent: (string | undefined)[], load: Loader, renderer?: TransitionRenderer) {
  const ids = [...new Set(adjacent.filter((id): id is string => !!id))].slice(0, 2);
  const controller = new AbortController();
  const { signal } = controller;
  let active: string | undefined;
  let idle: number | undefined;
  let delay: ReturnType<typeof setTimeout> | undefined;
  const run = async () => {
    idle = undefined;
    active = ids.shift();
    if (!active || signal.aborted || !canSpeculate()) return;
    try {
      const data = await load(active, signal, "low");
      if (!signal.aborted && canSpeculate()) await renderer?.preloadField(data, presentationForWork(active));
    } catch {
      // A failed speculative read is silent. A visit will retry normally.
    }
    active = undefined;
    schedule();
  };
  const schedule = () => {
    if (!ids.length || signal.aborted || !canSpeculate()) return;
    // Do not start new work while the visitor is rapidly stepping through items.
    delay = setTimeout(() => {
      if (typeof requestIdleCallback === "function") idle = requestIdleCallback(run, { timeout: 1200 });
      else void run();
    }, 320);
  };
  schedule();
  return (promoted?: string) => {
    clearTimeout(delay);
    if (idle !== undefined) cancelIdleCallback(idle);
    controller.abort();
    if (active && active !== promoted) renderer?.cancelPreparedTransition();
  };
}


export class WorkParticleSession {
  private generation = 0;
  private disposed = false;
  private loadController: AbortController | null = null;
  private stopWarm?: ReturnType<typeof warmNeighbours>;
  private commits: Promise<void> = Promise.resolve();
  private displayed?: string;
  private renderer: TransitionRenderer;
  private load: Loader;
  private initialized: Promise<unknown>;
  private notify: (id: string, state: "pending" | "ready" | "failed", message?: string) => void;
  constructor(
    renderer: TransitionRenderer,
    load: Loader,
    initialized: Promise<unknown>,
    notify: (id: string, state: "pending" | "ready" | "failed", message?: string) => void,
  ) { this.renderer = renderer; this.load = load; this.initialized = initialized; this.notify = notify; }

  request(id: string, adjacent: (string | undefined)[] = []) {
    if (this.disposed) return;
    if (this.loadController && !this.stopWarm) this.renderer.cancelPreparedTransition();
    this.loadController?.abort();
    const controller = new AbortController();
    this.loadController = controller;
    const generation = ++this.generation;
    const current = () => !this.disposed && generation === this.generation;
    const neighbours = adjacent.filter(key => key && key !== id);
    // Touch the return target before a cache miss can evict it.
    if (neighbours[1] && neighbours[1] === this.displayed) neighbours.reverse();
    this.notify(id, "pending");

    // Join a neighbour's transfer before dropping its background subscription.
    const data = this.displayed === id ? null : this.load(id, controller.signal, "high");
    this.stopWarm?.(id);
    this.stopWarm = undefined;
    const failed = (error: unknown) => {
      if (!current()) return;
      this.renderer.cancelPreparedTransition();
      this.notify(id, "failed", error instanceof Error ? error.message : String(error));
    };
    void Promise.all([this.initialized, data]).then(([, loaded]) => {
      if (!current()) return;
      this.commits = this.commits.then(async () => {
        if (!current()) return;
        if (loaded) {
          await this.renderer.prepareTransition(loaded, presentationForWork(id));
          if (!current()) return;
          if (this.displayed) this.renderer.commitTransition();
          else this.renderer.startIntro();
          this.displayed = id;
        }
        this.renderer.update(0);
        this.notify(id, "ready");
        this.stopWarm = warmNeighbours(neighbours, this.load, this.renderer);
      }).catch(failed);
    }).catch(failed);
  }

  pause() {
    this.generation++;
    this.stopWarm?.();
    this.stopWarm = undefined;
    this.loadController?.abort();
    this.loadController = null;
    this.renderer.cancelPreparedTransition();
  }

  dispose() {
    this.disposed = true;
    this.pause();
  }
}
