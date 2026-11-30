/**
 * Tay gắp (bộ luật 2 — RESEARCH_PHASE1_CODEX.md §1.2).
 *
 * Ô tay là bản lề, `dir` chỉ về đích thả. Tay thường / lọc lấy ở c − dir, thả ở c + dir; tay dài lấy ở c − 2·dir, thả ở c + 2·dir
 * (hai ô trung gian phải trống hoặc là băng thường — `insValid`). Máy trạng thái:
 *   READY  lấy đúng một món ở tick t → OUT, hẹn thả t + quay;
 *   OUT    tới hạn: thả; đích từ chối → HOLD (chờ "ô thả có chỗ");
 *   HOLD   thử thả mỗi lần được đánh thức; thả được ở u → BACK, hẹn về u + quay;
 *   BACK   tới hạn → READY và lấy NGAY trong cùng lượt.
 * Chu kỳ khi nguồn đầy, đích thoáng: 10 + 10 tick → 60 món/phút (tay dài 12 + 12 → 50/phút).
 *
 * Lấy (trong lượt của tay, pha thực thể — trước khi đoạn tiến): băng = món gần mép ra nhất trong ô lấy (ô lấy luôn là ĐUÔI đoạn,
 * xem topo.ts), tay thường chỉ xét món đầu, tay lọc xét lần lượt; máy = thành phẩm ở mặt đầu ra (chính: trước, phụ: phải); kho = đầu
 * FIFO ở mặt xuất; nguồn đều = món đã tới hạn ở cửa xuất (khởi động đồng hồ lần phát sau). Bộ chia KHÔNG bị kéo: bộ chia tự giao
 * món cho tay READY đặt ở một ngả ra (`tryPushToInserter`). Tay rảnh chỉ lấy món mà đích chấp nhận về LOẠI (đầy tạm thời vẫn lấy).
 */
import { INS, INS_REACH, INS_ST, INS_SWING, KIND, MB, REASON, RECIPES, SUB, TKEY, opposite } from "./defs";
import type { FactorySim } from "./sim";
import { ctlOff } from "./rs3";

export function insPickCell(sim: FactorySim, e: number) {
  return sim.nbk(sim.cellOf(e), opposite(sim.dir[e]), INS_REACH[sim.p0[e]] ?? 1);
}
export function insDropCell(sim: FactorySim, e: number) {
  return sim.nbk(sim.cellOf(e), sim.dir[e], INS_REACH[sim.p0[e]] ?? 1);
}
/** hình học hợp lệ: hai đầu trong lưới; tay dài: hai ô trung gian trống hoặc băng thường (cao độ kiểm khi đặt) */
export function insGeomValid(sim: FactorySim, e: number): boolean {
  const c = sim.cellOf(e);
  const d = sim.dir[e];
  const r = INS_REACH[sim.p0[e]] ?? 1;
  if (sim.nbk(c, d, r) < 0 || sim.nbk(c, opposite(d), r) < 0) return false;
  if (r === 2)
    for (const k of [-1, 1]) {
      const m = sim.nbk(c, d, k);
      const f = sim.cell[sim.at(m)];
      if (f >= 0 && sim.kind[f] !== KIND.BELT) return false;
    }
  return true;
}
/** cổng tay ở chỗ gộp có món chờ giao: đang giữ hoặc đã tới hạn thả (đọc trạng thái) */
export function insReady(sim: FactorySim, f: number) {
  if (!sim.held[f]) return false;
  const st = sim.iSt[f];
  return st === INS_ST.HOLD || (st === INS_ST.OUT && sim.finish[f] <= sim.tick);
}

/** đích thả của tay e chấp nhận món `item` về LOẠI và hướng (không xét chỗ trống) */
export function dropAccepts(sim: FactorySim, e: number, item: number): boolean {
  const t = insDropCell(sim, e);
  if (t < 0) return false;
  const g = sim.cell[sim.at(t)];
  if (g < 0) return false;
  const d = sim.dir[e];
  switch (sim.kind[g]) {
    case KIND.BELT:
      return d !== opposite(sim.dir[g]);
    case KIND.SPLIT:
      return d === sim.dir[g];
    case KIND.CHEST:
      return d !== opposite(sim.dir[g]);
    case KIND.SINK:
      return !sim.p0[g] || sim.p0[g] === item;
    case KIND.MACHINE: {
      const r = RECIPES[sim.p0[g]];
      if (!r || d === opposite(sim.dir[g])) return false;
      if (r.out2 && d === opposite((sim.dir[g] + 1) & 3)) return false;
      return r.inputs.some(([it]) => it === item);
    }
  }
  return false;
}

function passes(sim: FactorySim, e: number, item: number) {
  if (sim.p0[e] === INS.FILTER && item !== sim.p1[e]) return false;
  return dropAccepts(sim, e, item);
}

function startSwing(sim: FactorySim, e: number, item: number, bornT: number) {
  sim.held[e] = item;
  sim.heldBorn[e] = bornT;
  sim.iSt[e] = INS_ST.OUT;
  sim.finish[e] = sim.tick + INS_SWING[sim.p0[e]];
  sim.timers.push(sim.finish[e] * TKEY + e);
  sim.setReason(e, REASON.WORK);
}

/** gỡ món thứ i (tính từ đầu ra) khỏi đoạn s: khoảng cách của nó cộng vào món sau; các món trước dời một chỗ về phía đầu ra */
function removeAt(sim: FactorySim, s: number, i: number) {
  const off = sim.rbOff[s];
  const cap = sim.rbCap[s];
  const head = sim.rbHead[s];
  const n = sim.rbCnt[s];
  const ji = off + ((head + i) % cap);
  const gi = sim.gap[ji];
  if (i === n - 1) sim.segSum[s] = n === 1 ? 0 : sim.segSum[s] - gi;
  else sim.gap[off + ((head + i + 1) % cap)] += gi;
  for (let k = i; k > 0; k--) {
    const a = off + ((head + k) % cap);
    const b = off + ((head + k - 1) % cap);
    sim.gap[a] = sim.gap[b];
    sim.itm[a] = sim.itm[b];
    sim.mv[a] = sim.mv[b];
    sim.born[a] = sim.born[b];
  }
  sim.rbHead[s] = (head + 1) % cap;
  sim.rbCnt[s] = n - 1;
  sim.segPrefix[s] = 0;
  sim.wakeSeg(s);
}

/** thử lấy một món ở ô lấy; true nếu đã bắt đầu quay */
function tryPick(sim: FactorySim, e: number): boolean {
  const P = insPickCell(sim, e);
  if (P < 0) return false;
  const g = sim.cell[sim.at(P)];
  if (g < 0) return false;
  const d = sim.dir[e];
  switch (sim.kind[g]) {
    case KIND.BELT: {
      const s = sim.segOf[sim.at(P)];
      if (s < 0) return false;
      const tiles = sim.segTiles[s];
      if (sim.tileList[sim.segStart[s] + tiles - 1] !== P) return false;
      const n = sim.rbCnt[s];
      const off = sim.rbOff[s];
      const cap = sim.rbCap[s];
      const head = sim.rbHead[s];
      let p = 0;
      for (let i = 0; i < n; i++) {
        const j = off + ((head + i) % cap);
        p += sim.gap[j];
        if (tiles > 1 && p >= SUB) break;
        const it = sim.itm[j];
        if (passes(sim, e, it)) {
          const b = sim.born[j];
          removeAt(sim, s, i);
          startSwing(sim, e, it, b);
          return true;
        }
        if (sim.p0[e] !== INS.FILTER) break; // tay thường chỉ xét món đầu trong ô
      }
      return false;
    }
    case KIND.MACHINE: {
      const r = RECIPES[sim.p0[g]];
      if (!r) return false;
      if (sim.dir[g] === d && sim.outN[g] > 0 && passes(sim, e, r.out)) {
        const b = sim.trace ? sim.mBorn[g * MB + 8] : 0;
        sim.outN[g]--;
        if (sim.trace) sim.mbShift(g, 8, 1, sim.outN[g] + 1);
        sim.wakeEnt(g);
        startSwing(sim, e, r.out, b);
        return true;
      }
      if (r.out2 && ((sim.dir[g] + 1) & 3) === d && sim.outB[g] > 0 && passes(sim, e, r.out2)) {
        const b = sim.trace ? sim.mBorn[g * MB + 10] : 0;
        sim.outB[g]--;
        if (sim.trace) sim.mbShift(g, 10, 1, sim.outB[g] + 1);
        sim.wakeEnt(g);
        startSwing(sim, e, r.out2, b);
        return true;
      }
      return false;
    }
    case KIND.CHEST: {
      const q = sim.chest.get(g);
      if (!q || !q.n || sim.dir[g] !== d) return false;
      const it = q.item[q.head];
      if (!passes(sim, e, it)) return false; // đầu FIFO sai loại → chặn đầu hàng
      const b = sim.trace ? q.born[q.head] : 0;
      sim.chestShift(q);
      sim.crafts[g]++;
      sim.wakeCell(P);
      startSwing(sim, e, it, b);
      return true;
    }
    case KIND.SOURCE: {
      if (sim.p2[g] || sim.dir[g] !== d || sim.outN[g] <= 0 || !passes(sim, e, sim.p0[g])) return false;
      sim.sourceReleased(g);
      startSwing(sim, e, sim.p0[g], sim.tick);
      return true;
    }
  }
  return false;
}

export function runInserter(sim: FactorySim, e: number) {
  if (!sim.insValid[e]) {
    sim.setReason(e, sim.held[e] ? REASON.OUTFULL : REASON.STARVED);
    return;
  }
  let st = sim.iSt[e];
  if (st === INS_ST.BACK) {
    if (sim.finish[e] > sim.tick) return;
    st = sim.iSt[e] = INS_ST.READY;
    sim.finish[e] = -1;
    // bộ chia chờ ở ngả này → thử giao lại
    sim.wakeCell(sim.cellOf(e));
  }
  if (st === INS_ST.OUT && sim.finish[e] > sim.tick) return;
  if (st === INS_ST.OUT || st === INS_ST.HOLD) {
    const t = insDropCell(sim, e);
    const d = sim.dir[e];
    const port = d * 2 + (sim.p0[e] === INS.LONG ? 1 : 0);
    if (t >= 0 && sim.offer(t, d, sim.held[e], sim.heldBorn[e], port)) {
      sim.held[e] = 0;
      sim.iSt[e] = INS_ST.BACK;
      sim.finish[e] = sim.tick + INS_SWING[sim.p0[e]];
      sim.timers.push(sim.finish[e] * TKEY + e);
      sim.crafts[e]++;
      sim.setReason(e, REASON.WORK);
    } else {
      sim.iSt[e] = INS_ST.HOLD;
      sim.finish[e] = -1;
      sim.wait(t, e);
      sim.setReason(e, REASON.OUTFULL);
    }
    return;
  }
  // READY — bộ luật 3: mạch logic tắt tay → không lấy (đổi tín hiệu đánh thức tay)
  if (ctlOff(sim, e)) {
    sim.setReason(e, REASON.STARVED);
    return;
  }
  if (tryPick(sim, e)) return;
  sim.setReason(e, REASON.STARVED);
  const P = insPickCell(sim, e);
  const g = P >= 0 ? sim.cell[sim.at(P)] : -1;
  // bộ chia tự giao (không kéo) → không chờ ô lấy; còn lại chờ "có món"
  if (!(g >= 0 && sim.kind[g] === KIND.SPLIT)) sim.waitPick(P, e);
}

/**
 * Bộ chia (ô src) giao món cho tay f đặt ở một ngả ra: chỉ khi tay READY (hoặc về tới hạn đúng tick này), tầm 1, lấy đúng từ ô src,
 * món qua bộ lọc + đích nhận loại. Hẹn giờ BACK của tay đánh thức kẻ chờ ở ô tay ngay đầu tick (sim.step) → noSleep = ngủ.
 */
export function tryPushToInserter(sim: FactorySim, f: number, src: number, item: number, bornT: number): boolean {
  // READY, hoặc đang về và tới hạn đúng tick này (tay "đến lượt đầu tiên" — bộ chia chạy trước hay sau tay đều thấy như nhau)
  const st = sim.iSt[f];
  if (!(st === INS_ST.READY || (st === INS_ST.BACK && sim.finish[f] <= sim.tick)) || !sim.insValid[f] || INS_REACH[sim.p0[f]] !== 1) return false;
  if (insPickCell(sim, f) !== src) return false;
  if (ctlOff(sim, f)) return false;
  if (!passes(sim, f, item)) return false;
  startSwing(sim, f, item, bornT);
  return true;
}
