import { isRuntimePublicAsset } from "./vite.public-assets.ts";
import { visualStudies } from "./src/content/visualStudies.ts";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

// Keep the mobile projection independent of the gallery renderer. Each vertex
// is four signed normalized shorts: XYZ and a surface-lighting coefficient.
export function packCloud(bytes: Buffer, kind: "work" | "scene" | "portrait", index = 0) {
  const count = bytes.readUInt32LE(kind === "work" ? 8 : 4);
  const start = kind === "work" ? 36 : 16 + (kind === "portrait" ? index * count * 16 : 0);
  const stride = kind === "work" ? 28 : 12;
  const n = Math.min(count, 20000);
  const samples = new Float32Array(n * 4);
  const low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity];
  let used = 0;
  for (let i = 0; i < n; i++) {
    const k = Math.floor(((i + 0.5) * count) / n);
    const pos = start + k * stride;
    const rgba = start + count * 12 + k * 4;
    if (kind === "portrait" && bytes[rgba + 3] < 85) continue;
    for (let j = 0; j < 3; j++) {
      const x = bytes.readFloatLE(pos + 4 * j);
      samples[used * 4 + j] = x;
      low[j] = Math.min(low[j], x);
      high[j] = Math.max(high[j], x);
    }
    const normal = (j: number) =>
      kind === "work"
        ? bytes.readFloatLE(pos + 12 + j * 4)
        : bytes.readInt16LE(start + count * 12 + k * 6 + 2 * j) / 32767;
    samples[used * 4 + 3] =
      kind === "portrait"
        ? 0.3 + (0.21 * bytes[rgba] + 0.72 * bytes[rgba + 1] + 0.07 * bytes[rgba + 2]) / 365
        : 0.36 + 0.63 * Math.abs(0.38 * normal(0) + 0.86 * normal(1) + 0.33 * normal(2));
    used++;
  }
  const half = high.map((v, i) => (v - low[i]) / 2);
  const radius = Math.max(...half);
  if (!Number.isFinite(radius) || radius <= 0) throw new Error("Empty SPACE point cloud");
  const output = Buffer.alloc(used * 8);
  for (let i = 0; i < used; i++) {
    for (let j = 0; j < 4; j++) {
      const value = samples[i * 4 + j];
      const normalized = j === 3 ? value : (value - low[j] - half[j]) / radius;
      output.writeInt16LE(Math.round(Math.min(1, Math.max(-1, normalized)) * 32767), i * 8 + j * 2);
    }
  }
  return output;
}

export function pointCloudAssets(): Plugin {
  const sources = new Map<string, () => Buffer>();
  return {
    name: "space-pocket-clouds",
    configResolved(config) {
      const dir = join(config.publicDir, "particles");
      for (const file of readdirSync(dir)) {
        if (!file.endsWith(".particles.bin") || !isRuntimePublicAsset(`particles/${file}`)) continue;
        const id = file.slice(0, -".particles.bin".length);
        sources.set(`clouds/${id}.bin`, () => packCloud(readFileSync(join(dir, file)), "work"));
      }
      for (const id of ["scene", "dumbo"]) {
        sources.set(`clouds/${id}.bin`, () =>
          packCloud(readFileSync(join(dir, "profile", id + ".bin")), "scene"),
        );
      }
      for (let i = 0; i < visualStudies.length; i++) {
        sources.set(`clouds/cultural${i}.bin`, () =>
          packCloud(readFileSync(join(dir, "profile", "cultural.bin")), "portrait", i),
        );
      }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const key = req.url?.split("?")[0].replace(/^\//, "");
        const load = key && sources.get(key);
        if (!load) return next();
        res.setHeader("Content-Type", "application/octet-stream");
        res.end(load());
      });
    },
    generateBundle() {
      for (const [fileName, load] of sources) this.emitFile({ type: "asset", fileName, source: load() });
    },
  };
}
