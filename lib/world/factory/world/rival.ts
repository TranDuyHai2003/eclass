/**
 * B1 · Đối thủ AI kinh tế — MỘT phe, đủ vòng đời (RESEARCH_SANDBOX_CODEX.md §5, §5.1, §7.3, §11.1 biến 42–43).
 *  • Kinh tế TRỪU TƯỢNG trên đảo nhà (vùng có đảo gần nhất ≠ vùng xuất phát): máy khoan trên MỎ THẬT của bộ sinh (trữ lượng chung với thế
 *    giới — khai thác trừ cùng sổ mỏ), lò ép / máy lắp / máy tách, trạm gió (chịu thời tiết của vùng nhà), tháp ổn định, kho. Xây miễn xu
 *    như người chơi nhưng mất THỜI GIAN thi công (một công trình một lúc); khảo sát / tháp / ký quỹ / bảo hiểm tốn xu như người chơi.
 *  • Quyết định theo §5.1: Quan sát theo quyền (RivalObs — chỉ thông tin công khai + của chính phe) → Utility 5 trục
 *    (300·thiếu hàng + 250·lợi ích + 200·tin cậy + 150·mục tiêu phe + 100·giá trị thông tin)/1 000 − chi phí cơ hội (≤ 300) − 80 nếu đổi
 *    kế hoạch trước điểm bàn giao → HTN phân rã mục tiêu thành việc nguyên thuỷ (điều kiện tiên quyết: điện, nguồn cát, mỏ đã biết) →
 *    Ý ĐỊNH như người chơi (hàng đợi, hạn mức 8 ý định / 100 tick, áp ở pha lệnh sau, có kiểm hợp lệ + nhật ký).
 *  • Công bằng (§7.3): `decide()` là hàm THUẦN của RivalObs — không đọc giá thầu kín của người chơi, ẩn số mỏ chưa lấy mẫu, thời tiết
 *    chưa xác nhận, ngân sách tổ. Test so obs trước / sau khi đổi thông tin ẩn.
 *  • Tự giải thích: mỗi quyết định kèm lý do ("xây lò ép vì lõi 4,1 xu − cát 1,2 xu …"), GIẢI MẬT sau REVEAL tick (§11.3 "ý định của phe").
 */
import { ITEM, ITEM_COUNT, TPS, type L2 } from "../defs";
import { EMIT_PER_CRAFT, EMIT_PER_ORE } from "./noise";
import { MKT_ITEMS, REF0, type Tender } from "./market";
import type { SeedVars } from "./b1cfg";

export const FAC = { DRILL: 0, PRESS: 1, ASSEMBLE: 2, CRACK: 3, WIND: 4, TOWER: 5, CHEST: 6 } as const;
export const FAC_NAME: L2[] = [
  { vi: "máy khoan", en: "drill" },
  { vi: "lò ép", en: "press" },
  { vi: "máy lắp", en: "assembler" },
  { vi: "máy tách vỏ", en: "cracker" },
  { vi: "trạm gió", en: "wind station" },
  { vi: "tháp ổn định", en: "stabilizer" },
  { vi: "kho", en: "store" },
];
/** thời gian thi công (tick) */
export const FAC_BUILD = [400, 600, 600, 600, 400, 400, 300];
/** chi phí xu (hào) — như người chơi: tháp tốn xu, còn lại miễn */
export const FAC_COST = [0, 0, 0, 0, 0, 300, 0];
export const FAC_WATT = [0, 60, 40, 60, 0, 0, 0];
export const REVEAL = 6000;
export const INTENT_BUDGET = 8;
export const PROFILES: L2[] = [
  { vi: "Hiệp Xưởng Vòm", en: "Dome Works Guild" },
  { vi: "Liên Bến Cánh Buồm", en: "Sailwing Docks League" },
  { vi: "Hội Gốm Cố Kết", en: "Bonded Ceramics Society" },
  { vi: "Viện Đo Lạch", en: "Channel Survey Institute" },
];
/** trọng số "mục tiêu phe" theo mục tiêu (mine, process, power, info, defend, reserve, tender) */
const FACTION: number[][] = [
  [700, 900, 800, 200, 300, 300, 500],
  [500, 500, 400, 300, 300, 400, 900],
  [500, 500, 700, 300, 900, 900, 400],
  [400, 500, 400, 900, 400, 400, 500],
];
export const GOALS = ["mine", "process", "power", "info", "defend", "reserve", "tender"] as const;
export type Goal = (typeof GOALS)[number];

export interface Fac {
  id: number;
  t: number;
  /** mỏ (máy khoan) */
  dep: number;
  /** ngừng tới tick (bầy làm nhiễu) */
  off: number;
}
export type Intent =
  | { k: "build"; t: number; dep: number }
  | { k: "scout"; region: number }
  | { k: "assay"; dep: number }
  | { k: "bid"; tender: number; p: number }
  | { k: "policy"; item: number; floor: number; hold: boolean }
  | { k: "buy"; item: number; p: number; q: number }
  | { k: "feed"; level: number };

export interface KnownDep {
  id: number;
  item: number;
  x: number;
  y: number;
  /** số mẫu CỦA PHE + trung bình mẫu (tinh khiết %, tốc độ / giờ) — ước lượng, không phải ẩn số */
  n: number;
  purity: number;
  rate: number;
  drills: number;
  /** tốc độ đo được của máy khoan phe trên mỏ (món / giờ, 0 = cạn / chưa có) */
  seen: number;
}
/** quan sát theo quyền của phe (§5.1 hàng đầu) */
export interface RivalObs {
  tick: number;
  cash: number;
  inv: number[];
  facs: number[];
  off: number;
  build: { t: number; done: number } | null;
  ops: number;
  regions: number[];
  homeRegion: number;
  near: number[];
  deps: KnownDep[];
  /** cung / cầu điện (W) của chính phe */
  S: number;
  D: number;
  /** thị trường công khai: giá phiên cuối / tham chiếu / khối lượng (hào, món) */
  mkt: { item: number; last: number; ref: number; vol: number }[];
  /** gói thầu đang mở (công khai, không có giá của ghế khác) */
  tenders: { id: number; item: number; qty: number; ceil: number; close: number; span: number }[];
  myBids: number[];
  awards: { tender: number; item: number; qty: number; got: number; due: number }[];
  /** dự báo thời tiết vùng nhà theo cấp tin đã mua (xác suất Bão ở các chân trời) + trạng thái đã xác nhận */
  wxNow: number;
  pStorm: number[];
  feed: number;
  /** cảnh báo bầy nhắm vào phe + nhiễu đo tại chunk nhà */
  threat: number;
  noise: number;
  goal: Goal | null;
  goalSince: number;
  handoff: boolean;
}
export interface Decision {
  goal: Goal;
  scores: Record<Goal, number>;
  intents: Intent[];
  reason: L2;
}

const clamp1k = (v: number) => Math.max(0, Math.min(1000, Math.round(v)));
const px = (o: RivalObs, i: number) => {
  const m = o.mkt.find((x) => x.item === i);
  return m ? m.ref || m.last || REF0[i] : REF0[i];
};
const fmtX = (h: number) => (h / 10).toFixed(1);

/** sản lượng / phút của chính phe (ước lượng từ obs — số đo của phe) */
function flows(o: RivalObs) {
  const f = o.S && o.D ? Math.min(1, o.S / o.D) : o.D ? 0 : 1;
  let sand = 0;
  let shell = 0;
  for (const d of o.deps) {
    const r = (d.seen || (d.rate * d.purity) / 100) / 60;
    if (d.item === ITEM.SAND) sand += r * d.drills;
    else shell += r * d.drills;
  }
  return { f, sand, shell, pressUse: o.facs[FAC.PRESS] * 15 * f, asmUse: o.facs[FAC.ASSEMBLE] * 10 * f, crackUse: o.facs[FAC.CRACK] * 30 * f };
}

/**
 * Quyết định một chu kỳ — HÀM THUẦN của quan sát. `nodes` = ngân sách mở rộng của planner (preset).
 */
export function decide(o: RivalObs, v: SeedVars, nodes: number): Decision {
  const prof = v.rivalProfile;
  const fl = flows(o);
  const pS = px(o, ITEM.SAND);
  const pCore = px(o, ITEM.CORE);
  const pFil = px(o, ITEM.FILTER);
  const pShell = px(o, ITEM.SHELL);
  const pPlate = px(o, ITEM.PLATE);
  const pShard = px(o, ITEM.SHARD);
  const known = o.deps.filter((d) => d.n > 0);
  const free = known.filter((d) => d.drills < 6 && d.seen !== -1).sort((a, b) => b.rate * b.purity - a.rate * a.purity || a.id - b.id);
  // biên lợi nhuận / phút của MỘT xưởng mới (hào) × mức đủ đầu vào: đầu vào dư của chính phe + nhập được từ thị trường khi còn lãi
  // với giá nhập (thang cung của bến, 160 %) — máy thứ n không có đầu vào thì giá trị biên ≈ 0 (không xây tràn)
  const imp = (i: number) => Math.floor((REF0[i] * 160) / 100);
  // dư đầu vào của chính phe (âm = máy hiện có đã đói) + suất nhập chung 4 / phút khi còn lãi
  const spare = { sand: fl.sand - fl.pressUse, core: fl.pressUse - fl.asmUse, shell: fl.shell - fl.crackUse * 2 };
  // sản phẩm tồn chưa bán được (thị trường đã bão hoà) → giá trị biên giảm tuyến tính, 60 món = 0
  const mk = (t: number, m: number, need: number, perMin: number, sp: number, buyOk: boolean, out: number) => {
    const avail = Math.max(0, Math.min(1, (sp + (buyOk ? 4 : 0) + (o.inv[need] ?? 0) / 10) / perMin));
    const sat = Math.max(0, 1 - (o.inv[out] ?? 0) / 60);
    return { t, m, need, avail, eff: Math.round(m * avail * sat) };
  };
  const proc = [
    mk(FAC.PRESS, 15 * (pCore - pS), ITEM.SAND, 15, spare.sand, pCore > imp(ITEM.SAND), ITEM.CORE),
    mk(FAC.ASSEMBLE, 10 * (pFil - pCore), ITEM.CORE, 10, spare.core, pFil > imp(ITEM.CORE), ITEM.FILTER),
    mk(FAC.CRACK, 15 * (pPlate + pShard - 2 * pShell), ITEM.SHELL, 30, spare.shell, pPlate + pShard > 2 * imp(ITEM.SHELL), ITEM.PLATE),
  ].sort((a, b) => b.eff - a.eff || a.t - b.t);
  const rawNeed = fl.pressUse + fl.crackUse * 2;
  const rawHave = fl.sand + fl.shell;
  const raw = Math.max(0, rawNeed - rawHave);
  const storm = o.pStorm.length ? Math.max(...o.pStorm) : 0;
  const cap = 400 + 300 * o.facs[FAC.CHEST];
  const invTot = o.inv.reduce((s, x) => s + x, 0);
  const sc = {} as Record<Goal, number>;
  const why = {} as Record<Goal, L2>;
  let n = 0;
  const util = (g: Goal, s: number, p: number, r: number, i: number, opp: number) => {
    if (n++ >= nodes) return;
    const gi = GOALS.indexOf(g);
    let u = (300 * clamp1k(s) + 250 * clamp1k(p) + 200 * clamp1k(r) + 150 * FACTION[prof][gi] + 100 * clamp1k(i)) / 1000;
    u -= Math.min(300, opp);
    if (o.goal && o.goal !== g && !o.handoff && o.tick - o.goalSince < v.rivalSteady) u -= 80;
    sc[g] = Math.round(u);
  };
  // mine: thiếu nguyên liệu cho máy đang có, hoặc bán thô có lãi (một máy khoan ~ tốc độ mẫu × giá)
  const drillVal = free[0] ? ((free[0].rate * free[0].purity) / 100 / 60) * px(o, free[0].item) : 0;
  const rawSat = Math.max(0, 1 - ((o.inv[ITEM.SAND] ?? 0) + (o.inv[ITEM.SHELL] ?? 0)) / 80);
  util("mine", free.length ? (rawNeed ? 300 + (raw / rawNeed) * 700 : 500 * rawSat) : 0, ((drillVal * (raw > 0 ? 1 : rawSat)) / 300) * 1000, 300, 0, free.length ? 0 : 300);
  why.mine = free[0]
    ? { vi: `mở thêm máy khoan ở mỏ (${free[0].x}, ${free[0].y}) — nguyên liệu thiếu ${raw.toFixed(0)}/phút`, en: `add a drill at (${free[0].x}, ${free[0].y}) — raw short by ${raw.toFixed(0)}/min` }
    : { vi: "cần tìm mỏ trước khi khoan", en: "needs a deposit before drilling" };
  // process: nguyên liệu dư + biên dương
  const best = proc[0];
  util("process", best.avail * 800, (best.eff / 300) * 1000, fl.f >= 0.95 ? 600 : 200, 0, best.eff <= 0 ? 300 : 0);
  why.process = {
    vi: `xây ${FAC_NAME[best.t].vi}: biên ${fmtX(best.m)} xu/phút × đủ đầu vào ${Math.round(best.avail * 100)} % (giá thị trường đã khớp)`,
    en: `build a ${FAC_NAME[best.t].en}: margin ${fmtX(best.m)} cr/min × input cover ${Math.round(best.avail * 100)}% (cleared market prices)`,
  };
  // power
  const def = o.D > o.S ? (o.D - o.S) / Math.max(1, o.D) : 0;
  util("power", def * 1000, def * 600, 300 + storm * 700, 0, 0);
  why.power = { vi: `điện thiếu ${Math.round(def * 100)} % (cung ${o.S} W / cầu ${o.D} W), xác suất bão ${Math.round(storm * 100)} %`, en: `power short ${Math.round(def * 100)}% (${o.S} W supply / ${o.D} W demand), storm odds ${Math.round(storm * 100)}%` };
  // info
  const unknownN = known.filter((d) => d.n < 4).length;
  const infoNeed = !known.length ? 1000 : !free.length ? 700 : unknownN ? 350 : o.near.length ? 120 : 0;
  util("info", o.ops ? 0 : infoNeed, 100, 200, o.ops ? 0 : infoNeed, o.cash < 400 ? 250 : 60);
  why.info = { vi: known.length ? "lấy mẫu / khảo sát để thu hẹp khoảng ước lượng mỏ" : "chưa biết mỏ nào — khảo sát vùng nhà", en: known.length ? "sample / survey to narrow deposit estimates" : "no deposit known yet — survey home region" };
  // defend
  util("defend", o.threat ? 900 : Math.min(800, o.noise / 2), 100, o.threat ? 1000 : Math.min(700, o.noise), 0, o.cash < 300 ? 300 : 100);
  why.defend = { vi: o.threat ? "có cảnh báo bầy nhắm vào đảo nhà — dựng tháp ổn định" : `nhiễu tại đảo nhà ${o.noise} — phòng trước`, en: o.threat ? "a swarm warning targets the home island — build a stabilizer" : `home noise ${o.noise} — prepare early` };
  // reserve
  util("reserve", invTot / cap > 0.8 ? 800 : 200, 100, storm * 1000, 0, 0);
  why.reserve = { vi: `bão ${Math.round(storm * 100)} % trong chân trời dự báo — giữ hàng / thêm kho`, en: `storm ${Math.round(storm * 100)}% within the forecast horizon — hold stock / add storage` };
  // tender
  const tOpen = o.tenders.filter((t) => !o.myBids.includes(t.id) && t.close > o.tick);
  let tb: { id: number; p: number; ok: boolean } | null = null;
  for (const t of tOpen) {
    const rate = t.item === ITEM.CORE ? fl.pressUse : t.item === ITEM.FILTER ? fl.asmUse : t.item === ITEM.SAND ? Math.max(0, fl.sand - fl.pressUse) : t.item === ITEM.SHELL ? Math.max(0, fl.shell - fl.crackUse * 2) : t.item === ITEM.PLATE || t.item === ITEM.SHARD ? fl.crackUse / 2 : 0;
    const canMake = (o.inv[t.item] ?? 0) + (rate * t.span) / (60 * TPS);
    const ok = canMake >= t.qty * 1.1;
    // giá: chi phí cơ hội (giá tham chiếu) × (1 + khẩu vị rủi ro) — chặn trần
    const p = Math.min(t.ceil, Math.max(1, Math.ceil((px(o, t.item) * (1000 + v.rivalRisk)) / 1000)));
    if (ok && (!tb || p < tb.p)) tb = { id: t.id, p, ok };
  }
  util("tender", tb ? 700 : 0, tb ? 600 : 0, 400, 0, tb ? 0 : 400);
  why.tender = tb ? { vi: `nộp giá thầu ${fmtX(tb.p)} xu/món — năng lực đủ giao trước hạn`, en: `bid ${fmtX(tb.p)} cr/unit — capacity covers the deadline` } : { vi: "không đủ năng lực cho gói thầu đang mở", en: "not enough capacity for open tenders" };
  // chọn mục tiêu (hoà → thứ tự GOALS)
  let goal: Goal = "info";
  let bs = -1e9;
  for (const g of GOALS) if (sc[g] !== undefined && sc[g] > bs) (bs = sc[g]), (goal = g);
  // HTN → việc nguyên thuỷ
  const intents: Intent[] = [];
  const building = !!o.build;
  const needPower = (w: number) => o.S < o.D + w;
  const buildOk = (t: number) => !building && o.cash >= FAC_COST[t];
  switch (goal) {
    case "mine":
      if (!free.length) {
        if (!o.ops) intents.push(o.regions.includes(o.homeRegion) && o.near.length ? { k: "scout", region: o.near[0] } : { k: "scout", region: o.homeRegion });
      } else if (buildOk(FAC.DRILL)) intents.push({ k: "build", t: FAC.DRILL, dep: free[0].id });
      break;
    case "process":
      if (buildOk(best.t)) intents.push(needPower(FAC_WATT[best.t]) ? { k: "build", t: FAC.WIND, dep: -1 } : { k: "build", t: best.t, dep: -1 });
      break;
    case "power":
      if (buildOk(FAC.WIND)) intents.push({ k: "build", t: FAC.WIND, dep: -1 });
      break;
    case "info": {
      const und = known.filter((d) => d.n < 4).sort((a, b) => a.n - b.n || a.id - b.id)[0];
      if (!o.ops) {
        if (!o.regions.includes(o.homeRegion)) intents.push({ k: "scout", region: o.homeRegion });
        else if (und) intents.push({ k: "assay", dep: und.id });
        else if (o.near.length) intents.push({ k: "scout", region: o.near[0] });
      }
      if (o.feed < 1 && o.cash > 600) intents.push({ k: "feed", level: 1 });
      break;
    }
    case "defend":
      if (buildOk(FAC.TOWER)) intents.push({ k: "build", t: FAC.TOWER, dep: -1 });
      break;
    case "reserve":
      if (buildOk(FAC.CHEST) && invTot / cap > 0.6) intents.push({ k: "build", t: FAC.CHEST, dep: -1 });
      break;
    case "tender":
      if (tb) intents.push({ k: "bid", tender: tb.id, p: tb.p });
      break;
  }
  // chính sách bán: sàn = giá tham chiếu × (850 + khẩu vị rủi ro / 2)‰; giữ hàng khi bão đã xác nhận (bến nhà có thể đóng)
  for (const it of MKT_ITEMS) {
    const hold = o.wxNow === 2 && storm > 0.5 && goal === "reserve";
    intents.push({ k: "policy", item: it, floor: Math.max(1, Math.floor((px(o, it) * (850 + (v.rivalRisk >> 1))) / 1000)), hold });
  }
  // mua đầu vào khi máy đói (nhập từ thị trường) — giới hạn giá dưới giá trị sản phẩm
  if (o.facs[FAC.PRESS] && (o.inv[ITEM.SAND] ?? 0) < 5 && pCore > pS) intents.push({ k: "buy", item: ITEM.SAND, p: Math.min(pCore - 1, imp(ITEM.SAND)), q: 4 });
  if (o.facs[FAC.ASSEMBLE] && (o.inv[ITEM.CORE] ?? 0) < 3 && pFil > pCore) intents.push({ k: "buy", item: ITEM.CORE, p: Math.min(pFil - 1, imp(ITEM.CORE)), q: 3 });
  return { goal, scores: sc, intents, reason: why[goal] };
}

// ───────────── trạng thái + kinh tế trừu tượng ─────────────

export interface RivalEnv {
  tick: number;
  /** tốc độ khoan thật (món / giờ) của một máy trên mỏ; 0 = cạn */
  depRate(dep: number): number;
  /** trừ trữ lượng mỏ (trả số món thực khai thác) */
  mine(dep: number, n: number): number;
  /** hệ số điện gió vùng nhà (‰) */
  wind: number;
  emit(milli: number): void;
}

export class Rival {
  cash: number;
  inv: number[] = new Array(ITEM_COUNT).fill(0);
  facs: Fac[] = [];
  build: { t: number; dep: number; done: number } | null = null;
  regions: number[] = [];
  samples = new Map<number, number>();
  ops: { k: "scout" | "assay"; target: number; end: number }[] = [];
  goal: Goal | null = null;
  goalSince = 0;
  log: { tick: number; goal: Goal; reason: L2; reveal: number }[] = [];
  floors: number[] = new Array(ITEM_COUNT).fill(0);
  hold: boolean[] = new Array(ITEM_COUNT).fill(false);
  buys: { item: number; p: number; q: number }[] = [];
  feed = 0;
  feedUntil = 0;
  queue: Intent[] = [];
  used: [number, number] = [0, 0];
  /** tích luỹ sản xuất (phần nghìn) theo loại xưởng / mỏ */
  acc = new Map<string, number>();
  nextId = 1;
  sold: number[] = new Array(ITEM_COUNT).fill(0);
  revenue = 0;
  threatB = 0;
  threatAcc = 0;
  threatLast = -1e9;
  bankrupt = 0;
  /** đo tốc độ thực của mỗi mỏ (món / giờ) — số đo của chính phe */
  seen = new Map<number, number>();

  constructor(
    readonly name: L2,
    readonly profile: number,
    readonly home: { rx: number; ry: number; x: number; y: number; region: number },
    cash: number,
  ) {
    this.cash = cash;
  }

  count(t: number, on = false, tick = 0): number {
    let n = 0;
    for (const f of this.facs) if (f.t === t && (!on || f.off <= tick)) n++;
    return n;
  }
  power(tick: number, wind: number): { S: number; D: number } {
    const S = Math.floor((this.count(FAC.WIND, true, tick) * 80 * wind) / 1000);
    let D = 0;
    for (const f of this.facs) if (f.off <= tick) D += FAC_WATT[f.t];
    return { S, D };
  }
  cap() {
    return 400 + 300 * this.count(FAC.CHEST);
  }
  invTotal() {
    return this.inv.reduce((s, x) => s + x, 0);
  }
  private take(key: string, milli: number): number {
    const a = (this.acc.get(key) ?? 0) + milli;
    const n = Math.floor(a / 1000);
    this.acc.set(key, a - n * 1000);
    return n;
  }

  /** sản xuất trừu tượng mỗi 20 tick (1 s) */
  produce(env: RivalEnv) {
    const t = env.tick;
    const { S, D } = this.power(t, env.wind);
    const f = D ? Math.min(1000, Math.floor((1000 * S) / D)) : 1000;
    const room = () => this.cap() - this.invTotal();
    // máy khoan theo mỏ
    const byDep = new Map<number, number>();
    for (const x of this.facs) if (x.t === FAC.DRILL && x.off <= t) byDep.set(x.dep, (byDep.get(x.dep) ?? 0) + 1);
    for (const [dep, n] of [...byDep.entries()].sort((a, b) => a[0] - b[0])) {
      const r = env.depRate(dep);
      this.seen.set(dep, r ? r : -1);
      if (!r || room() <= 0) continue;
      const want = Math.min(room(), this.take(`d${dep}`, Math.floor((r * n * 20 * 1000) / 72000)));
      const got = env.mine(dep, want);
      const item = this.depItem.get(dep) ?? ITEM.SAND;
      this.inv[item] += got;
      env.emit(got * EMIT_PER_ORE);
    }
    // máy (theo thứ tự cố định)
    const craft = (t2: number, per: number, inA: number, inN: number, out: number, out2: number, recipe: number) => {
      const n = this.count(t2, true, t);
      if (!n) return;
      let k = this.take(`m${t2}`, Math.floor((per * n * f) / 1000));
      k = Math.min(k, Math.floor(this.inv[inA] / inN), Math.max(0, room() + inN - 1));
      if (k <= 0) return;
      this.inv[inA] -= k * inN;
      this.inv[out] += k;
      if (out2) this.inv[out2] += k;
      env.emit(k * EMIT_PER_CRAFT[recipe]);
    };
    craft(FAC.PRESS, 250, ITEM.SAND, 1, ITEM.CORE, 0, 0);
    craft(FAC.ASSEMBLE, 167, ITEM.CORE, 1, ITEM.FILTER, 0, 1);
    craft(FAC.CRACK, 250, ITEM.SHELL, 2, ITEM.PLATE, ITEM.SHARD, 3);
    // thi công
    if (this.build && t >= this.build.done) {
      this.facs.push({ id: this.nextId++, t: this.build.t, dep: this.build.dep, off: 0 });
      this.build = null;
    }
  }
  /** loại món của mỏ (phe biết sau khảo sát vùng) */
  depItem = new Map<number, number>();

  /** lượng bán / sàn cho một phiên (giữ phần đã hứa cho gói thầu) */
  ask(item: number, reserve: number): { p: number; q: number } | null {
    if (this.hold[item]) return null;
    const q = this.inv[item] - reserve;
    return q > 0 ? { p: Math.max(1, this.floors[item]), q } : null;
  }

  hash(h: number): number {
    const mix = (v: number) => (h = Math.imul(h ^ (v | 0), 16777619) >>> 0);
    mix(this.cash);
    this.inv.forEach(mix);
    for (const f of this.facs) [f.id, f.t, f.dep, f.off].forEach(mix);
    mix(this.build ? this.build.done : -1);
    mix(this.queue.length);
    mix(this.threatB);
    mix(this.threatAcc);
    for (const [k, v] of [...this.acc.entries()].sort()) {
      mix(k.length);
      mix(v);
    }
    return h;
  }
  save() {
    return {
      c: this.cash,
      inv: this.inv.slice(),
      f: this.facs.map((f) => [f.id, f.t, f.dep, f.off]),
      b: this.build ? [this.build.t, this.build.dep, this.build.done] : [],
      r: this.regions.slice(),
      s: [...this.samples.entries()].sort((a, b) => a[0] - b[0]).flat(),
      di: [...this.depItem.entries()].sort((a, b) => a[0] - b[0]).flat(),
      o: this.ops.map((x) => [x.k === "assay" ? 1 : 0, x.target, x.end]),
      g: [this.goal ? GOALS.indexOf(this.goal) : -1, this.goalSince],
      lg: this.log.slice(-24).map((l) => ({ ...l })),
      fl: this.floors.slice(),
      hd: this.hold.map((x) => (x ? 1 : 0)),
      by: this.buys.map((x) => [x.item, x.p, x.q]),
      fd: [this.feed, this.feedUntil],
      q: this.queue.map((x) => ({ ...x })),
      u: this.used.slice(),
      a: [...this.acc.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => `${k}=${v}`),
      n: this.nextId,
      so: this.sold.slice(),
      rv: this.revenue,
      th: [this.threatB, this.threatLast, this.bankrupt, this.threatAcc],
      se: [...this.seen.entries()].sort((a, b) => a[0] - b[0]).flat(),
    };
  }
  load(d: ReturnType<Rival["save"]>) {
    this.cash = d.c;
    this.inv = d.inv.slice();
    this.facs = d.f.map(([id, t, dep, off]) => ({ id, t, dep, off }));
    this.build = d.b.length ? { t: d.b[0], dep: d.b[1], done: d.b[2] } : null;
    this.regions = d.r.slice();
    this.samples = new Map(pairs(d.s));
    this.depItem = new Map(pairs(d.di));
    this.ops = d.o.map(([k, target, end]) => ({ k: k ? "assay" : "scout", target, end }));
    this.goal = d.g[0] >= 0 ? GOALS[d.g[0]] : null;
    this.goalSince = d.g[1];
    this.log = d.lg.map((l) => ({ ...l }));
    this.floors = d.fl.slice();
    this.hold = d.hd.map((x) => !!x);
    this.buys = d.by.map(([item, p, q]) => ({ item, p, q }));
    [this.feed, this.feedUntil] = d.fd;
    this.queue = d.q.map((x) => ({ ...x })) as Intent[];
    this.used = [d.u[0], d.u[1]];
    this.acc = new Map(d.a.map((s) => s.split("=")).map(([k, v]) => [k, Number(v)] as [string, number]));
    this.nextId = d.n;
    this.sold = d.so.slice();
    this.revenue = d.rv;
    [this.threatB, this.threatLast, this.bankrupt, this.threatAcc = 0] = d.th;
    this.seen = new Map(pairs(d.se));
  }
}

function pairs(a: number[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < a.length; i += 2) out.push([a[i], a[i + 1]]);
  return out;
}

/** tóm tắt quyết định cho người chơi (đã giải mật) */
export const goalName: Record<Goal, L2> = {
  mine: { vi: "Mở mỏ", en: "Open mines" },
  process: { vi: "Gia công", en: "Process" },
  power: { vi: "Điện", en: "Power" },
  info: { vi: "Khảo sát", en: "Survey" },
  defend: { vi: "Phòng thủ", en: "Defend" },
  reserve: { vi: "Dự trữ", en: "Reserve" },
  tender: { vi: "Đấu thầu", en: "Tender" },
};
export type { Tender };
