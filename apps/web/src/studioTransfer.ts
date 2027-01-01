/**
 * Both STUDIO files contain a gzip stream inside the binary response.
 * Report network activity on the way through, without buffering a second copy.
 */
export async function unpackStudio(response: Response, progress?: (loaded:number,total:number) => void) {
  if (!response.ok || !response.body) throw Error("STUDIO model unavailable");
  let input = response.body;
  if (progress) {
    const total = Number(response.headers.get("content-length")) || 0;
    let loaded = 0, last = 0, reported = 0;
    input = input.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      transform(chunk, controller) {
        loaded += chunk.byteLength;
        controller.enqueue(chunk);
        const now = performance.now();
        if (loaded === total || loaded - last >= 128 * 1024 || !last || now - reported > 500) {
          last = loaded;
          reported = now;
          progress(loaded, total);
        }
      },
      flush() {
        if (loaded > last) progress(loaded, total);
      },
    }));
  }
  return new Response(input.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}
