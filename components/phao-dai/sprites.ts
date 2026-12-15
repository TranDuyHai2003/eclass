/**
 * Lớp "ảnh dán" cho hiệu ứng (PLAN-do-hoa-moi GĐ 3c): hàng trăm tấm khói / chớp / lửa vẽ trong một lệnh. Ảnh là một bảng 4 × 2 ô
 * tự vẽ bằng canvas. Màu ra đã nhân alpha nên cùng một lệnh vẽ được cả khói (che nền) lẫn ánh sáng (cộng thêm).
 */
import * as THREE from "three";
import { createRng } from "@/lib/world/rng";

export const CELL = { puff: 0, glow: 1, star: 2, ring: 3, scorch: 4, frost: 5, spark: 6, flame: 7 } as const;
export type Cell = keyof typeof CELL;

let atlas: THREE.Texture | null = null;
function atlasTexture() {
  if (atlas) return atlas;
  const S = 128;
  const c = document.createElement("canvas");
  c.width = S * 4;
  c.height = S * 2;
  const g = c.getContext("2d")!;
  const r = createRng(3131);
  const at = (i: number, draw: () => void) => {
    g.save();
    g.translate((i % 4) * S + S / 2, Math.floor(i / 4) * S + S / 2);
    g.beginPath();
    g.rect(-S / 2, -S / 2, S, S);
    g.clip();
    draw();
    g.restore();
  };
  const radial = (stops: [number, string][], rad = 62) => {
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, rad);
    for (const [o, col] of stops) grd.addColorStop(o, col);
    g.fillStyle = grd;
    g.fillRect(-64, -64, 128, 128);
  };
  // khói bông: các múi tròn, bụng xám, đỉnh trắng
  at(CELL.puff, () => {
    const blobs: [number, number, number][] = [[-20, 10, 26], [20, 12, 27], [0, -14, 30], [-4, 16, 26]];
    for (const [dx, dy, k, col] of [[0, 0, 1, "#b9b9c4"], [-4, -6, 0.86, "#e6e6ec"], [-7, -11, 0.6, "#ffffff"]] as const) {
      g.fillStyle = col;
      for (const [x, y, rad] of blobs) {
        g.beginPath();
        g.arc(x + dx, y + dy, rad * k, 0, 7);
        g.fill();
      }
    }
  });
  at(CELL.glow, () => radial([[0, "rgba(255,255,255,1)"], [0.35, "rgba(255,255,255,0.5)"], [1, "rgba(255,255,255,0)"]]));
  // chớp nổ: sao nhiều cánh dài ngắn
  at(CELL.star, () => {
    for (const [k, col] of [[1, "rgba(255,255,255,0.55)"], [0.72, "#ffffff"]] as const) {
      g.fillStyle = col;
      g.beginPath();
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2;
        const rad = (i % 2 ? 24 : i % 4 ? 44 : 60) * k;
        g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      g.fill();
    }
  });
  at(CELL.ring, () => radial([[0, "rgba(255,255,255,0)"], [0.7, "rgba(255,255,255,0)"], [0.86, "rgba(255,255,255,1)"], [0.93, "rgba(255,255,255,0.9)"], [1, "rgba(255,255,255,0)"]]));
  // vết cháy: mảng méo + tia toé
  at(CELL.scorch, () => {
    for (let k = 0; k < 3; k++) {
      g.fillStyle = `rgba(255,255,255,${[0.35, 0.55, 0.9][k]})`;
      g.beginPath();
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2;
        const rad = [58, 46, 32][k] * (0.72 + r.next() * 0.28);
        g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      g.fill();
    }
  });
  // vết băng: sáu nhánh bông tuyết trên mảng mờ
  at(CELL.frost, () => {
    radial([[0, "rgba(255,255,255,0.75)"], [0.75, "rgba(255,255,255,0.35)"], [1, "rgba(255,255,255,0)"]], 58);
    g.strokeStyle = "#ffffff";
    g.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      g.rotate(Math.PI / 3);
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(50, 0);
      g.moveTo(24, 0);
      g.lineTo(38, 13);
      g.moveTo(24, 0);
      g.lineTo(38, -13);
      g.stroke();
    }
  });
  // lấp lánh bốn cánh
  at(CELL.spark, () => {
    g.fillStyle = "#ffffff";
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      g.lineTo(Math.cos(a) * 60, Math.sin(a) * 60);
      g.quadraticCurveTo(0, 0, Math.cos(a + Math.PI / 2) * 60, Math.sin(a + Math.PI / 2) * 60);
    }
    g.fill();
    g.beginPath();
    g.arc(0, 0, 13, 0, 7);
    g.fill();
  });
  // ngọn lửa hoạt hình
  at(CELL.flame, () => {
    for (const [k, dy, col] of [[1, 0, "rgba(255,255,255,0.6)"], [0.62, 14, "#ffffff"]] as const) {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, -58 * k + dy);
      g.bezierCurveTo(12 * k, -26 * k + dy, 40 * k, -6 * k + dy, 34 * k, 24 * k + dy);
      g.bezierCurveTo(28 * k, 56 * k + dy, -28 * k, 56 * k + dy, -34 * k, 24 * k + dy);
      g.bezierCurveTo(-38 * k, 0 + dy, -12 * k, -16 * k + dy, 0, -58 * k + dy);
      g.fill();
    }
  });
  atlas = new THREE.CanvasTexture(c);
  atlas.colorSpace = THREE.SRGBColorSpace;
  return atlas;
}

const VERT = `
attribute vec4 iPos; attribute vec4 iCol; attribute vec4 iMisc;
varying vec2 vUv; varying vec4 vCol; varying float vAdd;
void main(){
  vec2 cell = vec2(mod(iMisc.y, 4.0), floor(iMisc.y / 4.0));
  vUv = vec2((cell.x + uv.x) / 4.0, 1.0 - (cell.y + 1.0 - uv.y) / 2.0);
  vCol = iCol; vAdd = iMisc.w;
  float s = sin(iMisc.x), c = cos(iMisc.x);
  vec2 p = position.xy * vec2(1.0, iMisc.z) * iPos.w;
  p = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  #ifdef FLAT
    vec4 mv = modelViewMatrix * vec4(iPos.x + p.x, iPos.y, iPos.z - p.y, 1.0);
  #else
    vec4 mv = modelViewMatrix * vec4(iPos.xyz, 1.0);
    mv.xy += p;
    mv.z += 0.25 * iPos.w;
  #endif
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
uniform sampler2D map; varying vec2 vUv; varying vec4 vCol; varying float vAdd;
void main(){
  vec4 t = texture2D(map, vUv);
  float a = t.a * vCol.a;
  if (a < 0.004) discard;
  vec3 c = linearToOutputTexel(vec4(t.rgb * vCol.rgb, 1.0)).rgb;
  gl_FragColor = vec4(c * a, a * (1.0 - vAdd));
}`;

export class SpriteLayer {
  readonly mesh: THREE.Mesh;
  private n = 0;
  private readonly pos: THREE.InstancedBufferAttribute;
  private readonly col: THREE.InstancedBufferAttribute;
  private readonly misc: THREE.InstancedBufferAttribute;
  private readonly geo: THREE.InstancedBufferGeometry;

  constructor(
    readonly max: number,
    flat = false,
  ) {
    const q = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(q.index);
    g.setAttribute("position", q.attributes.position);
    g.setAttribute("uv", q.attributes.uv);
    const mk = () => new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.pos = mk();
    this.col = mk();
    this.misc = mk();
    g.setAttribute("iPos", this.pos);
    g.setAttribute("iCol", this.col);
    g.setAttribute("iMisc", this.misc);
    g.instanceCount = 0;
    this.geo = g;
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: atlasTexture() } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      defines: flat ? { FLAT: "" } : {},
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = flat ? 1 : 6;
    this.mesh.raycast = () => {};
  }

  begin() {
    this.n = 0;
  }

  /** `add` 0 = che nền (khói), 1 = cộng sáng; `stretch` = tỉ lệ cao / rộng */
  put(x: number, y: number, z: number, size: number, color: THREE.Color, alpha: number, cell: number, rot = 0, add = 0, stretch = 1) {
    if (this.n >= this.max || alpha <= 0) return;
    const i = this.n++;
    this.pos.setXYZW(i, x, y, z, size);
    this.col.setXYZW(i, color.r, color.g, color.b, alpha);
    this.misc.setXYZW(i, rot, cell, stretch, add);
  }

  end() {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    for (const a of [this.pos, this.col, this.misc]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * 4);
      a.needsUpdate = true;
    }
  }

  dispose() {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
