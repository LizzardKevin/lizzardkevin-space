import {
  Color, DepthTexture, DoubleSide, LinearMipmapLinearFilter, LinearSRGBColorSpace, Matrix4, Mesh, NoBlending, NoToneMapping, OrthographicCamera,
  RenderTarget, Vector2, WebGLCoordinateSystem, type Camera, type Texture,
} from "three";
import { NodeMaterial, QuadMesh, type RenderPipeline, type WebGPURenderer } from "three/webgpu";
import { attribute, float, Fn, If, log2, Loop, max, mix, select, smoothstep, texture, uniform, uniformArray, uv, varying, vec2, vec3, vec4 } from "three/tsl";
import { buildCorridorShell, FOCUS_RANGE } from "./corridorShards.ts";
import { createCorridorView } from "./corridorView.ts";
import { createCorridorLight } from "./corridorLight.ts";
import { createCorridorCode } from "./corridorCode.ts";
import { CORRIDOR_LOCK, CORRIDOR_MOVEMENT, easePassage, PASSAGE_MS, type GalleryArrival } from "./galleryPassageMotion.ts";

// The display transform is already in the captured frame. Keep all assembly passes in display values.
const PAPER = new Color(245 / 255, 244 / 255, 238 / 255);

function createAssembly(renderer: WebGPURenderer, eye: Camera, source: Texture, width: number, height: number) {
  const depth = new DepthTexture(width, height);
  const shards = new RenderTarget(width, height, {
    minFilter: LinearMipmapLinearFilter, generateMipmaps: true, depthTexture: depth,
  });
  const shell = buildCorridorShell(width / height);
  const daylight = createCorridorLight(shards.texture, width / height);
  const camera = new OrthographicCamera();
  const material = new NodeMaterial();
  const point = attribute<"vec3">("position", "vec3");
  const projected = attribute<"vec3">("sourceCoord", "vec3");
  const finish = attribute<"vec4">("finish", "vec4");
  const updateView = createCorridorView(eye);
  const view = uniform(new Matrix4());
  const time = uniform(0);
  const code = createCorridorCode(shell.glyphs, source, view, time, width / height, depth, renderer.coordinateSystem === WebGLCoordinateSystem);
  const seat = attribute<"float">("reveal", "float");
  const backing = point.z.greaterThan(5);
  const placed = select(backing, point, view.mul(vec4(point, 1)).xyz);
  const home = vec3(projected.xy.mul(2).sub(projected.z).mul(vec2(1, -1)), projected.z);
  const samplePoint = varying(select(backing, home, view.mul(vec4(home, 1)).xyz));
  const sampleUv = samplePoint.xy.div(max(float(.001), samplePoint.z)).mul(vec2(.5, -.5)).add(.5);
  const face = texture(source, sampleUv, 0).rgb;
  material.vertexNode = vec4(placed.xy, placed.z.mul(.995).sub(.025), placed.z);
  const shine = max(float(0), finish.z.sub(FOCUS_RANGE)).mul(1.1);
  const stone = mix(face, vec3(.97, .95, .9), finish.y).mul(finish.x);
  material.fragmentNode = Fn(() => {
    time.lessThan(seat).discard();
    const seam = smoothstep(0, .018, time.sub(seat)).oneMinus().mul(seat.sign());
    const lit = mix(stone, vec3(1, .98, .88), shine).add(vec3(.28, .63, .72).mul(seam));
    return vec4(mix(vec3(PAPER.r, PAPER.g, PAPER.b), lit, finish.w), finish.z);
  })();
  material.blending = NoBlending;
  material.side = DoubleSide;
  const mesh = new Mesh(shell.geometry, material);
  mesh.frustumCulled = false;
  mesh.name = "Arrival fragments";

  // The alpha channel carries the focus pull. Reuse the disc aperture of the lobby title.
  const maxRadius = uniform(0);
  const settled = uniform(0);
  const texel = uniform(new Vector2(1 / width, 1 / height));
  const samples = Array.from({ length: 20 }, (_, i) => {
    const angle = i * 2.399963;
    return new Vector2(Math.cos(angle), Math.sin(angle)).multiplyScalar(Math.sqrt((i + .5) / 20));
  });
  const disk = uniformArray<"vec2">(samples);
  // Fade onto the already antialiased, full-resolution frame in the canvas.
  const composite = new NodeMaterial();
  composite.depthWrite = false;
  composite.depthTest = false;
  composite.transparent = true;
  composite.fragmentNode = Fn(() => {
    const center = uv();
    const result = texture(shards.texture, center, .42).rgb.toVar();
    If(maxRadius.greaterThan(.35), () => {
      const blur = texture(shards.texture, center, 3).a.div(FOCUS_RANGE).saturate();
      const radius = max(float(.82), maxRadius.mul(blur.mul(.95).add(.05)));
      const level = log2(max(float(1), radius.mul(.38)));
      const sum = vec3(0).toVar();
      Loop(samples.length, ({ i }) => {
        const tap = center.add(disk.element(i).mul(texel).mul(radius));
        sum.addAssign(texture(shards.texture, tap, level).rgb);
      });
      result.assign(sum.div(samples.length));
    });
    return vec4(daylight.illuminate(center, result), settled.oneMinus());
  })();
  const lens = new QuadMesh(composite);

  return {
    source,
    draw(t: number) {
      const previous = renderer.getRenderTarget();
      const { autoClear, toneMapping, outputColorSpace } = renderer;
      try {
        const travel = updateView(view.value);
        daylight.update(view.value, t);
        time.value = t;
        shell.update(t, Math.max(travel, easePassage(.62, CORRIDOR_LOCK, t)));
        maxRadius.value = height * .033 * (1 - easePassage(.26, .88, t));
        settled.value = easePassage(CORRIDOR_LOCK, .96, t);
        renderer.setRenderTarget(shards);
        renderer.render(mesh, camera);
        renderer.setRenderTarget(previous);
        renderer.autoClear = false;
        renderer.toneMapping = NoToneMapping;
        renderer.outputColorSpace = LinearSRGBColorSpace;
        lens.render(renderer);
        if (t < CORRIDOR_LOCK) renderer.render(code.mesh, camera);
      } finally {
        renderer.setRenderTarget(previous);
        renderer.autoClear = autoClear;
        renderer.toneMapping = toneMapping;
        renderer.outputColorSpace = outputColorSpace;
      }
    },
    dispose() {
      composite.dispose();
      code.dispose();
      material.dispose();
      shell.geometry.dispose();
      shards.dispose();
    },
  };
}

/** Capture once under the cover. Refresh the plate from the live camera as soon as it can move. */
export function createCorridorArrival(renderer: WebGPURenderer, eye: Camera, arrival: GalleryArrival) {
  const { device } = renderer.backend as { device?: { queue: { onSubmittedWorkDone(): Promise<void> } } };
  let assembly: ReturnType<typeof createAssembly> | undefined;
  let lastWidth = 0, lastHeight = 0;
  let elapsed = 0;
  let lastFrame: number | null = null;
  let disposed = false;
  let pending = false;
  let staged = false;
  let moving = false;
  let live = false;
  let stopSound: (() => void) | undefined;

  // On a cold WebGPU start the first command buffer can still be compiling when
  // render() returns. Fence the two handoffs only, never the moving frames.
  function waitForSubmission() {
    if (!device) return;
    pending = true;
    void device.queue.onSubmittedWorkDone().then(
      () => { pending = false; },
      (error) => { if (!disposed) arrival.onError(error); },
    );
  }

  return {
    render(pipeline: RenderPipeline, source: Texture, size: Vector2) {
      if (size.x < 1 || size.y < 1 || document.hidden) return;
      if (live) {
        pipeline.render();
        if (!pending) arrival.onLiveFrame();
        return;
      }
      if (pending) return;
      if (!staged) {
        // The depth pass finalizes its lighting bindings on the frame after
        // the shadow texture is allocated. Keep that work under the paper field.
        pipeline.render();
        staged = true;
        return;
      }
      if (lastFrame !== null) {
        const now = performance.now();
        elapsed += Math.min(80, now - lastFrame);
        lastFrame = now;
      }
      if (elapsed >= PASSAGE_MS) {
        pipeline.render();
        live = true;
        waitForSubmission();
        return;
      }
      const scale = Math.min(1, 1920 / size.x, 1080 / size.y);
      const width = Math.max(1, Math.round(size.x * scale));
      const height = Math.max(1, Math.round(size.y * scale));
      const progress = elapsed / PASSAGE_MS;
      if (!assembly || assembly.source !== source || width !== lastWidth || height !== lastHeight) {
        assembly?.dispose();
        // Borrow the existing display texture without redirecting the world renderer.
        pipeline.render();
        assembly = createAssembly(renderer, eye, source, width, height);
        lastWidth = width;
        lastHeight = height;
        assembly.draw(progress);
        waitForSubmission();
        // Only the initial plate needs a second draw before revealing. Resizing
        // mid-flight must still deliver the movement milestone on this frame.
        if (lastFrame === null) return;
      } else {
        if (progress >= CORRIDOR_MOVEMENT) pipeline.render();
        assembly.draw(progress);
      }
      if (lastFrame === null) {
        lastFrame = performance.now();
        stopSound = arrival.onFirstFrame();
      }
      if (!moving && progress >= CORRIDOR_MOVEMENT) {
        moving = true;
        arrival.onMovementReady();
      }
    },
    dispose() {
      disposed = true;
      stopSound?.();
      assembly?.dispose();
    },
  };
}
