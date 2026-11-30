/**
 * Bot heuristic MẪU cho API nghiên cứu (Giai đoạn 2 — B2): chơi hợp đồng của Thế giới mở CHỈ qua `observe / apply / step`.
 *  1. Quan sát bến + mỏ đã biết; với từng cặp (bến, loại quặng) tìm đường băng ngắn nhất bằng BFS NGƯỢC từ bến trên địa hình quan sát
 *     (đúng luật cạnh của lõi: món đi từ ô a sang ô kề b khi bit hướng của `edge[a]` bật), dừng ở ô quặng gần nhất → máy khoan ở đó.
 *  2. Thêm máy khoan nạp cạnh dọc tuyến (ô quặng kề tuyến, không ở phía trước), tối đa `drillsPerLine`.
 *  3. Mỗi 20 s mô phỏng: nhận đơn trên bảng khớp (món, bến) đã có tuyến — ưu tiên thưởng / món cao; tối đa 3 đơn.
 * Tất định (không ngẫu nhiên, không đồng hồ thật) → cùng seed = cùng gói chạy = cùng digest.
 */
import { ITEM, KIND, TER, TPS, type Dir } from "../defs";
import type { Command } from "../sim";
import { ORE } from "../world/gen";
import { FactoryEnv, dirTo, type Action, type RunBundle, type ScenarioSpec } from "./env";

export interface BotOpts {
  /** số tick chạy (mặc định 10 phút mô phỏng) */
  ticks?: number;
  drillsPerLine?: number;
  /** cặp (món, nhãn bến) muốn dựng tuyến — mặc định cát + vỏ tới bến A và B */
  lines?: [number, number][];
}
export interface BotResult {
  seed: number;
  ticks: number;
  credits: number;
  done: number;
  failed: number;
  delivered: number[];
  lines: { item: number; dock: number; belts: number; drills: number }[];
  actions: number;
  cost: number;
  digest: string;
  bundle: RunBundle;
  /** môi trường sau lượt chạy (đọc thêm trạng thái; không tuần tự hoá) */
  env: FactoryEnv;
}

const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];
const oreBit = (item: number) => (item === ITEM.SAND ? ORE.SAND : item === ITEM.SHELL ? ORE.SHELL : 0);

/** dựng một tuyến (máy khoan trên quặng → băng → bến). Trả lệnh + số liệu, null nếu không có đường trong khung quan sát */
function planLine(env: FactoryEnv, item: number, dock: { x: number; y: number }, depo: { x: number; y: number }, reserved: Set<number>, drillsPerLine: number) {
  const obs0 = env.observe();
  const [fx0, fy0] = obs0.world!.frame;
  const dx = dock.x - fx0;
  const dy = dock.y - fy0;
  const ox = depo.x - fx0;
  const oy = depo.y - fy0;
  const M = 24;
  let x0 = Math.min(dx, ox) - M;
  let y0 = Math.min(dy, oy) - M;
  let x1 = Math.max(dx, ox) + M + 1;
  let y1 = Math.max(dy, oy) + M + 1;
  if (x1 - x0 > 128 || y1 - y0 > 128) {
    // thu khung quanh trung điểm (đường có thể không nằm trọn → không tìm được → bỏ tuyến)
    const cx = (dx + ox) >> 1;
    const cy = (dy + oy) >> 1;
    x0 = cx - 64;
    y0 = cy - 64;
    x1 = cx + 64;
    y1 = cy + 64;
  }
  const t = env.observe({ rect: { x0, y0, x1, y1 }, terrain: true }).terrain!;
  const { w, h } = t;
  const L = (x: number, y: number) => (x < t.x0 || y < t.y0 || x >= t.x0 + w || y >= t.y0 + h ? -1 : (y - t.y0) * w + (x - t.x0));
  const bit = oreBit(item);
  const free = (i: number) => i >= 0 && t.land[i] === 1 && t.occ[i] < 0 && !(t.flags[i] & (TER.SLOT | TER.WATER)) && !reserved.has(i);
  const isOre = (i: number) => free(i) && (t.flags[i] & bit) !== 0;
  const D = L(dx, dy);
  if (D < 0) return null;
  const next = new Int32Array(w * h).fill(-2);
  const q: number[] = [];
  // BFS ngược: p → n hợp lệ khi p trống + cạnh của p theo hướng (p → n) mở
  const pushPred = (n: number) => {
    const nx = (n % w) + t.x0;
    const ny = Math.floor(n / w) + t.y0;
    for (let d = 0; d < 4; d++) {
      const px = nx - DX[d];
      const py = ny - DY[d];
      const p = L(px, py);
      if (p < 0 || next[p] !== -2 || !free(p) || !((t.edge[p] >> d) & 1)) continue;
      next[p] = n;
      q.push(p);
    }
  };
  pushPred(D);
  let drill = -1;
  for (let k = 0; k < q.length; k++) {
    const c = q[k];
    if (isOre(c)) {
      drill = c;
      break;
    }
    pushPred(c);
  }
  if (drill < 0) return null;
  const xy = (i: number) => [(i % w) + t.x0, Math.floor(i / w) + t.y0] as const;
  const cmds: Command[] = [];
  const path: number[] = [];
  for (let c = drill; c !== D; c = next[c]) path.push(c);
  for (const c of path) reserved.add(c);
  const [sx, sy] = xy(drill);
  const [nx0, ny0] = xy(next[drill]);
  cmds.push({ k: "place", x: sx, y: sy, kind: KIND.SOURCE as never, dir: dirTo(sx, sy, nx0, ny0) });
  for (let k = 1; k < path.length; k++) {
    const [x, y] = xy(path[k]);
    const [ax, ay] = xy(next[path[k]]);
    cmds.push({ k: "place", x, y, kind: KIND.BELT as never, dir: dirTo(x, y, ax, ay) });
  }
  // máy khoan nạp cạnh: ô quặng kề một ô băng của tuyến (không phải ô phía trước của băng đó)
  let drills = 1;
  for (let k = 1; k < path.length && drills < drillsPerLine; k++) {
    const c = path[k];
    const [x, y] = xy(c);
    for (let d = 0; d < 4 && drills < drillsPerLine; d++) {
      const p = L(x + DX[d], y + DY[d]);
      if (p < 0 || p === next[c] || p === path[k - 1] || !isOre(p)) continue;
      const toC = (d + 2) & 3;
      if (!((t.edge[p] >> toC) & 1)) continue;
      const [px, py] = xy(p);
      reserved.add(p);
      cmds.push({ k: "place", x: px, y: py, kind: KIND.SOURCE as never, dir: toC as Dir });
      drills++;
    }
  }
  return { cmds, belts: path.length - 1, drills };
}

/** chạy bot trên kịch bản Thế giới mở; trả điểm + gói chạy tái lập được */
export function runContractBot(seed: number, spec: ScenarioSpec = { kind: "world", size: 2048, preset: "peace" }, o: BotOpts = {}): BotResult {
  const env = new FactoryEnv();
  const obs = env.reset(seed, spec);
  const W = obs.world;
  if (!W) throw new Error("bot: cần kịch bản world");
  const ticks = o.ticks ?? 10 * 60 * TPS;
  const per = o.drillsPerLine ?? 3;
  const want = o.lines ?? [
    [ITEM.SAND, 0],
    [ITEM.SHELL, 0],
    [ITEM.SAND, 1],
    [ITEM.SHELL, 1],
  ];
  const reserved = new Set<number>();
  const lines: BotResult["lines"] = [];
  let actions = 0;
  const built = new Set<string>();
  for (const [item, label] of want) {
    const dock = W.docks.find((d) => d.label === label);
    if (!dock) continue;
    // mỏ đã biết gần bến nhất có loại này
    const deps = W.deposits.filter((d) => d.item === item && !d.dry).sort((a, b) => Math.abs(a.x - dock.x) + Math.abs(a.y - dock.y) - (Math.abs(b.x - dock.x) + Math.abs(b.y - dock.y)) || a.id - b.id);
    for (const dep of deps.slice(0, 2)) {
      // ô dự trữ đánh theo khung quan sát của từng tuyến → khung khác nhau: dựng lại tập theo toạ độ (đơn giản: tuyến sau dùng khung mới, ô đã
      // xây hiện trong `occ`, nên chỉ cần tập dự trữ cho chính tuyến đang lập)
      reserved.clear();
      const p = planLine(env, item, dock, dep, reserved, per);
      if (!p) continue;
      const acts: Action[] = p.cmds.map((cmd) => ({ a: "cmd", cmd }));
      env.apply(acts);
      env.step(1);
      actions += acts.length;
      lines.push({ item, dock: label, belts: p.belts, drills: p.drills });
      built.add(`${item}:${label}`);
      break;
    }
  }
  // vòng hợp đồng
  while (env.sim.tick < ticks) {
    const ob = env.observe();
    const w = ob.world!;
    const open = w.active.filter((a) => a.state === "open").length;
    const offers = w.offers
      .filter((of) => built.has(`${of.item}:${of.dock}`) && !w.active.some((a) => a.key === of.key))
      .sort((a, b) => b.reward / b.n - a.reward / a.n || (a.key < b.key ? -1 : 1));
    const take = offers.slice(0, Math.max(0, 3 - open));
    if (take.length) {
      env.apply(take.map((of) => ({ a: "world", op: { op: "accept", key: of.key } }) as Action));
      actions += take.length;
    }
    env.step(Math.min(20 * TPS, ticks - env.sim.tick));
  }
  const fin = env.observe();
  const res = {
    seed,
    ticks: env.sim.tick,
    credits: fin.world!.credits,
    done: fin.world!.done,
    failed: fin.world!.failed,
    delivered: fin.totals.delivered,
    lines,
    actions,
    cost: Math.round(fin.cost),
  };
  const bundle = env.bundle({ bot: "contract-greedy/1", ...res });
  return { ...res, digest: bundle.digest, bundle, env };
}
