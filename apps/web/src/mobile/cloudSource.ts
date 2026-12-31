// Sample the same image as the visible sleeve. The loading animation needs
// no separate particle archives, 3D renderer or second fetch of the model.
export const count = 16000;

export async function coverPoints(url: string, signal: AbortSignal) {
  const image = new Image();
  image.src = url;
  await image.decode();
  signal.throwIfAborted();
  const canvas = document.createElement("canvas");
  const aspect = image.naturalWidth / image.naturalHeight;
  const width = canvas.width = Math.max(1, Math.round(Math.sqrt(count * aspect)));
  const height = canvas.height = Math.ceil(count / width);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0, width, height);
  const bytes = ctx.getImageData(0, 0, width, height).data;
  const points = new Float32Array(count * 4);
  const unit = 60500 / Math.max(width, height);
  for (let i = 0; i < count; i++) {
    const y = Math.floor(i / width);
    const x = y % 2 ? width - i % width - 1 : i % width;
    const j = 4 * (x + y * width);
    const light = (.21 * bytes[j] + .72 * bytes[j+1] + .07 * bytes[j+2]) / 255;
    const seed = Math.imul(i + 37, 0x9e3779b1);
    points[4*i] = (x + .25 + (seed & 255) / 510 - width / 2) * unit;
    points[4*i+1] = (height / 2 - y - .25 - ((seed >> 8) & 255) / 510) * unit;
    points[4*i+2] = (light - .5) * 5900;
    points[4*i+3] = light * light * (3 - 2 * light) * 32767;
  }
  return { points, aspect };
}
