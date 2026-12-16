/**
 * Lớp "ảnh dán" cho hiệu ứng (PLAN-do-hoa-moi GĐ 3c, 9): hàng trăm tấm khói / chớp / lửa vẽ trong một lệnh. Ảnh là một bảng 5 × 5 ô
 * tự vẽ bằng canvas. Màu ra đã nhân alpha nên cùng một lệnh vẽ được cả khói (che nền) lẫn ánh sáng (cộng thêm).
 * Ảnh không chứa màu: kênh đỏ = chỗ sáng / tối của nét vẽ, kênh lục = vân để khói và lửa tan thành mảng rách thay vì mờ đều.
 */
import * as THREE from "three";
import { createRng } from "@/lib/world/rng";

/** Bốn ô đầu tan rách theo alpha (xem VERT) */
export const CELL = {
  puff: 0, ball: 1, flame: 2, dust: 3,
  glow: 4, star: 5, ring: 6, scorch: 7,
  frost: 8, spark: 9, streak: 10, arc: 11,
  cracks: 12, bubble: 13, slash: 14, shard: 15,
  chevron: 16, rune: 17, beam: 18, pool: 19,
  swirl: 20, dizzy: 21, warn: 22, plus: 23, leaf: 24,
} as const;
export type Cell = keyof typeof CELL;
const COLS = 5;
const ROWS = 5;

let atlas: THREE.Texture | null = null;
function atlasTexture() {
  if (atlas) return atlas;
  const S = 160;
  const c = document.createElement("canvas");
  c.width = S * COLS;
  c.height = S * ROWS;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  const r = createRng(3131);
  /** Vẽ một ô trong hệ toạ độ −64…64 */
  const at = (i: number, draw: () => void) => {
    g.save();
    g.beginPath();
    g.rect((i % COLS) * S, Math.floor(i / COLS) * S, S, S);
    g.clip();
    g.translate((i % COLS) * S + S / 2, Math.floor(i / COLS) * S + S / 2);
    g.scale(S / 132, S / 132);
    g.lineCap = g.lineJoin = "round";
    draw();
    g.restore();
  };
  /** Xám v (0…1), độ đục a */
  const ink = (v: number, a = 1) => `rgba(${Math.round(v * 255)},${Math.round(v * 255)},${Math.round(v * 255)},${a})`;
  const radial = (stops: [number, number, number][], rad = 62) => {
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, rad);
    for (const [o, v, a] of stops) grd.addColorStop(o, ink(v, a));
    g.fillStyle = grd;
    g.fillRect(-66, -66, 132, 132);
  };
  const disc = (x: number, y: number, rad: number, v: number, a = 1) => {
    g.fillStyle = ink(v, a);
    g.beginPath();
    g.arc(x, y, rad, 0, 7);
    g.fill();
  };
  /** Cụm múi tròn tô ba lớp: viền tối, thân, chỗ sáng lệch lên trái (hướng nắng) */
  const clump = (blobs: number[][], layers: number[][]) => {
    for (const [dx, dy, k, v] of layers) for (const [x, y, rad] of blobs) disc(x + dx, y + dy, rad * k, v);
  };
  at(CELL.puff, () => {
    const blobs = [[-26, 12, 24], [24, 16, 25], [2, -18, 30], [-6, 20, 27], [26, -10, 20], [-28, -10, 19]];
    clump(blobs, [[0, 0, 1, 0.3], [-2, -3, 0.9, 0.62], [-4, -7, 0.72, 0.84], [-7, -12, 0.42, 1]]);
  });
  // quả cầu lửa: ngoài sẫm, trong rực, mép lượn
  at(CELL.ball, () => {
    const blobs = Array.from({ length: 9 }, (_, i) => [Math.cos(i * 0.7) * 30, Math.sin(i * 0.7) * 30, 17 + r.next() * 11]).concat([[0, 0, 36]]);
    clump(blobs, [[0, 0, 1, 0.22], [-1, -1, 0.84, 0.5], [-2, -2, 0.64, 0.8], [-2, -2, 0.4, 1]]);
  });
  at(CELL.flame, () => {
    for (const [k, dy, v] of [[1, 0, 0.4], [0.76, 9, 0.75], [0.46, 20, 1]]) {
      g.fillStyle = ink(v);
      g.beginPath();
      g.moveTo(4, -60 * k + dy);
      g.bezierCurveTo(10 * k, -30 * k + dy, 42 * k, -8 * k + dy, 34 * k, 24 * k + dy);
      g.bezierCurveTo(28 * k, 56 * k + dy, -28 * k, 56 * k + dy, -34 * k, 24 * k + dy);
      g.bezierCurveTo(-40 * k, 0 + dy, -10 * k, -12 * k + dy, 4, -60 * k + dy);
      g.fill();
    }
  });
  // sóng bụi sát đất: vòng múi tròn
  at(CELL.dust, () => {
    const blobs = Array.from({ length: 20 }, (_, i) => {
      const a = (i / 20) * 6.283;
      const d = 44 + r.next() * 5;
      return [Math.cos(a) * d, Math.sin(a) * d, 9 + r.next() * 6];
    });
    clump(blobs, [[0, 0, 1, 0.45], [-1, -2, 0.85, 0.75], [-2, -4, 0.55, 1]]);
  });
  at(CELL.glow, () => radial([[0, 1, 1], [0.18, 0.9, 0.82], [0.45, 0.55, 0.36], [0.75, 0.3, 0.09], [1, 0.2, 0]]));
  // chớp nổ: sao nhiều cánh dài ngắn
  at(CELL.star, () => {
    const len = Array.from({ length: 14 }, (_, i) => (i % 2 ? 22 : 44 + r.next() * 20));
    for (const [k, v] of [[1, 0.45], [0.74, 0.85], [0.5, 1]]) {
      g.fillStyle = ink(v);
      g.beginPath();
      len.forEach((d, i) => g.lineTo(Math.cos((i / 14) * 6.283) * d * k, Math.sin((i / 14) * 6.283) * d * k));
      g.fill();
    }
  });
  at(CELL.ring, () => radial([[0, 1, 0], [0.62, 0.6, 0], [0.8, 0.6, 0.55], [0.89, 1, 1], [0.94, 0.9, 0.9], [1, 0.5, 0]]));
  // vết cháy: mảng méo + tia toé
  at(CELL.scorch, () => {
    for (const [rad, v, a] of [[60, 0.5, 0.3], [47, 0.5, 0.55], [32, 0.35, 0.9]]) {
      g.fillStyle = ink(v, a);
      g.beginPath();
      for (let i = 0; i < 30; i++) {
        const d = rad * (0.68 + r.next() * 0.32);
        g.lineTo(Math.cos((i / 30) * 6.283) * d, Math.sin((i / 30) * 6.283) * d);
      }
      g.fill();
    }
  });
  // vết băng: sáu nhánh bông tuyết trên mảng mờ
  at(CELL.frost, () => {
    radial([[0, 0.8, 0.85], [0.7, 0.6, 0.45], [1, 0.5, 0]], 60);
    g.strokeStyle = ink(1);
    for (let i = 0; i < 6; i++) {
      g.rotate(Math.PI / 3);
      g.lineWidth = 5;
      g.beginPath();
      for (const [x0, x1, y1] of [[0, 54, 0], [20, 34, 14], [20, 34, -14], [36, 46, 9], [36, 46, -9]]) {
        g.moveTo(x0, 0);
        g.lineTo(x1, y1);
      }
      g.stroke();
    }
  });
  // lấp lánh bốn cánh, có quầng mỏng
  at(CELL.spark, () => {
    radial([[0, 0.7, 0.6], [0.4, 0.5, 0.16], [0.8, 0.4, 0]]);
    g.fillStyle = ink(1);
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * 6.283;
      g.lineTo(Math.cos(a) * 62, Math.sin(a) * 62);
      g.quadraticCurveTo(0, 0, Math.cos(a + 1.5708) * 62, Math.sin(a + 1.5708) * 62);
    }
    g.fill();
    disc(0, 0, 11, 1);
  });
  // vệt bay: đầu tròn rực ở trên, đuôi nhọn ở dưới
  at(CELL.streak, () => {
    for (const [w, top, v, a] of [[30, -60, 0.35, 0.55], [20, -54, 0.75, 1], [10, -48, 1, 1]]) {
      g.fillStyle = ink(v, a);
      g.beginPath();
      g.moveTo(0, 62);
      g.bezierCurveTo(-w * 0.35, 10, -w * 1.2, top + 8, 0, top);
      g.bezierCurveTo(w * 1.2, top + 8, w * 0.35, 10, 0, 62);
      g.fill();
    }
  });
  // tia điện lách tách
  at(CELL.arc, () => {
    const bolts = Array.from({ length: 7 }, (_, i) => {
      const a = (i / 7) * 6.283 + r.next() * 0.5;
      const pts = [[0, 0]];
      for (let k = 1; k <= 4; k++) pts.push([Math.cos(a + (r.next() - 0.5) * 0.9) * k * 14.5, Math.sin(a + (r.next() - 0.5) * 0.9) * k * 14.5]);
      return pts;
    });
    for (const [w, v, a] of [[13, 0.3, 0.45], [7, 0.6, 1], [3.2, 1, 1]]) {
      g.strokeStyle = ink(v, a);
      for (const pts of bolts)
        pts.slice(1).forEach(([x, y], k) => {
          g.lineWidth = w * (1 - k * 0.2);
          g.beginPath();
          g.moveTo(pts[k][0], pts[k][1]);
          g.lineTo(x, y);
          g.stroke();
        });
      disc(0, 0, w * 1.3, v, a);
    }
  });
  // đất nứt
  at(CELL.cracks, () => {
    g.fillStyle = g.strokeStyle = ink(0.3);
    for (let i = 0; i < 9; i++) {
      let a = (i / 9) * 6.283 + r.next() * 0.4;
      let [x, y] = [0, 0];
      const n = 4 + (i % 2);
      for (let k = 0; k < n; k++) {
        a += (r.next() - 0.5) * 0.9;
        const [nx, ny] = [x + Math.cos(a) * 12.5, y + Math.sin(a) * 12.5];
        g.lineWidth = 7 * (1 - k / n) + 1;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(nx, ny);
        if (k === 1) g.lineTo(nx + Math.cos(a + 1.1) * 11, ny + Math.sin(a + 1.1) * 11);
        g.stroke();
        [x, y] = [nx, ny];
      }
    }
    disc(0, 0, 11, 0.3);
  });
  // bong bóng: vành sáng, chấm bóng
  at(CELL.bubble, () => {
    disc(0, 0, 54, 0.5, 0.55);
    g.strokeStyle = ink(0.9);
    g.lineWidth = 8;
    g.beginPath();
    g.arc(0, 0, 52, 0, 7);
    g.stroke();
    g.strokeStyle = ink(1);
    g.lineWidth = 11;
    g.beginPath();
    g.arc(0, 0, 33, 3.5, 4.6);
    g.stroke();
    disc(20, 22, 6, 1);
  });
  // vệt chém hình lưỡi liềm
  at(CELL.slash, () => {
    for (const [k, v, a] of [[0, 0.5, 0.6], [7, 1, 1]]) {
      g.fillStyle = ink(v, a);
      g.beginPath();
      g.arc(0, 18, 60 - k, Math.PI * 1.04, Math.PI * 1.96);
      g.arc(0, 36 - k, 56 - k * 0.6, Math.PI * 1.9, Math.PI * 1.1, true);
      g.fill();
    }
  });
  // mảnh tinh thể ba mặt
  at(CELL.shard, () => {
    for (const [v, pts] of [[0.45, [[0, -62], [26, -8], [12, 60], [-18, 34], [-24, -14]]], [0.75, [[0, -62], [4, 6], [12, 60], [-18, 34], [-24, -14]]], [1, [[0, -62], [4, 6], [-24, -14]]]] as [number, number[][]][]) {
      g.fillStyle = ink(v);
      g.beginPath();
      for (const [x, y] of pts) g.lineTo(x, y);
      g.fill();
    }
  });
  // mũi tên lên cấp
  at(CELL.chevron, () => {
    for (const [w, v] of [[30, 0.35], [17, 1]]) {
      g.strokeStyle = ink(v);
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(-38, 22);
      g.lineTo(0, -18);
      g.lineTo(38, 22);
      g.stroke();
    }
  });
  // vòng phép
  at(CELL.rune, () => {
    radial([[0, 0.5, 0.05], [0.7, 0.5, 0.2], [0.92, 0.6, 0.4], [1, 0.5, 0]], 64);
    g.strokeStyle = ink(1);
    for (const [rad, w] of [[60, 5], [47, 3]]) {
      g.lineWidth = w;
      g.beginPath();
      g.arc(0, 0, rad, 0, 7);
      g.stroke();
    }
    g.lineWidth = 3;
    for (const o of [0, 1.5708]) {
      g.beginPath();
      for (let i = 0; i < 3; i++) g.lineTo(Math.cos(o + (i / 3) * 6.283) * 46, Math.sin(o + (i / 3) * 6.283) * 46);
      g.closePath();
      g.stroke();
    }
    for (let i = 0; i < 12; i++) disc(Math.cos(i * 0.5236) * 53.5, Math.sin(i * 0.5236) * 53.5, 2.6, 1);
  });
  // cột sáng: mờ dần hai bên và lên trên
  at(CELL.beam, () => {
    for (let x = -62; x <= 62; x += 1) {
      const k = 1 - Math.abs(x) / 62;
      const grd = g.createLinearGradient(0, 62, 0, -62);
      const a = k * k * (0.8 + 0.2 * Math.sin(x * 0.55));
      grd.addColorStop(0, ink(0.4 + k * 0.6, a));
      grd.addColorStop(0.35, ink(0.4 + k * 0.6, a * 0.8));
      grd.addColorStop(1, ink(0.4 + k * 0.4, 0));
      g.fillStyle = grd;
      g.fillRect(x, -62, 1.6, 124);
    }
  });
  // vũng nước độc: mép lượn, rìa sẫm, lòng sáng
  at(CELL.pool, () => {
    const edge = Array.from({ length: 12 }, () => 0.84 + r.next() * 0.16);
    for (const [k, v] of [[62, 0.12], [55, 0.45], [46, 0.72]]) {
      g.fillStyle = ink(v, 0.96);
      g.beginPath();
      for (let i = 0; i <= 96; i++) {
        const t = (i / 96) * 12;
        const f = (1 - Math.cos((t % 1) * Math.PI)) / 2;
        const d = k * (edge[Math.floor(t) % 12] * (1 - f) + edge[(Math.floor(t) + 1) % 12] * f);
        g.lineTo(Math.cos((i / 96) * 6.283) * d, Math.sin((i / 96) * 6.283) * d);
      }
      g.fill();
    }
    g.strokeStyle = ink(1, 0.8);
    g.lineWidth = 4;
    for (const [x, y, q] of [[-14, -16, 18], [18, 12, 13], [-18, 22, 9]]) {
      g.beginPath();
      g.arc(x, y, q, 3.4, 5.6);
      g.stroke();
    }
  });

  // luồng gió xoáy: ba cánh lưỡi liềm đuổi nhau
  at(CELL.swirl, () => {
    for (const [w, v, a] of [[1, 0.5, 0.45], [0.55, 1, 0.95]])
      for (let i = 0; i < 6; i++) {
        const rad = i % 2 ? 40 : 56;
        const o = (i / 6) * 6.283;
        g.fillStyle = ink(v, a);
        g.beginPath();
        for (let k = 0; k <= 16; k++) g.lineTo(Math.cos(o + k * 0.085) * (rad + w * 5 * Math.sin((k / 16) * 3.14)), Math.sin(o + k * 0.085) * (rad + w * 5 * Math.sin((k / 16) * 3.14)));
        for (let k = 16; k >= 0; k--) g.lineTo(Math.cos(o + k * 0.085) * (rad - w * 5 * Math.sin((k / 16) * 3.14)), Math.sin(o + k * 0.085) * (rad - w * 5 * Math.sin((k / 16) * 3.14)));
        g.fill();
      }
  });
  // sao choáng: năm cánh tròn mập, viền đậm
  at(CELL.dizzy, () => {
    for (const [k, v] of [[1, 0.05], [0.74, 0.75], [0.46, 1]]) {
      g.fillStyle = g.strokeStyle = ink(v);
      g.lineWidth = 12 * k;
      g.beginPath();
      for (let i = 0; i < 10; i++) g.lineTo(Math.sin((i / 10) * 6.283) * (i % 2 ? 25 : 52) * k, -Math.cos((i / 10) * 6.283) * (i % 2 ? 25 : 52) * k);
      g.closePath();
      g.stroke();
      g.fill();
    }
  });
  // vòng cảnh báo: vành đôi, tám mũi nhọn chĩa vào trong
  at(CELL.warn, () => {
    radial([[0, 0.5, 0.12], [0.7, 0.5, 0.3], [0.95, 0.5, 0.42], [1, 0.5, 0]], 62);
    g.strokeStyle = g.fillStyle = ink(1);
    g.lineWidth = 6;
    g.beginPath();
    g.arc(0, 0, 58, 0, 7);
    g.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283;
      g.beginPath();
      g.moveTo(Math.cos(a) * 30, Math.sin(a) * 30);
      g.lineTo(Math.cos(a - 0.17) * 51, Math.sin(a - 0.17) * 51);
      g.lineTo(Math.cos(a + 0.17) * 51, Math.sin(a + 0.17) * 51);
      g.fill();
    }
  });
  // dấu cộng hồi máu
  at(CELL.plus, () => {
    for (const [l, w, v] of [[50, 23, 0.08], [43, 15, 0.8], [39, 9, 1]]) {
      g.fillStyle = ink(v);
      g.beginPath();
      g.roundRect(-l, -w, l * 2, w * 2, 6);
      g.roundRect(-w, -l, w * 2, l * 2, 6);
      g.fill();
    }
  });
  // chiếc lá: hai nửa sáng tối, gân giữa
  at(CELL.leaf, () => {
    for (const [side, v] of [[-1, 1], [1, 0.62]]) {
      g.fillStyle = ink(v);
      g.beginPath();
      g.moveTo(0, -58);
      g.bezierCurveTo(34 * side, -30, 36 * side, 22, 0, 48);
      g.fill();
    }
    g.strokeStyle = ink(0.3);
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(0, -40);
    g.lineTo(0, 62);
    g.stroke();
  });

  // kênh lục: vân loang (hai cỡ hạt) cho bốn ô đầu
  const img = g.getImageData(0, 0, S * 4, S);
  const N = 12;
  const cell = Array.from({ length: N * N * 2 }, () => r.next());
  const noise = (x: number, y: number, o: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [x - i, y - j];
    const q = (a: number, b: number) => cell[o + (a % N) + (b % N) * N];
    return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v;
  };
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S * 4; x++) {
      const q = (y * S * 4 + x) * 4;
      if (!img.data[q + 3]) continue;
      // mép ngoài tan trước, lòng tan sau
      const d = Math.hypot((x % S) - S / 2, y - S / 2) / (S / 2);
      img.data[q + 1] = 255 * Math.min(1, 0.62 * noise(x / 22, y / 22, 0) + 0.2 * noise(x / 9, y / 9, N * N) + (x < S * 3 ? d * 0.25 : 0.12));
    }
  g.putImageData(img, 0, 0);
  atlas = new THREE.CanvasTexture(c);
  atlas.colorSpace = THREE.NoColorSpace;
  return atlas;
}

const VERT = `
attribute vec4 iPos; attribute vec4 iCol; attribute vec4 iMisc;
varying vec2 vUv; varying vec4 vCol; varying float vAdd; varying float vTear;
void main(){
  vec2 cell = vec2(mod(iMisc.y, ${COLS}.0), floor(iMisc.y / ${COLS}.0));
  vUv = vec2((cell.x + uv.x) / ${COLS}.0, 1.0 - (cell.y + 1.0 - uv.y) / ${ROWS}.0);
  vCol = iCol; vAdd = iMisc.w; vTear = step(iMisc.y, 3.5);
  float s = sin(iMisc.x), c = cos(iMisc.x);
  vec2 p = position.xy * vec2(1.0, iMisc.z) * iPos.w;
  p = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  #ifdef FLAT
    vec4 mv = modelViewMatrix * vec4(iPos.x + p.x, iPos.y, iPos.z - p.y, 1.0);
  #else
    vec4 mv = modelViewMatrix * vec4(iPos.xyz, 1.0);
    mv.xy += p;
  #endif
  gl_Position = projectionMatrix * mv;
  #ifndef FLAT
    // chỉ kéo độ sâu lại gần máy quay (không đổi cỡ): mặt đất khỏi cắt ngang chân khói; quầng sáng phủ rộng nên kéo nhiều hơn
    vec4 pulled = projectionMatrix * vec4(mv.xy, min(-0.2, mv.z + iPos.w * (abs(iMisc.y - 4.0) < 0.5 ? 0.85 : 0.32)), 1.0);
    gl_Position.z = pulled.z / pulled.w * gl_Position.w;
  #endif
}`;
const FRAG = `
uniform sampler2D map; varying vec2 vUv; varying vec4 vCol; varying float vAdd; varying float vTear;
void main(){
  vec4 t = texture2D(map, vUv);
  float a = t.a * mix(vCol.a, smoothstep(t.g * 0.8, t.g * 0.8 + 0.2, vCol.a) * min(1.0, vCol.a * 4.0), vTear);
  if (a < 0.006) discard;
  // khói: chỗ khuất ngả tím; lửa, ánh sáng: rìa đậm màu, lõi gần trắng
  vec3 cool = vCol.rgb * mix(vec3(0.5, 0.45, 0.66), vec3(1.06), t.r);
  vec3 hot = mix(vCol.rgb * (vCol.rgb * 0.75 + 0.2), vCol.rgb, smoothstep(0.1, 0.7, t.r)) + vec3(0.95) * smoothstep(0.82, 1.0, t.r) * (0.35 + 0.65 * vCol.rgb) * min(1.0, vAdd * 3.5);
  vec3 c = linearToOutputTexel(vec4(min(mix(cool, hot, min(1.0, vAdd * 7.0)), vec3(1.0)), 1.0)).rgb;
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
