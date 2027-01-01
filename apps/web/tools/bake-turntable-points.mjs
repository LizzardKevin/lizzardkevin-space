// Offline only. The 376 x 390 angle sheets and their larger home poster
// share these calibrated cameras. Each row is one camera distance (mm) and
// the projected pivot (pixels), measured from the sheet's original anchors.
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { MeshoptDecoder } from "meshoptimizer/decoder";

const frames = [
  [2335.17,201.86,168.05], [2317.87,199.03,168.78], [2304.61,196.06,169.64],
  [2290.25,195.25,170.54], [2276.92,196.03,171.41], [2262.67,196.41,170.29],
  [2104.19,189.26,168.4], [1941.14,179.85,166.26], [1781.86,169.32,163.34],
  [1796.7,165.83,160.96], [1810.83,163.14,158.74], [1825.78,161.58,156.88],
  [1838.92,161.53,155.35], [1852.14,162.5,154.32], [1866.96,164.12,153.74],
  [1879.18,167.26,153.46], [1894.39,173.73,153.19], [2366.84,201.21,169.51],
  [2336.6,198.6,170.99], [2315.81,195.95,172.28], [2298.3,194.76,173.66],
  [2282.93,195.37,174.87], [2270.91,195.77,173.55], [2105.28,188.76,171.44],
  [1945.53,179.13,169.02], [1790.64,168.49,165.55], [1811.81,165.33,161.62],
  [1827.45,162.91,158.05], [1840.93,161.65,155.17], [1857.08,161.8,152.71],
  [1870.26,162.79,151.05], [1884.01,164.47,149.9], [1898.67,167.57,149.6],
  [1911.7,173.21,148.98], [2473.39,200.46,169.56], [2433.64,198.23,171.3],
  [2399.59,195.68,173.52], [2386.28,194.2,175.58], [2368.31,194.83,177.16],
  [2356.56,195.45,175.51], [2190.78,188.18,173.25], [2029.61,178.92,169.64],
  [1882.24,168.91,165.8], [1907.52,166.31,161.43], [1923.59,164.24,157.37],
  [1938.32,163.45,154.01], [1951.91,163.63,151.07], [1968.15,164.67,148.86],
  [1981.62,166.1,147.35], [1997.07,168.76,146.61], [2010.2,172.68,145.85],
];

const file = name => new URL("../src/mobile/" + name, import.meta.url);
const bytes = gunzipSync(readFileSync(file("cabinet.bin")));
const [count, solid, glass, size, outline] = new Uint32Array(bytes.buffer, bytes.byteOffset, 5);
const slots = bytes.subarray(20+outline*4, 20+outline*4+count);
const offset = 20+outline*4+count;
const xyz = new Int16Array(count*8), indices = new Uint32Array(solid+glass);
await MeshoptDecoder.ready;
MeshoptDecoder.decodeVertexBuffer(new Uint8Array(xyz.buffer), count, 16, bytes.subarray(offset, offset+size));
MeshoptDecoder.decodeIndexBuffer(new Uint8Array(indices.buffer), indices.length, 4, bytes.subarray(offset+size));

const scale = 2, width = 376*scale, height = 390*scale;
const px = new Float32Array(count), py = new Float32Array(count), inv = new Float32Array(count);
function rasterize([distance, ox, oy], index) {
  const az = (30 + (index%17-8)*8)*Math.PI/180;
  const el = (28.5 + (Math.floor(index/17)-1)*12)*Math.PI/180;
  const c = Math.cos(az), s = Math.sin(az), t = Math.sin(el), u = Math.cos(el);
  for (let i = 0; i < count; i++) {
    const x = xyz[i*8]/36-133.7, y = xyz[i*8+1]/36-233, z = xyz[i*8+2]/36+59.2;
    const a = x*s+z*c;
    inv[i] = 868.09/(distance-u*a-t*y);
    px[i] = (ox+inv[i]*(x*c-z*s)-.4)*scale;
    py[i] = (oy-inv[i]*(y*u-a*t)-(slots[i] === 12 ? 2 : .45))*scale;
  }

  // Match the preview's two-sided geometry. Untagged clear parts do not
  // block objects behind glass. Solid parts write depth even for slot zero.
  const depth = new Float32Array(width*height);
  const ids = new Uint8Array(width*height);
  for (let i = 0; i < indices.length; i+=3) {
    const a = indices[i], b = indices[i+1], c = indices[i+2];
    const slot = slots[a];
    if (!slot && i >= solid) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(px[a],px[b],px[c])-.5));
    const x1 = Math.min(width-1, Math.floor(Math.max(px[a],px[b],px[c])-.5));
    const y0 = Math.max(0, Math.ceil(Math.min(py[a],py[b],py[c])-.5));
    const y1 = Math.min(height-1, Math.floor(Math.max(py[a],py[b],py[c])-.5));
    if (x1 < x0 || y1 < y0) continue;
    const bx = px[b]-px[a], by = py[b]-py[a], cx = px[c]-px[a], cy = py[c]-py[a];
    const det = bx*cy-by*cx;
    if (!det) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x+.5-px[a], dy = y+.5-py[a];
      const u = (dx*cy-dy*cx)/det, v = (dy*bx-dx*by)/det;
      if (u < 0 || v < 0 || u+v > 1) continue;
      const d = (1-u-v)*inv[a]+u*inv[b]+v*inv[c];
      const p = y*width+x;
      if (d > depth[p]) { depth[p] = d; ids[p] = slot; }
    }
  }
  return ids;
}

// Preserve the thin spines and tray. The larger tree and journal do not
// need individual leaves or wire loops. Start at the top for stable output.
function simplify(points, first, last, out) {
  const [ax,ay] = points[first], [x,y] = points[last], dx = x-ax, dy = y-ay;
  const tolerance = out[0] === 12 ? 2.4 : out[0] === 11 ? 1.55 : .95;
  let max = (tolerance*scale)**2, cut;
  for (let i = first+1; i < last; i++) {
    const [px,py] = points[i];
    const t = Math.min(1, Math.max(0, ((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy || 1)));
    const dist = (px-ax-t*dx)**2 + (py-ay-t*dy)**2;
    if (dist > max) { max = dist; cut = i; }
  }
  if (cut) {
    simplify(points, first, cut, out);
    simplify(points, cut, last, out);
  } else out.push(ax,ay);
}

function contours(view, index) {
  const ids = rasterize(view, index);
  const rows = Array.from({length:13}, () => new Map());
  const stride = width+1;
  for (let p = 0; p < ids.length; p++) {
    if (!ids[p]) continue;
    const edges = rows[ids[p]-1], a = p+Math.floor(p/width);
    const edge = (a,b) => {
      if (!edges.has(a)) edges.set(a, []);
      edges.get(a).push(b);
    };
    if (ids[p-width] !== ids[p]) edge(a, a+1);
    if (ids[p+1] !== ids[p]) edge(a+1, a+1+stride);
    if (ids[p+width] !== ids[p]) edge(a+1+stride, a+stride);
    if (ids[p-1] !== ids[p]) edge(a+stride, a);
  }
  const result = [];
  for (const [slot,edges] of rows.entries()) {
    while (edges.size) {
      const start = edges.keys().next().value;
      const points = [];
      let pos = start, area = 0;
      do {
        const x = pos%stride, y = Math.floor(pos/stride);
        points.push([x,y]);
        const list = edges.get(pos), next = list.pop();
        if (!list.length) edges.delete(pos);
        area += x*Math.floor(next/stride)-y*(next%stride);
        pos = next;
      } while (pos !== start);
      if (Math.abs(area) < 2*scale*scale*6) continue;
      points.push(points[0]);
      const ring = [slot+1];
      simplify(points,0,points.length-1,ring);
      if (ring.length >= 7) result.push(ring);
    }
  }
  return JSON.stringify(result);
}
writeFileSync(file("turntable-points.json"), "[\n  "+frames.map(contours).join(",\n  ")+"\n]\n");
