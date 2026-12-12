import assert from "node:assert/strict";
import { readProjectFile } from "../helpers/projectPaths.mjs";
import "../space/visual-system.contract-test.mjs";

const desktop = readProjectFile("apps/web/src/pages/SpaceDesktopExperience.tsx");
const canvasHost = readProjectFile("apps/web/src/space/SpaceCanvasHost.tsx");
const canvasStatus = readProjectFile("apps/web/src/space/spaceCanvasStatus.ts");
const session = readProjectFile("apps/web/src/space/SpaceSession.tsx");
const hud = readProjectFile("apps/web/src/space/SpaceHud.tsx");
const factory = readProjectFile("apps/web/src/rendering/createWebGPURenderer.ts");
const pipeline = readProjectFile("apps/web/src/rendering/GalleryRenderPipeline.tsx");
const pipelineLifecycle = readProjectFile("apps/web/src/rendering/galleryPipelineLifecycle.ts");
const topbar = readProjectFile("apps/web/src/components/TopBar.tsx");

assert.equal((canvasHost.match(/<Canvas\b/g) ?? []).length, 1, "production SPACE must have one main Canvas owner");
assert.equal((session.match(/<Physics\b/g) ?? []).length, 1, "production SPACE must have one Physics owner");
assert.equal((session.match(/<SpaceScene\b/g) ?? []).length, 1, "production SPACE must have one SpaceScene owner");
assert.doesNotMatch(desktop + canvasHost + session, /FullSpaceRuntime|SimplifiedSpaceRuntime/);
assert.doesNotMatch(canvasHost, /isWebGPUSupported|navigator\.gpu/);
assert.match(canvasHost, /const canvasDpr = [\s\S]*?adaptiveDpr\.value[\s\S]*?: resolveRendererDpr\(resolvedProfile\)/);
assert.match(canvasHost, /dpr=\{canvasDpr\}/);
assert.match(canvasHost, /onAdaptiveDprChange=\{handleAdaptiveDprChange\}/);
assert.match(canvasHost, /switchRendererProfileState\(/);
assert.match(canvasHost, /resolvedProfile \? \(/, "scene must wait until the actual backend resolves");
assert.match(
  session,
  /profile\.postProcessing \|\| motionBlurEnabled \|\| quality\.post\.ambientOcclusion\.enabled \|\| quality\.post\.exhibitFocus\.enabled \? \([\s\S]*?<GalleryRenderPipeline/,
  "ambient occlusion or exhibit focus also mounts the pipeline in the simplified profile",
);
assert.match(session, /<GalleryAtmosphere\s*\/>/);
assert.doesNotMatch(session, /profile\.expensiveLeaves\.galleryAtmosphere/);
assert.match(canvasHost, /resolvedProfile\.shadows && useShadows/);
assert.match(factory, /requestedProfile/);
assert.match(factory, /onResolved/);
assert.doesNotMatch(factory, /requestAdapter|logWebGPUAdapterInfo/);
assert.match(
  factory,
  /disposeRendererIfCanvasDetached\(renderer, props\.canvas\)/,
  "a renderer that resolves after its Canvas unmounts must be disposed before returning to R3F",
);
assert.match(factory, /antialias: ENABLE_GALLERY_RENDERER_ANTIALIAS/);
assert.match(
  pipeline,
  /disposeGalleryPipelineResources\(\{[\s\S]*pipeline,[\s\S]*bloomNode:[\s\S]*fxaaInput:/,
  "every owned post-processing resource must be disposed on unmount",
);
assert.match(pipelineLifecycle, /pipeline\.dispose\(\)/);
assert.match(pipelineLifecycle, /fxaaInput\?\.renderTarget\?\.dispose\(\)/);
assert.match(pipelineLifecycle, /bloomNode\?\.dispose\(\)/);
assert.match(pipeline, /useLayoutEffect\(\(\) => \(\) => scenePass\.dispose\(\), \[scenePass\]\)/,
  "the scene pass survives effect changes and must be released with the scene");
assert.match(pipeline, /motionBlur\.value = motionBlurEnabled/);
assert.doesNotMatch(pipeline.slice(pipeline.indexOf("new RenderPipeline(gl)"), pipeline.indexOf("useLayoutEffect(() => () => scenePass.dispose")),
  /\bmotionBlurEnabled\b/, "toggle blur through the shader uniform, without recreating all render targets");
assert.match(session, /<Suspense fallback=\{<GalleryLoadingFrame \/>\}>/);
assert.match(session, /function GalleryLoadingFrame\(\) \{\s*useFrame\(\(\) => undefined, 1\)/,
  "do not render an extra full-size framebuffer while the gallery is loading");
assert.doesNotMatch(pipeline, /scene\.dispose|material\.dispose|useGLTF/, "pipeline cleanup must not dispose shared assets");
assert.match(topbar, /setQualityPreset/);
assert.match(topbar, /qualityPreset === "full"/);
assert.match(topbar, /qualityPreset === "simplified"/);
assert.doesNotMatch(topbar, /toggleAntialias|type="checkbox"/);
assert.match(canvasHost, /bridgeRendererInitialization\(/);
assert.match(canvasHost, /gl=\{\(props\) => getCanvasRenderer\(canvasRenderers\.current, props\.canvas/,
  "concurrent R3F configuration must share the renderer for the same gallery canvas");
assert.match(canvasHost, /const \[view\] = useState\([\s\S]*?return \{ camera, scene: new Scene\(\) \};[\s\S]*?camera=\{view\.camera\} scene=\{view\.scene\}/,
  "keep one camera and scene per gallery canvas so a late configure cannot replace the sized camera");
assert.match(canvasHost, /reportRendererInitializationErrorIfMounted\(/);
assert.doesNotMatch(
  readProjectFile("apps/web/src/rendering/rendererLifecycle.ts"),
  /const PENDING_RENDERER_INITIALIZATION/,
);
assert.match(canvasHost, /resolveSpaceCanvasStatus\(rendererRuntime/);
assert.match(canvasStatus, /const error = scopeMatches \? runtime\.error : null/);
assert.match(canvasHost, /<SpaceCanvasSurfaceSlot status=\{status\} renderSurfaces=\{renderSurfaces\}/);
assert.doesNotMatch(canvasHost, /onProfileResolved|onRendererError/);
assert.doesNotMatch(desktop, /setResolvedProfile|setRendererError/);
assert.match(hud, /rendererFailed \? <WebGPUUnavailable/);
assert.match(hud, /role="status"[\s\S]*t\("space\.loading"\)/);

console.log("renderer runtime profile contract tests passed");
