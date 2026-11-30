/**
 * A3 · Hộp kính — công cụ ĐO gắn lên công trình THẬT của lõi (RESEARCH_SCIENCE_CODEX.md §5.1, §5.2 P2c, §5.3 C2b).
 * Kernel chỉ ĐỌC trạng thái lõi đã chốt cuối tick (bộ đếm đoạn băng, số mẻ, lý do rảnh, lưới điện, kho) — không đổi hành vi xưởng.
 * Số "mô hình" (q = ρv, 60·n/τ, ⌈τQ/s⌉, luồng cực đại…) đặt cạnh số đo để kiểm "máy có chạy đúng mô hình" (§8.4).
 *
 *  M1b Thước băng · M2a Bàn ghép nhịp (đo tại máy) · M2b Đồng hồ tồn · M3b Máy quét lát cắt · M4c Bàn khớp đường · M6 Bàn thí nghiệm
 *  P2c Tủ chia watt (đọc lưới điện) · C2b Cổng mảnh của máy tách vỏ
 */
import { GAP, KIND, OUT_CAP, POWER_Q, RECIPES, REASON, TPS, type L2 } from "../../defs";
import type { FactorySim } from "../../sim";
import { fmtNum } from "../units";
import { ixMap, type Ctx, type ModelDef, type VarDef } from "../model";
import { factoryMaxFlow, fitLine } from "./math";

const L = (vi: string, en: string): L2 => ({ vi, en });
const f = fmtNum;
const O = (key: string, sym: string, vi: string, en: string, unit: string, scale: number, role: VarDef["role"] = "out", dflt = 0): VarDef => ({ key, sym, name: L(vi, en), unit, scale, role, dflt });
const WIN = (dflt: number): VarDef => ({ key: "win", sym: "Δt", name: L("Cửa sổ đo", "Measuring window"), unit: "s", scale: TPS, role: "param", dflt, min: 100, max: 12000, step: 100, who: "player" });
const HID = (key: string, dflt = 0): VarDef => ({ key, sym: "", name: L("nội bộ", "internal"), unit: "", scale: 1, role: "carry", dflt });

/** thực thể của lõi ở ô gắn (−1 nếu không có / sai loại) */
function entOf(ctx: Ctx, kind: number): number {
  const sim = ctx.sim;
  if (!sim || ctx.at < 0 || ctx.at >= sim.N) return -1;
  const e = sim.cell[sim.at(ctx.at)];
  return e >= 0 && sim.kind[e] === kind ? e : -1;
}

// ═════════════ M1b · Thước băng ═════════════

const BV = ["win", "v", "cap", "N", "len", "rho", "qModel", "out", "qWin", "qMin", "seg", "last", "mark", "markT", "jam"] as const;
const BX = ixMap(BV);
export const beltMeter: ModelDef = {
  id: "belt.meter@1",
  node: "M1b",
  branch: "M",
  name: L("Thước băng", "Belt Gauge"),
  blurb: L("Đếm kiện qua vạch cuối đoạn băng và số kiện trên mỗi mét.", "Counts crates crossing the end of a belt run and crates per metre."),
  attach: "belt",
  vars: [
    WIN(600),
    O("v", "v", "Tốc độ băng", "Belt speed", "ô/s", 6),
    O("cap", "q_max", "Trần băng 20·v/g", "Belt ceiling 20·v/g", "món/phút", 1),
    O("N", "N", "Món trên đoạn", "Items on the run", "món", 1),
    O("len", "ℓ", "Chiều dài đoạn", "Run length", "ô", 1),
    O("rho", "ρ", "Mật độ", "Density", "món/ô", 1000),
    O("qModel", "ρv", "Dòng theo mô hình ρ·v", "Flow from model ρ·v", "món/phút", 100),
    O("out", "Σb", "Đã qua vạch", "Crossed the line", "món", 1, "state"),
    O("qWin", "b(Δt)", "Qua vạch trong cửa sổ vừa xong", "Crossed in the last full window", "món", 1, "state"),
    O("qMin", "q", "Dòng đo", "Measured flow", "món/phút", 100, "state"),
    HID("seg", -1),
    { ...HID("last"), role: "sync" },
    HID("mark"),
    HID("markT", -1),
    O("jam", "kẹt?", "Đầu đoạn bị chặn — kiện đứng yên (1)", "Run blocked at its exit — crates standing still (1)", "", 1),
  ],
  kernel: {
    resync(v) {
      // ảnh chụp không mang segOutCnt: lõi nạp lại đếm từ 0
      v[BX.last] = 0;
    },
    step(v, ctx) {
      const sim = ctx.sim!;
      const e = entOf(ctx, KIND.BELT);
      const s = e >= 0 ? sim.segOf[sim.at(ctx.at)] : -1;
      if (s < 0) {
        v[BX.seg] = -1;
        return;
      }
      const cnt = sim.segOutCnt[s];
      // so theo KHOÁ chính tắc của đoạn (ô đầu) — id đoạn đổi theo thứ tự dựng lại, khoá thì không
      const key = sim.segKey[s];
      // đoạn dựng lại (đổi bố cục) → bộ đếm của lõi về 0: không tính chênh lệch âm
      const d = key === v[BX.seg] && cnt >= v[BX.last] ? cnt - v[BX.last] : 0;
      v[BX.seg] = key;
      v[BX.last] = cnt;
      v[BX.out] += d;
      v[BX.v] = sim.segSpd[s];
      v[BX.cap] = (v[BX.v] * TPS * 60) / GAP;
      v[BX.N] = sim.rbCnt[s];
      v[BX.len] = sim.segTiles[s];
      v[BX.rho] = Math.floor((v[BX.N] * 1000) / Math.max(1, v[BX.len]));
      // q (món/phút ·100) = ρ (món/ô ·1000) · v (đvc/tick) · 20 · 60 / 120 / 1000 · 100 = ρ · v
      // đầu ra bị chặn → kiện đứng yên: tốc độ THỰC của kiện = 0 nên q = ρ·0 (mô hình dòng tự do chỉ đúng khi kiện đang chạy)
      v[BX.jam] = sim.segBlocked[s] ? 1 : 0;
      v[BX.qModel] = v[BX.jam] ? 0 : Math.min(v[BX.rho] * v[BX.v], v[BX.cap] * 100);
      if (v[BX.markT] < 0) {
        v[BX.markT] = ctx.tick;
        v[BX.mark] = v[BX.out];
      } else if (ctx.tick - v[BX.markT] >= v[BX.win]) {
        v[BX.qWin] = v[BX.out] - v[BX.mark];
        v[BX.qMin] = Math.round((v[BX.qWin] * TPS * 60 * 100) / v[BX.win]);
        v[BX.mark] = v[BX.out];
        v[BX.markT] = ctx.tick;
      }
    },
  },
  channels: ["qMin", "qModel"],
  parts: [
    { id: "line", name: L("Vạch đếm (cuối đoạn)", "Counting line (end of run)"), vars: ["out", "qWin", "qMin"], hot: "qWin" },
    { id: "belt", name: L("Mặt băng", "Belt surface"), vars: ["v", "cap"] },
    { id: "items", name: L("Kiện trên đoạn", "Crates on the run"), vars: ["N", "len", "rho"] },
    { id: "exit", name: L("Đầu ra đoạn", "Run exit"), vars: ["jam"], hot: "jam" },
  ],
  eqs: [
    {
      id: "q",
      words: L("Kiện càng sát nhau và băng càng nhanh thì càng nhiều kiện qua vạch.", "Closer crates and a faster belt send more crates over the line."),
      num: (g, lang) => `q = ρ·v = ${f(g("rho"), lang)} món/ô × ${f(g("v"), lang)} ô/s × 60 = ${f(g("qModel"), lang)} món/phút`,
      full: "q = ρ v ;  q ≤ q_max = 20·v/g  (v đơn vị con / tick, g = 30)",
      applies: L("Dòng đều đã ổn định, kiện ĐANG CHẠY (đầu ra không bị chặn); ρ đo trên cả đoạn. Kẹt → v thực = 0.", "Steady flow with crates MOVING (exit not blocked); ρ over the whole run. Jammed → real v = 0."),
    },
    {
      id: "count",
      words: L("Số kiện trên đoạn = trước đó + vào − ra.", "Crates on the run = before + in − out."),
      num: (g, lang) => `N = ${f(g("N"), lang)} ; đã ra Σb = ${f(g("out"), lang)}`,
      full: "N_{k+1} = N_k + a_k − b_k",
      applies: L("Đếm giao dịch nguyên — luôn đúng (bảo toàn).", "Integer transaction count — always holds (conservation)."),
    },
  ],
  assumptions: [
    L("1 ô = 1 m; băng thường 1 ô/s (6 đơn vị con/tick), băng nhanh 10/tick; khoảng cách tối thiểu 30 đơn vị con.", "1 tile = 1 m; normal belt 1 tile/s (6 sub-units/tick), fast belt 10/tick; minimum spacing 30 sub-units."),
    L("Vạch đếm đặt ở ĐẦU RA của đoạn băng chứa ô này.", "The counting line sits at the OUTPUT of the belt run containing this tile."),
  ],
  invariants: [L("q đo ≤ q_max; khi đoạn đầy và đầu ra thoáng, q đo = q_max.", "Measured q ≤ q_max; with a full run and a clear exit, measured q = q_max.")],
  sources: [{ t: "Lighthill & Whitham (1955), On kinematic waves II — q = ρv cho dòng giao thông", url: "https://doi.org/10.1098/rspa.1955.0089" }],
  uses: L("Phân biệt tốc độ băng với tốc độ cấp; tìm nguyên liệu thưa (nối Vật lý: chuyển động, Kinh tế: thông lượng).", "Tell belt speed from supply rate; find sparse inputs (links Physics: motion, Economics: throughput)."),
  links: ["P", "O"],
};

// ═════════════ M2a · Bàn ghép nhịp (đo tại máy) ═════════════

const MV = ["win", "tau", "outN", "qRated", "nSame", "qLine", "crafts", "qWin", "qMin", "busy", "last", "mark", "markT", "wMark"] as const;
const MX = ixMap(MV);
export const machineRhythm: ModelDef = {
  id: "machine.rhythm@1",
  node: "M2a",
  branch: "M",
  name: L("Bàn ghép nhịp", "Rhythm Bench"),
  blurb: L("Đo mẻ / phút tại máy và gợi ý số máy để hai công đoạn cân nhau.", "Measures batches per minute at a machine and suggests machine counts that balance two stages."),
  attach: "machine",
  vars: [
    WIN(1200),
    O("tau", "τ", "Chu kỳ mẻ (đủ điện)", "Batch time (full power)", "s", TPS),
    O("outN", "y", "Món ra mỗi mẻ", "Items out per batch", "món", 1),
    O("qRated", "q₀", "Định mức một máy 60·y/τ", "One machine's rating 60·y/τ", "món/phút", 100),
    O("nSame", "n", "Số máy cùng công thức", "Machines with this recipe", "máy", 1),
    O("qLine", "n·q₀", "Trần cả công đoạn", "Stage ceiling", "món/phút", 100),
    O("crafts", "Σ", "Mẻ đã xong (từ lúc đo)", "Batches done (since gauge on)", "mẻ", 1, "state"),
    O("qWin", "Δ", "Mẻ trong cửa sổ vừa xong", "Batches in the last full window", "mẻ", 1, "state"),
    O("qMin", "q", "Mẻ / phút đo được", "Measured batches / min", "mẻ/phút", 100, "state"),
    O("busy", "u", "Tỉ lệ bận", "Busy share", "%", 10, "state"),
    HID("last", -1),
    HID("mark"),
    HID("markT", -1),
    HID("wMark"),
  ],
  kernel: {
    step(v, ctx) {
      const sim = ctx.sim!;
      const e = entOf(ctx, KIND.MACHINE);
      if (e < 0) return;
      const r = RECIPES[sim.p0[e]];
      v[MX.tau] = r.ticks;
      v[MX.outN] = r.outN;
      v[MX.qRated] = Math.round((r.outN * TPS * 60 * 100) / r.ticks);
      let n = 0;
      for (let k = 0; k < sim.maxId; k++) if (sim.kind[k] === KIND.MACHINE && sim.p0[k] === sim.p0[e]) n++;
      v[MX.nSame] = n;
      v[MX.qLine] = n * v[MX.qRated];
      const c = sim.crafts[e];
      if (v[MX.last] >= 0 && c >= v[MX.last]) v[MX.crafts] += c - v[MX.last];
      v[MX.last] = c;
      const work = sim.reasonTicks(e, REASON.WORK);
      if (v[MX.markT] < 0) {
        v[MX.markT] = ctx.tick;
        v[MX.mark] = v[MX.crafts];
        v[MX.wMark] = work;
      } else if (ctx.tick - v[MX.markT] >= v[MX.win]) {
        v[MX.qWin] = v[MX.crafts] - v[MX.mark];
        v[MX.qMin] = Math.round((v[MX.qWin] * TPS * 60 * 100) / v[MX.win]);
        v[MX.busy] = Math.round(((work - v[MX.wMark]) * 1000) / v[MX.win]);
        v[MX.mark] = v[MX.crafts];
        v[MX.markT] = ctx.tick;
        v[MX.wMark] = work;
      }
    },
  },
  channels: ["qMin", "qRated"],
  parts: [
    { id: "in", name: L("Kho đầu vào", "Input buffer"), vars: ["busy"] },
    { id: "chamber", name: L("Buồng mẻ", "Batch chamber"), vars: ["tau", "outN", "qRated"], hot: "busy" },
    { id: "counter", name: L("Bộ đếm mẻ", "Batch counter"), vars: ["crafts", "qWin", "qMin"] },
    { id: "stage", name: L("Cả công đoạn", "Whole stage"), vars: ["nSame", "qLine"] },
  ],
  eqs: [
    {
      id: "rate",
      words: L("Mẻ càng ngắn thì một máy làm càng nhiều mỗi phút.", "Shorter batches mean more per minute from one machine."),
      num: (g, lang) => `q₀ = 60·y/τ = 60 × ${f(g("outN"), lang)} / ${f(g("tau"), lang)} s = ${f(g("qRated"), lang)} /phút`,
      full: "q = 60 n y / τ   (n máy, y món mỗi mẻ, τ giây mỗi mẻ)",
      applies: L("Máy luôn có nguyên liệu, đầu ra thoáng, đủ điện.", "Machine always fed, exit clear, full power."),
    },
    {
      id: "lcm",
      words: L("Lò ép 4 s và máy lắp 6 s gặp lại nhau sau 12 s: 2 lò ép nuôi vừa đủ 3 máy lắp.", "A 4 s press and a 6 s assembler line up every 12 s: 2 presses feed exactly 3 assemblers."),
      num: () => "lcm(4 s, 6 s) = 12 s → 3 mẻ ép : 2 mẻ lắp mỗi máy → 2 ép : 3 lắp",
      full: "S x + b = 0  (cân bằng dòng ổn định, x = số mẻ / đơn vị thời gian)",
      applies: L("Dòng ổn định, không tính thời gian chạy trên băng.", "Steady state, belt travel time not counted."),
    },
  ],
  assumptions: [L("Chu kỳ mẻ lấy từ công thức của lõi (tick ở 20 tick/s).", "Batch times come from the core's recipes (ticks at 20 ticks/s).")],
  invariants: [L("q đo ≤ q₀; bằng q₀ khi máy bận 100 %.", "Measured q ≤ q₀; equal when the machine is 100 % busy.")],
  sources: [{ t: "Hopp & Spearman, Factory Physics (3rd ed.) — capacity, bottleneck rate, Little's law" }],
  uses: L("Thiết kế tỉ lệ máy 2 ép : 3 lắp, dự đoán dòng dư; phân tích nút thắt khi đổi chu kỳ (nối Hoá: phối liệu, Kinh tế).", "Design 2 press : 3 assembler ratios, predict surplus; bottleneck analysis (links Chemistry: batching, Economics)."),
  links: ["C", "O"],
};

// ═════════════ M2b · Đồng hồ tồn ═════════════

const RING = 60;
const KV = ["every", "cap", "N", "slope", "tFull", "predAt", "fullAt", "nS", "head", "fitN"] as const;
const KX = ixMap(KV);
export const stockClock: ModelDef = {
  id: "chest.stock@1",
  node: "M2b",
  branch: "M",
  name: L("Đồng hồ tồn", "Stock Clock"),
  blurb: L("Báo kho đang đầy lên hay vơi đi, và còn bao lâu thì đầy.", "Shows whether a buffer is filling or draining, and how long until it is full."),
  attach: "chest",
  vars: [
    { key: "every", sym: "Δτ", name: L("Lấy mẫu mỗi", "Sample every"), unit: "s", scale: TPS, role: "param", dflt: 10, min: 1, max: 200, step: 1, who: "player" },
    O("cap", "C", "Sức chứa", "Capacity", "món", 1),
    O("N", "N", "Tồn hiện tại", "Current stock", "món", 1),
    O("slope", "a − b", "Tốc độ tồn tăng (khớp k mẫu gần nhất)", "Stock growth (fit of the last k samples)", "món/phút", 100),
    O("tFull", "t_đầy", "Còn bao lâu thì đầy", "Time until full", "s", TPS),
    O("predAt", "t̂", "Tick dự báo đầy", "Predicted full tick", "tick", 1),
    O("fullAt", "t*", "Tick đầy thật (lần đầu)", "Actual full tick (first)", "tick", 1, "state", -1),
    HID("nS"),
    HID("head"),
    { key: "fitN", sym: "k", name: L("Số mẫu gần nhất để khớp", "Recent samples in the fit"), unit: "", scale: 1, role: "param", dflt: 24, min: 4, max: RING, step: 1, who: "player" },
  ],
  kernel: {
    mem: RING,
    step(v, ctx, mem) {
      const sim = ctx.sim!;
      const e = entOf(ctx, KIND.CHEST);
      if (e < 0) return;
      v[KX.cap] = sim.p0[e];
      v[KX.N] = sim.chestCount(e);
      if (v[KX.N] >= v[KX.cap] && v[KX.fullAt] < 0) v[KX.fullAt] = ctx.tick;
      if (ctx.tick % v[KX.every] !== 0) return;
      mem[v[KX.head]] = v[KX.N];
      v[KX.head] = (v[KX.head] + 1) % RING;
      if (v[KX.nS] < RING) v[KX.nS]++;
      // khớp k mẫu GẦN NHẤT: cửa sổ ngắn bám tốc độ hiện tại (bỏ đoạn khởi động), dài thì ổn hơn với nguồn xung — đánh đổi chọn được
      const n = Math.min(v[KX.nS], v[KX.fitN]);
      if (n < 4) return;
      const xs: number[] = [];
      const ys: number[] = [];
      for (let i = 0; i < n; i++) {
        xs.push(i * v[KX.every]);
        ys.push(mem[(v[KX.head] - n + i + RING) % RING]);
      }
      const fit = fitLine(xs, ys);
      if (!fit) return;
      // hệ số dốc món/tick = num/den → món/phút ·100
      v[KX.slope] = Number((fit.num * BigInt(TPS * 60 * 100)) / fit.den);
      const left = v[KX.cap] - v[KX.N];
      if (fit.num > BigInt(0) && left > 0) {
        const t = Number((BigInt(left) * fit.den + fit.num - BigInt(1)) / fit.num);
        v[KX.tFull] = t;
        v[KX.predAt] = ctx.tick + t;
      } else {
        v[KX.tFull] = left <= 0 ? 0 : -1;
        v[KX.predAt] = left <= 0 ? ctx.tick : -1;
      }
    },
  },
  channels: ["N", "cap"],
  parts: [
    { id: "box", name: L("Thùng kho", "Bin"), vars: ["N", "cap"] },
    { id: "clock", name: L("Mặt đồng hồ", "Clock face"), vars: ["slope", "tFull", "predAt", "fullAt"], hot: "slope" },
  ],
  eqs: [
    {
      id: "lin",
      words: L("Vào nhanh hơn ra thì kho đầy dần; chia chỗ còn trống cho tốc độ đầy là ra thời gian.", "In faster than out fills the bin; free space ÷ fill rate = time left."),
      num: (g, lang) => `t_đầy = (C − N)/(a − b) = (${f(g("cap"), lang)} − ${f(g("N"), lang)}) / ${f(g("slope"), lang)} /phút = ${f(g("tFull"), lang)} s`,
      full: "N(t) = N₀ + (a − b) t ;  tổng quát N(t) = N₀ + ∫₀ᵗ (q_vào − q_ra) ds",
      applies: L("Hai tốc độ không đổi và kho chưa chạm biên (0 hoặc C).", "Both rates constant and the bin not at a limit (0 or C)."),
    },
    {
      id: "fit",
      words: L("Tốc độ đầy lấy từ đường thẳng khớp k mẫu gần nhất (Bàn khớp đường).", "The fill rate is the slope of a line fitted to the last k samples (Curve-fit bench)."),
      num: (g, lang) => `a − b ≈ ${f(g("slope"), lang)} món/phút`,
      full: "b̂ = argmin Σ (Nᵢ − α − β tᵢ)²",
      applies: L("Nguồn xung → độ dốc dao động theo pha; cửa sổ dài thì ổn hơn.", "Pulsed sources make the slope swing with phase; longer windows are steadier."),
    },
  ],
  assumptions: [L("Đọc số món trong kho cuối mỗi tick (đã chốt).", "Reads the bin count at the end of each tick (committed).")],
  invariants: [L("0 ≤ N ≤ C.", "0 ≤ N ≤ C.")],
  sources: [{ t: "OpenStax, Calculus Vol. 1, §5.4 Integration Formulas and the Net Change Theorem", url: "https://openstax.org/books/calculus-volume-1/pages/5-4-integration-formulas-and-the-net-change-theorem" }],
  uses: L("Đặt kho theo biên độ xung, phân biệt tốc độ với lượng tích luỹ; hẹn nhắc nhở trước khi kho đầy (nối Kinh tế, Trái Đất).", "Size buffers to pulse amplitude, tell rate from stock; set a reminder before a bin fills (links Economics, Earth)."),
  links: ["O", "E"],
};

// ═════════════ M3b · Máy quét lát cắt ═════════════

const CV = ["every", "maxQ", "nCut", "multi", "recv", "qMin", "lastR", "mark", "markT"] as const;
const CX = ixMap(CV);
export const CUT_MEM = 12;
export const cutScanner: ModelDef = {
  id: "cut.scanner@1",
  node: "M3b",
  branch: "M",
  name: L("Máy quét lát cắt", "Cut Scanner"),
  blurb: L("Ước tính trần hàng tới bến của cả xưởng và chỉ ra nút thắt.", "Estimates the whole factory's ceiling to the docks and points at the bottleneck."),
  attach: "split",
  vars: [
    { key: "every", sym: "Δ", name: L("Quét lại mỗi", "Rescan every"), unit: "s", scale: TPS, role: "param", dflt: 100, min: 20, max: 2000, step: 20, who: "player" },
    O("maxQ", "F*", "Luồng cực đại nguồn → bến", "Max flow sources → docks", "món/phút", 60),
    O("nCut", "|cắt|", "Số nút trong lát cắt cực tiểu", "Nodes in the minimum cut", "", 1),
    O("multi", "đa?", "Có máy đổi tỉ lệ món (ngoài miền)", "Has ratio-changing machines (out of range)", "", 1),
    O("recv", "Σ", "Món bến đã nhận (từ lúc quét)", "Items docks received (since scan on)", "món", 1, "state"),
    O("qMin", "q", "Dòng tới bến đo được", "Measured flow into docks", "món/phút", 100, "state"),
    HID("lastR", -1),
    HID("mark"),
    HID("markT", -1),
  ],
  kernel: {
    mem: CUT_MEM,
    step(v, ctx, mem) {
      const sim = ctx.sim!;
      let r = 0;
      for (let k = 0; k < sim.maxId; k++) if (sim.kind[k] === KIND.SINK) r += sim.crafts[k];
      if (v[CX.lastR] >= 0 && r >= v[CX.lastR]) v[CX.recv] += r - v[CX.lastR];
      v[CX.lastR] = r;
      if (v[CX.markT] < 0 || ctx.tick - v[CX.markT] >= v[CX.every]) {
        if (v[CX.markT] >= 0) v[CX.qMin] = Math.round(((v[CX.recv] - v[CX.mark]) * TPS * 60 * 100) / (ctx.tick - v[CX.markT]));
        v[CX.mark] = v[CX.recv];
        v[CX.markT] = ctx.tick;
        const fl = factoryMaxFlow(sim);
        v[CX.maxQ] = Math.min(fl.value, 2147483647);
        v[CX.nCut] = fl.bottlenecks.length;
        v[CX.multi] = fl.multi ? 1 : 0;
        mem.fill(-1);
        fl.bottlenecks.slice(0, CUT_MEM).forEach((e, i) => (mem[i] = sim.cellOf(e)));
      }
    },
  },
  channels: ["qMin", "maxQ"],
  parts: [
    { id: "graph", name: L("Đồ thị xưởng", "Factory graph"), vars: ["maxQ", "multi"] },
    { id: "cut", name: L("Lát cắt cực tiểu", "Minimum cut"), vars: ["nCut"], hot: "nCut" },
    { id: "docks", name: L("Bến", "Docks"), vars: ["recv", "qMin"] },
  ],
  eqs: [
    {
      id: "series",
      words: L("Tuyến nối tiếp chỉ chạy bằng khâu chậm nhất; tuyến song song thì cộng lại.", "A chain runs at its slowest link; parallel routes add up."),
      num: (g, lang) => `F* = ${f(g("maxQ"), lang)} món/phút ; đo được ${f(g("qMin"), lang)}`,
      full: "nối tiếp: min cₑ ;  song song: Σ cₑ",
      applies: L("Dòng một loại hàng, đồ thị tĩnh.", "Single commodity, static graph."),
    },
    {
      id: "mfmc",
      words: L("Lượng tối đa đi qua bằng tổng sức chứa của lát cắt nhỏ nhất chia đôi nguồn với bến.", "The most that can flow equals the capacity of the smallest cut separating sources from docks."),
      num: (g, lang) => `max flow = min cut = ${f(g("maxQ"), lang)} /phút (${f(g("nCut"), lang)} nút)`,
      full: "0 ≤ fₑ ≤ cₑ ,  B f = b ;  max flow = min cut  (Ford–Fulkerson)",
      applies: L("Hẹn giờ, vé bến, nhiều loại hàng → cần mô hình mở rộng (cờ 'đa').", "Timers, ticketed docks, several item types → an extended model is needed ('multi' flag)."),
    },
  ],
  assumptions: [
    L("Trần mỗi nút = luật lõi: băng 240 / 400 món/phút, máy 60·y/τ, tay 60 hoặc 50 món/phút, nguồn = tốc độ phát.", "Node ceilings = core rules: belts 240 / 400 /min, machines 60·y/τ, inserters 60 or 50 /min, sources = emit rate."),
    L("Máy ép / lắp coi như 1 món vào → 1 món ra.", "Presses / assemblers treated as 1 item in → 1 item out."),
  ],
  invariants: [L("Dòng đo tới bến ≤ luồng cực đại (dài hạn).", "Measured dock flow ≤ max flow (long run).")],
  sources: [{ t: "Ford & Fulkerson (1956), Maximal flow through a network, Canadian Journal of Mathematics 8", url: "https://doi.org/10.4153/CJM-1956-045-5" }],
  uses: L("Chọn nơi nâng cấp đúng nút thắt; lập kế hoạch tuyến sang bờ (nối Kinh tế / vận trù, Tin học).", "Upgrade the real bottleneck; plan routes across islands (links Operations research, Informatics)."),
  links: ["O", "I"],
};

// ═════════════ M4c · Bàn khớp đường · M6 · Bàn thí nghiệm (công cụ — chạy trên dữ liệu đo) ═════════════

export const curveFitTool: ModelDef = {
  id: "fit.line@1",
  node: "M4c",
  branch: "M",
  name: L("Bàn khớp đường", "Curve-Fit Bench"),
  blurb: L("Kẻ đường thẳng hợp nhất qua các điểm đo và báo độ lệch.", "Draws the best straight line through measured points and reports the misfit."),
  attach: "tool",
  vars: [O("n", "n", "Số điểm", "Points", "", 1), O("slope", "β", "Hệ số dốc", "Slope", "", 1000), O("r2", "R²", "Độ khớp", "Goodness of fit", "", 1000)],
  kernel: null,
  channels: [],
  parts: [{ id: "pts", name: L("Điểm đo", "Data points"), vars: ["n"] }, { id: "line", name: L("Đường khớp", "Fitted line"), vars: ["slope", "r2"] }],
  eqs: [
    {
      id: "ls",
      words: L("Chọn đường làm tổng bình phương khoảng lệch nhỏ nhất.", "Pick the line that makes the sum of squared misses smallest."),
      num: (g, lang) => `β = ${f(g("slope"), lang)} ; R² = ${f(g("r2"), lang)}`,
      full: "β = (nΣxy − ΣxΣy)/(nΣx² − (Σx)²) ;  argmin_θ Σ wᵢ eᵢ²",
      applies: L("Quan hệ gần tuyến tính trong khoảng đo; giữ riêng tập kiểm.", "Near-linear relation over the range; keep a held-out check set."),
    },
  ],
  assumptions: [L("Tổng tính chính xác bằng BigInt; chỉ phần trình bày dùng số thực.", "Sums are exact BigInt; only presentation uses floats.")],
  invariants: [L("Σ phần dư = 0 với đường có hệ số chặn.", "Residuals sum to 0 for a line with intercept.")],
  sources: [{ t: "NIST/SEMATECH e-Handbook of Statistical Methods, §4.1.4.1 Linear Least Squares Regression", url: "https://www.itl.nist.gov/div898/handbook/pmd/section1/pmd141.htm" }],
  uses: L("Phân biệt rò nhiệt, sai hiệu chuẩn và biến còn thiếu (dùng cho mọi kênh đo).", "Tell heat leaks from miscalibration and missing variables (works on any channel)."),
  links: ["P", "B", "E"],
};
export const doeTool: ModelDef = {
  id: "doe.paired@1",
  node: "M6a",
  branch: "M",
  name: L("Bàn thiết kế thí nghiệm", "Experiment Design Bench"),
  blurb: L("So hai biến thể qua nhiều lượt cùng điều kiện, báo chênh lệch và độ tin.", "Compares two variants over matched runs and reports the difference with its uncertainty."),
  attach: "tool",
  vars: [O("n", "n", "Số cặp", "Pairs", "", 1), O("mean", "d̄", "Chênh lệch trung bình", "Mean difference", "", 1000), O("lo", "d̄−", "Cận dưới ~95 %", "~95 % lower bound", "", 1000), O("hi", "d̄+", "Cận trên ~95 %", "~95 % upper bound", "", 1000)],
  kernel: null,
  channels: [],
  parts: [{ id: "pairs", name: L("Cặp cùng seed", "Same-seed pairs"), vars: ["n", "mean"] }, { id: "ci", name: L("Khoảng tin", "Interval"), vars: ["lo", "hi"] }],
  eqs: [
    {
      id: "paired",
      words: L("Cùng điều kiện đầu cho hai biến thể rồi lấy chênh lệch từng cặp — nhiễu chung tự triệt.", "Give both variants the same start, then difference each pair — shared noise cancels."),
      num: (g, lang) => `d̄ = ${f(g("mean"), lang)} ∈ [${f(g("lo"), lang)}, ${f(g("hi"), lang)}]`,
      full: "d̄ = Σ dᵢ / n ;  d̄ ± t₀.₉₇₅,ₙ₋₁ · s_d / √n ;  độ nhạy (f(θ+h) − f(θ−h)) / 2h",
      applies: L("Các cặp độc lập; n nhỏ dùng t-Student.", "Independent pairs; small n uses Student's t."),
    },
  ],
  assumptions: [L("Seed cố định → mỗi lượt tái lập được từ replay.", "Fixed seeds → every run reproducible from replay.")],
  invariants: [L("Hoán đổi A ↔ B đổi dấu d̄.", "Swapping A ↔ B flips the sign of d̄.")],
  sources: [{ t: "NIST/SEMATECH e-Handbook, §7.3.1 Do two processes have the same mean? (paired t)", url: "https://www.itl.nist.gov/div898/handbook/prc/section3/prc31.htm" }],
  uses: L("Khảo sát độ nhạy, nhiễu và độ bền của cả mạng — mọi nhánh.", "Sensitivity, noise and robustness studies for the whole network — every branch."),
  links: ["P", "C", "B", "E", "A", "I", "O"],
};

// ═════════════ P2c · Tủ chia watt (lưới điện thật) ═════════════

const WV = ["S", "D", "s", "tauW", "tModel", "tMeas", "Puse", "comp", "last", "start"] as const;
const WX = ixMap(WV);
export const gridShare: ModelDef = {
  id: "grid.share@1",
  node: "P2c",
  branch: "P",
  name: L("Tủ chia watt", "Watt-Share Cabinet"),
  blurb: L("Chia điện của mạng cho mọi máy theo tỉ lệ; thiếu điện thì mẻ chậm lại.", "Shares a grid's power across machines in proportion; short supply slows every batch."),
  attach: "machine",
  vars: [
    O("S", "S", "Nguồn cấp của mạng", "Grid supply", "W", 1),
    O("D", "D", "Phụ tải định mức của mạng", "Grid rated demand", "W", 1),
    O("s", "s", "Tỉ lệ cấp", "Supply share", "%", 12),
    O("tauW", "W", "Công một mẻ", "Work per batch", "tick·Q", 1),
    O("tModel", "τ_s", "Thời gian mẻ theo mô hình ⌈W/s⌉", "Model batch time ⌈W/s⌉", "s", TPS),
    O("tMeas", "τ_đo", "Thời gian mẻ đo được (mẻ vừa xong)", "Measured batch time (last batch)", "s", TPS, "state"),
    O("Puse", "P", "Công suất mạng đang dùng D·s/Q", "Grid power in use D·s/Q", "W", 100),
    O("comp", "#", "Mạng số", "Grid no.", "", 1, "out", -1),
    HID("last", -1),
    HID("start", -1),
  ],
  kernel: {
    step(v, ctx) {
      const sim = ctx.sim!;
      const e = entOf(ctx, KIND.MACHINE);
      if (e < 0) return;
      const c = sim.comp[e];
      v[WX.comp] = c;
      const r = RECIPES[sim.p0[e]];
      v[WX.tauW] = r.ticks * POWER_Q;
      v[WX.S] = c >= 0 ? sim.compS[c] : 0;
      v[WX.D] = c >= 0 ? sim.compD[c] : 0;
      v[WX.s] = sim.wRate[e];
      v[WX.tModel] = v[WX.s] > 0 ? Math.ceil(v[WX.tauW] / v[WX.s]) : -1;
      v[WX.Puse] = c >= 0 ? Math.round((v[WX.D] * sim.compRate[c] * 100) / POWER_Q) : 0;
      const k = sim.crafts[e];
      if (v[WX.last] >= 0 && k > v[WX.last]) {
        if (v[WX.start] >= 0) v[WX.tMeas] = ctx.tick - v[WX.start];
        v[WX.start] = sim.finish[e] !== -1 ? ctx.tick : -1;
      } else if (v[WX.start] < 0 && sim.finish[e] !== -1) v[WX.start] = ctx.tick;
      v[WX.last] = k;
    },
  },
  channels: ["tMeas", "tModel"],
  parts: [
    { id: "gens", name: L("Nguồn điện", "Generators"), vars: ["S"] },
    { id: "cab", name: L("Tủ chia", "Share cabinet"), vars: ["D", "s", "Puse", "comp"], hot: "s" },
    { id: "mach", name: L("Máy đang xem", "This machine"), vars: ["tauW", "tModel", "tMeas"] },
  ],
  eqs: [
    {
      id: "share",
      words: L("Thiếu điện thì mọi máy cùng nhận một phần như nhau.", "When power is short, every machine gets the same share."),
      num: (g, lang) => `s = min(1, S/D) = min(1, ${f(g("S"), lang)}/${f(g("D"), lang)}) = ${f(g("s"), lang)} %`,
      full: "s = min(Q, ⌊Q·S/D⌋) ,  Q = 1200",
      applies: L("Luật GAMEPLAY chia watt (không phải định luật mạch) — mạch DC thật xem P4a / bàn DC.", "A GAMEPLAY watt-sharing rule (not circuit law) — real DC circuits: see P4a / DC bench."),
    },
    {
      id: "batch",
      words: L("Mẻ cần một lượng công cố định; công đến chậm thì mẻ xong muộn.", "A batch needs a fixed amount of work; slower work finishes it later."),
      num: (g, lang) => `τ_s = ⌈W/s⌉ = ⌈${f(g("tauW"), lang)} / ${f(g("s") * 12, lang)}⌉ = ${f(g("tModel") * TPS, lang)} tick`,
      full: "W = τ·Q ;  τ_s = ⌈W / s⌉ ;  mất điện giữ công dở (epoch)",
      applies: L("Tỉ lệ cấp không đổi trong suốt mẻ; nếu đổi giữa chừng, lõi hạch toán theo từng đoạn (epoch).", "Constant share through the batch; if it changes mid-batch the core accounts per segment (epoch)."),
    },
  ],
  assumptions: [L("Máy bật là giữ tải định mức (kể cả khi chờ hàng).", "A switched-on machine keeps its rated load (even when waiting).")],
  invariants: [L("Năng lượng = Σ D·s / (Q·TPS) J, cộng theo epoch.", "Energy = Σ D·s / (Q·TPS) J, summed per epoch.")],
  sources: [{ t: "RESEARCH_PHASE1_CODEX.md §1.4 (luật điện của lõi) — luật gameplay có công bố", url: "docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md" }],
  uses: L("Phân biệt thiếu công suất, sụt áp, quá độ; lên phương án cấp tải / dự phòng (nối Tin học, Hoá: pin).", "Tell power shortage from voltage drop and transients; plan load / backup (links Informatics, Chemistry: cells)."),
  links: ["I", "C"],
};

// ═════════════ C2b · Cổng mảnh của máy tách vỏ ═════════════

const XV = ["bP", "bS", "cap", "crafts", "side", "last"] as const;
const XX = ixMap(XV);
export const crackerPorts: ModelDef = {
  id: "cracker.ports@1",
  node: "C2b",
  branch: "C",
  name: L("Cổng mảnh · Máy tách vỏ", "Shard Port · Shell Cracker"),
  blurb: L("Hai vỏ → một tấm (trước) và một mảnh (bên phải), mỗi cổng giữ tối đa 2.", "Two shells → one plate (front) and one shard (right); each port holds at most 2."),
  attach: "machine",
  vars: [
    O("bP", "b_tấm", "Tấm đang chờ ở cổng trước", "Plates waiting at the front port", "món", 1),
    O("bS", "b_mảnh", "Mảnh đang chờ ở cổng phải", "Shards waiting at the right port", "món", 1),
    O("cap", "B", "Sức chứa mỗi cổng", "Capacity per port", "món", 1, "out", OUT_CAP),
    O("crafts", "k", "Mẻ đã xong (từ lúc đo)", "Batches done (since gauge on)", "mẻ", 1, "state"),
    O("side", "chặn?", "Cổng mảnh đầy → máy dừng", "Shard port full → machine stops", "", 1),
    HID("last", -1),
  ],
  kernel: {
    step(v, ctx) {
      const sim = ctx.sim!;
      const e = entOf(ctx, KIND.MACHINE);
      if (e < 0) return;
      v[XX.bP] = sim.outN[e];
      v[XX.bS] = sim.outB[e];
      v[XX.cap] = OUT_CAP;
      const k = sim.crafts[e];
      if (v[XX.last] >= 0 && k >= v[XX.last]) v[XX.crafts] += k - v[XX.last];
      v[XX.last] = k;
      v[XX.side] = sim.outB[e] >= OUT_CAP && sim.reason[e] === REASON.OUTFULL ? 1 : 0;
    },
  },
  channels: ["bS", "crafts"],
  parts: [
    { id: "feed", name: L("Máng vỏ", "Shell chute"), vars: ["crafts"] },
    { id: "plate", name: L("Cổng tấm (trước)", "Plate port (front)"), vars: ["bP", "cap"] },
    { id: "shard", name: L("Cổng mảnh (phải)", "Shard port (right)"), vars: ["bS", "side"], hot: "side" },
  ],
  eqs: [
    {
      id: "co",
      words: L("Mỗi mẻ ra cả tấm lẫn mảnh; một cổng đầy là cả máy dừng.", "Every batch makes both a plate and a shard; one full port stops the whole machine."),
      num: (g, lang) => `b_mảnh = ${f(g("bS"), lang)} / ${f(g("cap"), lang)} ; b_tấm = ${f(g("bP"), lang)} / ${f(g("cap"), lang)}`,
      full: "b_{i,k+1} = b_{i,k} + yᵢ m_k − d_{i,k} ;  mẻ mới cần bᵢ + yᵢ ≤ Bᵢ với mọi cổng",
      applies: L("Tách cơ học vỏ → tấm + mảnh (đồng sản phẩm), không phải phản ứng hoá học.", "Mechanical shell → plate + shard split (co-products), not a chemical reaction."),
    },
  ],
  assumptions: [L("Mỗi cổng ra có kho đệm 2 món của lõi (OUT_CAP).", "Each output port has the core's 2-item buffer (OUT_CAP).")],
  invariants: [L("Σ tấm tạo = Σ mảnh tạo = số mẻ.", "Plates made = shards made = batches.")],
  sources: [{ t: "RESEARCH_PHASE1_CODEX.md — đồng sản phẩm hai bộ đệm độc lập (luật lõi)", url: "docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md" }],
  uses: L("Mở cổng thu hồi mảnh, biến mảnh thành nguyên liệu (nối Trái Đất: tái chế, Kinh tế).", "Open a shard-recovery route and turn shards into feedstock (links Earth: recycling, Economics)."),
  links: ["E", "O"],
};

export const INSTRUMENTS: readonly ModelDef[] = [beltMeter, machineRhythm, stockClock, cutScanner, curveFitTool, doeTool, gridShare, crackerPorts];

/** công cụ đo áp được cho một công trình của lõi (thứ tự hiển thị) */
export function instrumentsFor(sim: FactorySim | null, kind: number, p0: number, gridPower: boolean): ModelDef[] {
  void sim;
  switch (kind) {
    case KIND.BELT:
      return [beltMeter];
    case KIND.MACHINE:
      return [...(p0 === 3 ? [crackerPorts] : []), machineRhythm, ...(gridPower ? [gridShare] : [])];
    case KIND.CHEST:
      return [stockClock];
    case KIND.SPLIT:
      return [cutScanner];
  }
  return [];
}
