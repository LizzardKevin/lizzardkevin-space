type DisposableRenderer = { dispose: () => void };
type CanvasConnection = { isConnected: boolean };

/** A second R3F configure call can arrive while the canvas is still acquiring its device. */
export function getCanvasRenderer<Renderer>(
  initializations: WeakMap<HTMLCanvasElement, Promise<Renderer>>,
  canvas: HTMLCanvasElement,
  initialize: () => Promise<Renderer>,
): Promise<Renderer> {
  const existing = initializations.get(canvas);
  if (existing) return existing;
  const initialization = initialize();
  initializations.set(canvas, initialization);
  return initialization;
}

export function createPendingRendererInitialization<Renderer>(): Promise<Renderer> {
  return new Promise<Renderer>(() => undefined);
}

export function reportRendererInitializationErrorIfMounted(
  isMounted: () => boolean,
  reportError: (error: unknown) => void,
  error: unknown,
) {
  if (!isMounted()) return false;
  reportError(error);
  return true;
}

export function disposeRendererIfCanvasDetached(
  renderer: DisposableRenderer,
  canvas: CanvasConnection,
) {
  if (canvas.isConnected) return false;
  renderer.dispose();
  return true;
}

export function bridgeRendererInitialization<Renderer>(
  initialization: Promise<Renderer>,
  onError: (error: unknown) => void,
): Promise<Renderer> {
  return initialization.catch((error) => {
    try {
      onError(error);
    } catch {
      // The bridge must keep R3F pending even if an error reporter itself fails.
    }
    return createPendingRendererInitialization<Renderer>();
  });
}
