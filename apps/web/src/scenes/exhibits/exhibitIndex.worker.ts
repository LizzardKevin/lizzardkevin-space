import { buildExhibitIndex, type ExhibitBuffers } from "./exhibitIndex";
import { distantIndex } from "./distantIndex";
self.onmessage = async ({ data, ports: [reply] }: MessageEvent<ExhibitBuffers & { fixed: boolean }>) => {
  const tree = buildExhibitIndex(data);
  reply.postMessage({ tree }, [...tree.roots, tree.indirectBuffer.buffer]);
  if (data.fixed) {
    const distant = await distantIndex(data);
    reply.postMessage({ distant }, distant ? [distant.index.buffer] : []);
  }
  reply.close();
};
