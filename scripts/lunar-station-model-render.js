// Loaded temporarily by render-lunar-station-models.py through the Vite app.
// The phase views isolate existing model triangles to illustrate a sequence;
// they do not modify the source GLB or claim to document construction history.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const params = new URLSearchParams(location.search);
const mode = params.get('mode') ?? 'full';
const layer = params.get('layer');
const sourceMaterial = params.get('sourceMaterial') === '1';
const elevation = mode.startsWith('elevation-');
const width = elevation ? 2000 : 1800;
const height = elevation ? 565 : 1300;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(width, height);
renderer.setClearColor(0xffffff, 0);
if (sourceMaterial) renderer.setClearColor(0x25282b, 1);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
if (sourceMaterial) {
  scene.add(new THREE.AmbientLight(0xffffff, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(150, 260, 190);
  scene.add(key);
}
const halfWidth = elevation ? 110 : (mode === 'core' || mode === 'interface-core') ? 105
  : mode === 'interface-connection' ? 105 : mode === 'interface-sector' ? 142 : 200;
const halfHeight = halfWidth * height / width;
const camera = new THREE.OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, 0.1, 1000);
if (mode === 'elevation-y') {
  camera.position.set(10, 26.2, 400);
  camera.lookAt(10, 26.2, 0);
} else if (mode === 'elevation-x') {
  camera.position.set(-400, 26.2, -9);
  camera.lookAt(0, 26.2, -9);
} else {
  const target = mode === 'interface-core' ? new THREE.Vector3(0, 24, 0)
    : mode === 'interface-connection' ? new THREE.Vector3(31, 20, -31)
    : mode === 'interface-sector' ? new THREE.Vector3(52, 20, -52)
    : new THREE.Vector3(0, 12, 0);
  camera.position.copy(target).add(new THREE.Vector3(260, 223, 280));
  camera.lookAt(target);
}
camera.updateProjectionMatrix();

const gltf = await new GLTFLoader().loadAsync(params.get('model') ?? '/exhibits/arch_lunar_station/focus_arch_lunar_station.glb');
const root = gltf.scene;
scene.add(root);

function selectGeometry(original, objectName) {
  if (mode === 'full' || mode === 'ghost' || elevation) return original;

  const position = original.getAttribute('position');
  const source = original.index;
  const selected = [];
  for (let i = 0; i < source.count; i += 3) {
    const a = source.getX(i);
    const b = source.getX(i + 1);
    const c = source.getX(i + 2);
    const maxRadius = Math.max(...[a, b, c].map((vertex) =>
      Math.hypot(position.getX(vertex), position.getZ(vertex))));
    const minRadius = Math.min(...[a, b, c].map((vertex) =>
      Math.hypot(position.getX(vertex), position.getZ(vertex))));
    const inEcology = [a, b, c].every((vertex) => position.getX(vertex) >= 0 && position.getZ(vertex) <= 0);
    const inRightHalf = [a, b, c].every((vertex) => position.getX(vertex) >= 0);
    const core = maxRadius < 38;
    const roof = objectName.toLowerCase().includes('other') && maxRadius < 32
      && [a, b, c].every((vertex) => position.getY(vertex) > 50.7);
    const keep = mode === 'full-cut' ? !roof
      : mode === 'core' ? core
      : mode === 'interface-core' ? core && !roof
      : mode === 'life' ? (core || inRightHalf)
      : mode === 'interface-connection' ? inEcology && minRadius >= 30 && maxRadius <= 58
      : mode === 'interface-sector' ? inEcology && minRadius >= 48 && maxRadius <= 110
      : true;
    if (keep) selected.push(a, b, c);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(selected), 1));
  return geometry;
}

root.traverse((object) => {
  if (!object.isMesh) return;
  if (layer && !object.name.toLowerCase().includes(layer.toLowerCase())) {
    object.visible = false;
    return;
  }
  const glazing = (object.material?.name ?? '').includes('Glaz');
  object.geometry = selectGeometry(object.geometry, object.name);
  object.frustumCulled = false;
  if (sourceMaterial) return;
  object.material = new THREE.MeshBasicMaterial({
    color: glazing ? 0xd1e4e8 : 0xf8f8f6,
    side: THREE.DoubleSide,
    transparent: glazing || mode === 'ghost',
    opacity: mode === 'ghost' ? 0.12 : glazing ? 0.38 : 1,
    depthWrite: !glazing && mode !== 'ghost',
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
  const edges = new THREE.EdgesGeometry(object.geometry, 18);
  const lines = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({
    color: glazing ? 0x647f88 : 0x353c3b,
    transparent: true,
    opacity: mode === 'ghost' ? 0.2 : glazing ? 0.65 : 0.68,
    depthTest: mode !== 'ghost',
  }));
  lines.renderOrder = 2;
  object.add(lines);
});

renderer.render(scene, camera);
window.__LUNAR_READY__ = true;
