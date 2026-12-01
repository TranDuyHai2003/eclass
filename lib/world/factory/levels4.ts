/**
 * Quần đảo Mạch Nguồn — màn 22–24 (Giai đoạn 2 · B4, BỘ LUẬT 4: đường thuỷ — luồng, bến sà lan, đèn khối / xích, sà lan). Đặc tả:
 * RESEARCH_CODEX.md §4 (đề 15 hàng đợi, đề 19 Petri / deadlock, đề 23–24 điều độ đa đảo · heuristic ↔ bộ giải), PLAN.md mục "B4".
 * Cùng khuôn màn 13–21 (levels3.ts): dự đoán có BÀN THỬ trên lõi thật → chấm LẠNH → 3 sao độc lập → câu chuyển giao → bài Sâu → ≥ 3
 * lời giải tham chiếu khác cấu trúc (test đối chiếu số đo, tests/world/factoryLevels4.test.ts).
 *
 * KHÔNG import levels2 lúc chạy (chỉ kiểu): levels2 gọi `bindLevels4` trao hàm chấm — phụ thuộc một chiều như levels3.
 */
import { BARGE_CAP, BARGE_STEP, DOCK_TICKS, ITEM, KIND, SPLIT_MODE, TER, TPS, type Dir, type L2 } from "./defs";
import type { Command } from "./sim";
import type { Grade } from "./grading";
import { simplex } from "./solver";
import type { Choice, PreEnt, TerrainRect } from "./levels";
import type { DeepCtx, Island, Level2 } from "./levels2";
import type * as L2M from "./levels2";
import { barge, dock, laneRoute, place, route, signal } from "./layoutKit";
import { bargeNames, deadEnd, issueText, jamText, reachFrom, simMap, waterIssue, waterJam, waterPlace, type WaterHint } from "./waterDiag";
import type { DEnt, DMap } from "./diag";

type Kit = Pick<typeof L2M, "runContract" | "countLayout" | "nearestWithin" | "nearestOpt" | "buildSim">;
let K: Kit;
/** levels2 trao hàm chấm / tiện ích (gọi một lần khi nạp levels2) */
export function bindLevels4(kit: Kit) {
  K = kit;
}

const SEC = TPS;
const MIN = 60 * TPS;
const per = (perMin: number) => perMin * 60;
const fmt = (v: number) => (Math.round(v * 10) / 10).toString();
const fmtVi = (v: number) => fmt(v).replace(".", ",");
/** "1 barge" / "2 barges" (chơi thử mù đợt 5: thẻ kết quả bản en ghi "1 barges") */
const nBarges = (n: number) => `${n} barge${n === 1 ? "" : "s"}`;
const L = (vi: string, en: string): L2 => ({ vi, en });
const opt = (...ids: string[]): Choice[] => ids.map((id) => ({ id, label: id }));
const NO_TEXT = { explain: L("", ""), star3: L("", "") };
const lock = (kind: PreEnt["kind"], x: number, y: number, dir: Dir, p0 = 0, p1 = 0, p2 = 0): PreEnt => ({ kind, x, y, dir, p0, p1, p2, locked: true });
const crateSrc = (x: number, y: number, perMin: number) => lock(KIND.SOURCE, x, y, 0, ITEM.CRATE, per(perMin));
const crateSink = (x: number, y: number, label = 0) => lock(KIND.SINK, x, y, 0, ITEM.CRATE, label);
const sinkOf = (g: Grade, label: number) => g.sinks.find((s) => s.label === label);
const crateRate = (g: Grade, label = 0) => sinkOf(g, label)?.minPerMin ?? 0;
const p95Of = (g: Grade) => (g.latency.p95 === null ? Infinity : g.latency.p95 / SEC);
const chest = (x: number, y: number, dir: Dir) => place(x, y, KIND.CHEST, dir, 24);
const bargesOf = (layout: Command[]) => K.countLayout(layout, KIND.BARGE);
/** chu kỳ một sà lan (giây) khi kho luôn đủ hàng: đi + về (2 ô / s) + bốc + dỡ đủ 12 kiện */
export const shuttleCycle = (cells: number) => (2 * cells * BARGE_STEP + 2 * BARGE_CAP * DOCK_TICKS) / SEC;
/** thông lượng tối đa của một sà lan (kiện / phút) trên quãng `cells` ô */
export const shuttleRate = (cells: number) => (BARGE_CAP * 60) / shuttleCycle(cells);

/** biển giữa hai bờ: đất cả bản đồ (cao 1), nước x ∈ [x0, x1] (đáy 0), rồi các ô đất / đá thêm */
function sea(W: number, H: number, x0: number, x1: number, extra: TerrainRect[] = []): TerrainRect[] {
  return [{ x0: 0, y0: 0, x1: W - 1, y1: H - 1, h: 1 }, { x0, y0: 0, x1, y1: H - 1, water: true, h: 0 }, ...extra];
}
const rock = (x0: number, y0: number, x1: number, y1: number): TerrainRect => ({ x0, y0, x1, y1, water: false, land: false, h: 1 });
const spit = (x0: number, y0: number, x1: number, y1: number): TerrainRect => ({ x0, y0, x1, y1, water: false, land: true, h: 1 });

const diagMemo = new WeakMap<Command[], WaterHint | null>();
/**
 * Chơi thử mù đợt 3 · F19: vì sao sà lan đứng yên / chợ nhận 0 — chẩn đoán trên CHÍNH bố cục chạy lạnh: lỗi tĩnh của mạng luồng
 * (thiếu sà lan / bến, bến không quay vào kho / chợ, không luồng nào chạy vào bến, không có đường bốc → dỡ → bốc) rồi tới KẸT (vòng chờ
 * của lõi sau thời gian khởi động). null = không thấy lỗi đường thuỷ (thẻ kết quả dùng chẩn đoán nối băng chung).
 */
export function waterHint(spec: Level2, layout: Command[]): WaterHint | null {
  const hit = diagMemo.get(layout);
  if (hit !== undefined) return hit;
  let out: WaterHint | null = null;
  try {
    const s = K.buildSim(spec);
    for (const c of layout) s.setup(c);
    const { m, ents } = simMap(s);
    const st = waterIssue(m, ents);
    // lỗi tĩnh của cả mạng → một tuyến đứt trong khi tuyến khác chạy được (waterPartial) → kẹt
    out = st ? issueText(st) : waterPartial(m, ents);
    if (!out) {
      s.run(spec.warm);
      const j = waterJam(s);
      if (j) out = jamText(j, waterPlace(m, ents, j.at.x, j.at.y, (x, y) => !!(s.terrainAt(y * s.W + x)[2] & TER.WATER)));
    }
  } catch {
    out = null;
  }
  diagMemo.set(layout, out);
  return out;
}
/**
 * Chơi thử mù đợt 5 (màn 24): MỘT tuyến chạy được nhưng tuyến kia đứt — bến bốc của mỏ B không có đường luồng tới bến dỡ nào, sà lan B
 * đứng yên ở bến B. `waterIssue` chỉ báo khi KHÔNG tuyến nào chạy được, nên thẻ kết quả chỉ lặp gợi ý chung. Ở đây báo cả lỗi một phần
 * (sà lan không tới được bến bốc nào / bến bốc không tới được bến dỡ nào), dùng lại lời của waterDiag. Chỉ đọc bố cục, không đổi luật.
 */
function waterPartial(m: DMap, ents: DEnt[]): WaterHint | null {
  const cell = (e: { x: number; y: number }) => e.y * m.W + e.x;
  const loads = ents.filter((e) => e.kind === KIND.DOCK && e.p0 === 0);
  const drops = ents.filter((e) => e.kind === KIND.DOCK && e.p0 === 1);
  if (!loads.length || !drops.length) return null;
  const barges = ents.filter((e) => e.kind === KIND.BARGE);
  const names = bargeNames(barges.map(cell));
  const dead = (r: Set<number>) => {
    const d = deadEnd(m, r);
    return d ? { dead: d } : {};
  };
  for (const b of barges) {
    const r = reachFrom(m, b.x, b.y);
    if (!loads.some((d) => r.has(cell(d)))) return issueText({ k: "noroute", x: b.x, y: b.y, role: 0, from: "barge", name: names.get(cell(b)), ...dead(r) });
  }
  for (const l of loads) {
    const r = reachFrom(m, l.x, l.y);
    if (!drops.some((d) => r.has(cell(d)))) return issueText({ k: "noroute", x: l.x, y: l.y, role: 1, from: "load", ...dead(r) });
  }
  return null;
}
/** câu "vì sao" khi chưa đạt: nguyên nhân thật của đường thuỷ (nếu có) thay cho lời chung */
const whyWater = (spec: Level2, layout: Command[]): L2 | null => {
  const w = waterHint(spec, layout);
  return w ? { vi: w.vi, en: w.en } : null;
};

// ═════════════════════════ MÀN 22 · Chờ Đầy Hay Chạy Đúng Giờ? ═════════════════════════
// Hai bờ cách nhau một vịnh. Mỏ đá phía Tây phát 24 kiện / phút; chợ phía Đông. Có mũi đất (hàng 10) chìa ra giữa vịnh.
// Ý: thông lượng một sà lan = 12 / chu kỳ; luật "chờ đầy" KHÔNG tăng thông lượng khi nguồn chậm, chỉ làm hàng chờ lâu (Little L = λW).

const L22_SRC: [number, number] = [1, 4];
const L22_LEN = 17; // bến bốc (6,4) → bến dỡ (21,6): 15 + 2 ô
const L22_P95 = 35;
const L22_VAR_OPTS = ["24", "33", "45", "48"];
const l22Line = (secs: number): Command[] => [...route([[2, 4], [4, 4]]), chest(5, 4, 0), dock(6, 4, 2, 0, secs), ...laneRoute([[7, 4], [20, 4], [20, 6]]), dock(21, 6, 0, 1)];
export const L22: Level2 = {
  id: "bargeclock",
  n: 22,
  island: "thuylo",
  ruleset: 2,
  rs4: true,
  name: L("Chờ Đầy Hay Chạy Đúng Giờ?", "Wait Until Full, or Sail on Time?"),
  goal: L(
    "Mỏ phía tây xuất 24 kiện/phút. Chợ phía đông cần hàng đều. Kéo luồng qua vịnh. Đặt bến bốc sát kho, bến dỡ sát chợ, rồi đặt sà lan. Mỗi sà lan chở được 12 kiện. Cho sà lan chờ đầy hay rời bến theo giờ? Hàng chờ càng lâu, chợ càng phàn nàn.",
    "The west quarry ships 24 crates/min; the east market wants a STEADY flow. Lay a lane across the bay, put a loading dock (by a store), an unloading dock (by the market) and a barge — it carries 12 crates. Should the loading dock wait until full, or send the barge on a timer? The longer crates wait, the louder the market grumbles.",
  ),
  band: L("Lớp 8–11 (chu kỳ, tốc độ trung bình, hàng đợi)", "Grades 8–11 (cycles, average rate, queues)"),
  W: 28,
  H: 13,
  terrain: sea(28, 13, 6, 21, [spit(6, 10, 14, 10)]),
  pre: [crateSrc(L22_SRC[0], L22_SRC[1], 24), crateSink(22, 6)],
  tools: ["belt", "chest", "lane", "oneway", "dockLoad", "dockUnload", "barge"],
  limits: { barge: 2, chest: 2, dockLoad: 2, dockUnload: 2 },
  splitModes: [SPLIT_MODE.RR],
  warm: 2 * MIN,
  win: 4 * MIN,
  gradeOpts: { warm: 2 * MIN, windows: 1, win: 4 * MIN, targets: [{ label: 0, item: ITEM.CRATE }] },
  axes: ["p95", "cost"],
  predict: {
    q: L(
      `Sà lan chở 12 kiện, chạy 2 ô/s. Mỗi chiều dài ${L22_LEN} ô. Bốc mất 3 s, dỡ mất 3 s. Kho luôn đủ hàng. Mỗi phút chở được tối đa mấy kiện?`,
      `A barge carries 12 crates at 2 tiles/s over ${L22_LEN} tiles each way; loading 3 s, unloading 3 s; the store is never empty. At most how many crates per minute?`,
    ),
    options: opt("24", "31", "42", "60"),
    answer: "31",
  },
  bench: {
    note: L(`Bàn thử có kho đầy ắp (nguồn 240/phút). Một sà lan chạy tuyến thẳng ${L22_LEN} ô và chỉ rời bến khi đầy. Đo số kiện chợ nhận mỗi phút.`, `Bench: an overflowing store (source 240/min), one wait-until-full barge on the straight ${L22_LEN}-tile line; crates/min at the market`),
    run: () => {
      const s = K.buildSim(L22, { params: [{ k: "param", x: L22_SRC[0], y: L22_SRC[1], p1: per(240) }] });
      for (const c of [...l22Line(0), barge(7, 3)]) s.setup(c);
      s.run(2 * MIN);
      const e = s.entAt(22, 6);
      const a = s.got[e * 13 + ITEM.CRATE];
      s.run(3 * MIN);
      return Math.round((s.got[e * 13 + ITEM.CRATE] - a) / 3);
    },
    option: (v) => K.nearestOpt(opt("24", "31", "42", "60"), v),
    unit: L("(kiện / phút)", "(crates / min)"),
  },
  judge: ({ g, layout }) => {
    const r = crateRate(g);
    const p = p95Of(g);
    return {
      pass: r >= 22,
      opt: r >= 22 && p <= L22_P95,
      lines: [
        L(`Phút chợ nhận ít hàng nhất: ${fmtVi(r)} kiện/phút (cần ≥ 22)`, `Market got ${fmt(r)} crates/min in its worst minute (need ≥ 22)`),
        L(
          `95% số kiện đến chợ trong ${Number.isFinite(p) ? fmtVi(p) : "—"} s tính từ lúc rời mỏ (★2: ≤ ${L22_P95} s) · ${bargesOf(layout)} sà lan · vật tư C = ${g.cost}`,
          `95 % of crates reach the market within ${Number.isFinite(p) ? fmt(p) : "—"} s of leaving the quarry (★2: ≤ ${L22_P95} s) · ${nBarges(bargesOf(layout))} · materials C = ${g.cost}`,
        ),
      ],
    };
  },
  stars: {
    pass: L("Chợ nhận ≥ 22 kiện mỗi phút", "Market ≥ 22 crates every minute"),
    opt: L(`Thêm điều kiện: 95% số kiện đến nơi trong ≤ ${L22_P95} s (hàng không nằm chờ ở bến)`, `And 95 % of crates arrive within ≤ ${L22_P95} s (no crates idling at the dock)`),
    insight: L("Mùa cao điểm, mỏ xuất 48 kiện/phút. Đoán xem tuyến của bạn giao được mấy kiện mỗi phút.", "Peak season (48/min from the quarry): predict what your layout delivers"),
  },
  why: ({ g, layout }) => {
    const r = crateRate(g);
    const p = p95Of(g);
    const timed = layout.some((c) => c.k === "place" && c.kind === KIND.DOCK && (c.p0 ?? 0) === 0 && (c.p1 ?? 0) > 0);
    if (r < 22)
      return whyWater(L22, layout) ?? L(
        `Chợ chỉ nhận ${fmtVi(r)} kiện/phút. Một sà lan chở 12 kiện mỗi chu kỳ (đi, về, bốc, dỡ). Mỗi phút chở được 12 ÷ chu kỳ × 60 kiện. Chu kỳ quá 30 s thì không theo kịp mỏ xuất 24 kiện/phút. Rút ngắn luồng hoặc thêm sà lan.`,
        `The market got only ${fmt(r)} crates/min. A barge moves 12 crates per cycle (out + back + load + unload): 12 ÷ cycle × 60 per minute. With a cycle over 30 s it can't keep up with 24/min — shorten the water route or add a barge.`,
      );
    return L(
      timed
        ? `Đủ ${fmtVi(r)} kiện/phút. 95% số kiện đến nơi trong ${fmtVi(p)} s. Rời bến theo giờ thì mỗi chuyến chở ít hơn, hàng khỏi chờ gom đủ 12 kiện. Sà lan dư sức chở nên vẫn giao kịp lượng hàng mỏ xuất (24 kiện/phút).`
        : `Đủ ${fmtVi(r)} kiện/phút, nhưng 95% số kiện mất tới ${fmtVi(p)} s mới đến nơi. Chờ đầy thì kiện đầu tiên phải đợi thêm 11 kiện. Tính ra đợi 11 ÷ 0,4 ≈ 28 s ở bến. Hàng chờ dài ra, còn thông lượng vẫn bằng lượng mỏ xuất: 24 kiện/phút. Định luật Little: L = λ·W.`,
      timed
        ? `A full ${fmt(r)} crates/min, 95 % within ${fmt(p)} s. Sailing on a timer: smaller loads, but no crate waits for 11 more. Throughput still equals the quarry's 24 because the barge has spare capacity.`
        : `A full ${fmt(r)} crates/min, but 95 % of crates take up to ${fmt(p)} s. Waiting until full: the first crate waits for 11 more — 11 ÷ 0.4 ≈ 28 s at the dock. Throughput can't rise (still the quarry's 24); only the queue grows. Little: L = λ·W.`,
    );
  },
  formula: { vi: "thông lượng = 12 ÷ chu kỳ · chu kỳ = 2·quãng ÷ 2 ô/s + bốc + dỡ · Little: L = λ·W", en: "throughput = 12 ÷ cycle · cycle = 2·distance ÷ 2 tiles/s + load + unload · Little: L = λ·W" },
  hintOf: ({ layout }) => waterHint(L22, layout),
  hint: L(
    "Nối băng từ mỏ đến kho. Xoay kho ra phía nước. Đặt bến bốc ngay trước kho, quay mặt vào kho. Kéo luồng đến ô nước sát chợ. Đặt bến dỡ quay vào chợ. Đặt sà lan cạnh luồng. Chạm bến bốc rồi bấm C để đổi cách rời bến.",
    "Belt from the quarry → a store (facing the water) → a loading dock right in front, facing the store. Drag a lane to the water tile by the market, add an unloading dock facing it, then a barge beside the lane. Tap the loading dock and press C to change its departure rule.",
  ),
  variant2: {
    label: L("Mùa cao điểm · 48 kiện/phút", "Peak season: 48/min"),
    desc: L("Mỏ xuất gấp đôi, lên 48 kiện/phút. Một sà lan còn theo kịp không?", "The quarry doubles to 48 crates/min. Can one barge keep up?"),
    mods: { params: [{ k: "param", x: L22_SRC[0], y: L22_SRC[1], p1: per(48) }] },
    q: L("Mỏ xuất 48 kiện/phút. Tuyến của bạn giao được mấy kiện mỗi phút?", "The quarry ships 48/min. How many crates/min does YOUR layout deliver?"),
    options: opt(...L22_VAR_OPTS),
    answerOf: ({ g }) => K.nearestWithin(opt(...L22_VAR_OPTS), crateRate(g), 3),
    why: {
      q: L("Vì sao một sà lan chỉ giao được ~31 kiện/phút dù kho luôn đầy?", "Why does one barge stall around 31/min even with a full store?"),
      options: [
        { id: "a", label: "Thông lượng = sức chở ÷ chu kỳ (12 kiện trong 23 s). Kho đầy giúp khỏi chờ, còn đường đi vẫn dài như cũ / Throughput = capacity ÷ cycle (12 / 23 s); a full store removes waiting, not the voyage" },
        { id: "b", label: "Bến dỡ chậm lại khi đông sà lan / The unloading dock slows when busy" },
        { id: "c", label: "Sà lan chạy chậm khi chở nặng / Loaded barges sail slower" },
      ],
      answer: "a",
    },
    formula: { vi: "12 ÷ (2·17 ÷ 2 + 3 + 3) s × 60 ≈ 31 kiện/phút", en: "12 ÷ (2·17 ÷ 2 + 3 + 3) s × 60 ≈ 31 crates/min" },
  },
  transfer: {
    q: L("Bài áp dụng. Phà chở 40 xe. Một chuyến đi về mất 20 phút, tính cả lúc xe lên và xuống phà. Mỗi giờ phà đưa được tối đa bao nhiêu xe qua sông?", "Transfer: a ferry takes 40 cars; a round trip (loading included) takes 20 min. At most how many cars cross per hour?"),
    options: opt("40", "80", "120", "200"),
    answer: "120",
  },
  deep: {
    label: L("Định luật Little ở bến", "Little's law at the dock"),
    goal: L(
      "Mỏ xuất 36 kiện/phút. Giao ≥ 35 kiện/phút và đưa 95% số kiện đến nơi trong ≤ 32 s. Dùng tối đa 2 sà lan. Thông lượng mỗi sà lan ≤ 12 ÷ chu kỳ. Hàng chờ ở bến theo L = λ·W. Muốn W nhỏ, hãy cho sà lan ghé bến thường xuyên.",
      "The quarry ships 36 crates/min. Deliver ≥ 35/min AND 95 % of crates within ≤ 32 s, with at most 2 barges. Each barge moves ≤ 12 ÷ cycle; the dock queue obeys L = λ·W — a short W needs frequent barges.",
    ),
    kind: "play",
    mods: { params: [{ k: "param", x: L22_SRC[0], y: L22_SRC[1], p1: per(36) }] },
    evaluate: ({ layout }: DeepCtx) => {
      const r = K.runContract(L22, layout, "deep");
      if (!r.g) return { ok: false, lines: [L(`Cách bố trí chưa hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
      const v = crateRate(r.g);
      const p = p95Of(r.g);
      return {
        ok: v >= 35 && p <= 32 && bargesOf(layout) <= 2,
        lines: [L(`${fmtVi(v)} kiện/phút (cần ≥ 35) · 95% số kiện đến nơi trong ${Number.isFinite(p) ? fmtVi(p) : "—"} s (cần ≤ 32) · ${bargesOf(layout)} sà lan`, `${fmt(v)} crates/min (need ≥ 35) · 95 % within ${Number.isFinite(p) ? fmt(p) : "—"} s (need ≤ 32) · ${nBarges(bargesOf(layout))}`)],
      };
    },
    solution: L(
      "Hai sà lan chạy trên luồng một chiều khép vòng. Chiếc này vừa rời bến thì chiếc kia đã tới, nên kiện hàng không phải chờ lâu. Đặt băng tải dọc mũi đất giúp rút ngắn luồng, nhưng hàng đi chậm trên băng (1 ô/s). Một sà lan chạy tuyến thẳng thì không chở kịp 36.",
      "Two barges on a one-way loop: one leaves as the other arrives, so crates never wait long at the dock. The spit shortens the water route but crates crawl along the belt (1 tile/s), and a single straight-line barge can't carry 36.",
    ),
  },
  refs: [
    { id: "straight", name: L("Tuyến thẳng · 1 sà lan · rời sau 3 s", "Straight line · 1 barge · leave after 3 s"), layout: [...l22Line(3), barge(7, 3)], expect: { rate: 24.25, cost: 51, p95: 32.5 } },
    {
      id: "loop",
      name: L("Luồng một chiều khép vòng · 2 sà lan · chờ đầy", "One-way loop · 2 barges · wait until full"),
      layout: [
        ...route([[2, 4], [4, 4]]),
        chest(5, 4, 0),
        dock(6, 4, 2, 0, 0),
        ...laneRoute([[7, 4], [20, 4], [20, 6]], true, 0),
        dock(21, 6, 0, 1),
        ...laneRoute([[21, 7], [21, 8], [6, 8], [6, 5]], true, 3),
        barge(12, 5),
        barge(16, 5),
      ],
      expect: { rate: 24, cost: 81, p95: 39.2 },
    },
    {
      id: "spit",
      name: L("Băng dọc mũi đất · 1 sà lan · rời sau 5 s", "Belt along the spit · 1 barge · leave after 5 s"),
      layout: [...route([[2, 4], [2, 10], [13, 10]]), chest(14, 10, 0), dock(15, 10, 2, 0, 5), ...laneRoute([[16, 10], [20, 10], [20, 6]]), dock(21, 6, 0, 1), barge(16, 11)],
      expect: { rate: 25, cost: 59, p95: 38.25 },
    },
  ],
  ...NO_TEXT,
};

// ═════════════════════════ MÀN 23 · Một Luồng, Hai Chiều ═════════════════════════
// Hai vịnh nối bằng EO một làn (x 12..17, hàng 7) qua vách đá; phía Bắc có lối vòng dài (hàng 0–1). Mỏ Tây 60 kiện / phút.
// Ý (đề 19 · lưới Petri): hai luật cục bộ hợp lý ("đi đường ngắn nhất", "ô trống thì tiến") gặp nhau giữa eo → KẸT vĩnh viễn. Ba cách phá
// vòng chờ: (1) giữ khối TRƯỚC khi vào (đèn khối có hướng + tách làn ở vịnh để chỗ chờ không nằm trên đường ra), (2) bỏ vòng: luồng một
// chiều vòng qua lối Bắc, (3) bỏ dùng chung: hai tuyến riêng, mỗi tuyến một sà lan.

const L23_SRC: [number, number] = [1, 7];
const L23_W = 30;
const L23_H = 15;
const L23_TERRAIN = sea(L23_W, L23_H, 6, 23, [rock(12, 2, 17, 6), rock(12, 8, 17, 14)]);
const L23_PASS = 45;
const L23_OPT_RATE = 55;
const L23_OPT_COST = 90;
const L23_VAR_OPTS = ["55", "66", "76"];
const l23QuayW: Command[] = [...route([[2, 7], [4, 7]]), chest(5, 7, 0), dock(6, 7, 2, 0)];
/** một làn hai chiều suốt tuyến (bàn thử: hai sà lan không đèn) */
const l23Single: Command[] = [...l23QuayW, ...laneRoute([[7, 7], [22, 7]]), dock(23, 7, 0, 1)];
const l23Split = (chain: boolean): Command[] => [
  ...l23QuayW,
  ...laneRoute([[7, 7], [10, 7]], true, 0),
  signal(11, 7, 0, chain),
  ...laneRoute([[12, 7], [17, 7]]),
  signal(18, 7, 2, chain),
  ...laneRoute([[18, 8], [23, 8]], true, 3),
  dock(23, 7, 0, 1),
  ...laneRoute([[22, 7], [19, 7]], true, 2),
  ...laneRoute([[11, 6], [6, 6]], true, 1),
];
/** điều kiện kẹt mà bố cục phá: có đèn → giữ-và-chờ; không đèn mà có luồng một chiều → vòng chờ; còn lại → dùng chung */
function l23Breaks(layout: Command[]): "hold" | "circ" | "share" {
  if (K.countLayout(layout, KIND.SIGNAL) > 0) return "hold";
  if (layout.some((c) => c.k === "place" && c.kind === KIND.LANE && (c.p0 ?? 0) === 1)) return "circ";
  return "share";
}
/** không kẹt, không lỗi đường thuỷ mà vẫn thiếu: một sà lan chỉ chở ~31/phút (chơi thử mù đợt 3 — lời cũ luôn nói "vòng đỏ") */
function l23Few(r: number, layout: Command[]): (L2 & { short?: L2 }) | null {
  if (r >= L23_PASS || bargesOf(layout) >= 2) return null;
  // chưa có sà lan nào (chấm bố cục trống): nói "chưa có sà lan", không "0 sà lan chỉ chở được ~31 kiện/phút" (chơi thử mù đợt 5)
  if (bargesOf(layout) === 0) return issueText({ k: "nobarge" });
  const short = L(`${fmtVi(r)} kiện/phút: cần ≥ 2 sà lan tránh được nhau.`, `${fmt(r)}/min: you need ≥ 2 barges that can pass.`);
  return { short, ...L(
    `Chợ nhận ${fmtVi(r)} kiện/phút và không có kẹt, nhưng ${bargesOf(layout)} sà lan chỉ chở được ~31 kiện/phút trên tuyến này. Cần ít nhất 2 sà lan, và phải cho chúng tránh nhau: luồng một chiều khép vòng, đèn khối ở hai miệng eo, hoặc mỗi sà lan một tuyến riêng.`,
    `The market gets ${fmt(r)} crates/min with no jam, but ${nBarges(bargesOf(layout))} carry only ~31/min on this route. You need at least 2 barges — and a way for them to pass: a closed one-way loop, block signals at both mouths of the strait, or one private route per barge.`,
  ) };
}
export const L23: Level2 = {
  id: "onelane",
  n: 23,
  island: "thuylo",
  ruleset: 2,
  rs4: true,
  name: L("Một Luồng, Hai Chiều", "One Lane, Two Ways"),
  goal: L(
    `Mỏ phía tây xuất 60 kiện/phút. Một sà lan chỉ chở được ~31 kiện/phút. Bạn cần nhiều sà lan, nhưng eo giữa hai vách đá chỉ đủ chỗ cho một luồng. Hai sà lan gặp nhau giữa eo sẽ kẹt mãi. Giao cho chợ ≥ ${L23_PASS} kiện/phút.`,
    `The west quarry ships 60 crates/min; one barge carries only ~31. You need several barges — but the strait through the cliffs is ONE lane wide, and two barges meeting in it are stuck forever. The market needs ≥ ${L23_PASS}/min.`,
  ),
  band: L("Lớp 11 đến đại học (lưới Petri, khóa, kẹt)", "Grade 11 → university (Petri nets, locks, deadlock)"),
  W: L23_W,
  H: L23_H,
  terrain: L23_TERRAIN,
  pre: [crateSrc(L23_SRC[0], L23_SRC[1], 60), crateSink(24, 7)],
  tools: ["belt", "split", "chest", "lane", "oneway", "dockLoad", "dockUnload", "signal", "chain", "barge"],
  limits: { barge: 3, chest: 3, dockLoad: 2, dockUnload: 2 },
  splitModes: [SPLIT_MODE.RR],
  warm: 3 * MIN,
  win: 4 * MIN,
  gradeOpts: { warm: 3 * MIN, windows: 1, win: 4 * MIN, targets: [{ label: 0, item: ITEM.CRATE }] },
  axes: ["rate", "cost"],
  predict: {
    q: L(
      "Cho hai sà lan chạy chung một luồng hai chiều suốt tuyến, không có đèn. Sau 3 phút, chợ nhận mấy kiện mỗi phút?",
      "One two-way lane end to end, NO signals, two barges running. After 3 minutes, how many crates per minute reach the market?",
    ),
    options: opt("0", "15", "31", "62"),
    answer: "0",
  },
  bench: {
    note: L("Bàn thử có hai sà lan chạy chung một luồng hai chiều, không có đèn. Đếm số kiện chợ nhận trong phút thứ 4.", "Bench: one two-way lane, two barges, no signals; crates/min at the market in minute 4"),
    run: () => {
      const s = K.buildSim(L23);
      for (const c of [...l23Single, barge(8, 8), barge(22, 8)]) s.setup(c);
      s.run(3 * MIN);
      const e = s.entAt(24, 7);
      const a = s.got[e * 13 + ITEM.CRATE];
      s.run(MIN);
      return s.got[e * 13 + ITEM.CRATE] - a;
    },
    option: (v) => K.nearestOpt(opt("0", "15", "31", "62"), v),
    unit: L("(kiện / phút)", "(crates / min)"),
  },
  judge: ({ g, layout }) => {
    const r = crateRate(g);
    return {
      pass: r >= L23_PASS,
      opt: r >= L23_OPT_RATE && g.cost <= L23_OPT_COST,
      lines: [
        L(`Phút chợ nhận ít hàng nhất: ${fmtVi(r)} kiện/phút (cần ≥ ${L23_PASS})`, `Market got ${fmt(r)} crates/min in its worst minute (need ≥ ${L23_PASS})`),
        L(
          `${bargesOf(layout)} sà lan · ${K.countLayout(layout, KIND.SIGNAL)} đèn · vật tư C = ${g.cost} (★2: ≥ ${L23_OPT_RATE}/phút với C ≤ ${L23_OPT_COST})`,
          `${nBarges(bargesOf(layout))} · ${K.countLayout(layout, KIND.SIGNAL)} signals · materials C = ${g.cost} (★2: ≥ ${L23_OPT_RATE}/min with C ≤ ${L23_OPT_COST})`,
        ),
      ],
    };
  },
  stars: {
    pass: L(`Chợ nhận ≥ ${L23_PASS} kiện mỗi phút, không kẹt`, `Market ≥ ${L23_PASS} crates every minute, no jam`),
    opt: L(`Giao ≥ ${L23_OPT_RATE} kiện/phút với C ≤ ${L23_OPT_COST} (luồng càng dài càng tốn vật tư)`, `≥ ${L23_OPT_RATE}/min with materials C ≤ ${L23_OPT_COST} (long lanes cost materials)`),
    insight: L("Mỏ xuất 90 kiện/phút. Đoán xem hệ thống của bạn giao được mấy kiện mỗi phút.", "Quarry at 90/min: predict your layout's output"),
  },
  why: ({ g, layout }) => {
    const r = crateRate(g);
    const sig = K.countLayout(layout, KIND.SIGNAL);
    if (r < L23_PASS)
      return whyWater(L23, layout) ?? l23Few(r, layout) ?? L(
        `Chợ chỉ nhận ${fmtVi(r)} kiện/phút. Sà lan không kẹt hẳn nhưng chờ nhau (chờ ô, chờ đèn) quá lâu ở đoạn dùng chung. Cho sà lan giữ cả eo trước khi vào (đèn), làm luồng một chiều khép vòng, hoặc tách tuyến riêng.`,
        `Only ${fmt(r)} crates/min. The barges aren't fully jammed, but they wait on each other (for tiles or signals) too long on the shared stretch. Book the strait before entering (signals), close a one-way loop, or split into separate routes.`,
      );
    return L(
      sig
        ? `${fmtVi(r)} kiện/phút. Đèn có hướng giữ cả eo cho sà lan trước khi nó vào. Hãy hình dung eo là một "token" trong lưới Petri. Mỗi lúc chỉ một sà lan giữ token đó. Chỗ chờ ở vịnh nằm ngoài đường ra, nên không còn vòng chờ.`
        : `Giao ${fmtVi(r)} kiện/phút mà không cần đèn. Với luồng một chiều (hoặc tuyến riêng), sà lan đi cùng chiều nên không có vòng chờ. Cách này cần luồng dài hơn hoặc thêm bến.`,
      sig
        ? `${fmt(r)} crates/min. Directional signals book the whole strait before a barge enters: the strait is a Petri-net token held by one barge at a time, and the waiting spots in the bays are off the exit path — no circular wait.`
        : `${fmt(r)} crates/min with no signals: one-way lanes (or separate routes) keep every barge moving the same way, so a circular wait can't form — paid for with longer lanes or extra docks.`,
    );
  },
  formula: { vi: "kẹt ⇔ vòng chờ · đèn = giữ khối trước khi vào (token) · một chiều = bỏ vòng", en: "deadlock ⇔ circular wait · signal = hold the block before entering (token) · one-way = break the cycle" },
  hintOf: ({ g, layout }) => waterHint(L23, layout) ?? l23Few(crateRate(g), layout),
  hint: L(
    "Đèn chỉ chặn sà lan đi theo chiều mũi tên. Đặt một đèn ở mỗi miệng eo. Xoay mũi tên vào eo. Dùng luồng một chiều để tách lối vào và lối ra ở vịnh. Sà lan chờ đèn sẽ không chắn đường sà lan đang ra.",
    "A signal only stops barges moving WITH its arrow: one at each mouth, arrows pointing into the strait. In each bay split the in- and out-lanes (one-way) so a barge waiting at a red light never sits on the path of one coming out.",
  ),
  variant2: {
    label: L("Mỏ tăng lên 90 kiện/phút", "Quarry up to 90/min"),
    desc: L("Mỏ xuất 90 kiện/phút. Với eo, đèn và số sà lan hiện có, bạn theo kịp không?", "The quarry ships 90/min. Can your strait, signals and fleet keep up?"),
    mods: { params: [{ k: "param", x: L23_SRC[0], y: L23_SRC[1], p1: per(90) }] },
    q: L("Mỏ xuất 90 kiện/phút. Tuyến của bạn giao được mấy kiện mỗi phút?", "Quarry at 90/min. How many crates/min does YOUR layout deliver?"),
    options: opt(...L23_VAR_OPTS),
    answerOf: ({ g }) => K.nearestWithin(opt(...L23_VAR_OPTS), crateRate(g), 4),
    why: {
      q: L("Vì sao thêm hàng mà chợ không nhận thêm?", "Why does more supply not raise deliveries?"),
      options: [
        { id: "a", label: "Đội sà lan và eo giới hạn lượng giao (sức chở ÷ chu kỳ). Mỏ vẫn đủ hàng / The bottleneck is the fleet / strait (capacity ÷ cycle), not the quarry" },
        { id: "b", label: "Kho ở bến đầy làm mỏ dừng hẳn / The quay store is full so the quarry stops for good" },
        { id: "c", label: "Hàng càng nhiều, đèn đỏ càng lâu / Signals stay red longer with more cargo" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L(
      "Bài áp dụng. Hai luồng xử lý (thread) đều cần khóa A và khóa B. Luồng 1 lấy A rồi chờ B. Luồng 2 lấy B rồi chờ A. Cách nào chắc chắn xử lý được kẹt?",
      "Transfer: two threads both need locks A and B; thread 1 takes A then waits for B, thread 2 takes B then waits for A. Which fix SURELY ends the deadlock?",
    ),
    options: [
      { id: "order", label: "Các luồng đều lấy khóa cùng thứ tự (A trước B) / Every thread takes the locks in the same order (A before B)" },
      { id: "sleep", label: "Cho luồng 2 ngủ 1 ms / Let thread 2 sleep 1 ms" },
      { id: "fast", label: "Dùng máy nhanh hơn / A faster CPU" },
    ],
    answer: "order",
  },
  deep: {
    label: L("Bốn điều kiện kẹt (Coffman)", "The four deadlock conditions (Coffman)"),
    goal: L(
      `Chỉ kẹt khi đủ bốn điều kiện. Mỗi tài nguyên dùng chung chỉ một bên được giữ. Có giữ-và-chờ. Tài nguyên đã giữ thì không giành lại được. Cuối cùng là vòng chờ. Hãy dựng tuyến giao ≥ ${L23_PASS} kiện/phút. Chọn điều kiện mà bạn đã phá. Trò chơi sẽ kiểm tra theo cách bạn bố trí.`,
      `A deadlock needs ALL four conditions: exclusive sharing, hold-and-wait, no preemption, circular wait. Build a layout with ≥ ${L23_PASS} crates/min, then name the condition YOUR layout breaks (checked against the layout itself).`,
    ),
    kind: "quiz",
    quiz: [
      {
        id: "breaks",
        q: L("Cách bạn bố trí phá được điều kiện nào?", "Which condition does your layout break?"),
        options: [
          { id: "hold", label: "Giữ-và-chờ: đèn giữ cả khối trước khi sà lan vào / Hold-and-wait: signals book the block before entering" },
          { id: "circ", label: "Vòng chờ: luồng một chiều cho mọi sà lan đi cùng chiều / Circular wait: one-way lanes" },
          { id: "share", label: "Dùng chung: mỗi tuyến chỉ có một sà lan, không chung luồng / Sharing: one barge per private route" },
        ],
      },
    ],
    evaluate: ({ layout, answers }: DeepCtx) => {
      const r = K.runContract(L23, layout);
      const v = r.g ? crateRate(r.g) : 0;
      const want = l23Breaks(layout);
      return {
        ok: v >= L23_PASS && answers?.breaks === want,
        lines: [L(`${fmtVi(v)} kiện/phút (cần ≥ ${L23_PASS})`, `${fmt(v)} crates/min (need ≥ ${L23_PASS})`)],
      };
    },
    solution: L(
      "Đèn phá giữ-và-chờ: giữ cả khối rồi mới vào. Luồng một chiều phá vòng chờ. Tuyến riêng bỏ việc dùng chung. Nếu có cả đèn và luồng một chiều, đèn quyết định đáp án.",
      "Signals → no hold-and-wait (take the whole block, then enter). One-way → no circular wait. Private routes → no sharing. If a layout has both signals and one-way lanes, the signals are what decides.",
    ),
  },
  refs: [
    { id: "signals", name: L("Đèn khối ở hai miệng eo + tách luồng ở vịnh · 2 sà lan", "Block signals at both mouths + split bay lanes · 2 barges"), layout: [...l23Split(false), barge(8, 5), barge(9, 5)], expect: { rate: 57.75, cost: 77, p95: 40.25 } },
    {
      id: "loop",
      name: L("Luồng một chiều vòng qua lối bắc · 3 sà lan · không đèn", "One-way loop via the north passage · 3 barges · no signals"),
      layout: [...l23QuayW, ...laneRoute([[7, 7], [22, 7]], true, 0), dock(23, 7, 0, 1), ...laneRoute([[23, 6], [23, 1], [6, 1], [6, 6]], true, 1), barge(8, 8), barge(10, 8), barge(20, 8)],
      expect: { rate: 60, cost: 99, p95: 22.7 },
    },
    {
      id: "twolines",
      name: L("Hai tuyến riêng (qua eo và qua lối bắc) · mỗi tuyến 1 sà lan", "Two private routes (strait + north) · one barge each"),
      layout: [
        ...route([[2, 7], [2, 7]], 0),
        place(3, 7, KIND.SPLIT, 0),
        ...route([[4, 7], [4, 7]], 0),
        chest(5, 7, 0),
        dock(6, 7, 2, 0),
        ...route([[3, 6], [3, 2], [4, 2]]),
        chest(5, 2, 0),
        dock(6, 2, 2, 0),
        ...laneRoute([[7, 7], [22, 7]]),
        dock(23, 7, 0, 1),
        barge(8, 8),
        ...laneRoute([[7, 2], [7, 1], [23, 1], [23, 4]]),
        dock(23, 5, 0, 1),
        place(24, 5, KIND.CHEST, 1, 24),
        ...route([[24, 6], [24, 6]], 1),
        barge(8, 2),
      ],
      expect: { rate: 57, cost: 124 },
    },
  ],
  ...NO_TEXT,
};

// ═════════════════════════ MÀN 24 · Đội Sà Lan Ba Đảo ═════════════════════════
// Mỏ A (bờ Tây Bắc, 36 / phút, xa chợ), mỏ B (đảo nhỏ giữa vịnh, 24 / phút, gần chợ), chợ C (bờ Đông). Tối đa 3 sà lan.
// Ý (đề 23–24 · điều độ): bộ điều độ có sẵn là HEURISTIC tham lam ("bến gần nhất, tránh bến đã có sà lan nhắm tới"). Trên một vòng chung
// nó dồn cả đội về mỏ gần (B) và để mỏ xa (A) ứ hàng — 3 sà lan chỉ giao 24 / phút. Cận trên do bộ giải LP tính từ chu kỳ từng tuyến
// (60 / phút); người chơi tự GÁN TUYẾN bằng mạng luồng riêng để tới gần cận đó. Khoảng cách LP (số sà lan liên tục) ↔ nghiệm nguyên.

const L24_A: [number, number] = [1, 3];
const L24_B: [number, number] = [14, 13];
/** quãng bến A (6,3) → bến chợ (23,7) và bến B (17,13) → bến chợ (23,9) trên tuyến hai chiều tham chiếu */
const L24_A_LEN = 21;
const L24_B_LEN = 10;
const L24_PASS = 45;
const L24_OPT = 57;
const L24_VAR_OPTS = ["60", "72", "81"];
/**
 * cận trên LP (kiện / phút) với `n` sà lan: max xA + xB, xA ≤ sA, xB ≤ sB, xA ≤ rA·nA, xB ≤ rB·nB, nA + nB ≤ n (nA, nB ≥ 0 thực) —
 * rA, rB = thông lượng một sà lan trên tuyến (chu kỳ khi kho đủ hàng)
 */
export function l24Bound(n: number, sA = 36, sB = 24) {
  const rA = shuttleRate(L24_A_LEN);
  const rB = shuttleRate(L24_B_LEN);
  const r = simplex(
    [1, 1, 0, 0],
    [
      [1, 0, 0, 0],
      [0, 1, 0, 0],
      [1, 0, -rA, 0],
      [0, 1, 0, -rB],
      [0, 0, 1, 1],
    ],
    [sA, sB, 0, 0, n],
  );
  return { value: r.value, nA: r.x[2], nB: r.x[3], price: r.dual[4], rA, rB };
}
const l24SB = (mode?: string) => (mode === "variant" ? 48 : 24);
const l24QuayA: Command[] = [...route([[2, 3], [4, 3]]), chest(5, 3, 0), dock(6, 3, 2, 0)];
const l24QuayB: Command[] = [...route([[15, 13], [15, 13]], 0), chest(16, 13, 0), dock(17, 13, 2, 0)];
/** bến dỡ riêng của tuyến A (kho đổ xuống chợ) / của tuyến B */
const l24DropA: Command[] = [dock(23, 7, 0, 1), place(24, 7, KIND.CHEST, 1, 24)];
const l24DropB: Command[] = [dock(23, 9, 0, 1), place(24, 9, KIND.CHEST, 3, 24)];
const l24ShuttleA: Command[] = [...laneRoute([[7, 3], [22, 3], [22, 7]]), ...l24DropA];
const l24ShuttleB: Command[] = [...laneRoute([[18, 13], [23, 13], [23, 10]]), ...l24DropB];
/** vòng một chiều riêng của mỏ A: bến A → Đông theo hàng 3 → xuống bến dỡ (23,7) → về Tây theo hàng 7 → lên bến A */
const l24LoopA: Command[] = [...laneRoute([[7, 3], [23, 3], [23, 6]], true, 1), ...l24DropA, ...laneRoute([[22, 7], [6, 7], [6, 4]], true, 3)];
/** vòng chung một chiều qua A → chợ → B (bàn thử: điều độ tham lam) */
const l24Ring: Command[] = [
  ...l24QuayA,
  ...l24QuayB,
  ...laneRoute([[7, 3], [23, 3], [23, 7]], true, 1),
  dock(23, 8, 0, 1),
  ...laneRoute([[23, 9], [23, 13], [18, 13]], true, 2),
  ...laneRoute([[17, 12], [17, 10], [6, 10], [6, 4]], true, 3),
  barge(8, 4),
  barge(12, 4),
  barge(16, 4),
];
/**
 * Chơi thử mù đợt 5, màn 24: người chơi kéo HAI tuyến (mỗi mỏ một luồng) nhưng cả hai cùng vào MỘT bến dỡ trước chợ (chợ chỉ giáp nước
 * một mặt) → hai tuyến chạm nhau thành một mạng chung, bộ điều độ tham lam dồn cả đội về mỏ B → 24 kiện/phút. Không có lỗi tĩnh / kẹt
 * nên thẻ kết quả chỉ lặp gợi ý chung "làm mạng luồng riêng" — người chơi tưởng mình đã làm đúng. Nhận ra mạng chung (một sà lan tới
 * được ≥ 2 bến bốc) và chỉ ô hai tuyến gặp nhau (bến dỡ chung). Chỉ là chữ: luật / số đo không đổi.
 */
function l24Herd(r: number, layout: Command[]): WaterHint | null {
  if (r >= L24_PASS) return null;
  try {
    const s = K.buildSim(L24);
    for (const c of layout) s.setup(c);
    const { m, ents } = simMap(s);
    const loads = ents.filter((e) => e.kind === KIND.DOCK && e.p0 === 0);
    const drops = ents.filter((e) => e.kind === KIND.DOCK && e.p0 === 1);
    const barges = ents.filter((e) => e.kind === KIND.BARGE);
    if (loads.length < 2 || barges.length < 2) return null;
    const cell = (e: { x: number; y: number }) => e.y * m.W + e.x;
    const shared = barges.some((b) => {
      const R = reachFrom(m, b.x, b.y);
      return loads.filter((d) => R.has(cell(d))).length >= 2;
    });
    if (!shared) return null;
    // chỗ hai tuyến gặp nhau: bến dỡ mà từ ≥ 2 bến bốc đều tới được
    const meet = drops.find((d) => loads.filter((l) => reachFrom(m, l.x, l.y).has(cell(d))).length >= 2);
    return {
      short: L("Hai tuyến chạm nhau: sà lan dồn về mỏ B, mỏ A ứ hàng.", "Your routes touch: barges crowd to B, A piles up."),
      ...L(
        `Hai tuyến của bạn chạm nhau${meet ? " ở bến dỡ chung (vòng vàng)" : ""} nên thành MỘT mạng luồng. Trên mạng chung, bộ điều độ tham lam dồn mọi sà lan về mỏ B gần chợ, mỏ A ứ hàng (chợ chỉ nhận ${fmtVi(r)} kiện/phút). Tách thành hai mạng không chạm nhau, mỗi mạng một bến dỡ riêng. Chợ chỉ giáp nước một mặt: đặt kho đệm ở ô bờ ngay trên hoặc dưới chợ, mũi tên kho chỉ vào chợ, rồi cho bến dỡ thứ hai quay vào kho đó.`,
        `Your two routes touch${meet ? " at the shared unloading dock (amber ring)" : ""}, so they form ONE lane network. On a shared network the greedy dispatcher sends every barge to quarry B, near the market, while A piles up (the market gets only ${fmt(r)} crates/min). Split them into two networks that never touch, each with its own unloading dock. The market has one water side only: put a buffer on the shore tile just above or below the market, arrow into the market, and face the second unloading dock at it.`,
      ),
      ...(meet ? { at: { x: meet.x, y: meet.y } } : {}),
    };
  } catch {
    return null;
  }
}
export const L24: Level2 = {
  id: "fleet",
  n: 24,
  island: "thuylo",
  ruleset: 2,
  rs4: true,
  name: L("Đội Sà Lan Ba Đảo", "A Fleet for Three Islands"),
  goal: L(
    `Mỏ A ở phía tây bắc, xa chợ, xuất 36 kiện/phút. Mỏ B trên đảo nhỏ gần chợ, xuất 24 kiện/phút. Bạn có tối đa 3 sà lan. Bộ điều độ có sẵn dùng một quy tắc đơn giản. Nó chọn bến gần nhất mà chưa có sà lan khác chạy tới. Bộ giải LP tính mức giao tối đa theo lý thuyết. Hãy giao cho chợ ≥ ${L24_PASS} kiện/phút.`,
    `Quarry A (north-west) ships 36 crates/min but is far from the market; quarry B (a small island) ships 24 and is close. You have at most 3 barges. The built-in dispatcher is greedy: nearest dock, avoiding docks another barge is heading for. An LP solver computes the theoretical ceiling. The market needs ≥ ${L24_PASS}.`,
  ),
  band: L("Đại học (điều độ, LP, tham lam và tối ưu)", "University (dispatching, LP, greedy vs optimal)"),
  W: 30,
  H: 17,
  terrain: sea(30, 17, 6, 23, [spit(13, 11, 16, 15)]),
  pre: [crateSrc(L24_A[0], L24_A[1], 36), crateSrc(L24_B[0], L24_B[1], 24), crateSink(24, 8)],
  tools: ["belt", "chest", "lane", "oneway", "dockLoad", "dockUnload", "signal", "barge"],
  limits: { barge: 3, chest: 4, dockLoad: 3, dockUnload: 3 },
  splitModes: [SPLIT_MODE.RR],
  warm: 3 * MIN,
  win: 4 * MIN,
  gradeOpts: { warm: 3 * MIN, windows: 1, win: 4 * MIN, targets: [{ label: 0, item: ITEM.CRATE }] },
  axes: ["rate", "cost"],
  predict: {
    q: L(
      "Luồng một chiều khép vòng qua mỏ A, chợ rồi mỏ B. Ba sà lan chạy chung vòng này. Bộ điều độ tham lam tự chọn bến. Chợ nhận được bao nhiêu kiện mỗi phút?",
      "One one-way ring passes quarry A, the market, then quarry B. Three barges share it and the greedy dispatcher picks their docks. How many crates/min reach the market?",
    ),
    options: opt("24", "48", "60"),
    answer: "24",
  },
  bench: {
    note: L("Trên bàn thử, ba sà lan dùng chung vòng A → chợ → B và chờ đầy hàng mới rời bến. Bộ điều độ tham lam chọn bến. Đếm số kiện chợ nhận mỗi phút.", "Bench: shared ring A → market → B, three wait-until-full barges, greedy dispatch; crates/min at the market"),
    run: () => Math.round(crateRate(K.runContract(L24, l24Ring).g!)),
    option: (v) => K.nearestOpt(opt("24", "48", "60"), v),
    unit: L("(kiện / phút)", "(crates / min)"),
  },
  judge: ({ g, layout, mode }) => {
    const r = crateRate(g);
    const n = bargesOf(layout);
    const b = l24Bound(Math.max(1, n), 36, l24SB(mode));
    const pct = b.value > 0 ? (100 * r) / b.value : 0;
    return {
      pass: r >= L24_PASS,
      opt: r >= L24_OPT,
      lines: [
        L(`Chợ nhận ${fmtVi(r)} kiện/phút (cần ≥ ${L24_PASS}) · ${n} sà lan`, `Market ${fmt(r)} crates/min (need ≥ ${L24_PASS}) · ${nBarges(n)}`),
        L(
          `Với ${n} sà lan, LP tính mức tối đa là ${fmtVi(b.value)} (nA = ${fmtVi(b.nA)}, nB = ${fmtVi(b.nB)}) · đạt ${Math.round(pct)}% · vật tư C = ${g.cost}`,
          `LP ceiling with ${nBarges(n)}: ${fmt(b.value)} (nA = ${fmt(b.nA)}, nB = ${fmt(b.nB)}) → ${Math.round(pct)} % reached · materials C = ${g.cost}`,
        ),
      ],
    };
  },
  stars: {
    pass: L(`Chợ nhận ≥ ${L24_PASS} kiện mỗi phút`, `Market ≥ ${L24_PASS} crates every minute`),
    opt: L(`Giao ≥ ${L24_OPT} kiện/phút, gần mức tối đa 60 theo LP`, `≥ ${L24_OPT}/min — close to the LP ceiling of 60`),
    insight: L("Mỏ B tăng lên 48 kiện/phút. Đoán xem hệ thống của bạn giao được bao nhiêu kiện mỗi phút.", "Quarry B rises to 48/min: predict your layout's output"),
  },
  why: ({ g, layout, mode }) => {
    const r = crateRate(g);
    const n = bargesOf(layout);
    const b = l24Bound(Math.max(1, n), 36, l24SB(mode));
    if (r < L24_PASS)
      return whyWater(L24, layout) ?? l24Herd(r, layout) ?? L(
        `Chỉ giao được ${fmtVi(r)} kiện/phút. Khi sà lan dùng chung mạng luồng, bộ điều độ tham lam dồn cả đội về mỏ B vì gần hơn. Mỏ A ứ hàng. Bến bốc trên luồng chính còn chắn đường sà lan phía sau. Hãy tự chia tuyến, mỗi mỏ một mạng luồng riêng. Mạng nào có từ 2 sà lan trở lên thì làm luồng một chiều khép vòng.`,
        `Only ${fmt(r)} crates/min. On one shared network the greedy dispatcher herds every barge to the near quarry (B) while A piles up — and a loading dock on the main line blocks the barges behind it. Assign routes yourself: one lane network per quarry, and a one-way loop wherever a network carries 2+ barges.`,
      );
    return L(
      `${fmtVi(r)} kiện/phút với ${n} sà lan, đạt ${Math.round((100 * r) / Math.max(1, b.value))}% mức tối đa theo LP (${fmtVi(b.value)}). LP cho phép tính "phần lẻ của sà lan" (nA = ${fmtVi(b.nA)}, nB = ${fmtVi(b.nB)}). Thực tế phải làm tròn vì sà lan tính theo chiếc. Theo giá bóng, thêm 1 sà lan sẽ giao thêm ${fmtVi(b.price)} kiện/phút.`,
      `${fmt(r)} crates/min with ${nBarges(n)} — ${Math.round((100 * r) / Math.max(1, b.value))} % of the LP ceiling (${fmt(b.value)}). The LP may use "fractional barges" (nA = ${fmt(b.nA)}, nB = ${fmt(b.nB)}); real barges come whole, so you round. The shadow price says what one more barge is worth: ${fmt(b.price)} crates/min.`,
    );
  },
  formula: "max xA + xB · xA ≤ 36, xB ≤ 24, xA ≤ rA·nA, xB ≤ rB·nB, nA + nB ≤ n",
  hintOf: ({ g, layout }) => waterHint(L24, layout) ?? l24Herd(crateRate(g), layout),
  hint: L(
    "Ở mỗi mỏ, kéo băng tải đến kho rồi đặt bến bốc. Gần chợ, đặt bến dỡ hướng vào kho cấp hàng thẳng cho chợ hoặc hướng thẳng vào chợ. Làm mạng luồng riêng cho từng mỏ. Nếu 2 sà lan dùng chung một mạng, hãy làm luồng một chiều khép vòng để tránh kẹt như màn trước.",
    "At each quarry: belt → store → loading dock. Near the market put an unloading dock facing a store that feeds the market (or the market itself). Give each quarry its own lane network; two barges on one network need a one-way loop, or they jam as in the last level.",
  ),
  variant2: {
    label: L("Mỏ B tăng lên 48 kiện/phút", "Quarry B up to 48/min"),
    desc: L("Mỏ B tăng gấp đôi lượng hàng, lên 48 kiện/phút. Sà lan tuyến B có chở kịp không?", "Quarry B doubles to 48 crates/min. Can route B's barge keep up?"),
    mods: { params: [{ k: "param", x: L24_B[0], y: L24_B[1], p1: per(48) }] },
    q: L("Mỏ B xuất 48 kiện/phút. Bạn giao được bao nhiêu kiện mỗi phút?", "Quarry B at 48/min. How many crates/min does YOUR layout deliver?"),
    options: opt(...L24_VAR_OPTS),
    answerOf: ({ g }) => K.nearestWithin(opt(...L24_VAR_OPTS), crateRate(g), 4),
    why: {
      q: L("Khi mỏ B có thêm hàng, ràng buộc nào của LP giới hạn lượng hàng chở được trên tuyến B?", "With quarry B richer, which LP constraint binds on route B?"),
      options: [
        { id: "a", label: "Sức chở của đội sà lan tuyến B (xB ≤ rB·nB ≈ 45 mỗi sà lan). Muốn chở thêm hàng từ B thì phải thêm sà lan cho tuyến B / Route B's fleet capacity (xB ≤ rB·nB ≈ 45 per barge): more B cargo needs more barges on B" },
        { id: "b", label: "Lượng hàng mỏ A xuất (xA ≤ 36) / Quarry A's supply (xA ≤ 36)" },
        { id: "c", label: "Bến dỡ quá tải / The unloading dock is overloaded" },
      ],
      answer: "a",
    },
    formula: "xB ≤ min(48, rB·nB) · rB = 12 ÷ (2·10 ÷ 2 + 6) s × 60 = 45",
  },
  transfer: {
    q: L(
      "Bài áp dụng. Mỗi xe tuyến 1 chở được 30 người/giờ. Tuyến này cần chở 45 người/giờ. Mỗi xe tuyến 2 chở được 60 người/giờ. Tuyến này cần chở 30 người/giờ. Bạn có 2 xe. Theo LP, chia 1,5 + 0,5 xe là đủ. Xe phải tính theo chiếc. Chia xe thế nào để chở được nhiều người nhất?",
      "Transfer: two bus routes — route 1 moves 30 people/h per bus (demand 45), route 2 moves 60/h per bus (demand 30). You have 2 buses; the LP says 1.5 + 0.5 buses is enough. Buses come whole: what carries the most?",
    ),
    options: [
      { id: "share", label: "Một xe chỉ chạy tuyến 1, xe kia luân phiên chạy cả hai tuyến / One bus fixed on route 1, the other alternating both" },
      { id: "fixed", label: "Mỗi tuyến có một xe riêng / One fixed bus per route" },
      { id: "both1", label: "Cả hai xe chạy tuyến 1 / Both buses on route 1" },
    ],
    answer: "share",
  },
  deep: {
    label: L("Giá bóng của một sà lan", "The shadow price of a barge"),
    goal: L(
      "LP tính xem thêm một sà lan thì giao thêm được bao nhiêu kiện/phút. Đó là giá bóng của ràng buộc nA + nB ≤ n. Với 1 sà lan, giá bóng là bao nhiêu? Sau đó, hãy bố trí 3 sà lan để giao ≥ 58 kiện/phút, gần mức tối đa 60.",
      "The LP tells what one more barge is worth in crates/min (the shadow price of nA + nB ≤ n). With 1 barge, what is it? Then build a 3-barge layout reaching ≥ 58 crates/min (close to the 60 ceiling).",
    ),
    kind: "quiz",
    quiz: [{ id: "price", q: L("Khi n = 1, giá bóng của một sà lan là bao nhiêu?", "A barge's shadow price at n = 1?"), options: opt("0", "27", "45") }],
    evaluate: ({ layout, answers }: DeepCtx) => {
      const r = K.runContract(L24, layout);
      const v = r.g ? crateRate(r.g) : 0;
      const p = l24Bound(1).price;
      const want = K.nearestOpt(opt("0", "27", "45"), p);
      return {
        ok: answers?.price === want && v >= 58,
        lines: [L(`Bạn giao được ${fmtVi(v)} kiện/phút (cần ≥ 58)`, `Layout ${fmt(v)} crates/min (need ≥ 58)`)],
      };
    },
    solution: L(
      "Khi n = 1, LP ưu tiên tuyến B vì gần chợ, mỗi chuyến mất ít thời gian hơn. Cần 0,53 sà lan để chở hết hàng ở B. Phần còn lại chạy tuyến A. Sà lan thứ hai chạy tuyến A và giao thêm 12 ÷ 27 s × 60 ≈ 27 kiện/phút. Với ba sà lan, cho 2 sà lan chạy vòng một chiều riêng của A và 1 sà lan chạy tuyến B. Tổng cộng đạt 60.",
      "At n = 1 the LP serves route B first (short, fast cycles) until B runs dry (0.53 of a barge) and spends the rest on A — so the next barge is worth one barge's rate on route A: 12 ÷ 27 s × 60 ≈ 27 crates/min. With three barges: a private one-way loop with 2 barges for A plus 1 barge on B reaches 60.",
    ),
  },
  refs: [
    { id: "shuttles", name: L("Hai tuyến riêng, đều đi hai chiều · 1 + 1 sà lan", "Two private two-way routes · 1 + 1 barges"), layout: [...l24QuayA, ...l24QuayB, ...l24ShuttleA, ...l24ShuttleB, barge(8, 4), barge(18, 14)], expect: { rate: 51, cost: 117 } },
    { id: "loop2", name: L("Vòng một chiều riêng cho A (2 sà lan) + tuyến B (1 sà lan)", "Private one-way loop for A (2 barges) + route B (1 barge)"), layout: [...l24QuayA, ...l24QuayB, ...l24LoopA, ...l24ShuttleB, barge(8, 4), barge(12, 4), barge(18, 14)], expect: { rate: 60, cost: 147, p95: 32.05 } },
    { id: "loop1", name: L("Vòng một chiều cho A (1 sà lan) + tuyến B (1 sà lan)", "One-way loop for A (1 barge) + route B (1 barge)"), layout: [...l24QuayA, ...l24QuayB, ...l24LoopA, ...l24ShuttleB, barge(8, 4), barge(18, 14)], expect: { rate: 51, cost: 137 } },
  ],
  ...NO_TEXT,
};

// ───────────── danh mục ─────────────

export const LEVELS4: Level2[] = [L22, L23, L24];
export const ISLANDS4: { id: Island; name: L2; levels: string[] }[] = [{ id: "thuylo", name: L("Vịnh Thuỷ Lộ", "Waterway Bay"), levels: ["bargeclock", "onelane", "fleet"] }];
