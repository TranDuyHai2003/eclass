/**
 * Phông xa + "màn trình diễn" của từng khu mở rộng Mê cung Hoạ âm (giai đoạn 3 — docs/ai-reviews/siren-witch/PHASE2_PLAN.md §12).
 * Thuần (không three.js) — test: tests/world/zoneVista.test.ts.
 *
 *  - BA LỚP chân trời (gần ~110–150 m · giữa ~200–260 m · xa ~320–370 m) bằng hình cắt giấy Codex (atlas zones_far.webp):
 *    lớp càng xa càng hoà về màu bóng của khu (phối cảnh không khí), vị trí 3D thật → thị sai thật khi người chơi đi.
 *  - Chuyển động cắt dán theo HARMONIC, lượng tử hoá: 12 Hz (rối: chim giấy bay vòng), 8 Hz (stop-motion: nhún, vĩ kéo),
 *    4 Hz (tranh: nghiêng run, đổi tỉ lệ theo ô nhịp, chớp tắt "xoá bản sao"). Mọi chuyển động tính trong vertex shader
 *    (0 cập nhật ma trận mỗi khung).
 *  - Một "màn trình diễn" mỗi khu, nhìn thấy ngay từ cửa vào (test kiểm góc nhìn):
 *    Biển Phím → XOẮN ỐC CAO ĐỘ (phím cùng tên thẳng một cột: mỗi vòng = một quãng tám = ×2 tần số);
 *    Phòng Chờ → PHÒNG CHỜ ÚP NGƯỢC trên trời (bản sao gấp ba, tự xoá dần từng món theo ô nhịp);
 *    Sa Mạc → TẤM ĐỒNG TRÊN TRỜI (cùng mode với tấm dưới chân — bản đồ đường nút nhìn từ xa) + cây vĩ khổng lồ kéo mép.
 * Toạ độ cục bộ của khu (gốc khu: lib/world/zoneGraph.ts).
 */
import type { FarName } from "./farAtlas";
import { SEA_Y } from "./keySea";

export type V3 = [number, number, number];
export type VistaZone = "keys" | "wait" | "desert";

/** kiểu chuyển động (shader zones/vistaMats.ts đọc cùng mã) */
export const VK = { still: 0, bob: 1, orbit: 2, scale: 3, slide: 4, blink: 5 } as const;
export type VKind = (typeof VK)[keyof typeof VK];
/** tần số lượng tử hoá của từng kiểu (Hz) — rối 12, stop-motion 8, tranh 4 */
export const VK_HZ: Record<VKind, number> = { 0: 4, 1: 8, 2: 12, 3: 4, 4: 8, 5: 4 };

/** mức hoà về màu bóng của ba lớp (gần → xa) */
export const LAYER_SIL = [0.12, 0.42, 0.72] as const;
/** khoảng cách (m) của ba lớp tính từ tâm khu */
export const LAYER_R: readonly (readonly [number, number])[] = [
  [110, 150],
  [200, 260],
  [320, 370],
];

export interface VistaItem {
  cut: FarName;
  /** khung B (lật hình 4 Hz — chim vỗ cánh); mặc định = cut */
  alt?: FarName;
  /** neo đáy giữa (cục bộ khu) */
  at: V3;
  /** rộng (m); cao theo tỉ lệ ảnh */
  w: number;
  layer: 0 | 1 | 2;
  /** hướng mặt tranh (mặt nhìn về (sin, cos)); mặc định quay về tâm khu */
  yaw?: number;
  /** quay về máy quay (trụ đứng) */
  bill?: boolean;
  kind?: VKind;
  /** biên độ: nhún (m) · bán kính bay vòng (m) · mức phồng tỉ lệ · quãng kéo (m) · tỉ lệ thời gian tắt */
  amp?: number;
  /** tốc độ góc bay vòng (rad/s) */
  speed?: number;
  phase?: number;
  /** sáng theo phách */
  glow?: boolean;
  /** lật dọc (treo ngược) */
  flipY?: boolean;
}

/** hàm băm tất định 0…1 (không dùng Math.random → bố cục giống nhau trên mọi máy) */
export const vh = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** hướng mặt tranh quay về tâm khu từ vị trí (x, z) */
export const faceCentre = (x: number, z: number) => Math.atan2(-x, -z);

/** rải n hình trên vòng lớp `layer` (góc lệch tất định), tránh nón [skipA ± skipW] (giữ trống hướng màn trình diễn) */
function ring(names: FarName[], n: number, layer: 0 | 1 | 2, seed: number, w: [number, number], y: [number, number], extra: Partial<VistaItem> = {}, skip?: [number, number]): VistaItem[] {
  const out: VistaItem[] = [];
  const [r0, r1] = LAYER_R[layer];
  for (let i = 0; i < n; i++) {
    let a = ((i + 0.5 + (vh(seed + i) - 0.5) * 0.7) / n) * Math.PI * 2;
    if (skip) {
      const d = Math.atan2(Math.sin(a - skip[0]), Math.cos(a - skip[0]));
      if (Math.abs(d) < skip[1]) a = skip[0] + Math.sign(d || 1) * skip[1];
    }
    const r = r0 + (r1 - r0) * vh(seed * 3 + i);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    out.push({ cut: names[i % names.length], at: [x, y[0] + (y[1] - y[0]) * vh(seed * 7 + i), z], w: w[0] + (w[1] - w[0]) * vh(seed * 5 + i), layer, ...extra });
  }
  return out;
}

/** chim giấy bay vòng (12 Hz, lật cánh 4 Hz) quanh tâm (cx, cz) */
function flock(n: number, seed: number, c: [number, number], r: [number, number], y: [number, number], w: number): VistaItem[] {
  return Array.from({ length: n }, (_, i): VistaItem => ({
    cut: "bird_a",
    alt: "bird_b",
    at: [c[0], y[0] + (y[1] - y[0]) * vh(seed + i * 3), c[1]],
    w: w * (0.8 + 0.4 * vh(seed + i)),
    layer: 0,
    bill: true,
    kind: VK.orbit,
    amp: r[0] + (r[1] - r[0]) * vh(seed * 2 + i),
    speed: (0.09 + 0.06 * vh(seed * 4 + i)) * (i % 3 === 0 ? -1 : 1),
    phase: vh(seed * 9 + i) * Math.PI * 2,
  }));
}

// ───────────── Màn trình diễn ─────────────

/** Biển Phím: xoắn ốc cao độ — 48 phím (4 quãng tám, từ C2), góc = lớp cao độ (12 phím một vòng), cao dần đều theo bán âm */
export const HELIX = { cx: 175, cz: -28, y0: SEA_Y, R: 20, dh: 2.0, n: 48, scale: 2.0, spin: 0.045 } as const;
export function helixKey(k: number): { x: number; y: number; z: number; yaw: number; pc: number } {
  const pc = ((k % 12) + 12) % 12;
  const th = (2 * Math.PI * pc) / 12;
  const c = Math.cos(th);
  const s = Math.sin(th);
  // thân phím (trục z cục bộ của hình) nằm theo bán kính: (sin yaw, cos yaw) = (cos θ, sin θ)
  return { x: HELIX.cx + HELIX.R * c, y: HELIX.y0 + k * HELIX.dh, z: HELIX.cz + HELIX.R * s, yaw: Math.atan2(c, s), pc };
}
/** tần số của phím k trên xoắn ốc (C2 = 65,41 Hz) — mỗi vòng ×2 */
export const helixFreq = (k: number) => 65.406 * Math.pow(2, k / 12);

/** Phòng Chờ: bản sao sảnh treo ngược (tâm, độ cao mặt sàn úp, tỉ lệ ×3) */
export const INVERTED = { cx: 120, cz: 0, y: 62, scale: 3, half: [32.5, 25] as const } as const;

/** Sa Mạc: tấm đồng trên trời — tâm, nửa cạnh, mặt quay về phía Tây (về cửa vào) */
export const SKY_PLATE = { cx: 185, cy: 62, cz: 8, half: 40, yaw: -Math.PI / 2 } as const;

/** điểm neo (cục bộ) của màn trình diễn — test: nhìn thấy từ cửa vào của khu */
export const SET_PIECE: Record<VistaZone, V3> = {
  keys: [HELIX.cx, HELIX.y0 + (HELIX.n * HELIX.dh) / 2, HELIX.cz],
  wait: [INVERTED.cx, INVERTED.y - 20, INVERTED.cz],
  desert: [SKY_PLATE.cx, SKY_PLATE.cy, SKY_PLATE.cz],
};
/** cửa vào chính của từng khu (id trong zoneGraph.DOORS) */
export const ENTRY_DOOR: Record<VistaZone, string> = { keys: "K_hub", wait: "W_keys", desert: "D_wait" };

// ───────────── Bố cục phông ba lớp ─────────────
const EAST: [number, number] = [0, 0.42];

function keysVista(): VistaItem[] {
  const sea = SEA_Y - 0.3;
  return [
    // gần: buồm nắp đàn trên biển, đảo phím nổi
    ...ring(["lidsail", "standisland", "lidsail", "lighthouse"], 7, 0, 11, [14, 22], [sea, sea], { kind: VK.bob, amp: 0.6 }, EAST),
    // giữa: hải đăng máy đếm nhịp sáng theo phách, buồm lớn, đảo phím bay
    ...ring(["lighthouse", "lidsail", "standisland"], 7, 1, 23, [30, 46], [sea, 24], { kind: VK.bob, amp: 1.4, glow: true }, EAST),
    // xa: buồm khổng lồ (vênh tỉ lệ — đổi cỡ theo ô nhịp) + mây giấy
    ...ring(["lidsail", "lighthouse"], 8, 2, 37, [70, 110], [sea - 4, sea - 4], { kind: VK.scale, amp: 0.12 }, EAST),
    ...ring(["cloud"], 5, 2, 41, [90, 140], [70, 120], { kind: VK.slide, amp: 10 }),
    // cá voi xếp nếp bơi vòng trên trời đêm (rối 12 Hz)
    { cut: "whale", at: [0, 62, 0], w: 70, layer: 1, bill: true, kind: VK.orbit, amp: 190, speed: 0.022, phase: 2.2 },
    ...flock(9, 5, [10, 0], [55, 85], [18, 34], 3.2),
  ];
}

function waitVista(): VistaItem[] {
  // sảnh có rèm cao ~9 m → phông phải TRÔI LƠ LỬNG cao hơn mép rèm (góc ngẩng > ~10°)
  return [
    ...ring(["chairstack", "vending", "speaker"], 7, 0, 53, [10, 16], [26, 40], { kind: VK.bob, amp: 1.1 }, EAST),
    ...ring(["clockstair", "chairstack", "vending", "speaker"], 8, 1, 61, [26, 40], [44, 70], { kind: VK.scale, amp: 0.18 }, EAST),
    ...ring(["clockstair", "chairstack"], 7, 2, 71, [60, 90], [64, 96], { kind: VK.blink, amp: 0.25 }, EAST),
    ...ring(["cloud"], 6, 2, 79, [80, 130], [70, 120], { kind: VK.slide, amp: 12 }),
    ...flock(10, 9, [0, 0], [40, 60], [16, 26], 2.6),
  ];
}

function desertVista(): VistaItem[] {
  return [
    ...ring(["forkobelisk", "gramophone", "hourglass", "forkobelisk"], 7, 0, 83, [14, 30], [-2, -2], { kind: VK.still }, EAST),
    ...ring(["mesa", "forkobelisk", "hourglass"], 7, 1, 89, [40, 70], [-4, -4], { kind: VK.scale, amp: 0.14 }, EAST),
    ...ring(["mesa", "mesa", "forkobelisk"], 8, 2, 97, [110, 170], [-8, -8], { kind: VK.still }),
    ...ring(["cloud"], 4, 2, 101, [80, 120], [80, 120], { kind: VK.slide, amp: 9 }),
    // cây vĩ khổng lồ kéo mép trên của tấm đồng trên trời (stop-motion 8 Hz, một lượt kéo mỗi ô nhịp)
    {
      cut: "bow",
      at: [SKY_PLATE.cx - 3, SKY_PLATE.cy + SKY_PLATE.half - 4, SKY_PLATE.cz],
      w: 120,
      layer: 0,
      yaw: SKY_PLATE.yaw,
      kind: VK.slide,
      amp: 26,
      phase: 0,
    },
    ...flock(6, 13, [0, 0], [50, 80], [16, 30], 2.8),
  ];
}

export const VISTA: Record<VistaZone, VistaItem[]> = { keys: keysVista(), wait: waitVista(), desert: desertVista() };
/** màu bóng (lớp xa hoà về) — gần màu chân trời của trời khu */
export const VISTA_SIL: Record<VistaZone, string> = { keys: "#2b1a44", wait: "#e6a08c", desert: "#e8c08a" };
