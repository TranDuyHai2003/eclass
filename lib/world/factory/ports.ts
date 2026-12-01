/**
 * Mô tả CỔNG dùng chung cho lõi, cảnh và bóng ma (RESEARCH_PHASE1_CODEX.md §1.1 "Tương thích"): mặt nào nhận / xuất gì, đầu kia
 * của cặp vượt, ô lấy / thả / quét của tay gắp, bán kính cấp / nối của cột. Thay cho việc cảnh tự suy (`feeds` / `accepts`).
 *  • `describePorts(...)`: hàm thuần theo (loại, hướng, ô, tham số) — dùng được cho bóng ma TRƯỚC khi đặt, trên luồng chính.
 *  • `entPorts(sim, e)`: như trên + trạng thái sống (tay hợp lệ, thành phần điện, tỷ lệ cấp, đầu kia của cặp).
 * Hướng ở đây luôn là HƯỚNG ĐI của món (món đi theo hướng d để vào / ra ô).
 */
import { DX, DY, INS, INS_REACH, KIND, POLE_LINK, POLE_SUPPLY, RECIPES, SPLIT_MODE, opposite } from "./defs";
import type { FactorySim } from "./sim";

export interface PortCell {
  x: number;
  y: number;
}
export interface PortOut extends PortCell {
  /** bộ chia lọc: món chỉ đi ngả này (0 = mọi món) */
  only?: number;
  /** hướng đi của món khi ra */
  dir: number;
  /** main = đầu ra chính, side = đồng sản phẩm, way = một ngả của bộ chia (0 trái, 1 trước, 2 phải) */
  role: "main" | "side" | "way";
  way?: number;
}
export interface PortInfo {
  kind: number;
  x: number;
  y: number;
  dir: number;
  /** hướng đi của món mà ô nhận (rỗng = không nhận qua băng / máy kề) */
  inDirs: number[];
  /** món nhận được (null = mọi món, [] = không nhận) */
  accepts: number[] | null;
  outs: PortOut[];
  /** hướng của tay gắp lấy được từ ô này (tay phải có dir trùng) — rỗng = tay không lấy được */
  pickDirs: number[];
  /** tay gắp: ô lấy, ô thả, ô quét (trung gian của tay dài) */
  pick?: PortCell;
  drop?: PortCell;
  sweep?: PortCell[];
  /** cặp vượt: vai, đầu kia, ô giữa */
  role?: "entry" | "exit";
  partner?: PortCell;
  span?: PortCell[];
  /** cột: bán kính cấp (Manhattan, cùng cao độ) và nối cột (Manhattan, chênh ≤ 1) */
  supplyR?: number;
  linkR?: number;
  /** máy / nguồn điện cần bám cột trong bán kính này */
  needsPole?: number;
  // ── sống ──
  valid?: boolean;
  comp?: number;
  rate?: number;
}

const at = (x: number, y: number, d: number, k = 1): PortCell => ({ x: x + DX[d] * k, y: y + DY[d] * k });

/** cổng theo loại / hướng / tham số (thuần — bóng ma trước khi đặt) */
export function describePorts(kind: number, dir: number, x: number, y: number, p0 = 0, p1 = 0, p2 = 0): PortInfo {
  const back = opposite(dir);
  const all = [0, 1, 2, 3];
  const base: PortInfo = { kind, x, y, dir, inDirs: [], accepts: [], outs: [], pickDirs: [] };
  switch (kind) {
    case KIND.BELT:
      return { ...base, inDirs: all.filter((d) => d !== back), accepts: null, outs: [{ ...at(x, y, dir), dir, role: "main" }], pickDirs: all };
    case KIND.SPLIT: {
      const ways = [(dir + 3) & 3, dir, (dir + 1) & 3];
      return { ...base, inDirs: [dir], accepts: null, outs: ways.map((d, i) => ({ ...at(x, y, d), dir: d, role: "way" as const, way: i, only: p0 === SPLIT_MODE.FILTER && (p1 & 3) === i ? p1 >> 2 : 0 })), pickDirs: [] };
    }
    case KIND.SOURCE:
      return { ...base, outs: [{ ...at(x, y, dir), dir, role: "main" }], pickDirs: p2 ? [] : [dir] };
    case KIND.MACHINE: {
      const r = RECIPES[p0];
      const outs: PortOut[] = [{ ...at(x, y, dir), dir, role: "main" }];
      const faces = [dir];
      if (r?.out2) {
        const d2 = (dir + 1) & 3;
        outs.push({ ...at(x, y, d2), dir: d2, role: "side" });
        faces.push(d2);
      }
      return { ...base, inDirs: all.filter((d) => !faces.includes(opposite(d))), accepts: r ? r.inputs.map(([it]) => it) : [], outs, pickDirs: faces, needsPole: POLE_SUPPLY };
    }
    case KIND.CHEST:
      return { ...base, inDirs: all.filter((d) => d !== back), accepts: null, outs: [{ ...at(x, y, dir), dir, role: "main" }], pickDirs: [dir] };
    case KIND.SINK:
      return { ...base, inDirs: all, accepts: p0 ? [p0] : null };
    case KIND.INSERTER: {
      const r = INS_REACH[p0] ?? 1;
      return {
        ...base,
        pick: at(x, y, back, r),
        drop: at(x, y, dir, r),
        sweep: r === 2 ? [at(x, y, back), at(x, y, dir)] : [],
        accepts: p0 === INS.FILTER ? (p1 ? [p1] : []) : null,
      };
    }
    case KIND.TUNNEL:
    case KIND.BRIDGE: {
      const entry = p0 === 0;
      const len = p2;
      const span: PortCell[] = [];
      for (let j = 1; j < len; j++) span.push(entry ? at(x, y, dir, j) : at(x, y, back, j));
      return {
        ...base,
        role: entry ? "entry" : "exit",
        // miệng vào nhận từ sau và nạp cạnh (không nhận từ phía trước)
        inDirs: entry ? all.filter((d) => d !== back) : [],
        accepts: entry ? null : [],
        outs: entry ? [] : [{ ...at(x, y, dir), dir, role: "main" }],
        partner: entry ? at(x, y, dir, len) : at(x, y, back, len),
        span,
      };
    }
    case KIND.POLE:
      return { ...base, supplyR: POLE_SUPPLY, linkR: POLE_LINK };
    case KIND.GEN:
      return { ...base, needsPole: POLE_SUPPLY };
    // bộ luật 5: cửa phóng nhận vào phễu từ sau / hai bên (mặt phóng không nhận); bệ đón xuất ra phía trước như kho
    case KIND.LAUNCH:
      return { ...base, inDirs: all.filter((d) => d !== back), accepts: null };
    case KIND.CATCH:
      return { ...base, outs: [{ ...at(x, y, dir), dir, role: "main" }] };
  }
  return base;
}

/** cổng của thực thể đang có + trạng thái sống */
export function entPorts(sim: FactorySim, e: number): PortInfo {
  const p = describePorts(sim.kind[e], sim.dir[e], sim.ex[e], sim.ey[e], sim.p0[e], sim.p1[e], sim.p2[e]);
  const k = sim.kind[e];
  if (k === KIND.INSERTER) p.valid = !!sim.insValid[e];
  if (k === KIND.MACHINE || k === KIND.GEN || k === KIND.POLE) {
    const c = sim.comp[e];
    p.comp = c;
    p.rate = k === KIND.MACHINE ? sim.wRate[e] : c >= 0 ? sim.compRate[c] : 0;
  }
  if (k === KIND.TUNNEL || k === KIND.BRIDGE) {
    const o = sim.p1[e];
    p.partner = { x: o % sim.W, y: (o / sim.W) | 0 };
  }
  return p;
}
