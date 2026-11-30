/**
 * Điện cơ bản (bộ luật 2 — RESEARCH_PHASE1_CODEX.md §1.4).
 *  • Cột Sứ nối tự động hai cột Manhattan ≤ 6, chênh cao độ ≤ 1 (dây vượt nước). Thành phần = liên thông của đồ thị cột.
 *  • Vùng cấp: máy / nguồn điện bám cột GẦN NHẤT trong Manhattan ≤ 2, CÙNG cao độ (hoà → ô nhỏ hơn). Không bám → s = 0.
 *  • Mỗi thành phần: S = Σ watt nguồn, D = Σ phụ tải định mức máy (bật là giữ tải, kể cả khi thiếu hàng / đầy đầu ra),
 *    s = min(Q, ⌊Q·S/D⌋) với Q = 1200 (D = 0: không tải). Máy tích s đơn vị công mỗi tick, mẻ cần ticks · Q.
 *  • Epoch: khi s của máy đổi ở tick t, hạch toán công tới hết t − 1 theo tỷ lệ cũ, tỷ lệ mới từ t; còn công + s > 0 → hẹn
 *    t − 1 + ⌈còn / s⌉; s = 0 → dừng (finish = −2), giữ công dở. Năng lượng = Σ D·s / (Q · TPS) J, cộng theo epoch.
 * Dựng lại khi có lệnh đổi cột / nguồn / máy / watt (cờ powDirty): toàn bộ đồ thị cột O(cột · 85 + thiết bị · 13) — rẻ so với
 * tick (đo trong test thử tải); chỉ máy có s đổi mới tạo epoch → kết quả giống hệt dựng lại cục bộ.
 */
import { KIND, POLE_LINK, POLE_SUPPLY, POWER_Q, RECIPES, TKEY } from "./defs";
import type { FactorySim } from "./sim";

function find(p: Int32Array, a: number): number {
  while (p[a] !== a) {
    p[a] = p[p[a]];
    a = p[a];
  }
  return a;
}

/** đổi tỷ lệ cấp của máy e ở mốc "từ tick t" (công tới hết t − 1 theo tỷ lệ cũ) */
export function applyRate(sim: FactorySim, e: number, s: number, t: number) {
  const old = sim.wRate[e];
  if (old === s) return;
  if (sim.finish[e] !== -1) {
    const upto = Math.max(sim.wLast[e], t - 1);
    sim.wRem[e] -= (upto - sim.wLast[e]) * old;
    sim.wLast[e] = upto;
    sim.wRate[e] = s;
    if (sim.wRem[e] <= 0) sim.finish[e] = Math.max(t, upto);
    else sim.finish[e] = s > 0 ? upto + Math.ceil(sim.wRem[e] / s) : -2;
    if (sim.finish[e] >= 0) sim.timers.push(sim.finish[e] * TKEY + e);
  } else sim.wRate[e] = s;
  sim.setReason(e, sim.machineReason(e));
}

/**
 * Tính lại lưới điện. `t` = tick mà tỷ lệ mới bắt đầu áp dụng (trong step: tick hiện tại; ngoài step: tick kế).
 * `restore` (nạp ảnh chụp): chỉ dựng thành phần, không tạo epoch / không cộng năng lượng.
 */
export function updatePower(sim: FactorySim, restore = false, t = sim.tick) {
  sim.powDirty = false;
  if (sim.ruleset === 1) return;
  if (!restore && t - 1 > sim.energyLast) {
    sim.energyAcc += sim.energyDs * (t - 1 - sim.energyLast);
    sim.energyLast = t - 1;
  }
  const M = sim.maxId;
  if (!sim.gridPower) {
    // "cấp sẵn theo kịch bản": mọi máy đủ điện, không theo dõi năng lượng
    for (let e = 0; e < M; e++) {
      if (sim.kind[e] === KIND.MACHINE && !restore) applyRate(sim, e, POWER_Q, t);
      sim.comp[e] = -1;
    }
    sim.compN = 0;
    sim.energyDs = 0;
    return;
  }
  // cột theo thứ tự ô (quét ô — không sắp xếp, không Map)
  const poles: number[] = [];
  const pix = new Int32Array(M);
  const cells = sim.cell;
  if (sim.pg) {
    // lưới theo trang: cột theo thứ tự ô logic (sắp theo ô = đúng thứ tự quét lưới đặc) — O(thực thể), không quét lưới
    const ps: number[] = [];
    for (let e = 0; e < M; e++) if (sim.kind[e] === KIND.POLE) ps.push(e);
    ps.sort((a, b) => sim.cellOf(a) - sim.cellOf(b));
    for (const f of ps) {
      pix[f] = poles.length;
      poles.push(f);
    }
  } else
    for (let c = 0; c < sim.N; c++) {
      const f = cells[c];
      if (f >= 0 && sim.kind[f] === KIND.POLE) {
        pix[f] = poles.length;
        poles.push(f);
      }
    }
  const P = poles.length;
  const par = new Int32Array(P);
  for (let i = 0; i < P; i++) par[i] = i;
  const W = sim.W;
  const H = sim.H;
  for (let i = 0; i < P; i++) {
    const c = sim.cellOf(poles[i]);
    const x = c % W;
    const y = (c / W) | 0;
    const h = sim.height[sim.at(c)];
    // chỉ nửa sau theo thứ tự ô (n > c) — mỗi cặp xét một lần
    for (let dy = 0; dy <= POLE_LINK; dy++) {
      const yy = y + dy;
      if (yy >= H) break;
      const r = POLE_LINK - dy;
      for (let dx = dy === 0 ? 1 : -r; dx <= r; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= W) continue;
        const n = yy * W + xx;
        const f = cells[sim.at(n)];
        if (f < 0 || sim.kind[f] !== KIND.POLE || Math.abs(sim.height[sim.at(n)] - h) > 1) continue;
        const a = find(par, i);
        const b = find(par, pix[f]);
        if (a !== b) par[Math.max(a, b)] = Math.min(a, b);
      }
    }
  }
  // số thành phần theo thứ tự ô của cột đầu tiên
  const compOfPole = new Int32Array(P);
  const rootComp = new Int32Array(P).fill(-1);
  let nc = 0;
  for (let i = 0; i < P; i++) {
    const r = find(par, i);
    if (rootComp[r] < 0) rootComp[r] = nc++;
    compOfPole[i] = rootComp[r];
  }
  sim.compN = nc;
  sim.compS = new Int32Array(nc);
  sim.compD = new Int32Array(nc);
  sim.compRate = new Int32Array(nc);
  sim.compPoles = new Int32Array(nc);
  sim.compUsers = new Int32Array(nc);
  sim.compGens = new Int32Array(nc);
  for (let i = 0; i < P; i++) {
    sim.comp[poles[i]] = compOfPole[i];
    sim.compPoles[compOfPole[i]]++;
  }
  // thiết bị bám cột gần nhất (Manhattan ≤ 2, cùng cao độ; hoà → ô nhỏ hơn)
  for (let e = 0; e < M; e++) {
    const k = sim.kind[e];
    if (k !== KIND.MACHINE && k !== KIND.GEN) continue;
    const c = sim.cellOf(e);
    const x = c % W;
    const y = (c / W) | 0;
    let best = -1;
    let bd = 99;
    for (let dy = -POLE_SUPPLY; dy <= POLE_SUPPLY; dy++) {
      const r = POLE_SUPPLY - Math.abs(dy);
      for (let dx = -r; dx <= r; dx++) {
        const n = sim.idx(x + dx, y + dy);
        if (n < 0) continue;
        const f = sim.cell[sim.at(n)];
        if (f < 0 || sim.kind[f] !== KIND.POLE || sim.height[sim.at(n)] !== sim.height[sim.at(c)]) continue;
        const dist = Math.abs(dx) + Math.abs(dy);
        if (dist < bd || (dist === bd && n < sim.cellOf(best))) {
          bd = dist;
          best = f;
        }
      }
    }
    const cp = best >= 0 ? sim.comp[best] : -1;
    sim.comp[e] = cp;
    if (cp < 0) continue;
    if (k === KIND.GEN) {
      sim.compS[cp] += Math.max(0, sim.p0[e]);
      sim.compGens[cp]++;
    } else {
      sim.compD[cp] += RECIPES[sim.p0[e]]?.watts ?? 0;
      sim.compUsers[cp]++;
    }
  }
  let ds = 0;
  for (let i = 0; i < nc; i++) {
    const D = sim.compD[i];
    sim.compRate[i] = D > 0 ? Math.min(POWER_Q, Math.floor((POWER_Q * sim.compS[i]) / D)) : 0;
    ds += D * sim.compRate[i];
  }
  sim.energyDs = ds;
  if (restore) return;
  for (let e = 0; e < M; e++) {
    if (sim.kind[e] !== KIND.MACHINE) continue;
    const cp = sim.comp[e];
    applyRate(sim, e, cp >= 0 ? sim.compRate[cp] : 0, t);
  }
}
