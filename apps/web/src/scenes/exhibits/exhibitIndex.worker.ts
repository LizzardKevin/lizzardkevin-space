import { buildExhibitIndex, type ExhibitBuffers } from "./exhibitIndex";

self.onmessage = ({ data, ports: [reply] }: MessageEvent<ExhibitBuffers>) => {
  const tree = buildExhibitIndex(data);
  reply.postMessage(tree, [...tree.roots, tree.indirectBuffer.buffer]);
  reply.close();
};
