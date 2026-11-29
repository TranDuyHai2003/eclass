/**
 * Phòng "Học cùng nhau" (Study with me): bố cục thuần — dùng chung cho cảnh 3D (GLB Blender + bản thủ tục dự phòng),
 * va chạm, chỗ ngồi và test. Bản vẽ Blender (scripts/study-room.py) đọc CHÍNH các hằng số này (xuất JSON) → mô hình và
 * va chạm luôn khớp nhau.
 * Toạ độ game: x đông(+)–tây(−), z bắc(−)–nam(+), y lên. Thư viện hai tầng giá 22 × 18 m, trần 8 m.
 *
 *  bắc: cửa sổ vòm lớn ở giữa (nắng chiều + tia sáng), ghế ngồi bậu cửa; hai bên là giá sách, cột cạnh cửa sổ treo
 *       hai cuộn thư pháp "Học" · "Hỏi"; giá vẽ (bảng đồng hồ chung + danh ngôn) trước cửa sổ
 *  giữa: 8 bàn dài × 2 ghế (16 chỗ), quay mặt về cửa sổ; lối giữa trải thảm, đèn lồng treo
 *  tây: giá sách hai tầng có ban công + thang, hai dãy giá đứng; lò sưởi + hai ghế bành (góc đọc sách)
 *  đông bắc: góc thiền — sàn chiếu tatami nâng nhẹ, bồ đoàn, cửa sổ tròn, hốc tokonoma treo "Tĩnh", chậu nước đá
 *  đông nam: vườn trong nhà dưới giếng trời (cây phong trong bồn tròn)
 *  nam: cửa ra Quảng trường, bục sách (danh ngôn) cạnh lối vào
 */

/** nửa bề ngang (x), nửa chiều sâu (z), chiều cao trần */
export const SR = { W: 11, D: 9, H: 8 } as const;
/** giới hạn đi lại (trừ bề dày tường + bán kính người) */
export const WALK = { x: SR.W - 0.4, z: SR.D - 0.35 } as const;

export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
const rect = (cx: number, cz: number, hx: number, hz: number): Rect => ({ x0: cx - hx, x1: cx + hx, z0: cz - hz, z1: cz + hz });

/** bàn học: tâm (x, z), mặt bàn dài 2,6 × sâu 0,9, cao 0,76 */
export const TABLE = { hx: 1.3, hz: 0.45, h: 0.76 } as const;
export const TABLE_COLS = [-2.8, 2.8] as const;
export const TABLE_ROWS = [-5.4, -2.6, 0.2, 3.0] as const;
export const TABLES: { x: number; z: number }[] = TABLE_ROWS.flatMap((z) => TABLE_COLS.map((x) => ({ x, z })));

/** ghế: phía nam bàn (người ngồi nhìn về bắc — về cửa sổ vòm), hai ghế mỗi bàn */
export const CHAIR = { hx: 0.24, hz: 0.24, seat: 0.46, back: 0.95, dz: 0.82, dx: 0.65 } as const;

export interface Seat {
  id: number;
  /** tâm ghế */
  x: number;
  z: number;
  /** hướng nhìn khi ngồi (π = nhìn về bắc, −z) */
  yaw: number;
  /** chỗ đứng sau lưng ghế (đứng dậy thì về đây) */
  sx: number;
  sz: number;
  table: number;
}
export const SEATS: Seat[] = TABLES.flatMap((t, ti) =>
  [-1, 1].map((s, k) => {
    const x = t.x + s * CHAIR.dx;
    const z = t.z + CHAIR.dz;
    return { id: ti * 2 + k, x, z, yaw: Math.PI, sx: x, sz: z + 0.72, table: ti };
  }),
);

/** cửa sổ vòm lớn tường bắc: bậu y0, chân vòm y1, nửa bề rộng hw (đỉnh vòm = y1 + hw) */
export const WINDOWS = [{ x: 0, y0: 1.1, y1: 5.2, hw: 2.4 }] as const;
/**
 * Hướng TỚI mặt trời chiều (chuẩn hoá): từ phía bắc hơi tây, thấp — nắng vàng xiên qua cửa sổ vòm rọi xuống lối giữa.
 * Bản bake Blender đặt đèn mặt trời theo hướng này; tia sáng (god rays) trong game cũng vậy → khớp vệt nắng trên sàn.
 */
export const SUN_DIR: readonly [number, number, number] = (() => {
  const v = [-0.32, 0.5, -0.8];
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l] as const;
})();
/** ghế ngồi bậu cửa (đệm dài dưới cửa sổ vòm) */
export const WINDOW_SEAT = rect(0, -SR.D + 0.3, 2.5, 0.3);
/** giá vẽ trước cửa sổ: bảng đồng hồ chung + danh ngôn (mặt quay về nam, về phía bàn) */
export const EASEL = { x: 0, z: -7.3, w: 2.2, h: 1.25, y: 1.55 } as const;

/** giá sách sát tường: wall = tường nào, [a0, a1] = khoảng chạy dọc tường (theo z với tường đông/tây, theo x với bắc/nam) */
export type Wall = "n" | "s" | "e" | "w";
export const SHELF_DEPTH = 0.5;
export const SHELF_RUNS: { wall: Wall; a0: number; a1: number }[] = [
  { wall: "w", a0: -8.5, a1: 1.2 },
  { wall: "w", a0: 4.0, a1: 8.5 },
  { wall: "n", a0: -10.5, a1: -3.0 },
  { wall: "n", a0: 3.0, a1: 5.7 },
  { wall: "s", a0: -10.5, a1: -2.0 },
  { wall: "s", a0: 2.0, a1: 5.4 },
  { wall: "e", a0: -0.6, a1: 1.8 },
];
/** giá đứng (hai mặt) nhô ra từ tường tây — tạo lối đi giữa các dãy sách */
export const STACKS: Rect[] = [rect(-8.9, -6.3, 1.6, 0.3), rect(-8.9, -3.1, 1.6, 0.3)];
/** ban công tầng giá trên (chỉ để nhìn — không đi lên được): cao y, sâu d, chạy dọc tường tây + nam + nửa tây tường bắc */
export const GALLERY = { y: 3.6, d: 1.05 } as const;

/** lò sưởi (tường tây) + góc đọc sách: hai ghế bành, bàn trà tròn */
export const FIREPLACE = { x: -SR.W + 0.35, z: 2.6, hw: 1.1, depth: 0.7 } as const;
export const ARMCHAIRS: { x: number; z: number; yaw: number }[] = [
  { x: -8.3, z: 1.5, yaw: -Math.PI / 2 - 0.5 },
  { x: -8.3, z: 3.7, yaw: -Math.PI / 2 + 0.5 },
];
export const TEA_TABLE = { x: -8.8, z: 2.6, r: 0.38 } as const;

/** góc thiền: sàn tatami nâng h (bước lên được), vách shoji, cửa sổ tròn tường đông, hốc tokonoma tường bắc */
export const ZEN = { x0: 6.0, x1: SR.W, z0: -SR.D, z1: -1.4, h: 0.12 } as const;
export const MOON_WINDOW = { z: -5.2, y: 2.5, r: 1.35 } as const;
export const TOKONOMA = rect(8.9, -SR.D + 0.35, 1.3, 0.35);
/** vách shoji (mỏng, chặn đường): góc tây bắc và góc đông nam của sàn thiền — để hở lối vào rộng */
export const SHOJI: Rect[] = [rect(6.05, -8.15, 0.05, 0.85), rect(10.1, -1.45, 0.9, 0.05)];
/** bồ đoàn ngồi thiền (giẫm qua được), bàn thấp, chậu nước đá, cây bonsai, đèn giấy andon */
export const CUSHIONS: { x: number; z: number }[] = [
  { x: 9.2, z: -6.5 },
  { x: 9.2, z: -5.2 },
  { x: 9.2, z: -3.9 },
  { x: 7.6, z: -5.9 },
  { x: 7.6, z: -4.5 },
];
export const LOW_TABLE = rect(8.4, -2.6, 0.5, 0.3);
export const ROUND_PROPS: { kind: "basin" | "bonsai" | "andon" | "plant" | "garden" | "tea"; x: number; z: number; r: number }[] = [
  { kind: "basin", x: 6.9, z: -6.6, r: 0.42 },
  { kind: "andon", x: 10.4, z: -8.3, r: 0.22 },
  { kind: "andon", x: 10.4, z: -2.1, r: 0.22 },
  { kind: "garden", x: 8.3, z: 4.6, r: 1.7 },
  { kind: "plant", x: -10.3, z: 8.3, r: 0.4 },
  { kind: "plant", x: 10.3, z: 8.3, r: 0.4 },
  { kind: "plant", x: 5.6, z: 8.3, r: 0.35 },
  { kind: "plant", x: -2.6, z: -8.3, r: 0.35 },
  { kind: "tea", x: TEA_TABLE.x, z: TEA_TABLE.z, r: TEA_TABLE.r },
];
/** giếng trời trên vườn trong nhà */
export const SKYLIGHT = { x: 8.3, z: 4.6, hw: 1.6 } as const;

/** cửa ra (tường nam) + điểm xuất hiện (nhìn về bắc: lối giữa, các bàn, cửa sổ vòm) */
export const DOOR = { x: 0, z: SR.D, hw: 1.0 } as const;
export const STUDY_SPAWN = { x: 0, z: 5.4 } as const;
export const EXIT_POINT = { x: 0, z: 8.2, r: 1.25 } as const;
/** bục đọc (cuốn sách mở hiện một danh ngôn) cạnh lối vào — mặt sách quay về nam (đọc được khi vừa bước vào), hơi xoay về lối giữa */
export const LECTERN = { x: -2.3, z: 6.6, yaw: 0.35 } as const;

/** đèn lồng treo (giữa phòng) — vị trí (x, z), đáy đèn ở độ cao y */
export const LANTERNS: { x: number; z: number; y: number }[] = TABLE_ROWS.flatMap((z) => [-2.8, 2.8].map((x) => ({ x, z: z - 0.1, y: 3.2 })));

/** tranh / thư pháp treo tường (để cảnh 3D đặt tấm vẽ; GLB có khung tương ứng); tỉ lệ khung = tỉ lệ ảnh vẽ (thư pháp 2:3, tranh 3:2, xoắn 1:1) */
export interface ArtSlot {
  id: "hoc" | "hoi" | "tinh" | "tam" | "stars" | "euler" | "spiral";
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  /** góc quay quanh trục y để mặt tranh (+z cục bộ) hướng vào phòng */
  rotY: number;
}
export const ART: ArtSlot[] = [
  // hai cột ốp gỗ hai bên cửa sổ vòm (mặt cột nhô 0,16 m khỏi tường bắc, quay về nam)
  { id: "hoc", x: -2.82, y: 3.3, z: -SR.D + 0.2, w: 0.64, h: 0.96, rotY: 0 },
  { id: "hoi", x: 2.82, y: 3.3, z: -SR.D + 0.2, w: 0.64, h: 0.96, rotY: 0 },
  // hốc tokonoma (góc thiền)
  { id: "tinh", x: TOKONOMA.x0 + 1.3, y: 1.65, z: -SR.D + 0.06, w: 0.84, h: 1.26, rotY: 0 },
  // tường đông góc thiền, cạnh cửa sổ tròn
  { id: "tam", x: SR.W - 0.06, y: 2.2, z: -2.6, w: 0.72, h: 1.08, rotY: -Math.PI / 2 },
  // trên lò sưởi: bản đồ sao
  { id: "stars", x: -SR.W + 0.84, y: 2.45, z: FIREPLACE.z, w: 1.5, h: 1.0, rotY: Math.PI / 2 },
  // trên vòm cửa ra (tường nam): đẳng thức Euler
  { id: "euler", x: 0, y: 3.95, z: SR.D - 0.06, w: 1.65, h: 1.1, rotY: Math.PI },
  // tường đông, trên giá sách thấp (nhìn thấy từ dãy bàn phía đông): đường xoắn vàng
  { id: "spiral", x: SR.W - 0.06, y: 3.7, z: 0.6, w: 1.1, h: 1.1, rotY: -Math.PI / 2 },
];

/** chạy dọc một tường → hình chữ nhật va chạm của giá sách sâu `depth` */
export function wallRunRect(wall: Wall, a0: number, a1: number, depth = SHELF_DEPTH): Rect {
  const { W, D } = SR;
  if (wall === "w") return { x0: -W, x1: -W + depth, z0: a0, z1: a1 };
  if (wall === "e") return { x0: W - depth, x1: W, z0: a0, z1: a1 };
  if (wall === "n") return { x0: a0, x1: a1, z0: -D, z1: -D + depth };
  return { x0: a0, x1: a1, z0: D - depth, z1: D };
}

export const COLLIDER_RECTS: Rect[] = (() => {
  const r: Rect[] = [];
  for (const t of TABLES) r.push(rect(t.x, t.z, TABLE.hx, TABLE.hz));
  for (const s of SEATS) r.push(rect(s.x, s.z, CHAIR.hx, CHAIR.hz));
  for (const s of SHELF_RUNS) r.push(wallRunRect(s.wall, s.a0, s.a1));
  r.push(...STACKS);
  r.push({ x0: -SR.W, x1: -SR.W + FIREPLACE.depth + 0.35, z0: FIREPLACE.z - FIREPLACE.hw, z1: FIREPLACE.z + FIREPLACE.hw });
  for (const a of ARMCHAIRS) r.push(rect(a.x, a.z, 0.42, 0.42));
  r.push(WINDOW_SEAT, rect(EASEL.x, EASEL.z, EASEL.w / 2 + 0.05, 0.25), TOKONOMA, LOW_TABLE, ...SHOJI, rect(LECTERN.x, LECTERN.z, 0.3, 0.3));
  return r;
})();

/** khoảng cách từ điểm tới hình chữ nhật (0 nếu ở trong) */
function rectDist(x: number, z: number, b: Rect) {
  const dx = Math.max(b.x0 - x, 0, x - b.x1);
  const dz = Math.max(b.z0 - z, 0, z - b.z1);
  return Math.hypot(dx, dz);
}

/**
 * Va chạm: true nếu (x, z) bị chặn. `seat` = chỗ đang ngồi (không tự chặn chính ghế của mình).
 */
export function studyBlocked(x: number, z: number, pad = 0.28, seat: number | null = null): boolean {
  if (Math.abs(x) > WALK.x || Math.abs(z) > WALK.z) return true;
  for (let i = 0; i < COLLIDER_RECTS.length; i++) {
    if (seat !== null && i === TABLES.length + seat) continue;
    if (rectDist(x, z, COLLIDER_RECTS[i]) < pad) return true;
  }
  for (const p of ROUND_PROPS) if (Math.hypot(x - p.x, z - p.z) < p.r + pad) return true;
  return false;
}

/** độ cao sàn tại (x, z): sàn tatami góc thiền nâng ZEN.h, còn lại 0 */
export function studyFloor(x: number, z: number): number {
  return x > ZEN.x0 && x < ZEN.x1 && z > ZEN.z0 && z < ZEN.z1 ? ZEN.h : 0;
}

/** tranh / thư pháp mà người ở (x, z) đang đứng trước mặt (≤ reach m tính trên sàn, ở phía mặt tranh), hoặc null */
export function artNear(x: number, z: number, reach = 2.4): ArtSlot | null {
  let best: ArtSlot | null = null;
  let bd = reach;
  for (const a of ART) {
    const dx = x - a.x;
    const dz = z - a.z;
    // phía sau tường / sau lưng tranh thì không tính
    if (dx * Math.sin(a.rotY) + dz * Math.cos(a.rotY) < 0.3) continue;
    const d = Math.hypot(dx, dz);
    if (d < bd) {
      bd = d;
      best = a;
    }
  }
  return best;
}

/** ghế gần nhất trong tầm với (đứng sau / cạnh ghế), hoặc null */
export function seatNear(x: number, z: number, reach = 1.05): Seat | null {
  let best: Seat | null = null;
  let bd = reach;
  for (const s of SEATS) {
    const d = Math.hypot(x - s.x, z - s.z);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}

/** ghế mà một người ở (x, z) đang ngồi (trong 0,35 m) — để đếm chỗ đã có người */
export function seatAt(x: number, z: number): number | null {
  for (const s of SEATS) if (Math.hypot(x - s.x, z - s.z) < 0.35) return s.id;
  return null;
}

/**
 * Gợi ý chỗ ngồi cho người mới vào: ghế trống, ưu tiên KHÔNG sát người khác (cùng bàn) nhưng vẫn
 * thấy nhau (hiệu ứng "học cạnh nhau" mà không bị làm phiền), rồi gần cửa sổ, rồi gần lối giữa.
 */
export function suggestSeat(occupied: Iterable<number>): Seat | null {
  const occ = new Set(occupied);
  let best: Seat | null = null;
  let bs = -Infinity;
  for (const s of SEATS) {
    if (occ.has(s.id)) continue;
    const mate = SEATS.find((o) => o.table === s.table && o.id !== s.id);
    const crowded = mate && occ.has(mate.id) ? 1 : 0;
    // có người trong phòng → ưu tiên bàn kế bên bàn có người (cùng hàng hoặc hàng trên/dưới)
    let near = 0;
    if (occ.size) {
      let dmin = Infinity;
      for (const o of occ) {
        const so = SEATS[o];
        if (so) dmin = Math.min(dmin, Math.hypot(so.x - s.x, so.z - s.z));
      }
      near = dmin < 7 ? 1 : 0;
    }
    const score = -crowded * 10 + near * 3 - (s.z + SR.D) * 0.3 - Math.abs(s.x) * 0.05;
    if (score > bs) {
      bs = score;
      best = s;
    }
  }
  return best;
}
