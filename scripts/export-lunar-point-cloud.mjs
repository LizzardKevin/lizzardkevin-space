#!/usr/bin/env node
// Export the existing PVB1 model cache as a portable Z-up PLY with a flat
// point ground. SPACE itself generates its adaptive ground separately.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { mulberry32 } from './bake-particle-visual-cache.mjs';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('Usage: node scripts/export-lunar-point-cloud.mjs <cache.bin> <output.ply>');
const source = readFileSync(input);
if (source.toString('ascii', 0, 4) !== 'PVB1' || source.readUInt32LE(4) !== 1) throw new Error('Invalid PVB1 cache');
const count = source.readUInt32LE(8);
if (source.length !== 36 + count * 28) throw new Error('Invalid PVB1 cache length');
const groundCount = 12000, radius = 165, groundZ = source.readFloatLE(16) - .05;
const header = Buffer.from(`ply\nformat binary_little_endian 1.0\ncomment Units: metres; Z up; flat point ground at model base\nelement vertex ${count + groundCount}\nproperty float x\nproperty float y\nproperty float z\nproperty float nx\nproperty float ny\nproperty float nz\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n`, 'ascii');
const recordBytes = 27, body = Buffer.alloc((count + groundCount) * recordBytes);
function writePoint(index, x, y, z, nx, ny, nz, color) {
  const offset = index * recordBytes;
  for (const [i, value] of [x, y, z, nx, ny, nz].entries()) body.writeFloatLE(value, offset + i * 4);
  body[offset + 24] = color; body[offset + 25] = color; body[offset + 26] = color;
}
for (let i = 0; i < count; i++) {
  const offset = 36 + i * 28;
  const [x, y, z, nx, ny, nz] = Array.from({length: 6}, (_, j) => source.readFloatLE(offset + j * 4));
  writePoint(i, x, -z, y, nx, -nz, ny, 225);
}
const random = mulberry32(0x5eed01);
for (let i = 0; i < groundCount; i++) {
  const r = radius * Math.sqrt(random()), angle = random() * Math.PI * 2;
  const shade = Math.round(70 + 80 * (1 - r / radius));
  writePoint(count + i, r * Math.cos(angle), r * Math.sin(angle), groundZ, 0, 0, 1, shade);
}
mkdirSync(dirname(output), {recursive: true});
writeFileSync(output, Buffer.concat([header, body]));
console.log(`Wrote ${count} model points and ${groundCount} ground points to ${output}`);
