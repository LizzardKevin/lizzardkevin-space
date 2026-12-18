import { MeshoptSimplifier } from "meshoptimizer";
import { readFileSync, writeFileSync } from "node:fs";

// prepare-archive-models.py sends individual components in source feet (Sky) or metres (Waterfront).
// Keeping the index buffers separate protects thin rails from adjacent walls.
await MeshoptSimplifier.ready;
const source = readFileSync(0);
const waterfront = process.argv.includes("--waterfront");
const result = [];
let offset = 0;
while (offset < source.length) {
  const vertexCount = source.readUInt32LE(offset);
  const indexCount = source.readUInt32LE(offset + 4);
  offset += 8;
  const target = waterfront ? source.readUInt32LE(offset) : 12;
  if (waterfront) offset += 4;
  const positions = new Float32Array(source.buffer, source.byteOffset + offset, 3 * vertexCount);
  offset += positions.byteLength;
  const indices = new Uint32Array(source.buffer, source.byteOffset + offset, indexCount);
  offset += indices.byteLength;

  // 0.03 ft in the original is about a third of a millimetre on the plinth.
  const [kept] = waterfront
    ? MeshoptSimplifier.simplify(indices, positions, 3, target * 3, .55, ["ErrorAbsolute", "Permissive"])
    : MeshoptSimplifier.simplify(indices, positions, 3, 36, 0.03, ["ErrorAbsolute"]);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(kept.length);
  result.push(size, Buffer.from(kept.buffer, kept.byteOffset, kept.byteLength));
}
writeFileSync(1, Buffer.concat(result));
