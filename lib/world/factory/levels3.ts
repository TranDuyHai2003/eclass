/**
 * Quần đảo Mạch Nguồn — màn 13–24 (Giai đoạn 2 · B3, BỘ LUẬT 3: lưu chất, lò mẻ / nhiệt, mạch logic). Đặc tả: RESEARCH_CODEX.md §3–§4,
 * PLAN.md §4 Giai đoạn 2 + mục "Giai đoạn 2 — B3 màn mới". Cùng khuôn màn 4–12 (levels2.ts): dự đoán có BÀN THỬ trên lõi thật → chấm
 * LẠNH nhiều trục → 3 sao độc lập (qua · tối ưu · hiểu cơ chế qua biến thể dự đoán trên CHÍNH bố cục) → câu chuyển giao → bài Sâu
 * đại học có mục tiêu đo được → ≥ 3 lời giải tham chiếu khác cấu trúc (test đối chiếu số đo).
 *
 * KHÔNG import levels2 lúc chạy (chỉ kiểu): levels2 nạp tệp này rồi gọi `bindLevels3` trao các hàm chấm (`K.*`, chỉ dùng lúc CHẠY) —
 * phụ thuộc một chiều, đóng gói esbuild (realtime/factory.mjs) và CJS (test) đều đúng thứ tự.
 */
import { GATE, ITEM, KIND, RECIPE, SENSE, SPLIT_MODE, TPS, type Dir, type L2 } from "./defs";
import { FactorySim, type Command } from "./sim";
import { grade, type Grade } from "./grading";
import { levelAt, seedFluid, type Tide } from "./rs3";
import { minCostFlow, pctOf, simplex, type FlowEdge } from "./solver";
import type { Choice, PreEnt, TerrainRect } from "./levels";
import type { DeepCtx, Island, Level2 } from "./levels2";
import type * as L2M from "./levels2";

type Kit = Pick<typeof L2M, "runContract" | "countLayout" | "nearestWithin" | "nearestOpt" | "buildSim">;
let K: Kit;
/** levels2 trao hàm chấm / tiện ích (gọi một lần khi nạp levels2) */
export function bindLevels3(kit: Kit) {
  K = kit;
}
import { belt, gate, ins, machine, pipeRoute, place, pump, route, sensor, tank, valve } from "./layoutKit";

const SEC = TPS;
const MIN = 60 * TPS;
const per = (perMin: number) => perMin * 60;
const fmt = (v: number) => (Math.round(v * 10) / 10).toString();
const fmtVi = (v: number) => fmt(v).replace(".", ",");
/** số lớn: 3 600 / 3,600 */
const big = (v: number, vi: boolean) => Math.round(v).toLocaleString(vi ? "vi-VN" : "en-US");
const L = (vi: string, en: string): L2 => ({ vi, en });
const opt = (...ids: string[]): Choice[] => ids.map((id) => ({ id, label: id }));
const NO_TEXT = { explain: L("", ""), star3: L("", "") };
const lock = (kind: PreEnt["kind"], x: number, y: number, dir: Dir, p0 = 0, p1 = 0, p2 = 0): PreEnt => ({ kind, x, y, dir, p0, p1, p2, locked: true });
const waterSink = (x: number, y: number, label: number, demand: number) => lock(KIND.SINK, x, y, 0, ITEM.WATER, label, demand);
const sinkOf = (g: Grade, label: number) => g.sinks.find((s) => s.label === label);
const rateOf = (g: Grade, label: number) => sinkOf(g, label)?.minPerMin ?? 0;
const meanOf = (g: Grade, label: number) => {
  const w = sinkOf(g, label)?.perWindow ?? [];
  return w.length ? w.reduce((a, b) => a + b, 0) / w.length : 0;
};
/** đếm mẻ xong của máy theo công thức trong các cửa sổ (nhiên liệu: lò đốt mảnh) */
const craftsOf = (g: Grade, recipe: number) => g.idle.filter((m) => m.recipe === recipe).reduce((a, m) => a + m.crafts, 0);
/** mảnh đốt / vỏ giao (đơn vị: mảnh / vỏ) */
const fuelPerShell = (g: Grade) => heatPerShell(g) / 120;
/** khí nóng TIÊU THỤ / vỏ = (lò đốt sinh − tăng tồn trong ống / bể) / vỏ giao — không tính phần đang nạp đầy bể lúc đo */
const heatPerShell = (g: Grade) => {
  const shells = sinkOf(g, 0)?.count ?? 0;
  const d = g.fluid ? g.fluid.stored1 - g.fluid.stored0 : 0;
  return shells > 0 ? (craftsOf(g, RECIPE.BURNER) * 120 - d) / shells : Infinity;
};

/** đầm phá phía Tây: cột x = 0 (đáy deep0 ở hàng < deepRows, còn lại đáy 1), x = 1 đáy 1 (lưng chừng), x = 2 đáy 2 (bãi cạn) */
function lagoon(H: number, deepRows: number, jetties: { y: number; x0: number }[]): TerrainRect[] {
  const t: TerrainRect[] = [
    { x0: 0, y0: 0, x1: 2, y1: H - 1, water: true, h: 1 },
    { x0: 2, y0: 0, x1: 2, y1: H - 1, h: 2 },
  ];
  if (deepRows > 0) t.push({ x0: 0, y0: 0, x1: 0, y1: deepRows - 1, h: 0 });
  // cầu tàu: đất từ x0 tới bờ (x = 2)
  for (const j of jetties) t.push({ x0: j.x0, y0: j.y, x1: 2, y1: j.y, water: false, land: true, h: 1 });
  return t;
}

// ═════════════════════════ ĐẦM VỌNG TRIỀU ═════════════════════════
// Triều 4 phút: phút 1 cao (3) · phút 2 vừa (2) · phút 3 ròng (1) · phút 4 vừa (2). Cửa lấy hút khi mực triều > đáy ô nước sau bơm:
// lạch sâu (đáy 0) luôn hút · lưng chừng (đáy 1) 3 / 4 thời gian · bãi cạn (đáy 2) chỉ phút triều cao.
const TIDE4: Tide = { period: 4 * MIN, levels: [3, 2, 1, 2] };

// ═════════════════════════ MÀN 13 · Bể Đầy Lúc Nào? ═════════════════════════

const L13_DEMAND = 3; // đơn vị / tick = 3 600 L / phút
const L13_VILLAGE: [number, number] = [24, 7];
const L13: Level2 = {
  id: "tidetank",
  n: 13,
  island: "damvong",
  ruleset: 2,
  rs3: true,
  name: L("Bể Đầy Lúc Nào?", "When Is the Tank Full?"),
  goal: L(
    "Làng Vọng cần ĐỀU 3 600 L/phút suốt con triều 4 phút. Cửa lấy nước chỉ hút khi triều phủ đáy. Lạch sâu (góc Tây Bắc) luôn hút, cửa lưng chừng (cầu tàu giữa) hút 3 phút, bãi cạn chỉ 1 phút. Kéo ống ra xa hay đặt bể đệm?",
    "Vong village needs a STEADY 3,600 L/min through the whole 4-minute tide. An intake only pumps while the tide covers its bed: the deep channel (north-west) always, the mid jetty 3 minutes, the flats only 1 minute. Pipe far, or buffer with tanks?",
  ),
  band: L("Lớp 7–9 (hàm bậc nhất)", "Grades 7–9 (linear functions)"),
  W: 26,
  H: 15,
  terrain: [{ x0: 0, y0: 0, x1: 25, y1: 14, h: 1 }, ...lagoon(15, 3, [{ y: 1, x0: 1 }, { y: 8, x0: 2 }]), { x0: 6, y0: 3, x1: 8, y1: 5, land: false, h: 3 }, { x0: 14, y0: 10, x1: 16, y1: 12, land: false, h: 3 }],
  tide: TIDE4,
  pre: [waterSink(L13_VILLAGE[0], L13_VILLAGE[1], 0, L13_DEMAND)],
  tools: ["pipe", "pump", "tank"],
  limits: { pump: 4, tank: 8 },
  splitModes: [SPLIT_MODE.RR],
  warm: 4 * MIN,
  win: MIN,
  gradeOpts: { warm: 4 * MIN, windows: 4, win: MIN, targets: [{ label: 0, item: ITEM.WATER }] },
  axes: ["cost", "foot"],
  predict: {
    q: L(
      "Bể 2 400 L đang có 600 L. Bơm cấp 6 000 L/phút, làng lấy 3 600 L/phút. Bao lâu thì bể đầy? (S(t) = S₀ + (vào − ra)·t)",
      "A 2,400 L tank holds 600 L. The pump adds 6,000 L/min, the village takes 3,600 L/min. When is it full? (S(t) = S₀ + (in − out)·t)",
    ),
    options: opt("18 s", "30 s", "45 s", "75 s"),
    answer: "45 s",
  },
  bench: {
    note: L("Bàn thử: lạch sâu → bơm → bể 2 400 L (sẵn 600 L) → làng 3 600 L/phút. Đếm giây đến khi bể đầy.", "Bench: deep channel → pump → 2,400 L tank (600 L inside) → village 3,600 L/min; seconds until the tank is full"),
    run: () => {
      const s = new FactorySim(6, 3, { ruleset: 2, rs3: true });
      for (let y = 0; y < 3; y++) s.setTerrain(0, y, { water: true, h: 0 });
      s.setup(pump(1, 1, 0));
      s.setup(tank(2, 1, 2400));
      s.setup({ k: "place", x: 3, y: 1, kind: KIND.SINK, dir: 0, p0: ITEM.WATER, p1: 0, p2: L13_DEMAND });
      seedFluid(s, 2, 1, ITEM.WATER, 600);
      // "đầy" = bơm không còn đẩy đủ 5 / tick (mạng hết chỗ)
      const p = s.entAt(1, 1);
      for (let t = 0; t < 4000; t++) {
        s.step();
        if (s.tick > 1 && s.x3!.moved[p] < 5) return Math.round((s.tick - 1) / SEC);
      }
      return -1;
    },
    option: (v) => `${v} s`,
    unit: L("(giây đến lúc đầy)", "(seconds to full)"),
  },
  judge: ({ g, layout }) => {
    const r = rateOf(g, 0);
    const w = sinkOf(g, 0)?.perWindow ?? [];
    return {
      pass: r >= 3590,
      opt: r >= 3590 && (g.cost <= 36 || g.footprint <= 24),
      lines: [
        L(`Làng nhận từng phút: ${w.map((v) => big(v, true)).join(" · ")} L (cần ≥ 3 600 MỖI phút)`, `Village per minute: ${w.map((v) => big(v, false)).join(" · ")} L (need ≥ 3,600 EVERY minute)`),
        L(`Vật tư C = ${g.cost} · mặt bằng F = ${g.footprint} · ${K.countLayout(layout, KIND.TANK)} bể · ${K.countLayout(layout, KIND.PUMP)} bơm`, `Materials C = ${g.cost} · footprint F = ${g.footprint} · ${K.countLayout(layout, KIND.TANK)} tanks · ${K.countLayout(layout, KIND.PUMP)} pumps`),
      ],
    };
  },
  stars: {
    pass: L("Làng nhận ≥ 3 600 L mỗi phút suốt con triều", "Village ≥ 3,600 L in every minute of the tide"),
    opt: L("Vật tư C ≤ 36 HOẶC mặt bằng F ≤ 24 (cân nhắc ống dài và bể đệm)", "Materials C ≤ 36 OR footprint F ≤ 24 (two ends: long pipe vs buffer tanks)"),
    insight: L("Triều ròng 2 phút: dự đoán mức cấp thấp nhất của CHÍNH bố cục đang dùng", "Two-minute low-tide variant: predict YOUR layout's worst minute"),
  },
  why: ({ g, layout }) => {
    const w = sinkOf(g, 0)?.perWindow ?? [];
    const tanks = K.countLayout(layout, KIND.TANK);
    const worst = w.length ? Math.min(...w) : 0;
    if (worst < 3590)
      return L(
        `Vào phút ít nước nhất, làng chỉ nhận ${big(worst, true)} L. Khi cửa lấy cạn, bể mất đúng 3 600 L/phút: S(t) = S₀ − 3 600·t. Lúc bắt đầu cạn, bể cần ≥ 3 600 × (số phút cửa cạn) L. Hoặc kéo cửa lấy ra chỗ sâu hơn.`,
        `In the worst minute the village got only ${big(worst, false)} L. While the intake is dry the store falls by exactly 3,600 L/min: S(t) = S₀ − 3,600·t — hold ≥ 3,600 × (dry minutes) L when the dry spell starts, or move the intake deeper.`,
      );
    return L(
      `Làng nhận đủ ${big(worst, true)} L mỗi phút nhờ ${tanks} bể. Khi triều phủ cửa, nước tăng (vào − ra)·t. Lúc cạn, nước giảm 3 600·t. Dung tích cần = phần thiếu LŨY KẾ lúc cạn. Cửa ở lạch sâu luôn ngập nên không cần bể.`,
      `A full ${big(worst, false)} L every minute with ${tanks} tanks. While the tide covers the intake the store rises (in − out)·t; dry, it falls 3,600·t — the capacity needed is the CUMULATIVE shortfall over the dry spell. A deep-channel intake never runs dry, so it needs no tank.`,
    );
  },
  formula: { vi: "S(t) = S₀ + (vào − ra)·t · V_bể ≥ 3 600 × t_cạn", en: "S(t) = S₀ + (in − out)·t · V_tank ≥ 3,600 × t_dry" },
  hint: L("Chọn Bơm, đặt trên bờ và xoay về đất (ô SAU bơm là nước). Nối ống tới cạnh làng. Cửa ở bãi cạn chỉ hút 1 phút nên cần bể. Cầu tàu Tây Bắc chạm lạch sâu.", "Pick the Pump, place it on the shore facing inland (the tile BEHIND it is water). Pipe to the village. Flats intakes pump 1 minute only — add tanks; the north-west jetty reaches the deep channel."),
  variant2: {
    label: L("Triều ròng 2 phút", "Two-minute low tide"),
    desc: L("Triều kém: cao 1 phút · ròng 2 phút · vừa 1 phút. Cửa lưng chừng chỉ hút 2 / 4 phút.", "Weak season: high 1 min · low 2 min · mid 1 min. The mid intake pumps only 2 of 4 minutes."),
    mods: { tide: { period: 4 * MIN, levels: [3, 1, 1, 2] } },
    q: L("Triều ròng 2 phút. Bố cục của BẠN cấp ít nhất mấy L cho làng mỗi phút?", "Low tide lasts 2 minutes; YOUR layout. What does the village get in its worst minute (L)?"),
    options: opt("3600", "2400", "1200", "0"),
    answerOf: ({ g }) => K.nearestWithin(opt("3600", "2400", "1200", "0"), rateOf(g, 0), 300),
    why: {
      q: L("Vì sao bể đệm đủ lúc triều thường lại thiếu khi triều kém?", "Why does a buffer that sufficed fall short in the weak season?"),
      options: [
        { id: "a", label: "Phần thiếu lũy kế = 3 600 × số phút cạn; cạn 2 phút cần gấp đôi dung tích / Cumulative shortfall = 3,600 × dry minutes; 2 dry minutes need twice the storage" },
        { id: "b", label: "Bơm chạy chậm khi triều thấp / Pumps slow down at low tide" },
        { id: "c", label: "Bể bị rò / The tank leaks" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L("Bài áp dụng. Trạm cần 3 600 L/phút, cửa lấy chỉ hút 2 phút trong mỗi 6 phút. Bể phải chứa ít nhất bao nhiêu?", "Transfer: another station needs 3,600 L/min; its intake runs only 2 minutes in every 6. Minimum storage?"),
    options: opt("7 200 L", "14 400 L", "21 600 L"),
    answer: "14 400 L",
  },
  deep: {
    label: L("Đường cong lũy kế và dung tích tối thiểu", "Cumulative curves & minimum storage"),
    goal: L(
      "Lạch sâu bồi lên (đáy cao thêm 1). Triều bất thường 8 bước × 30 s: 3 · 3 · 2 · 1 · 1 · 1 · 2 · 2. Giữ ≥ 3 600 L mỗi phút với TỐI ĐA 2 bể. Dung tích cần = chênh lớn nhất giữa cầu lũy kế D(t) và cung lũy kế A(t) trong đợt cạn dài nhất (1,5 phút × 3 600 = 5 400 L), trừ lượng nước trữ trong ống.",
      "The deep channel silted up (bed raised to 1). Irregular tide, 8 steps × 30 s: 3 · 3 · 2 · 1 · 1 · 1 · 2 · 2. Keep ≥ 3,600 L every minute with AT MOST 2 tanks. Storage needed = the largest gap between cumulative demand D(t) and supply A(t) over the longest dry run (1.5 min × 3,600 = 5,400 L) — minus what the pipes already hold.",
    ),
    kind: "play",
    mods: { tide: { period: 4 * MIN, levels: [3, 3, 2, 1, 1, 1, 2, 2] }, terrain: [{ x0: 0, y0: 0, x1: 0, y1: 2, h: 1 }] },
    evaluate: ({ layout }: DeepCtx) => {
      const r = K.runContract(L13, layout, "deep");
      if (!r.g) return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
      const tanks = K.countLayout(layout, KIND.TANK);
      const w = rateOf(r.g, 0);
      return {
        ok: w >= 3590 && tanks <= 2,
        lines: [L(`Phút ít nước nhất: ${big(w, true)} L (cần ≥ 3 600) · ${tanks} bể (tối đa 2)`, `Worst minute ${big(w, false)} L (need ≥ 3,600) · ${tanks} tanks (max 2)`)],
      };
    },
    solution: L("Một cửa lưng chừng (hút 2,5 phút / 4) + 2 bể sát cửa + ống tới làng. Đợt cạn dài nhất 1,5 phút cần 5 400 L. Dùng 2 bể 4 800 L + ~20 ống × 50 L là đủ.", "One mid intake (pumps 2.5 of 4 min) + 2 tanks by the intake + pipe to the village: the longest dry run (1.5 min) needs 5,400 L; 2 tanks (4,800 L) + ~20 pipes × 50 L is enough."),
  },
  refs: [
    { id: "deep", name: L("Ống dài ra lạch sâu", "Long pipe to the deep channel"), layout: [pump(1, 1, 0), ...pipeRoute([[2, 1], [23, 1], [23, 7]])], expect: { rate: 3600, cost: 34, foot: 29, tanks: 0 } },
    { id: "mid", name: L("Cầu tàu giữa + 2 bể", "Mid jetty + 2 tanks"), layout: [pump(2, 8, 0), tank(3, 8, 2400), tank(4, 8, 2400), ...pipeRoute([[5, 8], [23, 8], [23, 7]])], expect: { rate: 3600, cost: 46, foot: 23, tanks: 2 } },
    {
      id: "flats",
      name: L("Ba cửa bãi cạn + 5 bể", "Three flats intakes + 5 tanks"),
      layout: [pump(3, 5, 0), pump(3, 6, 0), pump(3, 7, 0), tank(4, 5, 2400), tank(4, 6, 2400), tank(4, 7, 2400), tank(5, 6, 2400), tank(5, 7, 2400), ...pipeRoute([[6, 7], [23, 7]])],
      expect: { rate: 3600, cost: 86, foot: 26, tanks: 5 },
    },
  ],
  ...NO_TEXT,
};

// ═════════════════════════ MÀN 14 · Bệnh Xá Trước ═════════════════════════

const L14: Level2 = {
  id: "clinic",
  n: 14,
  island: "damvong",
  ruleset: 2,
  rs3: true,
  name: L("Bệnh Xá Trước", "The Clinic Comes First"),
  goal: L(
    "Hai nơi lấy nước cùng một đầm. Bệnh xá cần 2 400 L/phút, KHÔNG thiếu phút nào. Làng cần 6 000 L/phút và nhận phần còn lại. Chỉ dùng cầu tàu lưng chừng (2 chỗ), bãi cạn và tối đa 2 bể. Dùng chung mạng ống thì lúc cạn, nước chia theo tỉ lệ nhu cầu và bệnh xá sẽ thiếu.",
    "One lagoon, two users: the clinic needs 2,400 L/min and may NEVER go short; the village wants 6,000 L/min and gets the rest. Only the mid jetties (2 spots) and the flats; at most 2 tanks. Share one network and, when water runs low, both get a share in proportion to demand — the clinic goes short.",
  ),
  band: L("Lớp 8–10 (ưu tiên, tỉ lệ)", "Grades 8–10 (priority, proportion)"),
  W: 26,
  H: 15,
  terrain: [{ x0: 0, y0: 0, x1: 25, y1: 14, h: 1 }, ...lagoon(15, 0, [{ y: 5, x0: 2 }, { y: 9, x0: 2 }]), { x0: 10, y0: 6, x1: 12, y1: 8, land: false, h: 3 }],
  tide: TIDE4,
  pre: [waterSink(24, 3, 0, 2), waterSink(24, 11, 1, 5)],
  tools: ["pipe", "pump", "tank", "valve", "sensor", "gate"],
  limits: { pump: 4, tank: 2, valve: 2 },
  splitModes: [SPLIT_MODE.RR],
  warm: 4 * MIN,
  win: MIN,
  gradeOpts: { warm: 4 * MIN, windows: 4, win: MIN, targets: [{ label: 0, item: ITEM.WATER }, { label: 1, item: ITEM.WATER }] },
  axes: ["cost", "logic"],
  predict: {
    q: L(
      "Một bơm cấp 6 000 L/phút vào MỘT mạng ống chung. Bệnh xá cần 2 400, làng cần 6 000 (L/phút), tổng 8 400 > 6 000. Nếu không ưu tiên, mỗi phút bệnh xá nhận bao nhiêu?",
      "One pump feeds 6,000 L/min into ONE shared network. The clinic needs 2,400 and the village 6,000 (L/min) — 8,400 > 6,000. With no priority, how much does the clinic get per minute?",
    ),
    options: opt("2400", "1714", "857", "0"),
    answer: "1714",
  },
  bench: {
    note: L("Bàn thử: lạch sâu → 1 bơm → ống chung → bệnh xá (2/tick) + làng (5/tick). Đo L/phút ở bệnh xá.", "Bench: deep channel → 1 pump → shared pipe → clinic (2/tick) + village (5/tick); clinic L/min"),
    run: () => {
      const s = new FactorySim(8, 5, { ruleset: 2, rs3: true });
      for (let y = 0; y < 5; y++) s.setTerrain(0, y, { water: true, h: 0 });
      for (const c of [pump(1, 2, 0), ...pipeRoute([[2, 2], [4, 2], [4, 1]]), ...pipeRoute([[4, 3], [4, 3]])]) s.setup(c);
      s.setup({ k: "place", x: 5, y: 1, kind: KIND.SINK, dir: 0, p0: ITEM.WATER, p1: 0, p2: 2 });
      s.setup({ k: "place", x: 5, y: 3, kind: KIND.SINK, dir: 0, p0: ITEM.WATER, p1: 1, p2: 5 });
      const g = grade(s, { warm: 600, windows: 1, win: 1200, targets: [{ label: 0, item: ITEM.WATER }] });
      return Math.round(rateOf(g, 0));
    },
    option: (v) => K.nearestOpt(opt("2400", "1714", "857", "0"), v),
    unit: L("(L/phút tới bệnh xá)", "(L/min to the clinic)"),
  },
  judge: ({ g, layout }) => {
    const c = rateOf(g, 0);
    const v = meanOf(g, 1);
    return {
      pass: c >= 2390,
      opt: c >= 2390 && v >= 5000,
      lines: [
        L(`Bệnh xá nhận ít nhất ${big(c, true)} L một phút (cần ≥ 2 400) · làng trung bình ${big(v, true)} L/phút`, `Clinic worst minute ${big(c, false)} L (need ≥ 2,400) · village mean ${big(v, false)} L/min`),
        L(`Vật tư C = ${g.cost} · ô mạch logic ${K.countLayout(layout, KIND.SENSOR) + K.countLayout(layout, KIND.GATE)} · van ${K.countLayout(layout, KIND.VALVE)}`, `Materials C = ${g.cost} · logic blocks ${K.countLayout(layout, KIND.SENSOR) + K.countLayout(layout, KIND.GATE)} · valves ${K.countLayout(layout, KIND.VALVE)}`),
      ],
    };
  },
  stars: {
    pass: L("Bệnh xá ≥ 2 400 L mỗi phút", "Clinic ≥ 2,400 L every minute"),
    opt: L("Làng cũng đạt trung bình ≥ 5 000 L/phút (vừa ưu tiên, vừa tận dụng nước)", "And the village averages ≥ 5,000 L/min (priority without wasting water)"),
    insight: L("Biến thể triều ròng 2 phút: dự đoán mức cấp thấp nhất theo phút cho bệnh xá", "Two-minute low-tide variant: predict the clinic's worst minute in your layout"),
  },
  why: ({ g }) => {
    const c = rateOf(g, 0);
    if (c < 2390)
      return L(
        `Phút ít nước nhất, bệnh xá chỉ nhận ${big(c, true)} L. Khi thiếu nước, hai nơi chung mạng chia theo tỉ lệ nhu cầu (2 : 5), bệnh xá chỉ nhận 2/7. Hãy ƯU TIÊN bằng van tràn (làng chỉ lấy phần vượt ngưỡng), cửa lấy riêng hoặc mạch tắt bơm làng khi nước xuống thấp.`,
        `The clinic's worst minute was only ${big(c, false)} L: short of water, two users on one network share in proportion to demand (2 : 5) — the clinic gets 2/7. You need PRIORITY: an overflow valve (the village gets only what's above a threshold), a dedicated intake, or a circuit that cuts the village pump when the level is low.`,
      );
    return L(
      `Bệnh xá nhận đủ ${big(c, true)} L mỗi phút, làng nhận trung bình ${big(meanOf(g, 1), true)} L. Ưu tiên = thứ tự cấp nước khi THIẾU. Nơi ưu tiên giữ riêng một phần dự trữ (≥ 2 400 × số phút cạn).`,
      `The clinic got ${big(c, false)} L every minute; the village averaged ${big(meanOf(g, 1), false)} L. Priority = the order of service when SHORT: the priority user keeps a reserve (≥ 2,400 × dry minutes) the other cannot touch.`,
    );
  },
  formula: { vi: "thiếu nước: phần_i = cung × nhu_cầu_i / Σ nhu_cầu · dự trữ ưu tiên ≥ 2 400 × t_cạn", en: "shortage: share_i = supply × demand_i / Σ demand · priority reserve ≥ 2,400 × t_dry" },
  hint: L("Đặt van tràn giữa hai mạng, chọn ngưỡng (C). Nước chỉ sang mạng sau khi mạng trước vượt ngưỡng. Nối bệnh xá vào mạng TRƯỚC van.", "Overflow valve: place it between two networks and set a threshold (C) — water only crosses once the first network is above it. Put the clinic on the network BEFORE the valve."),
  variant2: {
    label: L("Triều ròng 2 phút", "Two-minute low tide"),
    desc: L("Cao 1 · ròng 2 · vừa 1 phút. Cửa lưng chừng cạn 2 phút liền.", "High 1 · low 2 · mid 1 min: the mid intakes are dry for 2 minutes."),
    mods: { tide: { period: 4 * MIN, levels: [3, 1, 1, 2] } },
    q: L("Triều ròng 2 phút. Mỗi phút, bố cục của BẠN cấp ít nhất mấy L cho bệnh xá?", "Two-minute low tide; YOUR layout. The clinic's worst minute (L)?"),
    options: opt("2400", "1800", "1200", "600"),
    answerOf: ({ g }) => K.nearestWithin(opt("2400", "1800", "1200", "600", "0"), rateOf(g, 0), 300),
    why: {
      q: L("Vì sao cạn càng lâu, bệnh xá càng cần trữ nhiều nước?", "Why must the clinic's reserve grow with the dry minutes?"),
      options: [
        { id: "a", label: "Lúc cạn chỉ còn dự trữ: cần ≥ 2 400 × số phút cạn / While dry only the reserve remains: need ≥ 2,400 × dry minutes" },
        { id: "b", label: "Van chảy chậm hơn lúc triều thấp / Valves flow slower at low tide" },
        { id: "c", label: "Làng lấy nước của bệnh xá qua van / The village pulls the clinic's water back through the valve" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L("Bài áp dụng. Lưới thiếu điện, có bệnh viện và khu dân cư. Áp dụng cách ưu tiên ra sao?", "Transfer: a power grid runs short; a hospital and homes share it. The same idea?"),
    options: [
      { id: "shed", label: "Cắt tải theo thứ tự ưu tiên (sa thải phụ tải) / Shed load in priority order" },
      { id: "share", label: "Chia đều cho công bằng / Split evenly to be fair" },
      { id: "bigger", label: "Chỉ cần dây to hơn / Just use thicker wires" },
    ],
    answer: "shed",
  },
  deep: {
    label: L("Ưu tiên bệnh xá với một bể", "Priority service with one tank"),
    goal: L(
      "Chỉ dùng 1 bể và 1 cửa lưng chừng (+ bãi cạn tùy ý). Bệnh xá vẫn nhận ≥ 2 400 L mỗi phút VÀ làng nhận trung bình ≥ 3 000 L/phút. Gợi ý: dự trữ R = 2 400 L đủ cho 1 phút cạn. Nước trung bình còn lại cho làng: (cung − 2 400 × 4) / 4 phút.",
      "Only 1 tank and 1 mid intake (+ any flats). Clinic still ≥ 2,400 L every minute AND village mean ≥ 3,000 L/min. Model hint: a priority reserve R = 2,400 L covers 1 dry minute; the rest of the cycle's supply is surplus for the village: (supply − 2,400 × 4) / 4 min.",
    ),
    kind: "play",
    mods: { limits: { tank: 1 } },
    evaluate: ({ layout }: DeepCtx) => {
      const r = K.runContract(L14, layout, "deep");
      if (!r.g) return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
      const c = rateOf(r.g, 0);
      const v = meanOf(r.g, 1);
      return {
        ok: c >= 2390 && v >= 3000 && K.countLayout(layout, KIND.TANK) <= 1,
        lines: [L(`Bệnh xá nhận ít nhất ${big(c, true)} L một phút · làng trung bình ${big(v, true)} L/phút (cần ≥ 2 400 và ≥ 3 000)`, `Clinic worst minute ${big(c, false)} L · village mean ${big(v, false)} L/min (need ≥ 2,400 and ≥ 3,000)`)],
      };
    },
    solution: L("Cửa lưng chừng → mạng bệnh xá có bể 2 400 L → van tràn ~85 % → làng. Khi triều cao, dẫn nước từ bãi cạn thẳng vào mạng làng.", "Mid intake → clinic network with the 2,400 L tank → overflow valve ~85 % → village; flats intakes feed the village network directly at high tide."),
  },
  refs: [
    {
      id: "valve",
      name: L("Van tràn ưu tiên", "Priority overflow valve"),
      // hai cửa lưng chừng → ống góp (3,5…9) = mạng bệnh xá (+ bể (4,4)); van (3,10) chỉ cho phần trên 85 % sang mạng làng (+ bể (5,12))
      layout: [pump(2, 5, 0), pump(2, 9, 0), ...pipeRoute([[3, 5], [3, 9]]), ...pipeRoute([[3, 4], [3, 3], [23, 3]]), tank(4, 4, 2400), valve(3, 10, 1, 85), ...pipeRoute([[3, 11], [23, 11]]), tank(5, 12, 2400)],
      expect: { cost: 84, logic: 0, tanks: 2 },
    },
    {
      id: "split",
      name: L("Hai cửa lấy riêng", "Two dedicated intakes"),
      layout: [pump(2, 5, 0), tank(3, 5, 2400), ...pipeRoute([[4, 5], [6, 5], [6, 3], [23, 3]]), pump(2, 9, 0), pump(3, 12, 0), pump(3, 13, 0), ...pipeRoute([[3, 9], [5, 9], [5, 11], [23, 11]]), ...pipeRoute([[4, 12], [4, 13]]), tank(4, 11, 2400)],
      expect: { cost: 91, logic: 0, tanks: 2 },
    },
    {
      id: "shed",
      name: L("Mạch cắt bơm làng khi mức thấp", "Circuit cuts the village pump when low"),
      layout: [
        pump(2, 5, 0),
        pump(2, 9, 0),
        ...pipeRoute([[3, 5], [3, 9]]),
        tank(4, 5, 2400),
        tank(4, 9, 2400),
        ...pipeRoute([[5, 5], [6, 5], [6, 3], [23, 3]]),
        // bơm làng (5,9) hướng Đông hút từ mạng chung; cảm biến (4,8) đọc ô sau (3,8) — mức ≥ 45 % → bật bơm qua tiếp sức (5,8)
        pump(5, 9, 0),
        sensor(4, 8, 0, SENSE.LEVEL, 45),
        gate(5, 8, 1, GATE.OR),
        ...pipeRoute([[6, 9], [6, 11], [23, 11]]),
      ],
      expect: { cost: 89, logic: 2, tanks: 2 },
    },
  ],
  ...NO_TEXT,
};

// ═════════════════════════ CAO NGUYÊN GỐM ═════════════════════════

// ═════════════════════════ MÀN 15 · Khói Lò Sấy Phôi ═════════════════════════

const L15_KILN: [number, number] = [14, 8];
const l15Heat: Command[] = [...route([[2, 13], [9, 13]]), machine(10, 13, 0, RECIPE.BURNER), ...pipeRoute([[10, 12], [10, 9], [14, 9]]), tank(11, 12, 2400)];
const L15: Level2 = {
  id: "heatloop",
  n: 15,
  island: "caonguyen",
  ruleset: 2,
  rs3: true,
  name: L("Khói Lò Sấy Phôi", "Kiln Smoke Dries the Clay"),
  goal: L(
    "Lò nung (khóa) cần 20 phôi/phút để làm 20 vỏ gốm/phút. Sấy đất sét ướt thành phôi bằng giàn phơi gió (12 s / phôi, không tốn nhiên liệu) hoặc buồng sấy nhiệt (3 s, 60 khí nóng / phôi). Lò đốt mảnh: 1 mảnh → 120 khí nóng. Có thể thu hồi khói lò (120 / mẻ, cổng xả bên TRÁI lò).",
    "The (locked) kiln needs 20 blanks/min to make 20 shells/min. Wet clay must be dried: air racks (12 s per blank, no fuel) or a heat dryer (3 s, 60 hot air per blank). Shard burner: 1 shard → 120 hot air. Kiln smoke (120 per batch, exhaust on the kiln's LEFT) can be piped back for reuse.",
  ),
  band: L("Lớp 9–12 (cân bằng năng lượng)", "Grades 9–12 (energy balance)"),
  W: 28,
  H: 16,
  terrain: [{ x0: 0, y0: 0, x1: 27, y1: 15, h: 2 }],
  pre: [
    lock(KIND.SOURCE, 1, 4, 0, ITEM.CLAY, per(20)),
    lock(KIND.SOURCE, 1, 13, 0, ITEM.SHARD, per(30)),
    lock(KIND.MACHINE, L15_KILN[0], L15_KILN[1], 0, RECIPE.KILN),
    lock(KIND.SINK, 15, 8, 0, ITEM.SHELL, 0),
  ],
  tools: ["belt", "split", "inserter", "pipe", "tank", "dryAir", "dryHot", "burner"],
  limits: { dryAir: 6, dryHot: 2, burner: 2, tank: 2 },
  splitModes: [SPLIT_MODE.RR],
  warm: 3 * MIN,
  win: MIN,
  gradeOpts: { warm: 3 * MIN, windows: 2, win: MIN, targets: [{ label: 0, item: ITEM.SHELL }] },
  axes: ["cost", "rate"],
  predict: {
    q: L(
      "Lò chạy 5 mẻ/phút. Mỗi mẻ dùng 240 khí nóng, thải 120 qua khói. Sấy cần 20 phôi/phút × 60. Nếu thu hồi TOÀN BỘ khói, lò đốt mảnh phải cấp bao nhiêu khí nóng mỗi phút?",
      "The kiln runs 5 batches/min, each burning 240 hot air and exhausting 120 as smoke. Drying 20 blanks/min × 60. Reuse ALL the smoke: how much hot air must the burners supply per minute?",
    ),
    options: opt("1200", "1800", "2400", "3000"),
    answer: "1800",
  },
  bench: {
    note: L("Bàn thử: chạy lại từ đầu với bố cục mẫu thu hồi khói. Đo mảnh đốt/phút × 120.", "Bench: the smoke-recovery reference run cold; shards burned/min × 120"),
    run: () => {
      const g = K.runContract(L15, L15_REC).g!;
      const n = g.sinks[0]?.perWindow.length ?? 1;
      const shells = sinkOf(g, 0)?.count ?? 0;
      return Math.round((heatPerShell(g) * shells) / n / 100) * 100;
    },
    option: (v) => K.nearestOpt(opt("1200", "1800", "2400", "3000"), v),
    unit: L("(khí nóng / phút từ lò đốt)", "(hot air / min from burners)"),
  },
  judge: ({ g }) => {
    const r = rateOf(g, 0);
    const f = fuelPerShell(g);
    return {
      pass: r >= 19.9,
      opt: r >= 19.9 && f <= 0.8 && g.cost <= 90,
      lines: [
        L(`Bến ${fmtVi(r)} vỏ/phút (cần ≥ 20) · nhiên liệu ${Number.isFinite(f) ? fmtVi(f) : "—"} mảnh / vỏ`, `Dock ${fmt(r)} shells/min (need ≥ 20) · fuel ${Number.isFinite(f) ? fmt(f) : "—"} shards / shell`),
        L(`Vật tư C = ${g.cost} · mặt bằng F = ${g.footprint}`, `Materials C = ${g.cost} · footprint F = ${g.footprint}`),
      ],
    };
  },
  stars: {
    pass: L("Bến ≥ 20 vỏ gốm/phút", "Dock ≥ 20 shells/min"),
    opt: L("Nhiên liệu ≤ 0,8 mảnh / vỏ VÀ vật tư C ≤ 90", "Fuel ≤ 0.8 shards / shell AND materials C ≤ 90"),
    insight: L("Biến thể đất sét 10/phút: dự đoán nhiên liệu / vỏ theo bố cục. Lò có kịp nguội không?", "Clay 10/min variant: predict your layout's fuel per shell (does the kiln cool down?)"),
  },
  why: ({ g }) => {
    const f = fuelPerShell(g);
    if (rateOf(g, 0) < 19.9)
      return L(
        `Bến nhận ${fmtVi(rateOf(g, 0))} vỏ/phút. Lò cần 20 phôi/phút VÀ 240 khí nóng mỗi mẻ trong MỘT mạng ống kề lò (ống chứa 50 / ô, mạng chứa dưới 240 thì lò không đủ nhiên liệu, mẻ nguội cần 480).`,
        `Dock ${fmt(rateOf(g, 0))} shells/min: the kiln needs 20 blanks/min AND 240 hot air per batch in ONE pipe network touching it (pipes hold 50 per tile — a network under 240 never fuels a batch; a cold batch needs 480).`,
      );
    return L(
      `Nhiên liệu ${fmtVi(f)} mảnh / vỏ = (nhiệt lò 240 + nhiệt sấy 4 × 60 − khói thu hồi) ÷ 120 ÷ 4 cho mỗi mẻ. Không thu hồi: 480 / 4 / 120 = 1. Thu hết khói: 360 → 0,75. Phơi gió: chỉ cần nhiệt lò → 0,5 nhưng cần 4 giàn.`,
      `Fuel ${fmt(f)} shards / shell = (kiln 240 + drying 4 × 60 − recovered smoke) ÷ 120 ÷ 4 per batch. No recovery: 480 / 4 / 120 = 1; all smoke reused: 360 → 0.75; air racks: kiln heat only → 0.5 but four racks.`,
    );
  },
  formula: { vi: "Q_cấp = Q_lò + Q_sấy − Q_thu_hồi = 240 + 240 − 120 (mỗi mẻ 4 vỏ)", en: "Q_supply = Q_kiln + Q_dryer − Q_recovered = 240 + 240 − 120 (per batch of 4 shells)" },
  hint: L("Nối lò nung với mạng ống chứa ≥ 480 khí nóng (thêm bể), cho ống chạm cạnh lò. Lò đốt mảnh xả khí nóng qua cổng bên TRÁI. Để thu hồi khói, nối cổng xả LÒ NUNG (phía Bắc) vào mạng của buồng sấy.", "The kiln needs a pipe network touching it that holds ≥ 480 hot air (add a tank). A shard burner pushes hot air out of its LEFT side. Pipe the KILN's exhaust (north side) into the dryer's network to recover smoke."),
  variant2: {
    label: L("Đất sét 10/phút", "Clay 10/min"),
    desc: L("Mỏ đất sét chỉ cấp 10/phút. Lò đợi 24 s mới đủ một mẻ. Rảnh quá 6 s là nguội.", "The clay pit gives only 10/min: the kiln waits 24 s per batch — idle over 6 s means cold."),
    mods: { params: [{ k: "param", x: 1, y: 4, p1: per(10) }] },
    q: L("Đất sét 10/phút. Bố cục của BẠN tốn bao nhiêu mảnh / vỏ?", "Clay 10/min; YOUR layout. Fuel per shell (shards / shell)?"),
    options: opt("0,5", "0,75", "1", "1,25", "1,5"),
    answerOf: ({ g }) => K.nearestWithin(opt("0,5", "0,75", "1", "1,25", "1,5"), fuelPerShell(g), 0.13),
    why: {
      q: L("Vì sao tốn thêm nhiên liệu / vỏ khi đất sét về chậm?", "Why does fuel per shell rise when clay arrives slowly?"),
      options: [
        { id: "a", label: "Lò rảnh > 6 s giữa các mẻ → nguội → mỗi mẻ thêm 240 khí nóng làm nóng lại / Idle > 6 s between batches → cold → +240 hot air per batch to reheat" },
        { id: "b", label: "Buồng sấy cần nhiều nhiệt hơn khi chậm / The dryer needs more heat when slow" },
        { id: "c", label: "Khói thu hồi ít hơn vì ống nguội / Less smoke is recovered because pipes cool" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L("Bài áp dụng. Nhà máy xi măng lấy khí thải lò quay để sấy nguyên liệu. Đại lượng nào giảm?", "Transfer: a cement plant uses kiln exhaust to dry raw meal. What goes down?"),
    options: [
      { id: "fuel", label: "Nhiên liệu trên mỗi tấn sản phẩm / Fuel per tonne of product" },
      { id: "out", label: "Sản lượng lò / Kiln output" },
      { id: "temp", label: "Nhiệt độ lò / Kiln temperature" },
    ],
    answer: "fuel",
  },
  deep: {
    label: L("Cân bằng năng lượng: kiểm chứng bằng mô phỏng", "Energy balance: verified by simulation"),
    goal: L(
      "Tính cân bằng năng lượng mỗi mẻ (4 vỏ) để trả lời ba câu. Mô phỏng CHÍNH bố cục đang dùng với đất sét 20/phút. Kiểm tra số mảnh / vỏ đo được có khớp mô hình trong sai số ±0,05 không.",
      "Answer three questions from the per-batch energy balance (4 shells); the simulation runs YOUR layout at clay 20/min and checks the measured shards / shell matches your model (±0.05).",
    ),
    kind: "quiz",
    quiz: [
      { id: "q1", q: L("Sấy nhiệt, không thu khói: mảnh / vỏ?", "No smoke recovery, heat drying: shards / shell?"), options: opt("0,5", "0,75", "1", "1,5") },
      { id: "q2", q: L("Sấy nhiệt, thu hết khói: mảnh / vỏ?", "All smoke recovered, heat drying: shards / shell?"), options: opt("0,5", "0,75", "1", "1,5") },
      { id: "q3", q: L("Mô hình cho bố cục CỦA BẠN: mảnh / vỏ?", "YOUR layout by the model: shards / shell?"), options: opt("0,25", "0,5", "0,75", "1") },
    ],
    evaluate: ({ layout, answers }: DeepCtx) => {
      const r = K.runContract(L15, layout);
      const f = r.g ? fuelPerShell(r.g) : Infinity;
      const a3 = parseFloat((answers?.q3 ?? "").replace(",", "."));
      const ok = answers?.q1 === "1" && answers?.q2 === "0,75" && Number.isFinite(f) && Math.abs(a3 - f) <= 0.05 + 1e-9 && !!r.g && rateOf(r.g, 0) >= 19.9;
      return {
        ok,
        lines: [
          L(`Đo được ${Number.isFinite(f) ? fmtVi(f) : "—"} mảnh / vỏ · dự đoán ${answers?.q3 ?? "—"}`, `Simulation measured your layout: ${Number.isFinite(f) ? fmt(f) : "—"} shards / shell · you predicted ${answers?.q3 ?? "—"}`),
          L("Sấy nhiệt: (240 + 240 − khói thu hồi) / 480 mảnh / vỏ. Phơi gió thì bỏ phần 240 cho sấy.", "Model: (240 + 240 − recovered smoke) / 480 shards / shell with heat drying; air racks drop the 240 drying term."),
        ],
      };
    },
  },
  refs: [],
  ...NO_TEXT,
};
/** thu hồi khói: sấy nhiệt + ống từ cổng xả lò (Bắc) vòng qua bến vào mạng nhiệt */
const L15_REC: Command[] = [...route([[2, 4], [9, 4], [9, 8]], 0), machine(10, 8, 0, RECIPE.DRY_HOT), ...route([[11, 8], [13, 8]]), ...l15Heat, ...pipeRoute([[14, 7], [16, 7], [16, 9], [15, 9]])];
L15.refs = [
  {
    id: "air",
    name: L("Bốn giàn phơi gió", "Four air racks"),
    layout: [
      ...route([[2, 4], [10, 4]]),
      ...[4, 6, 8, 10].flatMap((x) => [ins(x, 5, 1), machine(x, 6, 1, RECIPE.DRY_AIR)]),
      ...route([[4, 7], [12, 7], [12, 8], [13, 8]], 0),
      ...l15Heat,
    ],
    expect: { rate: 20, cost: 126, foot: 46 },
  },
  { id: "hot", name: L("Buồng sấy nhiệt, khói xả trời", "Heat dryer, smoke vented"), layout: [...route([[2, 4], [9, 4], [9, 8]], 0), machine(10, 8, 0, RECIPE.DRY_HOT), ...route([[11, 8], [13, 8]]), ...l15Heat], expect: { rate: 20, cost: 65, foot: 34 } },
  { id: "recover", name: L("Buồng sấy nhiệt + thu hồi khói", "Heat dryer + smoke recovery"), layout: L15_REC, expect: { rate: 20, cost: 71, foot: 40 } },
];

// ═════════════════════════ MÀN 16 · Mẻ Đầy, Lò Ấm ═════════════════════════

const L16_SRC: [number, number] = [1, 7];
/** ngưỡng chi phí bài Sâu màn 16 (khí nóng / vỏ + 2 × P95 giây) */
const L16_DEEP = 148;
/** trọng số thời gian chờ trong chi phí bài Sâu màn 16 (khí nóng / giây P95) */
const L16_W = 0.5;
const l16Fuel = (g: Grade) => heatPerShell(g);
const L16: Level2 = {
  id: "batch",
  n: 16,
  island: "caonguyen",
  ruleset: 2,
  rs3: true,
  name: L("Mẻ Đầy, Lò Ấm", "Full Batches, Warm Kiln"),
  goal: L(
    "Phôi về 6/phút. Lò nung (khóa) dùng 4 phôi mỗi mẻ. Lò ẤM tốn 240 khí nóng / mẻ, lò NGUỘI (rảnh > 6 s) tốn 480 và nung lâu gấp đôi. Nạp thẳng thì mẻ nào cũng nguội. Gom phôi thành lô lớn rồi nạp dồn để nung liên tiếp. Giữ đủ 6 vỏ/phút.",
    "Blanks arrive at 6/min. The (locked) kiln runs batches of 4: WARM it burns 240 hot air per batch, COLD (idle > 6 s) 480 and twice as long. Fed directly, every batch is cold. Gather blanks into a big batch and load it at once so batches run back to back — still 6 shells/min.",
  ),
  band: L("Lớp 10–12 · đại học năm 1 (kích thước lô)", "Grades 10–12 · first-year university (lot sizing)"),
  W: 26,
  H: 15,
  terrain: [{ x0: 0, y0: 0, x1: 25, y1: 14, h: 2 }],
  pre: [
    lock(KIND.SOURCE, L16_SRC[0], L16_SRC[1], 0, ITEM.BLANK, per(6)),
    lock(KIND.MACHINE, 16, 7, 0, RECIPE.KILN),
    lock(KIND.SINK, 17, 7, 0, ITEM.SHELL, 0),
    lock(KIND.TANK, 16, 8, 0, 2400),
    lock(KIND.PIPE, 16, 9, 0),
    lock(KIND.MACHINE, 16, 10, 0, RECIPE.BURNER),
    lock(KIND.SOURCE, 14, 10, 0, ITEM.SHARD, per(30)),
    lock(KIND.BELT, 15, 10, 0),
  ],
  tools: ["belt", "chest", "inserter", "sensor", "gate"],
  limits: { chest: 2, inserter: 2 },
  splitModes: [SPLIT_MODE.RR],
  warm: 4 * MIN,
  win: 4 * MIN,
  gradeOpts: { warm: 4 * MIN, windows: 2, win: 4 * MIN, targets: [{ label: 0, item: ITEM.SHELL }] },
  axes: ["p95", "cost"],
  predict: {
    q: L("Phôi về 6/phút và vào THẲNG lò. Gom đủ 4 phôi mất 40 s, lò rảnh > 6 s nên mẻ nào cũng nguội (480 khí nóng). Mỗi vỏ tốn bao nhiêu khí nóng?", "Blanks at 6/min go STRAIGHT in: 4 blanks take 40 s to gather, the kiln idles > 6 s so every batch is cold (480 hot air). Hot air per shell?"),
    options: opt("60", "90", "120", "240"),
    answer: "120",
  },
  bench: {
    note: L("Bàn thử: băng thẳng nguồn → lò. Đo khí nóng (mảnh × 120) / vỏ.", "Bench: straight belt source → kiln; hot air (shards × 120) / shell"),
    run: () => Math.round(l16Fuel(K.runContract(L16, route([[2, 7], [15, 7]])).g!)),
    option: (v) => K.nearestOpt(opt("60", "90", "120", "240"), v),
    unit: L("(khí nóng / vỏ)", "(hot air / shell)"),
  },
  judge: ({ g }) => {
    const r = rateOf(g, 0);
    const f = l16Fuel(g);
    const p = g.latency.p95 === null ? null : g.latency.p95 / SEC;
    return {
      pass: r >= 5.9,
      opt: r >= 5.9 && f <= 96,
      lines: [
        L(`Bến ${fmtVi(r)} vỏ/phút (cần ≥ 6) · khí nóng ${Number.isFinite(f) ? Math.round(f) : "—"} / vỏ (= ${Number.isFinite(f) ? fmtVi(f / 120) : "—"} mảnh)`, `Dock ${fmt(r)} shells/min (need ≥ 6) · hot air ${Number.isFinite(f) ? Math.round(f) : "—"} / shell (= ${Number.isFinite(f) ? fmt(f / 120) : "—"} shards)`),
        L(`Độ trễ P95 ${p === null ? "—" : fmtVi(p) + " s"} · vật tư C = ${g.cost}`, `Delivery P95 ${p === null ? "—" : fmt(p) + " s"} · materials C = ${g.cost}`),
      ],
    };
  },
  stars: {
    pass: L("Bến đạt trung bình ≥ 6 vỏ/phút mỗi 4 phút", "Dock ≥ 6 shells/min (averaged over each 4 minutes)"),
    opt: L("Khí nóng ≤ 96 / vỏ (≤ 0,8 mảnh), nung liên tục", "Hot air ≤ 96 / shell (≤ 0.8 shards) — batches back to back"),
    insight: L("Biến thể phôi 16/phút: dự đoán khí nóng / vỏ theo bố cục. Gom mẻ còn lợi không?", "Blanks 16/min variant: predict your layout's hot air / shell — does batching still pay?"),
  },
  why: ({ g }) => {
    const f = l16Fuel(g);
    const p = g.latency.p95 === null ? 0 : g.latency.p95 / SEC;
    return L(
      `Khí nóng ${Number.isFinite(f) ? Math.round(f) : "—"} / vỏ, P95 ${fmtVi(p)} s. Gom lô n phôi (n chia hết cho 4), chỉ mẻ đầu nguội → (480 + 240 × (n/4 − 1)) / n. n = 4 → 120, n = 8 → 90, n = 12 → 80. Lô càng lớn, càng lâu đủ phôi (nhiên liệu ↔ thời gian chờ).`,
      `Hot air ${Number.isFinite(f) ? Math.round(f) : "—"} / shell, P95 ${fmt(p)} s. Batch n blanks (n a multiple of 4): only the first sub-batch is cold → (480 + 240 × (n/4 − 1)) / n. n = 4 → 120, n = 8 → 90, n = 12 → 80 — but blanks wait for the batch: delivery time grows with n (fuel ↔ waiting trade-off).`,
    );
  },
  formula: { vi: "nhiên_liệu / vỏ = (480 + 240·(n/4 − 1)) / n", en: "fuel / shell = (480 + 240·(n/4 − 1)) / n" },
  hint: L("Đặt TAY GẮP ở lối ra để kho giữ phôi (kho không tự đẩy hàng vào tay). Đặt cảm biến GOM MẺ sát kho (bấm C để đổi đại lượng). Tín hiệu bật khi kho ≥ ngưỡng và giữ đến khi kho rỗng. Dùng cổng OR để nối tín hiệu tới tay gắp.", "A buffer holds blanks if its exit is an INSERTER (buffers don't push into inserters). Put a BATCH sensor (C cycles the quantity) next to the buffer: on at ≥ threshold, held until empty. Carry the signal to the inserter with OR gates as wire."),
  variant2: {
    label: L("Phôi 16/phút", "Blanks 16/min"),
    desc: L("Phôi về nhanh gấp đôi. Nạp thẳng, lò chỉ nghỉ 3 s giữa các mẻ nên vẫn ấm.", "Blanks arrive twice as fast: fed directly the kiln idles only 3 s between batches — still warm."),
    mods: { params: [{ k: "param", x: L16_SRC[0], y: L16_SRC[1], p1: per(16) }] },
    q: L("Phôi 16/phút. Bố cục của BẠN: khí nóng / vỏ?", "Blanks 16/min; YOUR layout. Hot air / shell?"),
    options: opt("60", "75", "90", "120"),
    answerOf: ({ g }) => K.nearestWithin(opt("60", "75", "80", "90", "120"), l16Fuel(g), 8),
    why: {
      q: L("Vì sao ở 16/phút, gom mẻ có thể TỐN hơn nạp thẳng?", "Why can batching cost MORE than direct feeding at 16/min?"),
      options: [
        { id: "a", label: "Đưa thẳng: lò rảnh 3 s < 6 s nên luôn ấm (60 / vỏ); gom mẻ tạo khoảng nghỉ làm lò nguội / Direct: 3 s idle < 6 s keeps it warm (60 / shell); batching creates pauses that cool it" },
        { id: "b", label: "Kho làm phôi nguội / The buffer cools the blanks" },
        { id: "c", label: "Tay gắp tốn khí nóng / Inserters burn hot air" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L("Bài áp dụng. Máy in tốn giấy chạy thử mỗi lần bật. Đơn 1 tờ đến đều. Làm sao bớt lãng phí giấy?", "Transfer: a press wastes setup sheets every start-up. One-sheet orders trickle in. How to cut waste?"),
    options: [
      { id: "batch", label: "Gom đơn rồi in theo lô (đổi lại khách chờ lâu hơn) / Batch orders (customers wait longer)" },
      { id: "fast", label: "In nhanh hơn / Print faster" },
      { id: "more", label: "Mua thêm máy in / Buy more presses" },
    ],
    answer: "batch",
  },
  deep: {
    label: L("Kích thước lô tối ưu (EOQ): nhiên liệu ↔ thời gian chờ", "Optimal lot size (EOQ): fuel ↔ waiting"),
    goal: L(
      `Chi phí mỗi vỏ = khí nóng / vỏ + ${fmtVi(L16_W)} × P95 (giây). Nhiên liệu (480 + 240(n/4 − 1))/n giảm khi n tăng. Thời gian chờ ≈ n / λ lại tăng. Lô tối ưu nằm ở GIỮA (lô kinh tế). Đạt chi phí ≤ ${L16_DEEP} (nạp thẳng ≈ 120 + ${fmtVi(L16_W)} × 68 ≈ 154, lô quá lớn lại đắt hơn).`,
      `Cost per shell = hot air / shell + ${fmt(L16_W)} × P95 (seconds). Model: fuel (480 + 240(n/4 − 1))/n falls with n, waiting ≈ n / λ grows with n — the optimum is IN BETWEEN (economic lot). Reach cost ≤ ${L16_DEEP} (direct ≈ 120 + ${fmt(L16_W)} × 68 ≈ 154; too big a lot costs more again).`,
    ),
    kind: "play",
    evaluate: ({ layout }: DeepCtx) => {
      const r = K.runContract(L16, layout);
      if (!r.g) return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
      const f = l16Fuel(r.g);
      const p = r.g.latency.p95 === null ? Infinity : r.g.latency.p95 / SEC;
      const cost = f + L16_W * p;
      return {
        ok: rateOf(r.g, 0) >= 5.9 && cost <= L16_DEEP,
        lines: [L(`Chi phí ${Number.isFinite(cost) ? Math.round(cost) : "—"} = khí nóng ${Math.round(f)} + ${fmtVi(L16_W)} × P95 ${fmtVi(p)} s (cần ≤ ${L16_DEEP})`, `Cost ${Number.isFinite(cost) ? Math.round(cost) : "—"} = hot air ${Math.round(f)} + ${fmt(L16_W)} × P95 ${fmt(p)} s (need ≤ ${L16_DEEP})`)],
      };
    },
  },
  refs: [
    { id: "direct", name: L("Băng thẳng vào lò", "Straight belt to the kiln"), layout: route([[2, 7], [15, 7]]), expect: { rate: 6, cost: 14, logic: 0 } },
    {
      id: "chest8",
      name: L("Kho + tay gắp + cảm biến gom mẻ 8", "Buffer + inserter + batch-8 sensor"),
      layout: [
        ...route([[2, 7], [9, 7]]),
        place(10, 7, KIND.CHEST, 0, 24),
        ins(11, 7, 0),
        ...route([[12, 7], [15, 7]]),
        sensor(10, 6, 3, SENSE.BATCH, 8),
        gate(10, 5, 0, GATE.OR),
        gate(11, 5, 1, GATE.OR),
        gate(11, 6, 1, GATE.OR),
      ],
      expect: { rate: 6, cost: 36, logic: 4 },
    },
    {
      id: "belt12",
      name: L("Băng làm kho + gom mẻ 12", "Belt as buffer + batch-12"),
      layout: [
        ...route([[2, 7], [9, 7]]),
        ins(10, 7, 0),
        ...route([[11, 7], [15, 7]]),
        sensor(9, 6, 3, SENSE.BATCH, 12),
        gate(9, 5, 0, GATE.OR),
        gate(10, 5, 1, GATE.OR),
        gate(10, 6, 1, GATE.OR),
      ],
      expect: { cost: 27, logic: 4 },
    },
  ],
  ...NO_TEXT,
};

// ═════════════════════════ BÃI DẤU TÍCH ═════════════════════════

// ═════════════════════════ MÀN 17 · Mảnh Không Bỏ Đi ═════════════════════════

const L17_SRC: [number, number] = [1, 7];
const l17Plates: Command[] = route([[11, 7], [24, 7], [24, 4]], 0);
const L17: Level2 = {
  id: "coproduct",
  n: 17,
  island: "dautich",
  ruleset: 2,
  rs3: true,
  name: L("Mảnh Không Bỏ Đi", "No Shard Left Behind"),
  goal: L(
    "Vỏ gốm tháo dỡ về 20/phút. Máy tách: 2 vỏ → 1 tấm (mặt trước) + 1 mảnh (mặt phải). Mảnh tắc thì máy dừng. Đưa mảnh ra bến thải cho 10 tấm/phút. Máy tái chế: 3 mảnh + 40 L nước → 1 vỏ. Khép vòng để đạt 12 tấm/phút và không đổ bỏ gì.",
    "Salvaged shells arrive at 20/min. Cracker: 2 shells → 1 plate (front) + 1 shard (right) — if shards can't leave, it stops. Dumping shards at the waste dock gives 10 plates/min. Recycler: 3 shards + 40 L water → 1 shell. Close the loop to reach 12 plates/min with nothing dumped.",
  ),
  band: L("Lớp 9–12 (cân bằng vật chất, phương trình)", "Grades 9–12 (mass balance, equations)"),
  W: 28,
  H: 16,
  terrain: [{ x0: 0, y0: 0, x1: 27, y1: 15, h: 1 }, { x0: 0, y0: 15, x1: 27, y1: 15, water: true, h: 0 }],
  pre: [lock(KIND.SOURCE, L17_SRC[0], L17_SRC[1], 0, ITEM.SHELL, per(20)), lock(KIND.SINK, 25, 4, 0, ITEM.PLATE, 0), lock(KIND.SINK, 25, 11, 0, ITEM.SHARD, 9)],
  tools: ["belt", "split", "inserter", "filterInserter", "crack", "recycle", "pipe", "pump"],
  limits: { crack: 2, recycle: 2, pump: 2 },
  splitModes: [SPLIT_MODE.RR, SPLIT_MODE.PRIORITY, SPLIT_MODE.FILTER],
  filterItems: [ITEM.SHELL, ITEM.SHARD, ITEM.PLATE],
  warm: 3 * MIN,
  win: MIN,
  gradeOpts: { warm: 3 * MIN, windows: 2, win: MIN, targets: [{ label: 0, item: ITEM.PLATE }, { label: 9, item: ITEM.SHARD }] },
  axes: ["waste", "cost"],
  predict: {
    q: L(
      "Cấp 20 vỏ/phút cho máy tách (2 vỏ → 1 tấm + 1 mảnh). Bỏ mảnh thì được bao nhiêu tấm/phút? Nếu tái chế hết mảnh (3 mảnh → 1 vỏ) rồi đưa vỏ về máy tách thì sao?",
      "20 shells/min through the cracker (2 shells → 1 plate + 1 shard). Without recycling: plates/min? Recycling every shard (3 shards → 1 shell) back into the cracker: plates/min?",
    ),
    options: opt("10/12", "10/13", "10/15", "20/24"),
    answer: "10/12",
  },
  bench: {
    note: L("Bàn thử: chạy lại từ đầu hai bố cục mẫu (đổ bỏ / khép vòng)", "Bench: the two reference layouts (dump / closed loop) run cold"),
    run: () => {
      const a = rateOf(K.runContract(L17, L17_DUMP).g!, 0);
      const b = rateOf(K.runContract(L17, L17_LOOP).g!, 0);
      return Math.round(a) * 1000 + Math.round(b);
    },
    option: (v) => `${Math.floor(v / 1000)}/${v % 1000}`,
    unit: L("(tấm/phút: đổ bỏ / khép vòng)", "(plates/min: dump / closed loop)"),
  },
  judge: ({ g }) => {
    const p = rateOf(g, 0);
    const w = meanOf(g, 9);
    return {
      pass: p >= 9.9,
      opt: p >= 11.8 && w <= 0.1,
      lines: [
        L(`Tấm ${fmtVi(p)}/phút (cần ≥ 10) · đổ bỏ ${fmtVi(w)} mảnh/phút`, `Plates ${fmt(p)}/min (need ≥ 10) · dumped ${fmt(w)} shards/min`),
        L(`Vật tư C = ${g.cost} · mặt bằng F = ${g.footprint}`, `Materials C = ${g.cost} · footprint F = ${g.footprint}`),
      ],
    };
  },
  stars: {
    pass: L("≥ 10 tấm/phút", "≥ 10 plates/min"),
    opt: L("≥ 12 tấm/phút và không đổ bỏ mảnh nào", "≥ 12 plates/min and no shard dumped"),
    insight: L("Biến thể vỏ 30/phút: dự đoán tấm/phút theo bố cục (máy tách tối đa 15 mẻ/phút)", "Shells 30/min variant: predict your layout's plates/min (a cracker tops out at 15 batches/min)"),
  },
  why: ({ g }) => {
    const p = rateOf(g, 0);
    if (p < 9.9)
      return L(
        `Chỉ có ${fmtVi(p)} tấm/phút. Máy tách giữ tối đa 2 mảnh. Mảnh tắc thì máy dừng, tấm cũng không ra. Dẫn mảnh về bến thải hoặc máy tái chế.`,
        `Only ${fmt(p)} plates/min: the cracker holds at most 2 shards — with no exit for shards it stops (the co-product blocks the main product). Lead shards to the waste dock or into a recycler.`,
      );
    return L(
      `${fmtVi(p)} tấm/phút. Đặt C = số mẻ tách / phút. Số mảnh = C, vỏ tái chế = C/3. Vậy C = (20 + C/3)/2 → C = 12. Bỏ mảnh thì C = 20/2 = 10 và thải 10 mảnh / phút.`,
      `${fmt(p)} plates/min. Balance: let C = cracks / min; shards = C; recycled shells = C/3; C = (20 + C/3)/2 → C = 12. Without recycling: C = 20/2 = 10 and 10 shards / min dumped.`,
    );
  },
  formula: "C = (S + C/3) / 2 → C = 0,6·S",
  hint: L("Mảnh ra ở mặt PHẢI máy tách. Cấp nước cho máy tái chế: đặt bơm trên bờ Nam, xoay mặt vào đất rồi dẫn ống tới cạnh máy. Nạp vỏ tái chế từ bên hông băng chở vỏ.", "Shards leave from the cracker's RIGHT side. The recycler needs water: a pump on the south shore facing inland, pipe to the machine. Merge recycled shells into the shell belt by side-loading."),
  variant2: {
    label: L("Vỏ 30/phút", "Shells 30/min"),
    desc: L("Lô tháo dỡ lớn, vỏ về 30/phút. Một máy tách chạy tối đa 15 mẻ/phút (30 vỏ).", "A big salvage lot: 30 shells/min. One cracker tops out at 15 batches/min (30 shells)."),
    mods: { params: [{ k: "param", x: L17_SRC[0], y: L17_SRC[1], p1: per(30) }] },
    q: L("Vỏ 30/phút. Bố cục của BẠN: tấm/phút?", "Shells 30/min; YOUR layout. Plates/min?"),
    options: opt("15", "18", "20"),
    answerOf: ({ g }) => K.nearestWithin(opt("15", "18", "20"), rateOf(g, 0), 1.4),
    why: {
      q: L("Vì sao khép vòng với MỘT máy tách vẫn không đạt 18?", "Why can't a closed loop with ONE cracker reach 18?"),
      options: [
        { id: "a", label: "Máy tách đã đầy 15 mẻ/phút; vỏ tái chế chỉ chen chỗ vỏ mới / The cracker is full at 15/min; recycled shells just displace new ones" },
        { id: "b", label: "Máy tái chế quá chậm / The recycler is too slow" },
        { id: "c", label: "Thiếu nước / Not enough water" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L("Bài áp dụng. Lọc dầu cho xăng + phần nặng. Cracking phần nặng cho thêm xăng. Lợi ích chính là gì?", "Transfer: a refinery splits crude into petrol + heavy oil; cracking the heavy oil yields more petrol. Main benefit?"),
    options: [
      { id: "yield", label: "Tăng hiệu suất sản phẩm chính trên cùng nguyên liệu / More main product from the same feed" },
      { id: "speed", label: "Chạy nhanh hơn / Runs faster" },
      { id: "less", label: "Ít máy hơn / Fewer machines" },
    ],
    answer: "yield",
  },
  deep: {
    label: L("Cân bằng vật chất có vòng hồi lưu", "Mass balance with a recycle loop"),
    goal: L(
      "Với tỉ lệ tái chế k mảnh → 1 vỏ, số mẻ tách C = S / (2 − 1/k). Trả lời rồi chạy mô phỏng để kiểm tra bố cục ở S = 20. Cần đạt tỉ lệ tấm / vỏ vào ≥ 0,59.",
      "With a recycle ratio of k shards → 1 shell, cracks C = S / (2 − 1/k). Answer, then the simulation checks your layout at S = 20: plates / shells in ≥ 0.59.",
    ),
    kind: "quiz",
    quiz: [
      { id: "k3", q: L("k = 3: tấm / vỏ vào?", "k = 3: plates / shells in?"), options: opt("0,5", "0,6", "0,67", "0,75") },
      { id: "k2", q: L("k = 2: tấm / vỏ vào?", "k = 2: plates / shells in?"), options: opt("0,5", "0,6", "0,67", "0,75") },
      { id: "k1", q: L("k = 1 (1 mảnh → 1 vỏ): tấm / vỏ vào?", "k = 1 (1 shard → 1 shell): plates / shells in?"), options: opt("0,5", "0,67", "1", "2") },
    ],
    evaluate: ({ layout, answers }: DeepCtx) => {
      const r = K.runContract(L17, layout);
      const y = r.g ? rateOf(r.g, 0) / 20 : 0;
      const ok = answers?.k3 === "0,6" && answers?.k2 === "0,67" && answers?.k1 === "1" && y >= 0.59;
      return {
        ok,
        lines: [L(`Đo được ${fmtVi(y)} tấm / vỏ vào (cần ≥ 0,59)`, `Your layout: ${fmt(y)} plates / shell in (need ≥ 0.59)`), L("C = S/(2 − 1/k): k = 3 → 0,6S; k = 2 → ⅔S; k = 1 → S (vòng kín hoàn toàn).", "C = S/(2 − 1/k): k = 3 → 0.6S; k = 2 → ⅔S; k = 1 → S (a perfect loop).")],
      };
    },
  },
  refs: [],
  ...NO_TEXT,
};
const L17_DUMP: Command[] = [...route([[2, 7], [9, 7]]), machine(10, 7, 0, RECIPE.CRACK), ...l17Plates, ...route([[10, 8], [10, 11], [24, 11]], 0)];
/** vòng: mảnh (10,8) ↓ → (10,10) ← → máy tái chế (8,10) hướng Bắc → vỏ ↑ nạp cạnh vào băng vỏ (8,7); nước: bơm (8,14) ↑ ống (8,11…13) */
const L17_LOOP: Command[] = [
  ...route([[2, 7], [9, 7]]),
  machine(10, 7, 0, RECIPE.CRACK),
  ...l17Plates,
  ...route([[10, 8], [10, 10], [9, 10]], 2),
  machine(8, 10, 3, RECIPE.RECYCLE),
  ...route([[8, 9], [8, 8]], 3),
  pump(8, 14, 3),
  ...pipeRoute([[8, 13], [8, 11]]),
];
L17.refs = [
  { id: "dump", name: L("Đổ mảnh ra bến thải", "Dump shards at the waste dock"), layout: L17_DUMP, expect: { waste: 10, cost: 55, foot: 44 } },
  { id: "loop", name: L("Khép vòng về máy tách", "Close the loop into the cracker"), layout: L17_LOOP, expect: { waste: 0, cost: 64, foot: 37 } },
  {
    id: "two",
    name: L("Máy tách thứ hai cho vỏ tái chế", "A second cracker for recycled shells"),
    layout: [
      ...route([[2, 7], [9, 7]]),
      machine(10, 7, 0, RECIPE.CRACK),
      ...l17Plates,
      ...route([[10, 8], [10, 9]], 1),
      machine(10, 10, 0, RECIPE.RECYCLE),
      belt(11, 10, 0),
      machine(12, 10, 0, RECIPE.CRACK),
      ...route([[13, 10], [20, 10], [20, 8]], 3),
      ...route([[12, 11], [10, 11]], 3),
      pump(9, 14, 3),
      ...pipeRoute([[9, 13], [9, 10]]),
    ],
    expect: { waste: 0, cost: 87, foot: 49 },
  },
];

// ═════════════════════════ MÀN 18 · Lô Hàng Lẫn ═════════════════════════

/** lịch lô 2 phút: phút đầu "lô vỏ" (vỏ mỗi 3 s), phút sau "lô vụn" (mảnh mỗi 5 s, vỏ thưa); kiện rác đều mỗi 10 s */
const every = (from: number, step: number, n: number) => Array.from({ length: n }, (_, i) => from + i * step);
const L18_SCHED = [
  { period: 2 * MIN, phases: [...every(7, 60, 20), ...every(1210, 300, 4)] },
  { period: 2 * MIN, phases: every(1233, 100, 12) },
  { period: 2 * MIN, phases: every(41, 200, 12) },
];
/** biến thể: lô vụn dày — vỏ 8 / phút, mảnh 12 / phút */
const L18_SCHED_V = [{ period: 2 * MIN, phases: every(7, 150, 16) }, { period: 2 * MIN, phases: every(1213, 50, 24) }, L18_SCHED[2]];
/** bài Sâu: lô theo xích Markov 2 trạng thái (vỏ ↔ vụn), mỗi bước 30 s, P(vỏ→vỏ) = 0,9, P(vụn→vụn) = 0,6 — mẫu tất định 20 phút */
function markovLots(steps = 40, seed = 18): typeof L18_SCHED {
  let x = seed * 2654435761;
  const rnd = () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
  const step = 30 * SEC;
  const sh: number[] = [];
  const sd: number[] = [];
  let st = 0;
  for (let k = 0; k < steps; k++) {
    const t0 = k * step;
    if (st === 0) sh.push(...every(t0 + 7, 60, 10));
    else {
      sh.push(...every(t0 + 10, 300, 2));
      sd.push(...every(t0 + 33, 100, 6));
    }
    st = st === 0 ? (rnd() < 0.1 ? 1 : 0) : rnd() < 0.6 ? 1 : 0;
  }
  const P = steps * step;
  return [
    { period: P, phases: sh },
    { period: P, phases: sd },
    { period: P, phases: every(41, 200, P / 200) },
  ];
}
const l18Yard: PreEnt[] = [
  { kind: KIND.SOURCE, x: 1, y: 7, dir: 0, p0: ITEM.SHELL, p1: 0, p2: 1, locked: true },
  { kind: KIND.SOURCE, x: 2, y: 6, dir: 1, p0: ITEM.SHARD, p1: 0, p2: 2, locked: true },
  { kind: KIND.SOURCE, x: 2, y: 8, dir: 3, p0: ITEM.CRATE, p1: 0, p2: 3, locked: true },
  lock(KIND.BELT, 2, 7, 0),
];
const L18: Level2 = {
  id: "mixedlots",
  n: 18,
  island: "dautich",
  ruleset: 2,
  rs3: true,
  name: L("Lô Hàng Lẫn", "Mixed Salvage Lots"),
  goal: L(
    "Bãi nhận hàng tháo dỡ theo LÔ. Phút đầu nhiều vỏ, phút sau nhiều mảnh, kiện rác lẫn đều. Lọc kiện về bến rác, đưa vỏ vào máy tách, mảnh vào máy tái chế. Một món sai loại vào máy tách làm tắc cả tuyến. Xe sau không đổ được hàng (phát hụt).",
    "Salvage arrives in LOTS: first minute mostly shells, the next mostly shards; junk crates mixed in evenly. Sort crates to the junk dock, shells into the cracker, shards into the recycler. One stray item at the cracker jams the line — the next truck can't unload (missed release).",
  ),
  band: L("Lớp 9–12 · đại học (phân loại, xích Markov)", "Grades 9–12 · university (sorting, Markov chains)"),
  W: 28,
  H: 16,
  terrain: [{ x0: 0, y0: 0, x1: 27, y1: 15, h: 1 }, { x0: 0, y0: 15, x1: 27, y1: 15, water: true, h: 0 }],
  scheds: L18_SCHED,
  pre: [...l18Yard, lock(KIND.SINK, 25, 7, 0, ITEM.PLATE, 0), lock(KIND.SINK, 25, 2, 0, ITEM.CRATE, 2), lock(KIND.SINK, 25, 12, 0, ITEM.SHARD, 9)],
  tools: ["belt", "split", "filterInserter", "crack", "recycle", "pipe", "pump"],
  limits: { crack: 2, recycle: 2, pump: 2 },
  splitModes: [SPLIT_MODE.RR, SPLIT_MODE.FILTER],
  filterItems: [ITEM.CRATE, ITEM.SHARD, ITEM.SHELL],
  warm: 4 * MIN,
  win: 2 * MIN,
  gradeOpts: { warm: 4 * MIN, windows: 2, win: 2 * MIN, targets: [{ label: 0, item: ITEM.PLATE }, { label: 9, item: ITEM.SHARD }] },
  axes: ["missed", "cost"],
  predict: {
    q: L(
      "Mỗi phút có trung bình 12 vỏ, 6 mảnh, 6 kiện rác. Tái chế MỌI mảnh (cả mảnh trong lô và mảnh từ máy tách, 3 mảnh → 1 vỏ). Có bao nhiêu tấm/phút? (C = (12 + (C + 6)/3) / 2)",
      "Per minute on average: 12 shells, 6 shards, 6 junk crates. Recycle EVERY shard (from the lots and from the cracker; 3 shards → 1 shell). Plates per minute? (C = (12 + (C + 6)/3) / 2)",
    ),
    options: opt("6", "7,2", "8,4", "9"),
    answer: "8,4",
  },
  bench: {
    note: L("Bàn thử: chạy lại từ đầu với bố cục tái chế mẫu. Đo tấm/phút.", "Bench: the recycling reference run cold; plates/min"),
    run: () => rateOf(K.runContract(L18, L18_REC).g!, 0),
    option: (v) => K.nearestOpt(opt("6", "7,2", "8,4", "9"), v),
    unit: L("(tấm / phút)", "(plates / min)"),
  },
  judge: ({ g }) => {
    const p = rateOf(g, 0);
    const w = meanOf(g, 9);
    return {
      pass: p >= 5.9 && g.missedRelease === 0,
      opt: p >= 8.2 && w <= 0.1 && g.missedRelease === 0,
      lines: [
        L(`Tấm ${fmtVi(p)}/phút (cần ≥ 6) · phát hụt ${g.missedRelease} (cần 0) · thải ${fmtVi(w)} mảnh/phút`, `Plates ${fmt(p)}/min (need ≥ 6) · missed releases ${g.missedRelease} (need 0) · shards dumped ${fmt(w)}/min`),
        L(`Vật tư C = ${g.cost} · mặt bằng F = ${g.footprint}`, `Materials C = ${g.cost} · footprint F = ${g.footprint}`),
      ],
    };
  },
  stars: {
    pass: L("≥ 6 tấm/phút, không phát hụt", "≥ 6 plates/min, no missed release"),
    opt: L("≥ 8,2 tấm/phút, không đổ bỏ mảnh, không phát hụt", "≥ 8.2 plates/min, no shard dumped, no missed release"),
    insight: L("Biến thể lô vụn dày (vỏ 8, mảnh 12 / phút): dự đoán tấm/phút theo bố cục", "Shard-heavy variant (shells 8, shards 12 / min): predict your layout's plates/min"),
  },
  why: ({ g }) => {
    if (g.missedRelease > 0)
      return L(
        `Phát hụt ${g.missedRelease} lần vì tuyến tắc lúc xe đổ hàng. Thường do món sai loại chặn đầu vào máy tách (máy chỉ nhận vỏ) hoặc mảnh tắc ở đầu ra. Bộ chia LỌC đưa món khớp qua một ngả riêng, món khác đi các ngả còn lại.`,
        `${g.missedRelease} missed releases: the line was jammed when a truck unloaded — usually a wrong item at the head of the cracker (it only takes shells) or shards with no exit. A FILTER splitter sends the matching item down exactly one way; others take the remaining ways.`,
      );
    return L(
      `${fmtVi(rateOf(g, 0))} tấm/phút. Cân bằng trung bình: C = (vỏ + (C + mảnh lô)/3) / 2 → với 12 vỏ, 6 mảnh: C = 8,4. Tỉ lệ vỏ và mảnh thay đổi theo từng lô. Miễn tuyến phân loại không tắc, thông lượng dài hạn chỉ phụ thuộc mức TRUNG BÌNH.`,
      `${fmt(rateOf(g, 0))} plates/min. Average balance: C = (shells + (C + lot shards)/3) / 2 → with 12 shells, 6 shards: C = 8.4. Lot composition changes over time, but long-run throughput depends only on the AVERAGE — as long as sorting never jams.`,
    );
  },
  formula: "C = (S + (C + M)/3) / 2",
  hint: L("Chọn bộ chia, bấm C → chế độ lọc món (chip món). Kiện → một ngả về bến rác. Để trống ngả trái thì món khác đi thẳng. Cấp nước cho máy tái chế bằng bơm trên bờ Nam.", "Filter splitter: select it, C → filter mode (item chip). Crates → one way to the junk dock; leave the left way empty so other items go straight. The recycler needs water (pump on the south shore)."),
  variant2: {
    label: L("Lô vụn dày", "Shard-heavy lots"),
    desc: L("Thiết bị tháo dỡ vỡ nhiều. Trung bình có 8 vỏ, 12 mảnh, 6 kiện / phút.", "A season of broken equipment: on average 8 shells, 12 shards, 6 crates / min."),
    mods: { scheds: L18_SCHED_V },
    q: L("Lô vụn dày. Bố cục của BẠN: tấm/phút?", "Shard-heavy lots; YOUR layout. Plates/min?"),
    options: opt("4", "6", "7,2", "8,4"),
    answerOf: ({ g }) => (g.missedRelease > 0 ? "0" : K.nearestWithin(opt("4", "6", "7,2", "8,4"), rateOf(g, 0), 0.5)),
    why: {
      q: L("Vì sao lô càng nhiều mảnh thì tái chế càng có lợi?", "Why does recycling pay more when lots carry more shards?"),
      options: [
        { id: "a", label: "Mảnh là nguyên liệu: C = (S + (C + M)/3)/2 tăng theo M; đổ bỏ thì C = S/2 không đổi / Shards are feedstock: C = (S + (C + M)/3)/2 grows with M; dumping keeps C = S/2" },
        { id: "b", label: "Máy tách chạy nhanh hơn với mảnh / The cracker runs faster on shards" },
        { id: "c", label: "Bến tấm nhận nhiều hơn / The plate dock accepts more" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L("Bài áp dụng. Mỗi xe chở một hỗn hợp rác khác nhau đến dây chuyền phân loại. Điều gì quyết định sản lượng dài hạn?", "Transfer: a recycling sorting line gets trucks of varying composition. What sets long-run output?"),
    options: [
      { id: "mean", label: "Thành phần TRUNG BÌNH — nếu phân loại không tắc và đệm đủ cho lô dài / The MEAN composition — if sorting never jams and buffers cover long lots" },
      { id: "first", label: "Xe đầu tiên trong ngày / The first truck of the day" },
      { id: "max", label: "Lô lớn nhất / The largest lot" },
    ],
    answer: "mean",
  },
  deep: {
    label: L("Xích Markov của lô hàng", "A Markov chain of lots"),
    goal: L(
      "Lô 30 s theo xích Markov 2 trạng thái: P(vỏ → vỏ) = 0,9, P(vụn → vụn) = 0,6. Xác suất dừng của 'vỏ' là bao nhiêu? Một chuỗi vụn dài trung bình mấy lô? Chạy bố cục 20 phút trên MỘT mẫu xích (tất định), cần 0 phát hụt và không đổ mảnh.",
      "30 s lots follow a 2-state Markov chain: P(shell → shell) = 0.9, P(shard → shard) = 0.6. Answer: the stationary share of 'shell'? mean length of a run of shard lots (in lots)? Then your layout runs 20 minutes on ONE (deterministic) sample of the chain: 0 missed releases and no shard dumped.",
    ),
    kind: "quiz",
    quiz: [
      { id: "pi", q: L("π(vỏ) = ?", "π(shell) = ?"), options: opt("0,5", "0,6", "0,8", "0,9") },
      { id: "run", q: L("Một chuỗi vụn dài trung bình mấy lô?", "Mean run of shard lots (lots)?"), options: opt("1,5", "2,5", "4", "10") },
    ],
    mods: { scheds: markovLots() },
    evaluate: ({ layout, answers }: DeepCtx) => {
      const r = K.runContract(L18, layout, "deep");
      const g = r.g;
      const ok = answers?.pi === "0,8" && answers?.run === "2,5" && !!g && g.missedRelease === 0 && meanOf(g, 9) <= 0.1 && rateOf(g, 0) > 0;
      return {
        ok,
        lines: [
          L(g ? `Mẫu xích 20 phút: tấm ${fmtVi(meanOf(g, 0))}/phút · phát hụt ${g.missedRelease} · thải ${fmtVi(meanOf(g, 9))}/phút` : `Bố cục không hợp lệ: ${r.err}`, g ? `20-minute chain sample: plates ${fmt(meanOf(g, 0))}/min · missed ${g.missedRelease} · shards dumped ${fmt(meanOf(g, 9))}/min` : `Invalid layout: ${r.err}`),
          L("Tìm π từ πP = π. π(vỏ) = 0,4 / (0,1 + 0,4) = 0,8. Chuỗi vụn dài trung bình 1 / (1 − 0,6) = 2,5 lô. Vẫn có lúc 5–6 lô vụn liền nhau, nên tuyến phân loại phải chịu được cả những chuỗi dài hiếm gặp.", "π solves πP = π: π(shell) = 0.4 / (0.1 + 0.4) = 0.8; shard runs last 1 / (1 − 0.6) = 2.5 lots on average — yet 5–6 shard lots in a row do occur: sorting must survive the tail, not just the mean."),
        ],
      };
    },
  },
  refs: [],
  ...NO_TEXT,
};
const l18Crates: Command[] = [...route([[3, 7], [5, 7]]), place(6, 7, KIND.SPLIT, 0, SPLIT_MODE.FILTER, ITEM.CRATE * 4 + 0), ...route([[6, 6], [6, 2], [24, 2]], 0), belt(7, 7, 0)];
const l18Crack: Command[] = [belt(9, 7, 0), machine(10, 7, 0, RECIPE.CRACK), ...route([[11, 7], [24, 7]])];
/** tái chế: bộ chia lọc mảnh (8,7) → máy tái chế (8,10) ← mảnh máy tách; vỏ tái chế nạp cạnh vào (4,7) */
const L18_REC: Command[] = [
  ...l18Crates,
  place(8, 7, KIND.SPLIT, 0, SPLIT_MODE.FILTER, ITEM.SHARD * 4 + 2),
  ...l18Crack,
  ...route([[8, 8], [8, 9]], 1),
  machine(8, 10, 2, RECIPE.RECYCLE),
  ...route([[7, 10], [4, 10], [4, 8]], 3),
  ...route([[10, 8], [10, 10], [9, 10]], 2),
  pump(8, 14, 3),
  ...pipeRoute([[8, 13], [8, 11]]),
];
L18.refs = [
  {
    id: "dump",
    name: L("Lọc bằng bộ chia, đổ mảnh", "Splitter sorting, dump shards"),
    layout: [...l18Crates, place(8, 7, KIND.SPLIT, 0, SPLIT_MODE.FILTER, ITEM.SHARD * 4 + 2), ...l18Crack, ...route([[8, 8], [8, 12], [24, 12]], 0), ...route([[10, 8], [10, 11]], 1)],
    expect: { waste: 12, cost: 89, foot: 70, missed: 0 },
  },
  { id: "recycle", name: L("Lọc bằng bộ chia + tái chế", "Splitter sorting + recycling"), layout: L18_REC, expect: { waste: 0, cost: 97, foot: 62, missed: 0 } },
  {
    id: "arms",
    name: L("Tay lọc nhặt kiện và mảnh + tái chế", "Filter arms pick crates and shards + recycling"),
    layout: [
      ...route([[3, 7], [9, 7]]),
      ...l18Crack,
      // kiện: tay lọc (5,6) nhặt từ (5,7) thả lên (5,5) → bến rác
      place(5, 6, KIND.INSERTER, 3, 1, ITEM.CRATE),
      ...route([[5, 5], [5, 2], [24, 2]], 0),
      // mảnh: tay lọc (7,8) nhặt từ (7,7) thả (7,9) → máy tái chế (7,10) ← mảnh máy tách; vỏ tái chế về (3,7)
      place(7, 8, KIND.INSERTER, 1, 1, ITEM.SHARD),
      belt(7, 9, 1),
      machine(7, 10, 2, RECIPE.RECYCLE),
      ...route([[6, 10], [3, 10], [3, 8]], 3),
      ...route([[10, 8], [10, 10], [8, 10]], 2),
      pump(7, 14, 3),
      ...pipeRoute([[7, 13], [7, 11]]),
    ],
    expect: { waste: 0, cost: 101, foot: 64, missed: 0 },
  },
];

// ═════════════════════════ MÀN 19 · Giếng Không Được Cạn (mạch logic, điều khiển ngưỡng) ═════════════════════════

const L19_WELL: [number, number] = [6, 7];
const wellLevel = (sim: FactorySim) => levelAt(sim, sim.idx(L19_WELL[0], L19_WELL[1]));
const l19Village: Command[] = pipeRoute([[8, 7], [23, 7]]);
const L19: Level2 = {
  id: "wellguard",
  n: 19,
  island: "damvong",
  ruleset: 2,
  rs3: true,
  name: L("Giếng Không Được Cạn", "Never Run the Well Dry"),
  goal: L(
    "Giếng ngọt chứa 6 000 L. Mạch nước bù theo từng đợt, trung bình 1 200 L/phút. Làng muốn 3 600 L/phút, nhưng giao trung bình ≥ 1 000 L/phút là đạt. Dưới 20 %, nước mặn tràn vào giếng. KHÔNG để giếng xuống mức đó. Dùng van tràn hoặc cảm biến mức + cổng logic để điều khiển bơm.",
    "A 6,000 L freshwater well is refilled by a spring at 1,200 L/min on average (in bursts). The village wants 3,600 L/min, but a mean of ≥ 1,000 L/min passes. Below 20 % salt water seeps in — that must NEVER happen. Use an overflow valve, or a level sensor + logic gates driving the pump.",
  ),
  band: L("Lớp 8–11 (logic, điều khiển phản hồi)", "Grades 8–11 (logic, feedback control)"),
  W: 26,
  H: 15,
  terrain: [{ x0: 0, y0: 0, x1: 25, y1: 14, h: 1 }, { x0: 6, y0: 5, x1: 6, y1: 5, water: true, h: 2 }, { x0: 5, y0: 4, x1: 7, y1: 4, land: false, h: 3 }],
  // mạch nước: đáy 2 → chảy khi "triều" ≥ 3: 1 phần 5 thời gian × 6 000 L/phút = 1 200 L/phút trung bình
  tide: { period: 2 * MIN, levels: [3, 1, 1, 1, 1] },
  pre: [lock(KIND.PUMP, 6, 6, 1), lock(KIND.TANK, L19_WELL[0], L19_WELL[1], 0, 6000), waterSink(24, 7, 0, 3)],
  fluidSeeds: [[L19_WELL[0], L19_WELL[1], ITEM.WATER, 6000]],
  tools: ["pipe", "pump", "tank", "valve", "sensor", "gate"],
  limits: { pump: 2, tank: 2, valve: 2 },
  splitModes: [SPLIT_MODE.RR],
  warm: 4 * MIN,
  win: 2 * MIN,
  gradeOpts: { warm: 4 * MIN, windows: 2, win: 2 * MIN, targets: [{ label: 0, item: ITEM.WATER }], probe: wellLevel },
  axes: ["cost", "logic"],
  predict: {
    q: L("Giếng đầy 6 000 L. Làng hút 3 600 L/phút, mạch nước bù trung bình 1 200 L/phút. Nếu cứ bơm, khoảng bao lâu thì giếng cạn?", "The well holds 6,000 L; the village draws 3,600 L/min, the spring adds 1,200 L/min on average. With no control, roughly when is the well empty?"),
    options: opt("60 s", "150 s", "300 s"),
    answer: "150 s",
  },
  bench: {
    note: L("Bàn thử: bơm thẳng giếng → làng, không mạch logic. Đo giây đến 0 %.", "Bench: pump straight from the well to the village, no circuit; seconds until the well hits 0 %"),
    run: () => {
      const s = K.buildSim(L19);
      for (const c of [pump(7, 7, 0), ...l19Village]) s.setup(c);
      for (let t = 0; t < 12000; t++) {
        s.step();
        if (wellLevel(s) <= 0) return Math.round(s.tick / SEC);
      }
      return -1;
    },
    option: (v) => K.nearestOpt(opt("60 s", "150 s", "300 s"), v),
    unit: L("(giây đến lúc cạn)", "(seconds to empty)"),
  },
  judge: ({ g }) => {
    const mn = g.probe?.min ?? 0;
    const v = meanOf(g, 0);
    const tg = g.fluid?.toggles ?? 0;
    return {
      pass: mn >= 20 && v >= 1000,
      opt: mn >= 25 && v >= 1000,
      lines: [
        L(`Giếng thấp nhất ${Math.round(mn)} % (cần ≥ 20) · làng trung bình ${big(v, true)} L/phút (cần ≥ 1 000)`, `Well lowest ${Math.round(mn)} % (need ≥ 20) · village mean ${big(v, false)} L/min (need ≥ 1,000)`),
        L(`Bơm / van đổi trạng thái ${tg} lần trong 4 phút · vật tư C = ${g.cost}`, `Pump / valve switched ${tg} times in 4 minutes · materials C = ${g.cost}`),
      ],
    };
  },
  stars: {
    pass: L("Giếng luôn ≥ 20 %, làng nhận trung bình ≥ 1 000 L/phút", "Well always ≥ 20 % and village ≥ 1,000 L/min on average"),
    opt: L("Biên an toàn: giếng luôn ≥ 25 % (mỗi cổng làm trễ 1 nhịp, đặt ngưỡng có dư)", "Safety margin: the well always ≥ 25 % (each gate lags a tick — set thresholds with slack)"),
    insight: L("Biến thể mạch nước yếu: dự đoán lượng nước trung bình làng nhận theo bố cục", "Weak-spring variant: predict the village's mean with your layout"),
  },
  why: ({ g }) => {
    const mn = g.probe?.min ?? 0;
    if (mn < 20)
      return L(
        `Giếng xuống ${Math.round(mn)} %. Làng hút 3 600, mạch chỉ bù 1 200 L/phút. Cứ bơm thì giếng sẽ cạn. Cần NGẮT khi nước xuống thấp. Dùng van tràn (chỉ cho qua phần trên ngưỡng) hoặc xoay cảm biến "mức ≥ ngưỡng" về phía bơm (tín hiệu 0 = tắt).`,
        `The well fell to ${Math.round(mn)} %: the village draws 3,600 but the spring adds only 1,200 L/min — with nothing to stop it the well empties. CUT OFF when low: an overflow valve (passes only what's above the threshold) or a "level ≥ threshold" sensor pointing at the pump (signal 0 = off).`,
      );
    const tg = g.fluid?.toggles ?? 0;
    return L(
      `Giếng giữ ≥ ${Math.round(mn)} %, làng nhận ${big(meanOf(g, 0), true)} L/phút ≈ mức bù 1 200. Nếu giữ được mực nước, dòng ra DÀI HẠN = dòng vào. ${tg > 30 ? `Bơm bật tắt ${tg} lần — một ngưỡng duy nhất gây "rung"; dùng CHỐT với hai ngưỡng (bật ≥ 60 %, tắt < 25 %) để có vùng trễ.` : "Vùng trễ / van giữ số lần bật tắt thấp."}`,
      `The well stays ≥ ${Math.round(mn)} %, the village gets ${big(meanOf(g, 0), false)} L/min ≈ the 1,200 refill: with the level held, LONG-RUN outflow = inflow. ${tg > 30 ? `The pump switched ${tg} times — a single threshold chatters; use a LATCH with two thresholds (on ≥ 60 %, off < 25 %) for hysteresis.` : "Hysteresis / the valve keep switching low."}`,
    );
  },
  formula: { vi: "dòng ra dài hạn = dòng vào · bật khi ≥ cao, tắt khi < thấp (trễ)", en: "long-run outflow = inflow · on at ≥ high, off below low (hysteresis)" },
  hint: L("Đặt cảm biến cạnh ống / bể của giếng. Cảm biến đọc ô SAU và phát tín hiệu ra ô TRƯỚC. Xoay mũi tên về phía bơm (hoặc nối qua cổng OR). Tín hiệu 0 = bơm tắt.", "A sensor reads the tile BEHIND it and outputs AHEAD: put it against a pipe / tank tile of the well, arrow towards the pump (or chain OR gates as wire). Signal 0 = pump off."),
  variant2: {
    label: L("Mạch nước yếu", "Weak spring"),
    desc: L("Mùa khô, mạch chỉ chảy 1 phần 10 thời gian (trung bình 600 L/phút).", "Dry season: the spring flows only a tenth of the time (600 L/min on average)."),
    mods: { tide: { period: 2 * MIN, levels: [3, 1, 1, 1, 1, 1, 1, 1, 1, 1] } },
    q: L("Mạch nước yếu. Với bố cục của BẠN, làng nhận trung bình bao nhiêu L/phút?", "Weak spring; YOUR layout. The village's mean L/min?"),
    options: opt("600", "1200", "3600"),
    answerOf: ({ g }) => ((g.probe?.min ?? 0) < 20 ? "0" : K.nearestWithin(opt("600", "1200", "3600"), meanOf(g, 0), 200)),
    why: {
      q: L("Vì sao giữ được mực giếng thì làng luôn nhận cùng một lượng?", "Why does every well-keeping layout give the village the same number?"),
      options: [
        { id: "a", label: "Mức giếng được giữ → dài hạn ra = vào (bảo toàn); bố cục chỉ đổi NHỊP, không đổi trung bình / The level is held → long-run out = in (conservation); layouts change the RHYTHM, not the mean" },
        { id: "b", label: "Bơm chạy chậm lại / Pumps slow down" },
        { id: "c", label: "Làng giảm nhu cầu / The village needs less" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L("Bài áp dụng. Vì sao máy điều hòa bật ở 26 °C, tắt ở 24 °C? Dùng chung ngưỡng 25 °C thì sao?", "Transfer: an air conditioner turns on at 26 °C and off at 24 °C rather than at one 25 °C threshold. Why?"),
    options: [
      { id: "hyst", label: "Vùng trễ tránh bật tắt liên tục (mòn máy, ồn) / Hysteresis avoids rapid cycling (wear, noise)" },
      { id: "cold", label: "Để lạnh hơn / To be colder" },
      { id: "cheap", label: "Vì cảm biến rẻ hơn / Cheaper sensors" },
    ],
    answer: "hyst",
  },
  deep: {
    label: L("Hai ngưỡng điều khiển và bảng chân trị chốt SR", "Hysteresis control: the SR latch truth table"),
    goal: L(
      "Van tràn hỏng. Chỉ dùng cảm biến + cổng logic để giữ giếng luôn ≥ 20 %, làng nhận ≥ 1 000 L/phút và bơm đổi trạng thái ≤ 12 lần / 4 phút. Chốt SR: đặt (S) khi mức ≥ ngưỡng cao, xóa (R) khi mức < ngưỡng thấp, giữ nguyên ở giữa. Dùng hai cảm biến + một cổng NOT + một CHỐT.",
      "The overflow valve is broken (unavailable). Sensors + gates only: well always ≥ 20 %, village ≥ 1,000 L/min, pump switches ≤ 12 times / 4 min. SR latch: set (S) when level ≥ high, reset (R) when level < low, hold in between — two sensors + one NOT + one LATCH.",
    ),
    kind: "play",
    mods: { ban: ["valve"] },
    evaluate: ({ layout }: DeepCtx) => {
      if (K.countLayout(layout, KIND.VALVE)) return { ok: false, lines: [L("Van tràn hỏng trong bài Sâu.", "The overflow valve is broken in the deep task.")] };
      const r = K.runContract(L19, layout, "deep");
      if (!r.g) return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
      const mn = r.g.probe?.min ?? 0;
      const tg = r.g.fluid?.toggles ?? 0;
      const v = meanOf(r.g, 0);
      return {
        ok: mn >= 20 && v >= 1000 && tg <= 12,
        lines: [L(`Mực giếng thấp nhất ${Math.round(mn)} % · làng ${big(v, true)} L/phút · bơm đổi ${tg} lần (cần ≥ 20 %, ≥ 1 000, ≤ 12)`, `Well lowest ${Math.round(mn)} % · village ${big(v, false)} L/min · pump switched ${tg} times (need ≥ 20 %, ≥ 1,000, ≤ 12)`)],
      };
    },
  },
  refs: [
    { id: "valve", name: L("Van tràn 25 %", "Overflow valve at 25 %"), layout: [valve(7, 7, 0, 25), ...l19Village], expect: { logic: 0, cost: 20, foot: 17 } },
    {
      id: "sensor",
      name: L("Cảm biến mức → bơm (một ngưỡng)", "Level sensor → pump (one threshold)"),
      layout: [pump(7, 7, 0), ...pipeRoute([[5, 7], [5, 8]]), sensor(6, 8, 0, SENSE.LEVEL, 25), gate(7, 8, 3, GATE.OR), ...l19Village],
      expect: { logic: 2, cost: 29, foot: 21 },
    },
    {
      id: "latch",
      name: L("Chốt SR hai ngưỡng (trễ 25–60 %)", "Two-threshold SR latch (25–60 % hysteresis)"),
      layout: [
        pump(7, 7, 0),
        ...pipeRoute([[5, 7], [5, 9]]),
        sensor(6, 8, 0, SENSE.LEVEL, 60),
        gate(7, 8, 3, GATE.LATCH),
        sensor(5, 10, 1, SENSE.LEVEL, 25),
        gate(5, 11, 0, GATE.NOT),
        gate(6, 11, 0, GATE.OR),
        gate(7, 11, 0, GATE.OR),
        gate(8, 11, 3, GATE.OR),
        gate(8, 10, 3, GATE.OR),
        gate(8, 9, 3, GATE.OR),
        gate(8, 8, 2, GATE.OR),
        ...l19Village,
      ],
      expect: { logic: 10, cost: 47, foot: 30 },
    },
  ],
  ...NO_TEXT,
};

// ═════════════════════════ TRẠM KINH TUYẾN · ĐỐI CHIẾU BỘ GIẢI ═════════════════════════

// ═════════════════════════ MÀN 20 · Lát Cắt Qua Vách (max-flow / min-cut) ═════════════════════════

/** mô hình dòng của bản đồ: nguồn s → hai bãi (220, bãi Nam `s2`) → ba hành lang (khe Bắc 2 tay = 120, cửa giữa 1 băng = 240, khe Nam 1 tay = 60) → bến */
function l20Graph(s2 = 220) {
  const S = 0;
  const T = 6;
  const edges: FlowEdge[] = [
    { from: S, to: 1, cap: 220, label: "S1" },
    { from: S, to: 2, cap: s2, label: "S2" },
    ...[1, 2].flatMap((a) => [3, 4, 5].map((b) => ({ from: a, to: b, cap: 1e9 }))),
    { from: 3, to: T, cap: 120, label: "N" },
    { from: 4, to: T, cap: 240, label: "M" },
    { from: 5, to: T, cap: 60, label: "S" },
  ];
  return { n: 7, edges, s: S, t: T };
}
const l20S2 = (mode?: string) => (mode === "variant" ? 120 : 220);
const l20Opt = (s2 = 220) => {
  const g = l20Graph(s2);
  return minCostFlow(g.n, g.edges, g.s, g.t);
};
const l20CutText = (s2 = 220) => {
  const g = l20Graph(s2);
  const r = minCostFlow(g.n, g.edges, g.s, g.t);
  return r.cut.map((i) => g.edges[i].label ?? "?").join(" + ");
};
const L20: Level2 = {
  id: "mincut",
  n: 20,
  island: "kinhtuyen",
  ruleset: 2,
  rs3: true,
  name: L("Lát Cắt Qua Vách", "The Cut Through the Wall"),
  goal: L(
    "Hai bãi, mỗi bãi cấp 220 kiện/phút. Đưa hàng qua vách đá tới cảng. Khe Bắc có 2 ổ tay gắp (60/phút mỗi ổ), cửa giữa có 1 băng (240), Khe Nam có 1 ổ tay. Bộ giải luồng cực đại tính trần lý thuyết. Bố cục đạt bao nhiêu %?",
    "Two yards, 220 crates/min each, must cross the rock wall to the port. North gap: 2 inserter slots (60/min each). Middle gate: 1 belt (240). South gap: 1 inserter slot. A max-flow solver computes the map's theoretical ceiling — what % does your layout reach?",
  ),
  band: L("Đại học (luồng cực đại / lát cắt cực tiểu)", "University (max-flow / min-cut)"),
  W: 28,
  H: 17,
  terrain: [
    { x0: 0, y0: 0, x1: 27, y1: 16, h: 1 },
    { x0: 14, y0: 0, x1: 14, y1: 16, land: false, noBore: true, h: 3 },
    { x0: 14, y0: 2, x1: 14, y1: 3, land: true, slot: true, h: 1 },
    { x0: 14, y0: 8, x1: 14, y1: 8, land: true, noBore: false, h: 1 },
    { x0: 14, y0: 13, x1: 14, y1: 13, land: true, slot: true, h: 1 },
  ],
  pre: [lock(KIND.SOURCE, 1, 4, 0, ITEM.CRATE, per(220)), lock(KIND.SOURCE, 1, 12, 0, ITEM.CRATE, per(220)), lock(KIND.SINK, 26, 8, 0, ITEM.CRATE, 0)],
  tools: ["belt", "split", "inserter"],
  limits: { inserter: 3 },
  splitModes: [SPLIT_MODE.RR, SPLIT_MODE.PRIORITY],
  warm: 90 * SEC,
  win: MIN,
  gradeOpts: { warm: 90 * SEC, windows: 2, win: MIN, targets: [{ label: 0, item: ITEM.CRATE }] },
  axes: ["rate", "cost"],
  predict: {
    q: L("Hai nguồn 220 + 220, ba lối chở 120 + 240 + 60. Tối đa mấy kiện/phút qua vách?", "Two sources 220 + 220; three corridors 120 + 240 + 60. At most how many crates/min can cross?"),
    options: opt("360", "420", "440", "480"),
    answer: "420",
  },
  bench: {
    note: L("Bàn thử: chạy lại từ đầu với đủ ba hành lang (bộ giải luồng cho cùng kết quả)", "Bench: the all-three-corridors reference run cold on the core (the flow solver agrees)"),
    run: () => Math.round(rateOf(K.runContract(L20, L20_ALL).g!, 0)),
    option: (v) => K.nearestOpt(opt("360", "420", "440", "480"), v),
    unit: L("(kiện / phút)", "(crates / min)"),
  },
  judge: ({ g, mode }) => {
    const r = rateOf(g, 0);
    const o = l20Opt(l20S2(mode)).flow;
    const p = pctOf(r, o);
    return {
      pass: r >= 330,
      opt: r >= 405,
      lines: [
        L(`Cảng nhận ${fmtVi(r)} kiện/phút (cần ≥ 330), đạt ${Math.round(p)} % luồng cực đại lý thuyết ${o}`, `Port ${fmt(r)} crates/min (need ≥ 330) — ${Math.round(p)} % of the theoretical max-flow ${o}`),
        L(`Lát cắt cực tiểu (bộ giải): ${l20CutText(l20S2(mode))} = ${o} · vật tư C = ${g.cost}`, `Min cut (solver): ${l20CutText(l20S2(mode))} = ${o} · materials C = ${g.cost}`),
      ],
    };
  },
  stars: {
    pass: L("≥ 330 kiện/phút (≈ 79 % trần)", "≥ 330 crates/min (≈ 79 % of the ceiling)"),
    opt: L("≥ 405 kiện/phút, sát lát cắt cực tiểu 420 (gộp hai dòng vào một băng làm hụt vài %)", "≥ 405 crates/min — close to the 420 min cut (merging two flows onto one belt loses a few %)"),
    insight: L("Biến thể bãi Nam còn 120/phút: dự đoán thông lượng theo bố cục", "South yard down to 120/min: predict your layout's throughput"),
  },
  why: ({ g }) => {
    const r = rateOf(g, 0);
    return L(
      `${fmtVi(r)} kiện/phút. Mọi tuyến từ bãi đến cảng đều qua vách. Sức chở của ba hành lang là 120 + 240 + 60 = 420 < hai nguồn 440 → TRẦN là 420 (lát cắt cực tiểu). Muốn chạm trần, MỖI hành lang phải chở hết tải cùng lúc. Cấp đủ 240 cho cửa giữa từ cả hai bãi.`,
      `${fmt(r)} crates/min. Every path from yard to port crosses the wall: corridor capacity 120 + 240 + 60 = 420 < sources 440 → the CEILING is 420 (the min cut). To touch it, EVERY corridor must be full at once: the middle gate needs its full 240 from both yards.`,
    );
  },
  formula: "max-flow = min-cut = min(440, 120 + 240 + 60) = 420",
  hint: L("Ổ trên vách (ô sáng) chỉ nhận tay gắp. Tay lấy hàng từ ô băng trước vách rồi thả sang bên kia. Cửa giữa chỉ có một băng, hãy nạp hàng từ hai bãi vào cạnh băng.", "Slots (lit tiles in the wall) take only inserters: an arm picks from the belt before the wall and drops beyond it. The middle gate is one belt — merge both yards into it by side-loading."),
  variant2: {
    label: L("Bãi Nam còn 120", "South yard at 120"),
    desc: L("Bãi Nam chỉ còn 120 kiện/phút. Lát cắt cực tiểu dời về nguồn: 220 + 120 = 340.", "The south yard drops to 120 crates/min — the min cut moves to the sources: 220 + 120 = 340."),
    mods: { params: [{ k: "param", x: 1, y: 12, p1: per(120) }] },
    q: L("Bãi Nam 120/phút. Bố cục của BẠN: mấy kiện / phút?", "South yard 120/min; YOUR layout. Crates / min?"),
    options: opt("240", "300", "340"),
    answerOf: ({ g }) => K.nearestWithin(opt("240", "300", "340"), rateOf(g, 0), 15),
    why: {
      q: L("Vì sao trần đổi từ 420 xuống 340 dù hành lang không đổi?", "Why does the ceiling fall from 420 to 340 though no corridor changed?"),
      options: [
        { id: "a", label: "Lát cắt cực tiểu giờ nằm ở hai nguồn (220 + 120 < 420) — cái nhỏ nhất trong mọi lát cắt quyết định / The min cut is now at the sources (220 + 120 < 420) — the smallest cut decides" },
        { id: "b", label: "Hành lang giữa chậm đi / The middle corridor slowed" },
        { id: "c", label: "Tay gắp mỏi / The arms got tired" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L("Bài áp dụng. Ba dây 100 + 200 + 50 MW nối hai nhà máy 300 + 300 MW với thành phố. Cấp tối đa bao nhiêu?", "Transfer: a grid with three lines 100 + 200 + 50 MW links two 300 MW plants to a city. Supply ceiling?"),
    options: opt("350 MW", "600 MW", "200 MW"),
    answer: "350 MW",
  },
  deep: {
    label: L("Chứng chỉ tối ưu: luồng = lát cắt", "Optimality certificate: flow = cut"),
    goal: L(
      "Chỉ ra lát cắt cực tiểu VÀ dựng tuyến đạt gần mức đó (≥ 405 kiện/phút khi mô phỏng). Luồng khả thi 420 + lát cắt 420 chứng minh đó là mức cao nhất nếu dòng ổn định. Mô phỏng hụt vài % ở chỗ gộp.",
      "Name the min cut AND build a flow close to it (≥ 405 crates/min measured on the core). A feasible 420 flow + a 420 cut together prove no layout can do better — under the steady-flow assumption (the real core loses a few % at merges).",
    ),
    kind: "quiz",
    quiz: [{ id: "cut", q: L("Lát cắt cực tiểu?", "The min cut?"), options: [{ id: "src", label: "Hai nguồn (440)" }, { id: "cor", label: "Ba hành lang (420)" }, { id: "mid", label: "Cửa giữa + khe Nam (300)" }] }],
    evaluate: ({ layout, answers }: DeepCtx) => {
      const r = K.runContract(L20, layout);
      const v = r.g ? rateOf(r.g, 0) : 0;
      const o = l20Opt();
      const want = o.cut.length === 3 ? "cor" : "src";
      return {
        ok: answers?.cut === want && v >= 405,
        lines: [L(`Bộ giải: luồng cực đại ${o.flow}, lát cắt ${l20CutText()} · đo được ${fmtVi(v)} kiện/phút (cần ≥ 405)`, `Solver: max-flow ${o.flow}, cut ${l20CutText()} · your layout ${fmt(v)} crates/min (need ≥ 405)`)],
      };
    },
  },
  refs: [],
  ...NO_TEXT,
};
const l20East: Command[] = [...route([[15, 2], [15, 3], [26, 3], [26, 7]], 1), ...route([[15, 8], [25, 8]]), ...route([[15, 13], [26, 13], [26, 9]], 3)];
/** đủ ba hành lang: bãi Bắc chia (luân phiên) khe Bắc + cửa giữa; bãi Nam chia cửa giữa + khe Nam */
const L20_ALL: Command[] = [
  ...route([[2, 4], [5, 4]]),
  place(6, 4, KIND.SPLIT, 0),
  ...route([[6, 3], [6, 2], [13, 2], [13, 3]], 1),
  ...route([[7, 4], [11, 4], [11, 8], [13, 8]]),
  belt(14, 8, 0),
  ...route([[2, 12], [5, 12]]),
  place(6, 12, KIND.SPLIT, 0),
  ...route([[6, 11], [6, 10], [12, 10], [12, 9]], 3),
  ...route([[7, 12], [13, 12], [13, 13]], 1),
  ins(14, 2, 0),
  ins(14, 3, 0),
  ins(14, 13, 0),
  ...l20East,
];
L20.refs = [
  {
    id: "northMid",
    name: L("Khe Bắc + cửa giữa", "North gap + middle gate"),
    layout: [
      ...route([[2, 4], [5, 4]]),
      place(6, 4, KIND.SPLIT, 0),
      ...route([[6, 3], [6, 2], [13, 2], [13, 3]], 1),
      ...route([[7, 4], [11, 4], [11, 8], [13, 8]]),
      belt(14, 8, 0),
      ...route([[2, 12], [6, 12], [6, 10], [12, 10], [12, 9]], 3),
      ins(14, 2, 0),
      ins(14, 3, 0),
      ...route([[15, 2], [15, 3], [26, 3], [26, 7]], 1),
      ...route([[15, 8], [25, 8]]),
    ],
    expect: { rate: 350, cost: 82, foot: 71 },
  },
  {
    id: "perYard",
    name: L("Mỗi bãi hành lang riêng", "Each yard its own corridors"),
    layout: [
      ...route([[2, 4], [6, 4], [6, 2], [13, 2], [13, 3]], 1),
      ...route([[2, 12], [5, 12]]),
      place(6, 12, KIND.SPLIT, 0),
      ...route([[6, 11], [6, 10], [12, 10], [12, 8], [13, 8]]),
      belt(14, 8, 0),
      ...route([[7, 12], [13, 12], [13, 13]], 1),
      ins(14, 2, 0),
      ins(14, 3, 0),
      ins(14, 13, 0),
      ...l20East,
    ],
    expect: { rate: 340, cost: 102, foot: 87 },
  },
  { id: "all", name: L("Đủ ba hành lang, gộp cửa giữa", "All three corridors, merged middle"), layout: L20_ALL, expect: { rate: 410, cost: 114, foot: 96 } },
];

// ═════════════════════════ MÀN 21 · Giá Bóng Của Vỏ (LP / giá bóng) ═════════════════════════

const L21_VALUE = { membrane: 4, filter: 1 };
/** LP của bản đồ: max 4M + F, 2M + F ≤ lõi, M ≤ vỏ (bỏ qua giới hạn máy — không ràng buộc) */
const l21Lp = (cores = 12, shells = 4) => simplex([L21_VALUE.membrane, L21_VALUE.filter], [[2, 1], [1, 0]], [cores, shells]);
const l21Value = (g: Grade) => L21_VALUE.membrane * meanOf(g, 0) + L21_VALUE.filter * meanOf(g, 1);
const l21Shells = (mode?: string) => (mode === "variant" ? 6 : mode === "deep" ? 5 : 4);
const L21_SHELL_SRC: [number, number] = [1, 1];
const L21: Level2 = {
  id: "shadow",
  n: 21,
  island: "kinhtuyen",
  ruleset: 2,
  rs3: true,
  name: L("Giá Bóng Của Vỏ", "The Shadow Price of a Shell"),
  goal: L(
    "Lõi 12/phút, vỏ 4/phút. Máy dán: 2 lõi + 1 vỏ → màng (giá 4). Máy lắp: 1 lõi → bộ lọc (giá 1). Tối đa hóa GIÁ TRỊ mỗi phút. Bộ giải quy hoạch tuyến tính (đơn hình) tính mức tối ưu lý thuyết và giá bóng. Chia lõi ra sao để đạt tối ưu?",
    "Cores 12/min, shells 4/min. Sealer: 2 cores + 1 shell → membrane (worth 4). Assembler: 1 core → filter (worth 1). Maximise VALUE per minute. A linear-programming (simplex) solver computes the theoretical optimum and shadow prices — how must cores be split to reach it?",
  ),
  band: L("Đại học (quy hoạch tuyến tính, đối ngẫu)", "University (linear programming, duality)"),
  W: 26,
  H: 15,
  terrain: [{ x0: 0, y0: 0, x1: 25, y1: 14, h: 1 }],
  pre: [lock(KIND.SOURCE, 1, 4, 0, ITEM.CORE, per(12)), lock(KIND.SOURCE, L21_SHELL_SRC[0], L21_SHELL_SRC[1], 0, ITEM.SHELL, per(4)), lock(KIND.SINK, 24, 4, 0, ITEM.MEMBRANE, 0), lock(KIND.SINK, 24, 10, 0, ITEM.FILTER, 1)],
  tools: ["belt", "split", "inserter", "seal", "assemble"],
  limits: { seal: 2, assemble: 2 },
  splitModes: [SPLIT_MODE.RR, SPLIT_MODE.PRIORITY],
  warm: 6 * MIN,
  win: 2 * MIN,
  gradeOpts: { warm: 6 * MIN, windows: 2, win: 2 * MIN, targets: [{ label: 0, item: ITEM.MEMBRANE }, { label: 1, item: ITEM.FILTER }] },
  axes: ["cost", "foot"],
  predict: {
    q: L("Bộ chia LUÂN PHIÊN cấp đều lõi cho máy dán và máy lắp (6 + 6). Giá trị mỗi phút? (màng 4, bộ lọc 1)", "A ROUND-ROBIN splitter shares cores evenly between sealer and assembler (6 + 6). Value per minute? (membrane 4, filter 1)"),
    options: opt("16", "18", "20", "24"),
    answer: "18",
  },
  bench: {
    note: L("Bàn thử: chạy lại bố cục mẫu chia luân phiên. 4 × màng + 1 × bộ lọc mỗi phút.", "Bench: the round-robin reference run cold; 4 × membranes + 1 × filters per minute"),
    run: () => Math.round(l21Value(K.runContract(L21, L21_RR).g!)),
    option: (v) => K.nearestOpt(opt("16", "18", "20", "24"), v),
    unit: L("(giá trị / phút)", "(value / min)"),
  },
  judge: ({ g, mode }) => {
    const v = l21Value(g);
    const lp = l21Lp(12, l21Shells(mode));
    const p = pctOf(v, lp.value);
    return {
      pass: v >= 17,
      opt: v >= 19.8,
      lines: [
        L(`Giá trị ${fmtVi(v)}/phút (màng ${fmtVi(meanOf(g, 0))} × 4 + bộ lọc ${fmtVi(meanOf(g, 1))} × 1), đạt ${Math.round(p)} % mức tối ưu LP ${fmtVi(lp.value)}`, `Value ${fmt(v)}/min (membranes ${fmt(meanOf(g, 0))} × 4 + filters ${fmt(meanOf(g, 1))} × 1) — ${Math.round(p)} % of the LP optimum ${fmt(lp.value)}`),
        L(`LP (đơn hình): M = ${fmtVi(lp.x[0])}, F = ${fmtVi(lp.x[1])} · giá bóng lõi ${fmtVi(lp.dual[0])}, vỏ ${fmtVi(lp.dual[1])} · vật tư C = ${g.cost}`, `LP (simplex): M = ${fmt(lp.x[0])}, F = ${fmt(lp.x[1])} · shadow price core ${fmt(lp.dual[0])}, shell ${fmt(lp.dual[1])} · materials C = ${g.cost}`),
      ],
    };
  },
  stars: {
    pass: L("Giá trị ≥ 17 / phút (≥ 85 % tối ưu)", "Value ≥ 17 / min (≥ 85 % of optimum)"),
    opt: L("Giá trị ≥ 19,8 / phút, gần mức tối ưu LP 20", "Value ≥ 19.8 / min — touch the LP optimum 20"),
    insight: L("Biến thể vỏ 6/phút: dự đoán giá trị theo bố cục (đổi đỉnh tối ưu LP)", "Shells 6/min variant: predict your layout's value (the LP optimum moves to another vertex)"),
  },
  why: ({ g }) => {
    const v = l21Value(g);
    return L(
      `Giá trị ${fmtVi(v)}. LP: max 4M + F với 2M + F ≤ 12 (lõi), M ≤ 4 (vỏ) → đỉnh M = 4, F = 4, giá trị 20. Giá bóng: lõi 1 (thêm 1 lõi → thêm 1 bộ lọc), vỏ 2 (thêm 1 vỏ → +1 màng (+4) và bớt 2 bộ lọc (−2)). Chia đều 6 + 6 thì máy dán chỉ nhận 6 lõi → 3 màng. Dựa vào giá bóng, hãy ƯU TIÊN cấp lõi cho máy dán để đạt tối ưu.`,
      `Value ${fmt(v)}. LP: max 4M + F with 2M + F ≤ 12 (cores), M ≤ 4 (shells) → vertex M = 4, F = 4, value 20. Shadow prices: core 1 (one more core → one more filter), shell 2 (one more shell → +1 membrane (+4) minus 2 filters (−2)). Round-robin 6 + 6 wastes: the sealer gets only 6 cores → 3 membranes. PRIORITISE cores to the sealer (use the shadow prices!) to reach the vertex.`,
    );
  },
  formula: "max 4M + F · 2M + F ≤ 12 · M ≤ 4 → (4, 4), y = (1, 2)",
  hint: L("Chọn bộ chia rồi bấm C → ưu tiên ngả dẫn tới máy dán. Hoặc cho băng lõi chạy ngang máy dán và lắp tay gắp. Tay chỉ lấy khi máy cần.", "Splitter: select it, then C → prioritise the way to the sealer. Or run the core belt past the sealer and use an inserter: it only takes what the machine needs."),
  variant2: {
    label: L("Vỏ 6/phút", "Shells 6/min"),
    desc: L("Thêm vỏ, nghiệm tối ưu LP sang đỉnh M = 6, F = 0 (giá trị 24).", "More shells: the LP optimum moves to the vertex M = 6, F = 0 (value 24)."),
    mods: { params: [{ k: "param", x: L21_SHELL_SRC[0], y: L21_SHELL_SRC[1], p1: per(6) }] },
    q: L("Vỏ 6/phút. Giá trị / phút của bố cục BẠN?", "Shells 6/min; YOUR layout. Value / min?"),
    options: opt("18", "20", "24"),
    answerOf: ({ g }) => K.nearestWithin(opt("18", "20", "24"), l21Value(g), 1),
    why: {
      q: L("Vì sao ở đỉnh mới, để máy lắp nghỉ vẫn tối ưu?", "Why is the assembler idle at the new vertex yet optimal?"),
      options: [
        { id: "a", label: "Mỗi lõi làm màng (giá 4 / 2 lõi = 2) đáng hơn làm bộ lọc (1); đủ vỏ thì lõi dồn hết cho máy dán / A core in a membrane (4 / 2 cores = 2) beats a filter (1); with enough shells every core goes to the sealer" },
        { id: "b", label: "Máy lắp hỏng / The assembler broke" },
        { id: "c", label: "Bộ lọc hết giá / Filters are worthless" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L("Bài áp dụng. Trại có 12 ha và 4 người. Lúa cần 2 ha + 1 người (lãi 4), rau cần 1 ha (lãi 1). Trả tối đa bao nhiêu để thuê thêm 1 người?", "Transfer: a farm has 12 ha and 4 workers; rice needs 2 ha + 1 worker (profit 4), vegetables 1 ha (profit 1). What is one more worker worth at most?"),
    options: opt("1", "2", "4"),
    answer: "2",
  },
  deep: {
    label: L("Đối ngẫu: mô phỏng để kiểm giá bóng", "Duality: shadow prices checked by simulation"),
    goal: L(
      "Tính giá bóng của lõi và vỏ rồi chạy bố cục với vỏ 5/phút. Theo mô hình, tối ưu = 20 + 1 × 2 = 22. Đạt ≥ 21,8 / phút khi mô phỏng.",
      "Give the shadow prices of a core and a shell; then your layout runs at shells 5/min: the model says optimum = 20 + 1 × 2 = 22. Reach ≥ 21.8 / min on the real core.",
    ),
    kind: "quiz",
    mods: { params: [{ k: "param", x: L21_SHELL_SRC[0], y: L21_SHELL_SRC[1], p1: per(5) }] },
    quiz: [
      { id: "core", q: L("Giá bóng của 1 lõi / phút?", "Shadow price of 1 core / min?"), options: opt("0", "1", "2", "4") },
      { id: "shell", q: L("Giá bóng của 1 vỏ / phút?", "Shadow price of 1 shell / min?"), options: opt("0", "1", "2", "4") },
    ],
    evaluate: ({ layout, answers }: DeepCtx) => {
      const lp = l21Lp();
      const r = K.runContract(L21, layout, "deep");
      const v = r.g ? l21Value(r.g) : 0;
      const ok = answers?.core === fmtVi(lp.dual[0]) && answers?.shell === fmtVi(lp.dual[1]) && v >= 21.8;
      return {
        ok,
        lines: [L(`Đơn hình: giá bóng lõi ${fmtVi(lp.dual[0])}, vỏ ${fmtVi(lp.dual[1])}, tối ưu ở vỏ 5 = ${fmtVi(l21Lp(12, 5).value)} · đo được ${fmtVi(v)} (cần ≥ 21,8)`, `Simplex: shadow price core ${fmt(lp.dual[0])}, shell ${fmt(lp.dual[1])}; optimum at shells 5 = ${fmt(l21Lp(12, 5).value)} · your layout ${fmt(v)} (need ≥ 21.8)`)],
      };
    },
  },
  refs: [],
  ...NO_TEXT,
};
const l21Shell: Command[] = route([[2, 1], [10, 1], [10, 3]], 1);
const l21Seal: Command[] = [machine(10, 4, 0, RECIPE.SEAL), ...route([[11, 4], [23, 4]])];
const l21Asm: Command[] = [...route([[6, 5], [6, 8], [14, 8]]), machine(15, 8, 0, RECIPE.ASSEMBLE), ...route([[16, 8], [22, 8], [22, 10], [23, 10]], 0)];
const L21_RR: Command[] = [...route([[2, 4], [5, 4]]), place(6, 4, KIND.SPLIT, 0), ...route([[7, 4], [9, 4]]), ...l21Seal, ...l21Shell, ...l21Asm];
L21.refs = [
  { id: "rr", name: L("Chia luân phiên", "Round-robin split"), layout: L21_RR, expect: { cost: 81, foot: 56 } },
  { id: "prio", name: L("Bộ chia ưu tiên máy dán", "Splitter prioritising the sealer"), layout: [...route([[2, 4], [5, 4]]), place(6, 4, KIND.SPLIT, 0, SPLIT_MODE.PRIORITY, 1), ...route([[7, 4], [9, 4]]), ...l21Seal, ...l21Shell, ...l21Asm], expect: { cost: 82, foot: 56 } },
  {
    id: "arm",
    name: L("Băng lõi chạy qua, tay gắp cấp máy dán", "Core belt runs past, an inserter feeds the sealer"),
    layout: [
      ...route([[2, 4], [14, 4]]),
      machine(15, 4, 0, RECIPE.ASSEMBLE),
      ...route([[16, 4], [16, 10], [23, 10]], 0),
      ins(8, 3, 3),
      machine(8, 2, 0, RECIPE.SEAL),
      ...route([[2, 1], [8, 1]], 1),
      ...route([[9, 2], [23, 2], [23, 4]], 0),
    ],
    expect: { cost: 80, foot: 54 },
  },
];

// ───────────── danh mục ─────────────

export const LEVELS3: Level2[] = [L13, L14, L15, L16, L17, L18, L19, L20, L21];
export const ISLANDS3: { id: Island; name: L2; levels: string[] }[] = [
  { id: "damvong", name: L("Đầm Vọng Triều", "Echo Tide Lagoon"), levels: ["tidetank", "clinic", "wellguard"] },
  { id: "caonguyen", name: L("Cao nguyên Gốm", "Kiln Highlands"), levels: ["heatloop", "batch"] },
  { id: "dautich", name: L("Bãi Dấu Tích", "Salvage Flats"), levels: ["coproduct", "mixedlots"] },
  { id: "kinhtuyen", name: L("Trạm Kinh Tuyến · đối chiếu bộ giải", "Meridian Station · solver check"), levels: ["mincut", "shadow"] },
];
