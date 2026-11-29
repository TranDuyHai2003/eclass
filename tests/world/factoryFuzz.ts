/**
 * Bố cục ngẫu nhiên bộ luật 2 có hạt giống (dùng chung cho test tất định và bộ sinh fixture vàng): địa hình (cao độ, nước, cấm khoan,
 * dốc), lưới điện, lịch xung / vé, và lệnh ngẫu nhiên theo thời gian dùng MỌI loại công trình mới (tay 3 biến thể, hầm / cầu, cột,
 * nguồn điện, bộ chia 3 chế độ, 4 công thức, băng nhanh, kho, bến theo vé, đổi watt).
 */
import { INS, ITEM, KIND, RECIPE, RECIPES, SPLIT_MODE, type Dir } from "@/lib/world/factory/defs";
import { FactorySim, type Command, type LogEntry, type SimOptions } from "@/lib/world/factory/sim";
import type { GoldenInit } from "@/lib/world/factory/golden";
import { buildGolden } from "@/lib/world/factory/golden";

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 4294967296;
}

export const FZ_W = 18;
export const FZ_H = 12;

export function fuzz2(seed: number): { init: GoldenInit; cmds: LogEntry[] } {
  const rnd = rng(seed);
  const ri = (n: number) => Math.floor(rnd() * n);
  const W = FZ_W;
  const H = FZ_H;
  const terrain: [number, number, number, number][] = [];
  const tmap = new Map<number, [number, number, number, number]>();
  const setT = (x: number, y: number, h: number, t: number) => {
    const c = y * W + x;
    const v: [number, number, number, number] = [c, h, t, 0];
    tmap.set(c, v);
  };
  // bậc cao phía Đông (x ≥ 13), sông ở cột 9 (cạn ở hàng 4–6 → hầm đi được), vài ô cấm khoan, dốc nối bậc ở các hàng có tuyến
  for (let y = 0; y < H; y++) for (let x = 13; x < W; x++) setT(x, y, 1, 0);
  for (let y = 0; y < H; y++) if (y < 4 || y > 6) setT(9, y, 0, 1);
  setT(9, 5, 0, 2);
  setT(3, 9, 0, 2);
  for (const y of [1, 4, 7, 10]) {
    const a = tmap.get(y * W + 12) ?? [y * W + 12, 0, 0, 0];
    a[3] |= 1 << 0;
    tmap.set(y * W + 12, a);
    const b = tmap.get(y * W + 13)!;
    b[3] |= 1 << 2;
  }
  for (const v of [...tmap.values()].sort((a, b) => a[0] - b[0])) terrain.push(v);
  const scheds = [
    { period: 120, phases: [3, 13, 23, 53, 77] },
    { period: 60, phases: [7, 27, 47] },
  ];
  const setup: Command[] = [];
  const P = (x: number, y: number, kind: number, dir: number, p0 = 0, p1 = 0, p2 = 0, locked = false) =>
    setup.push({ k: "place", x, y, kind: kind as never, dir: dir as Dir, p0, p1, p2, locked });
  const row = (x0: number, x1: number, y: number, p0 = 0) => {
    for (let x = x0; x <= x1; x++) P(x, y, KIND.BELT, 0, p0);
  };
  // hàng 1: cát → lò ép → tay → băng nhanh → CẦU qua sông → dốc lên bậc → bến
  P(0, 1, KIND.SOURCE, 0, ITEM.SAND, 50 * 60, 0, true);
  row(1, 3, 1);
  P(4, 1, KIND.MACHINE, 0, RECIPE.PRESS);
  P(5, 1, KIND.BELT, 0);
  P(6, 1, KIND.INSERTER, 0, INS.NORMAL);
  P(7, 1, KIND.BELT, 0, 1);
  setup.push({ k: "pair", x: 8, y: 1, kind: KIND.BRIDGE as never, dir: 0, len: 3 });
  row(12, 16, 1);
  P(17, 1, KIND.SINK, 0, 0, 0, 0, true);
  // hàng 4: lõi → bộ chia (ngả phải xuống máy dán) → băng nhanh → HẦM dưới bãi cạn → bến
  P(0, 4, KIND.SOURCE, 0, ITEM.CORE, 40 * 60, 0, true);
  row(1, 4, 4);
  P(5, 4, KIND.SPLIT, 0, SPLIT_MODE.PRIORITY, 2);
  row(6, 6, 4, 1);
  setup.push({ k: "pair", x: 7, y: 4, kind: KIND.TUNNEL as never, dir: 0, len: 4 });
  row(12, 16, 4);
  P(17, 4, KIND.SINK, 0, 0, 1, 0, true);
  P(5, 5, KIND.BELT, 1);
  P(5, 6, KIND.BELT, 1);
  // hàng 7: vỏ → máy dán màng (lõi vào từ phía Bắc) → CẦU → bến
  P(0, 7, KIND.SOURCE, 0, ITEM.SHELL, 25 * 60, 0, true);
  row(1, 4, 7);
  P(5, 7, KIND.MACHINE, 0, RECIPE.SEAL);
  row(6, 7, 7);
  setup.push({ k: "pair", x: 8, y: 7, kind: KIND.BRIDGE as never, dir: 0, len: 3 });
  row(12, 16, 7);
  P(17, 7, KIND.SINK, 0, 0, 2, 0, true);
  // hàng 10: nguồn xung → kho → TAY DÀI vượt sông → bến theo vé
  P(0, 10, KIND.SOURCE, 0, ITEM.CRATE, 0, 1, true);
  row(1, 4, 10);
  P(5, 10, KIND.INSERTER, 0, INS.NORMAL);
  P(6, 10, KIND.CHEST, 0, 6);
  P(8, 10, KIND.INSERTER, 0, INS.LONG);
  row(10, 16, 10);
  P(17, 10, KIND.SINK, 0, 0, 3, 2, true);
  // hàng 11: nguồn nhanh → tay gắp luôn quay → bến
  P(0, 11, KIND.SOURCE, 0, ITEM.SAND, 1200 * 60, 0, true);
  P(1, 11, KIND.BELT, 0);
  P(2, 11, KIND.INSERTER, 0, INS.FILTER, ITEM.SAND);
  P(3, 11, KIND.SINK, 0, 0, 4, 0, true);
  // điện: lưới qua (3,2) – (4,5) – (5,8); trạm 80 W và guồng 40 W; tải 60 + 60 W
  P(3, 2, KIND.POLE, 0);
  P(2, 2, KIND.GEN, 0, 80);
  P(4, 5, KIND.POLE, 0);
  P(5, 8, KIND.POLE, 0);
  P(6, 9, KIND.GEN, 0, 40);
  const cmds: LogEntry[] = [];
  const kinds = [KIND.BELT, KIND.BELT, KIND.BELT, KIND.BELT, KIND.SPLIT, KIND.MACHINE, KIND.CHEST, KIND.SINK, KIND.INSERTER, KIND.INSERTER, KIND.POLE, KIND.GEN];
  for (let t = 1; t < 1500; t += 1 + ri(22)) {
    const x = ri(W);
    const y = ri(H);
    const r = rnd();
    const dir = ri(4) as Dir;
    let cmd: Command;
    if (r < 0.62) {
      const kind = kinds[ri(kinds.length)];
      let p0 = 0;
      let p1 = 0;
      if (kind === KIND.BELT) p0 = ri(2);
      else if (kind === KIND.MACHINE) p0 = ri(RECIPES.length);
      else if (kind === KIND.CHEST) p0 = 1 + ri(8);
      else if (kind === KIND.INSERTER) {
        p0 = ri(3);
        p1 = 1 + ri(8);
      } else if (kind === KIND.SPLIT) {
        p0 = ri(3);
        p1 = p0 === SPLIT_MODE.PRIORITY ? ri(3) : p0 === SPLIT_MODE.FILTER ? (1 + ri(8)) * 4 + ri(3) : 0;
      } else if (kind === KIND.GEN) p0 = rnd() < 0.5 ? 40 : 80;
      cmd = { k: "place", x, y, kind: kind as never, dir, p0, p1 };
    } else if (r < 0.7) cmd = { k: "pair", x, y, kind: (rnd() < 0.5 ? KIND.TUNNEL : KIND.BRIDGE) as never, dir, len: 1 + ri(7) };
    else if (r < 0.79) cmd = { k: "rotate", x, y };
    else if (r < 0.9) cmd = { k: "remove", x, y };
    else if (r < 0.96) cmd = { k: "config", x, y, p0: ri(3), p1: ri(3) };
    else cmd = { k: "param", x: 2, y: 3, p0: [0, 40, 80, 120][ri(4)] };
    cmds.push({ tick: t, cmd });
  }
  // lịch màn: gió yếu / guồng tắt rồi bật (brownout có kịch bản)
  const script: LogEntry[] = [
    { tick: 300, cmd: { k: "param", x: 2, y: 2, p0: 40 } },
    { tick: 1050, cmd: { k: "param", x: 6, y: 9, p0: 0 } },
    { tick: 1600, cmd: { k: "param", x: 6, y: 9, p0: 40 } },
  ];
  return { init: { W, H, ruleset: 2, gridPower: true, terrain, scheds, script, setup, seeds: [], limits: {} }, cmds };
}

export function buildFuzz(init: GoldenInit, opts: SimOptions = {}): FactorySim {
  return buildGolden(init, opts);
}

/** bảo toàn: đã nhả − đã trừ + đã sinh = trên băng + bên trong + đã giao + mất */
export function conserved(sim: FactorySim) {
  const lhs = sim.nCreated - sim.nConsumed + sim.nProduced;
  const rhs = sim.itemsOnBelts() + sim.itemsInside() + sim.nDelivered + sim.lost;
  return lhs === rhs ? null : `nhả ${sim.nCreated} − trừ ${sim.nConsumed} + sinh ${sim.nProduced} = ${lhs} ≠ băng ${sim.itemsOnBelts()} + trong ${sim.itemsInside()} + giao ${sim.nDelivered} + mất ${sim.lost} = ${rhs}`;
}

/** số liệu theo sự kiện (không nằm trong băm) — so ngủ / không ngủ, ảnh chụp / liên tục */
export function statsSig(sim: FactorySim): string {
  const a: number[] = [sim.nCreated, sim.nConsumed, sim.nProduced, sim.nDelivered, sim.energyJ()];
  for (let e = 0; e < sim.maxId; e++) {
    const k = sim.kind[e];
    if (k !== KIND.MACHINE && k !== KIND.INSERTER && k !== KIND.SOURCE && k !== KIND.SINK) continue;
    a.push(e, sim.cnt2[e], sim.firstAt[e]);
    if (k === KIND.MACHINE || k === KIND.INSERTER) for (let r = 0; r < 5; r++) a.push(sim.reasonTicks(e, r));
  }
  return a.join(",");
}
