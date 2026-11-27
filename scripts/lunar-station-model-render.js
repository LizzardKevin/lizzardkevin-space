// Loaded temporarily by render-lunar-station-models.py through the Vite app.
// The phase views isolate existing model triangles to illustrate a sequence;
// they do not modify the source GLB or claim to document construction history.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const width = 1800;
const height = 1300;
const mode = new URLSearchParams(location.search).get('mode') ?? 'full';
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(width, height);
renderer.setClearColor(0xffffff, 0);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-142, 142, 102.56, -102.56, 0.1, 1000);
camera.position.set(260, 235, 280);
camera.lookAt(0, 12, 0);
camera.updateProjectionMatrix();

const gltf = await new GLTFLoader().loadAsync('/exhibits/arch_lunar_station/focus_arch_lunar_station.glb');
const root = gltf.scene;
scene.add(root);

function selectGeometry(original) {
  if (mode === 'full' || mode === 'ghost') return original;

  const position = original.getAttribute('position');
  const source = original.index;
  const selected = [];
  for (let i = 0; i < source.count; i += 3) {
    const a = source.getX(i);
    const b = source.getX(i + 1);
    const c = source.getX(i + 2);
    const x = (position.getX(a) + position.getX(b) + position.getX(c)) / 3;
    const z = (position.getZ(a) + position.getZ(b) + position.getZ(c)) / 3;
    const maxRadius = Math.max(...[a, b, c].map((vertex) =>
      Math.hypot(position.getX(vertex), position.getZ(vertex))));
    const core = maxRadius < 38;
    const keep = mode === 'core' ? core : mode === 'life' ? (core || (x > 0 && z >= -110)) : true;
    if (keep) selected.push(a, b, c);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(selected), 1));
  return geometry;
}

root.traverse((object) => {
  if (!object.isMesh) return;
  const glazing = (object.material?.name ?? '').includes('Glaz');
  object.geometry = selectGeometry(object.geometry);
  object.frustumCulled = false;
  object.material = new THREE.MeshBasicMaterial({
    color: glazing ? 0xe9edec : 0xf8f8f6,
    side: THREE.DoubleSide,
    transparent: glazing || mode === 'ghost',
    opacity: mode === 'ghost' ? 0.12 : glazing ? 0.20 : 1,
    depthWrite: !glazing && mode !== 'ghost',
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
  const edges = new THREE.EdgesGeometry(object.geometry, 18);
  const lines = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({
    color: glazing ? 0x8b9592 : 0x353c3b,
    transparent: true,
    opacity: mode === 'ghost' ? 0.2 : glazing ? 0.3 : 0.68,
    depthTest: mode !== 'ghost',
  }));
  lines.renderOrder = 2;
  object.add(lines);
});

renderer.render(scene, camera);
window.__LUNAR_READY__ = true;
