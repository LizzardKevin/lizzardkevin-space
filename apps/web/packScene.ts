import { MeshoptEncoder } from "meshoptimizer/encoder";
import { MeshoptDecoder } from "meshoptimizer/decoder";

const compression = "EXT_meshopt_compression";
const headerBytes = 20;
const align = (n: number) => (n + 3) & ~3;

type View = {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
  extensions?: Record<string, unknown>;
};
type Accessor = {
  bufferView: number;
  count: number;
  type: string;
  componentType: number;
  byteOffset?: number;
};

// The source stays readable by Rhino and Blender. Only the deployed GLBs go
// through the codec already loaded by Drei. Do not quantize, reorder vertices
// or rotate triangles: material groups, picking and colliders share indices.
export async function packScene(source: Buffer): Promise<Buffer> {
  const end = headerBytes + source.readUInt32LE(12);
  const gltf = JSON.parse(source.toString("utf8", headerBytes, end));
  if (gltf.buffers.length !== 1 || gltf.extensionsUsed?.includes(compression)) return source;
  const original = source.subarray(end + 8);
  const accessors = new Map<number, Accessor | null>();
  for (const a of gltf.accessors as Accessor[]) {
    accessors.set(a.bufferView, accessors.has(a.bufferView) ? null : a);
  }
  const parts: Buffer[] = [];
  // Repeated light fittings and mullions often share the exact same data.
  // Alias their read-only byte ranges but keep every original accessor.
  const byLength = new Map<number, { at: number; data: Uint8Array }[]>();
  let offset = 0;
  function append(bytes: Uint8Array) {
    const equalSize = byLength.get(bytes.byteLength) ?? [];
    for (const item of equalSize) if (Buffer.compare(item.data, bytes) === 0) return item.at;
    const start = offset;
    equalSize.push({ at: start, data: bytes });
    byLength.set(bytes.byteLength, equalSize);
    const payload = Buffer.alloc(align(bytes.byteLength));
    payload.set(bytes);
    parts.push(payload);
    offset += payload.byteLength;
    return start;
  }
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  for (const [i, view] of (gltf.bufferViews as View[]).entries()) {
    const at = view.byteOffset ?? 0;
    const data = original.subarray(at, at + view.byteLength);
    const a = accessors.get(i);
    if (a && !a.byteOffset && a.count > 0 && data.length >= 512) {
      // Some Rhino-derived 16-bit lists end with two bytes of alignment.
      // Encode that final word as well. The accessor still draws exactly
      // its original count and decoding restores all bytes, padding included.
      const padded =
        a.type === "SCALAR" &&
        a.componentType === 5123 &&
        data.length === a.count * 2 + 2 &&
        !view.byteStride;
      const count = a.count + (padded ? 1 : 0);
      const stride = view.byteStride ?? data.length / count;
      const mode = a.type === "SCALAR" ? "INDICES" : "ATTRIBUTES";
      const valid = mode === "INDICES" ? stride === 2 || stride === 4 : stride % 4 === 0 && stride <= 256;
      if (valid && stride * count === data.length) {
        const packed = MeshoptEncoder.encodeGltfBuffer(data, count, stride, mode, 0);
        if (packed.byteLength + 144 < data.byteLength) {
          const decoded = Buffer.alloc(data.length);
          MeshoptDecoder.decodeGltfBuffer(decoded, count, stride, packed, mode);
          if (!decoded.equals(data)) throw new Error(`Lossy scene buffer at view ${i}`);
          view.buffer = 1;
          view.extensions = {
            ...view.extensions,
            [compression]: {
              buffer: 0,
              byteOffset: append(packed),
              byteLength: packed.byteLength,
              byteStride: stride,
              count,
              mode,
            },
          };
          continue;
        }
      }
    }
    view.byteOffset = append(data);
  }
  gltf.buffers = [
    { byteLength: offset },
    { byteLength: original.length, extensions: { [compression]: { fallback: true } } },
  ];
  gltf.extensionsUsed = [...(gltf.extensionsUsed ?? []), compression];
  gltf.extensionsRequired = [...(gltf.extensionsRequired ?? []), compression];
  // glTF min/max can include negative zero. Keep its sign as well as the
  // byte-exact normal vectors it describes when serializing the new header.
  const signedZero = (JSON as JSON & { rawJSON(literal: string): unknown }).rawJSON("-0");
  const json = Buffer.from(JSON.stringify(gltf, (_, value) => (Object.is(value, -0) ? signedZero : value)));
  const jsonBytes = align(json.length);
  const total = headerBytes + jsonBytes + 8 + offset;
  if (total >= source.length) return source;
  const header = Buffer.alloc(headerBytes + jsonBytes + 8, 32);
  source.copy(header, 0, 0, headerBytes);
  header.writeUInt32LE(total, 8);
  header.writeUInt32LE(jsonBytes, 12);
  header.set(json, headerBytes);
  header.writeUInt32LE(offset, headerBytes + jsonBytes);
  header.writeUInt32LE(0x004e4942, headerBytes + jsonBytes + 4);
  return Buffer.concat([header, ...parts], total);
}
