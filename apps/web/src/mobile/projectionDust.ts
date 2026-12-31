export type Target = { x: number; y: number } | { direction: -1 | 1; y: number };
type Dot = { x: number; y: number; color: string; wind: number; delay: number; size: number };
const flights = new WeakMap<HTMLCanvasElement, number>();

// Rasterise only the visible ink and current image, including the portion
// obscured by an open drawer. No pixels are read from the sandboxed player.
function sample(reader: HTMLElement, width: number, height: number, dark: boolean) {
  const bitmap = document.createElement("canvas");
  const scale = Math.min(1, 480 / width, 860 / height);
  bitmap.width = Math.ceil(width * scale);
  bitmap.height = Math.ceil(height * scale);
  const ctx = bitmap.getContext("2d", { willReadFrequently: true })!;
  ctx.scale(scale, scale);
  const preview = reader.querySelector<HTMLVideoElement>("video[data-playing]");
  const plates = preview && preview.readyState >= 2 ? [preview] : Array.from(reader.querySelectorAll("img"));
  for (const plate of plates) {
    const video = plate instanceof HTMLVideoElement;
    const naturalWidth = video ? plate.videoWidth : plate.naturalWidth;
    const naturalHeight = video ? plate.videoHeight : plate.naturalHeight;
    if (!naturalWidth || !naturalHeight) continue;
    const box = plate.getBoundingClientRect();
    const fit = Math.min(box.width/naturalWidth, box.height/naturalHeight);
    const w = fit*naturalWidth, h = fit*naturalHeight;
    ctx.drawImage(plate,box.left+(box.width-w)/2,box.top+(box.height-h)/2,w,h);
  }
  ctx.fillStyle = dark ? "#f8f7f2" : "#212223";
  const clip = reader.getBoundingClientRect();
  const column = reader.querySelector(".projection-copy");
  const area = column?.getBoundingClientRect();
  const walk = document.createTreeWalker(reader, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    if (!node.textContent?.trim()) continue;
    const region = area && column?.contains(node) ? area : clip;
    range.selectNodeContents(node);
    for (const box of range.getClientRects()) {
      if (box.bottom < region.top || box.top > region.bottom || box.width < 2) continue;
      // Broken horizontal strokes preserve the spacing of each actual line.
      for (let x=box.left;x<box.right;x+=5) {
        ctx.fillRect(x,box.top+box.height*(.12+Math.random()*.32),3.5,box.height*.48);
      }
    }
  }
  const paint = ctx.getImageData(0,0,bitmap.width,bitmap.height).data;
  const dots: Dot[] = [];
  const step = Math.max(4, Math.sqrt(bitmap.width*bitmap.height/6000));
  for (let y=0;y<bitmap.height;y+=step) for (let x=0;x<bitmap.width;x+=step) {
    const k = (Math.floor(y)*bitmap.width+Math.floor(x))*4;
    if (paint[k+3]<30) continue;
    dots.push({x:x/scale,y:y/scale,color:`rgb(${paint[k]},${paint[k+1]},${paint[k+2]})`,
      wind:Math.random()-.5,delay:Math.random()*.17,size:1.5+Math.random()*2.5});
  }
  return dots;
}

export function dissolve(canvas: HTMLCanvasElement, reader: HTMLElement, target: Target, dark: boolean) {
  const prior = flights.get(canvas);
  if (prior) cancelAnimationFrame(prior);
  const width=canvas.clientWidth, height=canvas.clientHeight;
  if (!width || !height || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const ctx=canvas.getContext("2d");
  if (!ctx) return;
  const ratio=Math.min(1.5, devicePixelRatio);
  canvas.width=width*ratio; canvas.height=height*ratio;
  ctx.scale(ratio,ratio);
  const dots=sample(reader,width,height,dark);
  const side="direction" in target;
  const start=performance.now();
  function frame(now: number) {
    const t=(now-start)/(side?540:690);
    ctx!.clearRect(0,0,width,height);
    if (t>=1 || !canvas.isConnected) {
      flights.delete(canvas);
      canvas.width=canvas.height=1;
      return;
    }
    for (const dot of dots) {
      const k=Math.min(1,Math.max(0,(t-dot.delay)/(1-dot.delay)));
      const travel=side?k*k:k*k*(3-2*k);
      const wave=Math.sin(Math.PI*k)*dot.wind;
      const endX=side?(target.direction===1?width+60:-60):target.x;
      const x=dot.x+(endX-dot.x)*travel+wave*width*.23;
      const y=dot.y+((side?(target.y-dot.y)*.3:target.y-dot.y))*travel+wave*height*.18-48*Math.sin(k*Math.PI);
      const size=dot.size*(1-.72*travel);
      ctx!.globalAlpha=(dark?.93:.84)*(1-k*k*k);
      ctx!.fillStyle=dot.color;
      ctx!.fillRect(x,y,size,size);
    }
    flights.set(canvas,requestAnimationFrame(frame));
  }
  frame(start);
}
