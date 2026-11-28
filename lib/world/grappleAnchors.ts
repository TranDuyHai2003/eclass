/**
 * Điểm bám tơ nhện của từng cảnh (thuần — dùng chung cho game và test). Mảng phẳng [x, y, z, …] + cờ "mép" (1 = có chỗ đứng
 * phía trên → kéo tới thì trèo lên; 0 = móc treo → kéo tới thì bật lên). Toạ độ khớp mô hình: số đo khung bao của
 * `props/hub_plaza.glb` và `props/imp_cosmos.glb` (đo bằng script đọc accessor min/max của GLB, 29/11/2026).
 * Vùng Kỳ quan không có danh sách: bám vào mặt khối rắn bất kỳ (tia qua lưới khối, lib/world/grapple.voxelRay).
 */
import { GATE_BY_ID, PROPS } from "./hubLayout";
import { CORRIDOR, ISLES } from "./impCosmos";

export interface AnchorSet {
  pts: Float32Array;
  ledge: Uint8Array;
  count: number;
}

function build(list: [number, number, number, 0 | 1][]): AnchorSet {
  const pts = new Float32Array(list.length * 3);
  const ledge = new Uint8Array(list.length);
  list.forEach(([x, y, z, l], i) => {
    pts[i * 3] = x;
    pts[i * 3 + 1] = y;
    pts[i * 3 + 2] = z;
    ledge[i] = l;
  });
  return { pts, ledge, count: list.length };
}

/** Quảng trường Khởi nguyên: lõi sáng giữa các vòng xoay, đỉnh 4 khung cổng, mái bảo tàng / đình Gương, ngọn cây lớn */
export function hubAnchors(): AnchorSet {
  const L: [number, number, number, 0 | 1][] = [
    // lõi hx_core (y 8,2…10,2) — treo dưới lõi, đu vòng quanh hồ
    [0, 7.7, 0, 0],
    // xà trên của khung cổng (đỉnh khung bao hx_gate_*: 8,3 / 7,1 / 6,7 / 6,6 m)
    [GATE_BY_ID.impossible.gx, 7.9, GATE_BY_ID.impossible.gz, 0],
    [GATE_BY_ID.siren.gx, 6.8, GATE_BY_ID.siren.gz, 0],
    [GATE_BY_ID.expanse.gx, 6.5, GATE_BY_ID.expanse.gz, 0],
    [GATE_BY_ID.valley.gx, 6.3, GATE_BY_ID.valley.gz, 0],
    // chóp vòm bảo tàng (11 m) và mái đình Gương (7,6 m)
    [-28, 10.6, 0, 0],
    [28, 7.3, 0, 0],
  ];
  // cành lớn (cao ~5,4 m × tỉ lệ), chìa 1,8 m về phía tâm sân — vòng đu không quét vào thân cây; chỉ cây to (tỉ lệ ≥ 1,2)
  for (const p of PROPS)
    if ((p.kind === "tree" || p.kind === "blossom") && p.s >= 1.2) {
      const r = Math.hypot(p.x, p.z) || 1;
      L.push([p.x - (p.x / r) * 1.8, 5.4 * p.s, p.z - (p.z / r) * 1.8, 0]);
    }
  return build(L);
}

/** Thế giới Bất Khả (ngoài sân): mép các đảo nổi (trèo lên được), kỳ quan lơ lửng trên đảo, mái hành lang Hilbert */
export function impossibleAnchors(): AnchorSet {
  const L: [number, number, number, 0 | 1][] = [];
  for (const i of ISLES) {
    const n = i.r >= 7 ? 8 : 6;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + 0.3;
      L.push([i.x + Math.cos(a) * i.r * 0.93, i.h + 0.05, i.z + Math.sin(a) * i.r * 0.93, 1]);
    }
  }
  // kỳ quan (khung bao ic_*): nút thắt, Lorenz, Hopf lơ lửng trên bệ; tháp Sierpiński; vỏ Fibonacci
  L.push([-64, 24.5, 26, 0], [80, 34, -26, 0], [6, 37, 96, 0], [58, 12, 42, 0], [-43, 8.5, -59, 0]);
  // mái hành lang Hilbert vươn ra vũ trụ (đứng được ở 3,7 m)
  const cx = (CORRIDOR.x0 + CORRIDOR.x1) / 2;
  for (const z of [-26, -36, -46]) L.push([cx, 3.75, z, 1]);
  return build(L);
}

/** cảnh có danh sách điểm bám; "voxel" = bám mặt khối bất kỳ; null = không dùng tơ nhện ở cảnh này */
export function anchorSource(scene: string): AnchorSet | "voxel" | null {
  if (scene === "hub") return hubAnchors();
  if (scene === "impossible") return impossibleAnchors();
  if (scene === "expanse") return "voxel";
  return null;
}
