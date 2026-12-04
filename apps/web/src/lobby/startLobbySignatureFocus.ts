import {
  FramebufferTexture, LinearFilter, Mesh, MeshToonMaterial, PerspectiveCamera, PlaneGeometry,
  Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderer, type BufferGeometry,
} from "three";

// The lobby camera sees layer 0. The crop camera sees just the signature and the lobby lights.
export const SIGNATURE_CAPTURE_LAYER = 1;

export function createLobbySignatureFocus() {
  const texture = new FramebufferTexture(768, 192);
  texture.minFilter = texture.magFilter = LinearFilter;
  const cropCamera = new PerspectiveCamera();
  const bounds = new Vector4();
  const sampleBounds = new Vector4();
  const viewportBefore = new Vector4();
  const scissorBefore = new Vector4();
  const corner = new Vector3();
  const step = new Vector2();
  const material = new ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      source: { value: texture }, bounds: { value: bounds }, sampleBounds: { value: sampleBounds },
      blurStep: { value: step }, opacity: { value: 1 },
    },
    vertexShader: `
      uniform vec4 bounds;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(mix(bounds.xy, bounds.zw, uv), 0.0, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D source;
      uniform vec4 sampleBounds;
      uniform vec2 blurStep;
      uniform float opacity;
      varying vec2 vUv;
      float weight(int i) {
        return i == 0 ? 0.4 : (abs(i) == 1 ? 0.24 : 0.06);
      }
      void main() {
        vec4 sum = vec4(0.0);
        for (int y = -2; y <= 2; y++) {
          for (int x = -2; x <= 2; x++) {
            vec2 point = clamp(vUv + vec2(float(x), float(y)) * blurStep, 0.0, 1.0);
            sum += weight(x) * weight(y) * texture2D(source, mix(sampleBounds.xy, sampleBounds.zw, point));
          }
        }
        gl_FragColor = vec4(sum.rgb / max(sum.a, 0.00001), sum.a * opacity);
      }`,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.name = "LIZZARDKEVIN focus";
  quad.frustumCulled = false;
  quad.renderOrder = 1;
  quad.visible = false;

  function clear(word: Mesh) {
    word.layers.set(0);
    if (quad.visible) texture.dispose();
    quad.visible = false;
  }

  function render(
    renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera,
    word: Mesh<BufferGeometry, MeshToonMaterial>, width: number, height: number,
    radius: number, alpha: number,
  ) {
    const box = word.geometry.boundingBox;
    if (!box || !word.visible || radius < 0.35 || width <= 0 || height <= 0) {
      clear(word);
      return;
    }
    word.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    bounds.set(Infinity, Infinity, -Infinity, -Infinity);
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
        .applyMatrix4(word.matrixWorld).project(camera);
      bounds.x = Math.min(bounds.x, corner.x);
      bounds.y = Math.min(bounds.y, corner.y);
      bounds.z = Math.max(bounds.z, corner.x);
      bounds.w = Math.max(bounds.w, corner.y);
    }
    const padding = radius * 3 + 2;
    bounds.x -= 2 * padding / width;
    bounds.z += 2 * padding / width;
    bounds.y -= 2 * padding / height;
    bounds.w += 2 * padding / height;
    const cropWidth = (bounds.z - bounds.x) * width / 2;
    const cropHeight = (bounds.w - bounds.y) * height / 2;
    cropCamera.copy(camera, false);
    cropCamera.setViewOffset(width, height, (bounds.x + 1) * width / 2, (1 - bounds.w) * height / 2, cropWidth, cropHeight);
    cropCamera.layers.set(SIGNATURE_CAPTURE_LAYER);
    word.layers.set(SIGNATURE_CAPTURE_LAYER);
    // Capture display pixels after the same fog and tone mapping as the final mesh.
    // The normal scene draw immediately replaces this temporary scissored rectangle.
    const tileWidth = Math.min(768, renderer.domElement.width);
    const tileHeight = Math.min(192, renderer.domElement.height);
    if (texture.image.width !== tileWidth || texture.image.height !== tileHeight) {
      texture.dispose();
      texture.image.width = tileWidth;
      texture.image.height = tileHeight;
      texture.needsUpdate = true;
    }
    const pixelRatio = renderer.getPixelRatio();
    // Downsample to the width of a blur tap so fine strokes soften without repeated edges.
    const pixelsPerTexel = Math.max(radius, 1 / pixelRatio);
    const columns = Math.min(tileWidth, Math.ceil(cropWidth / pixelsPerTexel));
    const rows = Math.min(tileHeight, Math.ceil(cropHeight / pixelsPerTexel));
    sampleBounds.set(0.5 / tileWidth, 0.5 / tileHeight, (columns - 0.5) / tileWidth, (rows - 0.5) / tileHeight);
    renderer.getViewport(viewportBefore);
    renderer.getScissor(scissorBefore);
    const scissorTestBefore = renderer.getScissorTest();
    word.material.opacity = 1;
    try {
      renderer.setViewport(0, 0, columns / pixelRatio, rows / pixelRatio);
      renderer.setScissor(0, 0, columns / pixelRatio, rows / pixelRatio);
      renderer.setScissorTest(true);
      renderer.render(scene, cropCamera);
      renderer.copyFramebufferToTexture(texture);
    } finally {
      renderer.setViewport(viewportBefore);
      renderer.setScissor(scissorBefore);
      renderer.setScissorTest(scissorTestBefore);
      word.material.opacity = alpha;
    }
    step.set(radius / cropWidth, radius / cropHeight);
    material.uniforms.opacity.value = alpha;
    quad.visible = true;
  }

  return {
    quad, render,
    dispose() {
      quad.geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
