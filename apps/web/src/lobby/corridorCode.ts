import { CanvasTexture, Mesh, type DepthTexture, type InstancedBufferGeometry, type Texture } from "three";
import { NodeMaterial, type Node } from "three/webgpu";
import { inkFont, spaceInkFamily } from "../styles/spaceInk.ts";
import { attribute, dot, float, log2, max, mix, screenUV, smoothstep, texture, uv, vec2, vec3, vec4 } from "three/tsl";

// An atlas of individual glyphs, never a panel background. The first row is the
// light-to-dark ASCII transfer function. The other rows carry short shader expressions.
function glyphAtlas() {
  const rows = [
    " .,:;i+!*x?0O8#@",
    "vec3 point = vertex.xyz;",
    "float z = length(ray);",
    "return clip.xyz / clip.w;",
    "vec2 uv = point.xy * .5 + .5;",
    "vec4 world = model * pos;",
    "fragColor = vec4(color, 1.0);",
    "vec3 n = normalize(normal);",
    "texture(gallery, uv).rgb",
    "float halo = dot(n, light);",
    "mat4 viewProjection;",
    "uniform float time;",
    "vec3 sky = vec3(1.0);",
    "void main() {",
    "gl_Position = view * world;",
    "mix(stone, sky, halo);",
  ];
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 768;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#000";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.font = inkFont(33, spaceInkFamily());
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillStyle = "#ff0000";
  pen.shadowColor = "#00ffff";
  pen.shadowBlur = 9;
  rows.forEach((line, row) => {
    Array.from(line).forEach((c, col) => pen.fillText(c, (col + .5) * 32, (row + .5) * 48));
  });
  const atlas = new CanvasTexture(canvas);
  atlas.flipY = false;
  return atlas;
}

export function createCorridorCode(
  geometry: InstancedBufferGeometry, source: Texture, view: Node<"mat4">, time: Node<"float">,
  aspect: number, depth: DepthTexture, webGL: boolean,
) {
  const atlas = glyphAtlas();
  const material = new NodeMaterial();
  const point = attribute<"vec3">("position", "vec3");
  const origin = attribute<"vec4">("glyphOrigin", "vec4");
  const cell = attribute<"vec4">("glyphSample", "vec4");
  const timing = attribute<"vec3">("glyphTiming", "vec3");
  const remaining = timing.x.sub(time);
  const placed = view.mul(vec4(origin.xyz, 1)).xyz;
  const angle = timing.y.mul(smoothstep(-.01, .18, remaining));
  const d = point.xy.mul(vec2(.65, 1)).mul(cell.w).mul(1.06);
  const offset = vec2(d.x.mul(angle.cos()).sub(d.y.mul(angle.sin())).div(aspect),
    d.x.mul(angle.sin()).add(d.y.mul(angle.cos())));
  material.vertexNode = vec4(placed.xy.add(offset), placed.z.mul(.995).sub(.025), placed.z);

  const light = dot(texture(source, cell.xy, 0).rgb, vec3(.2126, .7152, .0722)).saturate();
  const density = light.oneMinus().mul(18).add(timing.z.mul(1.6)).floor().clamp(1, 15);
  const level = log2(max(float(1), placed.z.mul(4.9))).add(smoothstep(.13, .32, placed.z).oneMinus().mul(2.6));
  const sample = (slot: Node<"float">) => {
    const address = vec2(slot.mod(32), slot.div(32).floor()).add(uv()).div(vec2(32, 16));
    return texture(atlas, address, level).rg;
  };
  // Source runs condense to an ASCII rendering of the actual hall before each stone appears.
  const text = smoothstep(.046, .132, remaining.add(timing.z.mul(.017))).mul(cell.z.sign().max(0));
  const glyph = mix(sample(density), sample(cell.z.max(0)), text);
  // The fragments already carry their own aperture blur. Retain correct occlusion
  // without making suspended characters inherit the blur of the empty sky behind them.
  const z = float(.995).sub(float(.025).div(placed.z));
  // Depth has no mip chain. The GLSL backend only emits its scalar swizzle for a regular sample.
  const behind = texture(depth, screenUV).r.sub(webGL ? z.mul(.5).add(.5) : z);
  const visible = smoothstep(-.00025, .0004, behind);
  const pulse = cell.x.mul(19).add(cell.y.mul(11)).sub(time.mul(36)).sin().mul(.5).add(.5).pow(5);
  const tint = mix(vec3(.025, .16, .24), vec3(.14, .4, .48), light);
  const ink = mix(tint, vec3(.36, .87, .94), glyph.g.add(pulse.mul(.76)));
  const opacity = glyph.r.add(glyph.g.mul(.32)).mul(.76).mul(origin.w).mul(visible);
  material.fragmentNode = vec4(ink, opacity);
  material.transparent = true;
  material.depthWrite = false;
  material.depthTest = false;
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.name = "Floating corridor glyphs";
  return { mesh, dispose() { material.dispose(); atlas.dispose(); geometry.dispose(); } };
}
