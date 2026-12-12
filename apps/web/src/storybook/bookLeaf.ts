import { BufferAttribute, BufferGeometry, Group, Mesh, type Texture } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { attribute, materialColor, varying, vec3 } from "three/tsl";
import { STORYBOOK_PAGE_COUNT, storybookIsCover } from "./storybookAssets.ts";

export type Spread = { index: number; texture: Texture };
type Side = 1 | -1;
const columns = 32,
  rows = 6,
  vertices = (columns + 1) * (rows + 1);
export const LEAF_METRES = 1.54;
export const TURN_SECONDS = 0.68;

// Each row is integrated from constant-length strips. The tip lags the spine
// and the top corner lifts ahead of the lower one. The printed halves stay
// registered on the two faces as the sheet crosses the centre.
export class BookLeaf {
  private readonly positions = new BufferAttribute(new Float32Array(vertices * 3), 3);
  private readonly uvs = new BufferAttribute(new Float32Array(vertices * 2), 2);
  private readonly colors = new BufferAttribute(new Float32Array(vertices * 3), 3);
  private readonly gleam = new BufferAttribute(new Float32Array(vertices), 1);
  private readonly side: Side;
  readonly mesh: Mesh<BufferGeometry, MeshBasicNodeMaterial>;

  constructor(side: Side) {
    this.side = side;
    const geometry = new BufferGeometry(),
      indices: number[] = [];
    geometry.setAttribute("position", this.positions);
    geometry.setAttribute("color", this.colors);
    geometry.setAttribute("paperLight", this.gleam);
    geometry.setAttribute("uv", this.uvs);
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < columns; i++) {
        const a = j * (columns + 1) + i,
          b = a + columns + 1;
        if (side === 1) indices.push(a, a + 1, b, b, a + 1, b + 1);
        else indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    geometry.setIndex(indices);
    const paper = new MeshBasicNodeMaterial({ vertexColors: true, toneMapped: false });
    const shine = varying(attribute<"float">("paperLight", "float"));
    // The typed Three export omits the vec4 swizzles on MaterialNode.
    const ink = materialColor as typeof materialColor & Node<"vec4">;
    paper.colorNode = ink.rgb.add(vec3(0.78, 0.88, 1).mul(shine));
    this.mesh = new Mesh(geometry, paper);
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => null;
    this.bend(side, 0);
  }

  print(page: Spread | null) {
    const visible =
      page !== null &&
      !(this.side === -1 && page.index === 0) &&
      !(this.side === 1 && page.index === STORYBOOK_PAGE_COUNT - 1);
    this.mesh.visible = visible;
    const material = this.mesh.material;
    if (!visible || !page) {
      material.map = null;
      return;
    }
    if (material.map === page.texture) return;
    material.map = page.texture;
    material.needsUpdate = true;
    const cover = storybookIsCover(page.index);
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= columns; i++) {
        const x = i / columns;
        this.uvs.setXY(
          j * (columns + 1) + i,
          cover ? (this.side === 1 ? x : 1 - x) : 0.5 + this.side * x * 0.5,
          j / rows,
        );
      }
    this.uvs.needsUpdate = true;
  }

  bend(from: Side, t: number) {
    const step = LEAF_METRES / columns,
      lift = Math.sin(t * Math.PI);
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      let x = 0,
        z = 0;
      for (let i = 0; i <= columns; i++) {
        const u = i / columns,
          mid = Math.max(0, (i - 0.5) / columns);
        const gutter = 0.26 * Math.exp(-mid * 9) - 0.022;
        const theta =
          Math.PI * t + Math.cos(t * Math.PI) * gutter + lift * (0.96 - 1.84 * mid + 0.23 * (v - 0.5));
        if (i) {
          x += from * step * Math.cos(theta);
          z += step * Math.sin(theta);
        }
        const k = j * (columns + 1) + i;
        this.positions.setXYZ(k, x, (v - 0.5) * LEAF_METRES, z);
        const shade = (1 - 0.43 * Math.exp(-u * 21)) * (0.59 + 0.41 * Math.abs(Math.cos(theta)));
        this.colors.setXYZ(k, shade, shade, shade);
        const gloss = Math.exp(-Math.pow((Math.abs(Math.cos(theta)) - 0.74) * 6, 2));
        this.gleam.setX(k, 0.0028 + 0.015 * Math.exp(-Math.pow((u - 0.06) * 16, 2)) + 0.061 * gloss * lift);
      }
    }
    this.positions.needsUpdate = true;
    this.colors.needsUpdate = true;
    this.gleam.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

const shift = (page: Spread) =>
  page.index === 0 ? -LEAF_METRES * 0.5 : page.index === STORYBOOK_PAGE_COUNT - 1 ? LEAF_METRES * 0.5 : 0;

export function createPhotoBook() {
  const group = new Group();
  const left = new BookLeaf(-1),
    right = new BookLeaf(1);
  const verso = new BookLeaf(-1),
    recto = new BookLeaf(1);
  const leaves = [left, right, verso, recto];
  for (const leaf of leaves) group.add(leaf.mesh);
  verso.mesh.position.z = recto.mesh.position.z = 0.003;
  return {
    group,
    settle(page: Spread) {
      group.position.x = shift(page);
      left.print(page);
      right.print(page);
      verso.print(null);
      recto.print(null);
    },
    turn(current: Spread, next: Spread, progress: number) {
      const forwards = next.index > current.index;
      const t = progress * progress * (3 - 2 * progress);
      group.position.x = shift(current) * (1 - t) + shift(next) * t;
      left.print(forwards ? current : next);
      right.print(forwards ? next : current);
      verso.print(forwards ? next : current);
      recto.print(forwards ? current : next);
      verso.bend(forwards ? 1 : -1, t);
      recto.bend(forwards ? 1 : -1, t);
    },
    dispose() {
      for (const leaf of leaves) leaf.dispose();
    },
  };
}
