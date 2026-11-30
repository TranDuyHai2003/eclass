/**
 * Đoạn vượt địa hình — Hầm đá và Cầu guồng (bộ luật 2 — RESEARCH_PHASE1_CODEX.md §1.3).
 *
 * Đặt NGUYÊN TỬ cả hai miệng: miệng vào ở (x, y), miệng ra ở (x, y) + d·dir, 2 ≤ d ≤ 6 (tối đa 5 ô ở giữa). Miệng vào nhận từ sau và nạp cạnh (như băng), không nhận từ
 * phía trước; miệng ra chỉ xuất tới trước. Trên đồ thị đoạn, cặp là một quãng d + 1 ô logic (hai miệng + d − 1 ô ẩn): cặp d = 5 dài
 * 6 × 120 đơn vị con → 120 tick từ biên vào tới biên ra ở tốc độ 6, chứa 24 vị trí nén, vẫn tối đa 240 món/phút.
 *  • Hầm: hai miệng cùng cao độ; mọi ô giữa không phải nước, không cấm khoan, cao độ ≥ miệng (đi dưới nền / dải đá); hai hầm CÙNG
 *    trục không được chung ô ngầm (khác trục thì giao nhau được — hai độ sâu).
 *  • Cầu: hai miệng chênh ≤ 1 bậc; mặt cầu = cao độ miệng cao hơn; ô giữa không cao hơn mặt cầu, ô cao bằng mặt cầu phải trống (và
 *    bị giữ chỗ khi cầu còn); có ít nhất một ô giữa là nước hoặc thấp hơn mặt cầu; hai cầu không giao / chồng nhau.
 */
import { DX, DY, KIND, PAIR_MAX, PAIR_MIN, TER } from "./defs";
import type { CmdError, FactorySim } from "./sim";

export interface PairCheck {
  ok: boolean;
  err?: CmdError;
  /** miệng ra */
  ex?: number;
  ey?: number;
  /** ô giữa gây lỗi (nếu có) */
  at?: { x: number; y: number };
}

/** các ô giữa của cặp (miệng vào (x, y), hướng dir, khoảng cách tâm len) */
export function pairCells(x: number, y: number, dir: number, len: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let j = 1; j < len; j++) out.push({ x: x + DX[dir] * j, y: y + DY[dir] * j });
  return out;
}

export function checkPair(sim: FactorySim, kind: number, x: number, y: number, dir: number, len: number): PairCheck {
  if (sim.ruleset === 1) return { ok: false, err: "ruleset" };
  if (kind !== KIND.TUNNEL && kind !== KIND.BRIDGE) return { ok: false, err: "param" };
  const ex = x + DX[dir] * len;
  const ey = y + DY[dir] * len;
  if (!Number.isInteger(len) || len < PAIR_MIN || len > PAIR_MAX) return { ok: false, err: "range", ex, ey };
  const a = sim.idx(x, y);
  const b = sim.idx(ex, ey);
  if (a < 0 || b < 0) return { ok: false, err: "bounds", ex, ey };
  for (const c of [a, b]) {
    if (!sim.land[sim.at(c)]) return { ok: false, err: "water", ex, ey };
    if (sim.cell[sim.at(c)] >= 0) return { ok: false, err: "occupied", ex, ey };
    if (sim.tflags[sim.at(c)] & TER.SLOT) return { ok: false, err: "slot", ex, ey };
    if (sim.deck[sim.at(c)] >= 0 && sim.height[sim.at(c)] >= sim.deck[sim.at(c)]) return { ok: false, err: "clearance", ex, ey };
  }
  const ha = sim.height[sim.at(a)];
  const hb = sim.height[sim.at(b)];
  const axis = dir & 1 ? 2 : 1;
  if (kind === KIND.TUNNEL) {
    if (ha !== hb) return { ok: false, err: "height", ex, ey };
    for (let j = 1; j < len; j++) {
      const mx = x + DX[dir] * j;
      const my = y + DY[dir] * j;
      const m = sim.idx(mx, my);
      if (sim.tflags[sim.at(m)] & (TER.WATER | TER.NOBORE) || sim.height[sim.at(m)] < ha) return { ok: false, err: "terrain", ex, ey, at: { x: mx, y: my } };
      if (sim.under[sim.at(m)] & axis) return { ok: false, err: "cross", ex, ey, at: { x: mx, y: my } };
    }
    return { ok: true, ex, ey };
  }
  if (Math.abs(ha - hb) > 1) return { ok: false, err: "height", ex, ey };
  const deck = Math.max(ha, hb);
  let gap = false;
  for (let j = 1; j < len; j++) {
    const mx = x + DX[dir] * j;
    const my = y + DY[dir] * j;
    const m = sim.idx(mx, my);
    const h = sim.height[sim.at(m)];
    if (sim.deck[sim.at(m)] >= 0) return { ok: false, err: "cross", ex, ey, at: { x: mx, y: my } };
    if (h > deck) return { ok: false, err: "clearance", ex, ey, at: { x: mx, y: my } };
    if (h === deck && !(sim.tflags[sim.at(m)] & TER.WATER) && sim.cell[sim.at(m)] >= 0) return { ok: false, err: "clearance", ex, ey, at: { x: mx, y: my } };
    if (sim.tflags[sim.at(m)] & TER.WATER || h < deck) gap = true;
  }
  if (!gap) return { ok: false, err: "terrain", ex, ey };
  return { ok: true, ex, ey };
}

/** bóng ma: với miệng vào đã chọn, mọi ô ra trên trục (d = 1 … PAIR_MAX + 1) kèm hợp lệ / lý do */
export function pairTargets(sim: FactorySim, kind: number, x: number, y: number, dir: number): { len: number; x: number; y: number; ok: boolean; err?: CmdError }[] {
  const out: { len: number; x: number; y: number; ok: boolean; err?: CmdError }[] = [];
  // lưới theo trang: đọc địa hình tới PAIR_MAX + 1 ô → cấp trang (bộ đệm)
  sim.ensureAround(x, y, PAIR_MAX + 2);
  for (let len = 1; len <= PAIR_MAX + 1; len++) {
    const r = checkPair(sim, kind, x, y, dir, len);
    out.push({ len, x: x + DX[dir] * len, y: y + DY[dir] * len, ok: r.ok, err: r.err });
  }
  return out;
}
