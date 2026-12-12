type Disposable = {
  dispose: () => void;
};

type OwnedRttTextureNode = {
  renderTarget?: Disposable | null;
  _quadMesh?: { material?: Disposable | null } | null;
};

export type GalleryPipelineResources = {
  pipeline: Disposable;
  bloomNode?: Disposable | null;
  fxaaInput?: OwnedRttTextureNode | null;
  occlusionNode?: Disposable | null;
  occlusionNoise?: Disposable | null;
};

/** Release the current effects. The gallery owns the longer-lived scene pass. */
export function disposeGalleryPipelineResources(resources: GalleryPipelineResources): void {
  resources.pipeline.dispose();
  resources.fxaaInput?._quadMesh?.material?.dispose();
  resources.fxaaInput?.renderTarget?.dispose();
  resources.bloomNode?.dispose();
  resources.occlusionNode?.dispose();
  resources.occlusionNoise?.dispose();
}
