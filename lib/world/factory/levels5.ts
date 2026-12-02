/**
 * Quần đảo Mạch Nguồn — màn 25–27 (Giai đoạn 3 · B5, BỘ LUẬT 5: Trạm Kinh Tuyến — cửa phóng theo cửa sổ, bệ đón, bão từ). Đặc tả:
 * RESEARCH_CODEX.md §3 ("Trạm Kinh Tuyến": cửa sổ vận chuyển, dung lượng tải, mạng có dự phòng), §7 (giai đoạn 3 "Endgame liên vùng":
 * thử thách Pareto, lịch vận tải), đề 23–24 (kế hoạch tốt theo trung bình mà mong manh; seed giữ kín). PLAN.md mục "B5".
 * Cùng khuôn màn 13–24: dự đoán có BÀN THỬ trên lõi thật → chấm LẠNH → 3 sao độc lập → câu chuyển giao → bài Sâu → ≥ 3 lời giải tham
 * chiếu khác cấu trúc (test đối chiếu số đo, tests/world/factoryLevels5.test.ts).
 *
 * KHÔNG import levels2 lúc chạy (chỉ kiểu): levels2 gọi `bindLevels5` trao hàm chấm — phụ thuộc một chiều như levels3 / levels4.
 */
import { ITEM, KIND, LAUNCH_SPEC, SPLIT_MODE, TPS, launchRate, type Dir, type L2 } from "./defs";
import type { Command } from "./sim";
import type { Grade } from "./grading";
import type { Choice, PreEnt, TerrainRect } from "./levels";
import type { DeepCtx, Island, Level2, RefSolution, Scenario } from "./levels2";
import type * as L2M from "./levels2";
import type { Rs5Fault } from "./rs5";
import { place, route } from "./layoutKit";

type Kit = Pick<typeof L2M, "runContract" | "countLayout" | "nearestWithin" | "nearestOpt" | "buildSim">;
let K: Kit;
/** levels2 trao hàm chấm / tiện ích (gọi một lần khi nạp levels2) */
export function bindLevels5(kit: Kit) {
  K = kit;
}

const SEC = TPS;
const MIN = 60 * TPS;
const per = (perMin: number) => perMin * 60;
const fmt = (v: number) => (Math.round(v * 10) / 10).toString();
const fmtVi = (v: number) => fmt(v).replace(".", ",");
const L = (vi: string, en: string): L2 => ({ vi, en });
const opt = (...ids: string[]): Choice[] => ids.map((id) => ({ id, label: id }));
const NO_TEXT = { explain: L("", ""), star3: L("", "") };
const lock = (kind: PreEnt["kind"], x: number, y: number, dir: Dir, p0 = 0, p1 = 0, p2 = 0): PreEnt => ({ kind, x, y, dir, p0, p1, p2, locked: true });
const quarry5 = (x: number, y: number, perMin: number, dir: Dir = 0) => lock(KIND.SOURCE, x, y, dir, ITEM.CRATE, per(perMin));
const crateSink = (x: number, y: number, label = 0) => lock(KIND.SINK, x, y, 0, ITEM.CRATE, label);
const rate5 = (g: Grade, label = 0) => g.sinks.find((s) => s.label === label)?.minPerMin ?? 0;
/** cửa phóng (cỡ 0 thường / 1 lớn, pha giây) và bệ đón */
export const launch = (x: number, y: number, dir: Dir, big = false, phase = 0): Command => place(x, y, KIND.LAUNCH, dir, big ? 1 : 0, phase);
export const catcher = (x: number, y: number, dir: Dir): Command => place(x, y, KIND.CATCH, dir);
const launchesOf = (layout: Command[], big?: boolean) => (big === undefined ? K.countLayout(layout, KIND.LAUNCH) : K.countLayout(layout, KIND.LAUNCH, big ? 1 : 0));
const catchesOf = (layout: Command[]) => K.countLayout(layout, KIND.CATCH);
const RATE_S = launchRate(0);
const RATE_B = launchRate(1);
const PER_S = LAUNCH_SPEC[0].period;
const PER_B = LAUNCH_SPEC[1].period;

/** nền đất cả bản đồ (cao 1) + các dải "vực gió" (nước, đáy 0) + đất thêm */
function station(W: number, H: number, voids: TerrainRect[], extra: TerrainRect[] = []): TerrainRect[] {
  return [{ x0: 0, y0: 0, x1: W - 1, y1: H - 1, h: 1 }, ...voids.map((v) => ({ ...v, water: true, h: 0 })), ...extra];
}
const land = (x0: number, y0: number, x1: number, y1: number): TerrainRect => ({ x0, y0, x1, y1, water: false, land: true, h: 1 });

// ═════════════════════════ MÀN 25 · Rẻ Hay Nhiều? ═════════════════════════
// Bãi đá phía Tây xuất 120 kiện / phút; cảng Kinh Tuyến bên kia vực gió 8 ô. Cửa thường 6 kiện / 6 s (60 / phút), cửa lớn 15 kiện / 10 s
// (90 / phút). Ý: thông lượng = N ÷ P (cửa lớn chở 2,5 lần mỗi lượt nhưng chỉ giao 1,5 lần), và KHÔNG có thiết kế tốt nhất — chỉ có thiết kế
// KHÔNG BỊ TRỘI (đường biên Pareto chi phí ↔ thông lượng). ★2 = không lời giải tham chiếu nào vừa rẻ hơn vừa giao nhiều hơn (hoặc bằng).

const L25_SRC: [number, number] = [1, 5];
const L25_PASS = 58;
const L25_VAR_OPTS = ["60", "90", "120", "150"];
const l25Out = (y: number): Command[] => (y === 5 ? route([[18, 5], [24, 5]]) : route([[18, y], [25, y], [25, y < 5 ? 4 : 6]]));
const l25One = (big: boolean): Command[] => [...route([[2, 5], [7, 5]]), launch(8, 5, 0, big), catcher(17, 5, 0), ...l25Out(5)];
/** bộ chia ở cửa bãi → hai hàng 3 / 7, mỗi hàng một cửa phóng + một bệ đón, gộp vào cảng từ Bắc / Nam */
const l25Two = (bigN: boolean, bigS: boolean): Command[] => [
  place(2, 5, KIND.SPLIT, 0),
  ...route([[2, 4], [2, 3], [7, 3]]),
  launch(8, 3, 0, bigN),
  catcher(17, 3, 0),
  ...l25Out(3),
  ...route([[2, 6], [2, 7], [7, 7]]),
  launch(8, 7, 0, bigS),
  catcher(17, 7, 0),
  ...l25Out(7),
];
export const L25_REFS: RefSolution[] = [
  { id: "one", name: L("Một cửa thường", "One standard gate"), layout: l25One(false), expect: { rate: 60, cost: 33 } },
  { id: "big", name: L("Một cửa lớn", "One large gate"), layout: l25One(true), expect: { rate: 90, cost: 47 } },
  { id: "two", name: L("Hai cửa thường, hai hàng", "Two standard gates, two rows"), layout: l25Two(false, false), expect: { rate: 120, cost: 76 } },
  { id: "bigsmall", name: L("Cửa lớn + cửa thường, hai hàng", "Large + standard gate, two rows"), layout: l25Two(true, false), expect: { rate: 120, cost: 90 } },
];
/** lời giải tham chiếu nào TRỘI (giao ≥ và vật tư ≤, ít nhất một vế hơn hẳn) bố cục (rate, cost)? */
export function l25DominatedBy(rate: number, cost: number): RefSolution | null {
  for (const r of L25_REFS) {
    const rr = r.expect.rate ?? 0;
    const rc = r.expect.cost ?? Infinity;
    if (rr >= rate - 0.5 && rc <= cost && (rr > rate + 0.5 || rc < cost)) return r;
  }
  return null;
}
export const L25: Level2 = {
  id: "paretogate",
  n: 25,
  island: "kinhphong",
  ruleset: 2,
  rs5: true,
  name: L("Rẻ Hay Nhiều?", "Cheap or Plenty?"),
  goal: L(
    "Mỏ đá phía tây gửi 120 kiện/phút. Cảng Kinh Tuyến ở bên kia vực gió. Đặt cửa phóng ở mép vực, hướng về cảng, rồi đặt bệ đón trên đường bay. Cửa thường chở 6 kiện mỗi 6 s, cửa phóng lớn chở 15 kiện mỗi 10 s. Giao ≥ 58 kiện/phút, tốn ít vật tư nhất.",
    "The west quarry ships 120 crates/min; Meridian Port is across the wind gorge. Put a launch gate on the cliff edge facing the port and a catch pad on its flight line. A standard gate throws 6 crates every 6 s, a large one 15 every 10 s. Deliver ≥ 58/min using as few materials as you can.",
  ),
  band: L("Lớp 7–10 (tỉ số, tốc độ trung bình, so sánh hai tiêu chí)", "Grades 7–10 (ratios, average rate, two criteria)"),
  W: 28,
  H: 11,
  terrain: station(28, 11, [{ x0: 9, y0: 0, x1: 16, y1: 10 }]),
  pre: [quarry5(L25_SRC[0], L25_SRC[1], 120), crateSink(25, 5)],
  tools: ["belt", "split", "chest", "launch", "launchBig", "catch"],
  limits: { launch: 2, launchBig: 2, catch: 2 },
  splitModes: [SPLIT_MODE.RR],
  warm: 90 * SEC,
  win: MIN,
  gradeOpts: { warm: 90 * SEC, windows: 2, win: MIN, targets: [{ label: 0, item: ITEM.CRATE }] },
  axes: ["rate", "cost"],
  predict: {
    q: L(
      "Mỗi lượt, cửa lớn chở 15 kiện, gấp 2,5 lần cửa thường (6 kiện). Nhưng cửa lớn mở mỗi 10 s, cửa thường mỗi 6 s. Kho luôn đủ hàng. Cửa lớn giao gấp mấy lần cửa thường?",
      "A large gate throws 15 crates per launch, 2.5× a standard gate's 6 — but it opens every 10 s instead of every 6 s. With plenty of stock, how many times more does the large gate deliver?",
    ),
    options: opt("1", "1,5", "2,5", "4"),
    answer: "1,5",
  },
  bench: {
    note: L("Bàn thử: mỏ gửi 240 kiện/phút. Trên cùng tuyến, chạy một cửa thường rồi một cửa lớn. So số kiện mỗi phút.", "Bench: quarry at 240/min; one standard gate, then one large gate on the same line; compare crates/min"),
    run: () => {
      const mod = { params: [{ k: "param" as const, x: L25_SRC[0], y: L25_SRC[1], p1: per(240) }] };
      const g = (big: boolean) => {
        const s = K.buildSim(L25, mod);
        for (const c of l25One(big)) s.setup(c);
        s.run(90 * SEC);
        const e = s.entAt(25, 5);
        const a = s.got[e * 13 + ITEM.CRATE];
        s.run(2 * MIN);
        return (s.got[e * 13 + ITEM.CRATE] - a) / 2;
      };
      return g(true) / Math.max(1, g(false));
    },
    option: (v) => K.nearestOpt(opt("1", "1,5", "2,5", "4"), v),
    unit: L("(lần)", "(times)"),
  },
  judge: ({ g }) => {
    const r = rate5(g);
    const dom = r >= L25_PASS ? l25DominatedBy(r, g.cost) : null;
    return {
      pass: r >= L25_PASS,
      opt: r >= L25_PASS && !dom,
      lines: [
        L(`Phút cảng nhận ít nhất: ${fmtVi(r)} kiện/phút (cần ≥ ${L25_PASS}) · vật tư C = ${g.cost}`, `Port's worst minute: ${fmt(r)} crates/min (need ≥ ${L25_PASS}) · materials C = ${g.cost}`),
        dom
          ? L(`Bị trội: “${dom.name.vi}” giao ${dom.expect.rate}/phút với C = ${dom.expect.cost}. Rẻ hơn hoặc bằng, giao nhiều hơn hoặc bằng.`, `Dominated: "${dom.name.en}" delivers ${dom.expect.rate}/min for C = ${dom.expect.cost} — no more cost, no less cargo.`)
          : L("Không bị trội: không lời giải mẫu nào vừa rẻ hơn vừa giao nhiều hơn bạn (★2: nằm trên đường biên Pareto).", "Not dominated: no sample solution is both cheaper and delivers more (★2: on the Pareto frontier)."),
      ],
    };
  },
  stars: {
    pass: L(`Cảng nhận ≥ ${L25_PASS} kiện mỗi phút`, `Port ≥ ${L25_PASS} crates every minute`),
    opt: L("Không bị trội: không lời giải mẫu nào vừa rẻ hơn vừa giao nhiều hơn", "Not dominated: no sample solution is both cheaper and delivers more"),
    insight: L("Mỏ tăng lên 180 kiện/phút. Đoán xem tuyến của bạn giao được mấy kiện mỗi phút.", "The quarry rises to 180/min: predict what your layout delivers"),
  },
  why: ({ g, layout }) => {
    const r = rate5(g);
    const nS = launchesOf(layout, false);
    const nB = launchesOf(layout, true);
    const cap = nS * RATE_S + nB * RATE_B;
    const dom = l25DominatedBy(r, g.cost);
    if (r < L25_PASS)
      return L(
        `Cảng chỉ nhận ${fmtVi(r)} kiện/phút. Cửa phóng chỉ bắn khi cửa sổ mở. Mỗi lượt chở tối đa N kiện. Thông lượng = N ÷ chu kỳ: cửa thường 6 ÷ 6 s = 60/phút, cửa lớn 15 ÷ 10 s = 90/phút. Kiểm tra xem cửa có hướng về cảng, bệ đón có đúng đường bay và trong tầm không?`,
        `The port got only ${fmt(r)} crates/min. A gate fires only when its window opens, at most N crates a time: throughput = N ÷ period — standard 6 ÷ 6 s = 60/min, large 15 ÷ 10 s = 90/min. Check: does the gate face the port, and is the catch pad on its flight line and in range?`,
      );
    return L(
      `${fmtVi(r)} kiện/phút với C = ${g.cost}. Công suất các cửa: ${cap}/phút (${nS} thường × 60 + ${nB} lớn × 90), mỏ gửi 120. Thông lượng = min(mỏ, Σ N ÷ P). ${dom ? `Bố cục "${dom.name.vi}" giao ≥ mà rẻ hơn: phần vật tư dư không đổi ra kiện hàng nào.` : "Không có lời giải mẫu nào trội hơn bạn. Muốn nhiều hàng hơn thì phải trả thêm vật tư. Đó là đường biên Pareto."}`,
      `${fmt(r)} crates/min for C = ${g.cost}. Gate capacity ${cap}/min (${nS} standard × 60 + ${nB} large × 90) against a 120 quarry: throughput = min(quarry, Σ N ÷ P). ${dom ? `"${dom.name.en}" delivers at least as much for less — your extra materials buy no crates.` : "No sample solution beats you on both: more cargo costs more materials. That is the Pareto frontier."}`,
    );
  },
  formula: { vi: "thông lượng = min(nguồn, Σ N ÷ P) · trội: rẻ hơn VÀ giao không ít hơn", en: "throughput = min(source, Σ N ÷ P) · dominated: cheaper AND no less cargo" },
  hint: L(
    "Kéo băng từ mỏ đến mép vực. Đặt cửa phóng ở ô cuối, mũi tên hướng về cảng. Bên kia vực, đặt bệ đón cùng hàng, trong tầm bay (cửa thường 10 ô, cửa lớn 16 ô). Nối băng từ bệ đón đến cảng. Bộ chia tách luồng sang hai hàng.",
    "Belt from the quarry to the cliff edge; put a launch gate on the last tile with its arrow toward the port. Across the gorge, a catch pad on the same row within range (standard 10 tiles, large 16), then a belt to the port. A splitter makes two rows.",
  ),
  variant2: {
    label: L("Mỏ tăng lên 180 kiện/phút", "Quarry up to 180/min"),
    desc: L("Mỏ gửi 180 kiện/phút. Cửa phóng của bạn có chở kịp không?", "The quarry ships 180 crates/min. Can your gates keep up?"),
    mods: { params: [{ k: "param", x: L25_SRC[0], y: L25_SRC[1], p1: per(180) }] },
    q: L("Mỏ gửi 180 kiện/phút. Tuyến của bạn giao mấy kiện mỗi phút?", "Quarry at 180/min. How many crates/min does YOUR layout deliver?"),
    options: opt(...L25_VAR_OPTS),
    answerOf: ({ g }) => K.nearestWithin(opt(...L25_VAR_OPTS), rate5(g), 4),
    why: {
      q: L("Mỏ gửi thêm mà cảng vẫn nhận như cũ. Vì sao?", "More supply, but the port doesn't get more. Why?"),
      options: [
        { id: "a", label: "Các cửa chạy hết công suất Σ N ÷ P. Muốn giao thêm phải thêm cửa / The gates already run at Σ N ÷ P — more cargo needs more gates" },
        { id: "b", label: "Bệ đón chậm lại khi đông hàng / Catch pads slow down when busy" },
        { id: "c", label: "Băng tải không chở nổi 180 / The belt can't carry 180" },
      ],
      answer: "a",
    },
    formula: { vi: "min(180, Σ N ÷ P): 1 thường 60 · 1 lớn 90 · 2 thường 120", en: "min(180, Σ N ÷ P): 1 standard 60 · 1 large 90 · 2 standard 120" },
  },
  transfer: {
    q: L(
      "Bài áp dụng. Xe A chở 40 người, 20 phút một chuyến. Xe B chở 25 người, 10 phút một chuyến. Giá thuê A gấp đôi B. Mỗi giờ, xe nào chở được nhiều người hơn?",
      "Transfer: bus A carries 40 people every 20 min, bus B carries 25 every 10 min; A costs twice as much. Which moves more people per hour?",
    ),
    options: [
      { id: "b", label: "Xe B: 150 người/giờ, hơn A (120) và rẻ hơn. A bị trội / Bus B: 150/h beats A's 120 and is cheaper — A is dominated" },
      { id: "a", label: "Xe A, vì mỗi chuyến chở nhiều hơn / Bus A, it carries more per trip" },
      { id: "eq", label: "Bằng nhau / The same" },
    ],
    answer: "b",
  },
  deep: {
    label: L("Đường biên Pareto", "The Pareto frontier"),
    goal: L(
      "Mỏ tăng lên 150 kiện/phút. Hãy giao ≥ 140 kiện/phút với vật tư C ≤ 100. Có thể dùng cả cửa thường lẫn cửa lớn. Bộ chia luân phiên bỏ qua nhánh đầy, nên cửa còn chỗ sẽ nhận hàng dư.",
      "The quarry rises to 150/min. Deliver ≥ 140/min with materials C ≤ 100. You may mix standard and large gates; a round-robin splitter skips a full branch, so whichever gate has room takes the overflow.",
    ),
    kind: "play",
    mods: { params: [{ k: "param", x: L25_SRC[0], y: L25_SRC[1], p1: per(150) }] },
    evaluate: ({ layout }: DeepCtx) => {
      const r = K.runContract(L25, layout, "deep");
      if (!r.g) return { ok: false, lines: [L(`Bố trí chưa hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
      const v = rate5(r.g);
      return {
        ok: v >= 140 && r.g.cost <= 100,
        lines: [L(`${fmtVi(v)} kiện/phút (cần ≥ 140) · vật tư C = ${r.g.cost} (cần ≤ 100)`, `${fmt(v)} crates/min (need ≥ 140) · materials C = ${r.g.cost} (need ≤ 100)`)],
      };
    },
    solution: L(
      "Một cửa lớn (90) và một cửa thường (60) vừa đủ 150. Hai cửa lớn phí vật tư vì thừa công suất, hai cửa thường chỉ chở được 120. Điểm này nằm trên đường biên: muốn rẻ hơn thì phải giao ít hàng hơn.",
      "One large gate (90) plus one standard (60) is exactly 150. Two large gates waste materials on spare capacity; two standard gates cap at 120. This point sits on the frontier: anything cheaper must carry less.",
    ),
  },
  refs: L25_REFS,
  ...NO_TEXT,
};

// ═════════════════════════ MÀN 26 · Hai Nhịp Phóng ═════════════════════════
// Mỏ A (đảo Tây, 60 / phút) dùng cửa thường (chu kỳ 6 s), mỏ B (đảo Bắc, 90 / phút) dùng cửa lớn (chu kỳ 10 s). Cả hai bắn vào MỘT bệ đón
// ở trạm. Bệ cần 1 s dọn sàn: hai khoang đáp cách nhau < 1 s thì khoang sau hoãn → mất hẳn một lượt.
// Ý (BCNN / ƯCLN — định lý số dư Trung Hoa): hai lịch 6 s và 10 s trùng lại sau BCNN(6, 10) = 30 s; trùng được KHI VÀ CHỈ KHI độ lệch pha
// chia hết cho ƯCLN(6, 10) = 2 → lệch pha LẺ thì không bao giờ tranh sàn.

const L26_A: [number, number] = [1, 8];
const L26_B: [number, number] = [14, 0];
const L26_PASS = 130;
const L26_OPT = 148;
const L26_VAR_OPTS = ["90", "108", "120", "150"];
const l26Out: Command[] = route([[15, 8], [18, 8]]);
const l26Feed = (phaseA: number, phaseB: number, bigA = false): Command[] => [
  ...route([[2, 8], [5, 8]]),
  launch(6, 8, 0, bigA, phaseA),
  ...route([[14, 1], [14, 2]]),
  launch(14, 3, 1, true, phaseB),
];
/** một bệ đón chung ở (14, 8) */
const l26Shared = (phaseA: number, phaseB: number, bigA = false): Command[] => [...l26Feed(phaseA, phaseB, bigA), catcher(14, 8, 0), ...l26Out];
export const L26: Level2 = {
  id: "twobeats",
  n: 26,
  island: "kinhphong",
  ruleset: 2,
  rs5: true,
  name: L("Hai Nhịp Phóng", "Two Launch Rhythms"),
  goal: L(
    "Mỏ A ở đảo tây gửi 60 kiện/phút qua cửa thường (mở mỗi 6 s). Mỏ B ở đảo bắc gửi 90 kiện/phút qua cửa phóng lớn (mở mỗi 10 s). Hai khoang đáp cách nhau dưới 1 s thì khoang sau phải chờ và mất lượt đó. Chạm cửa phóng để chỉnh pha. Giao cho trạm ≥ 130 kiện/phút.",
    "Quarry A (west isle) ships 60 crates/min through a standard gate that opens every 6 s; quarry B (north isle) ships 90/min through a large gate every 10 s. If two capsules land less than 1 s apart, the later one is postponed and that launch is lost. Tap a gate to set its phase. Deliver ≥ 130/min to the station.",
  ),
  band: L("Lớp 6–9 (BCNN, ƯCLN, lịch tuần hoàn)", "Grades 6–9 (LCM, GCD, periodic schedules)"),
  W: 24,
  H: 16,
  terrain: [{ x0: 0, y0: 0, x1: 23, y1: 15, water: true, h: 0 }, land(0, 6, 6, 10), land(9, 0, 17, 3), land(13, 6, 21, 12)],
  pre: [quarry5(L26_A[0], L26_A[1], 60), quarry5(L26_B[0], L26_B[1], 90, 1), crateSink(19, 8)],
  tools: ["belt", "split", "chest", "launch", "launchBig", "catch"],
  limits: { launch: 2, launchBig: 2, catch: 2 },
  splitModes: [SPLIT_MODE.RR],
  warm: 90 * SEC,
  win: MIN,
  gradeOpts: { warm: 90 * SEC, windows: 2, win: MIN, targets: [{ label: 0, item: ITEM.CRATE }], probe: (sim) => sim.x5?.collide ?? 0 },
  axes: ["rate", "cost"],
  predict: {
    q: L(
      "Cửa A phóng mỗi 6 s, cửa B mỗi 10 s. Cả hai bắt đầu ở giây 0 và nhắm cùng một bệ đón. Cứ bao nhiêu giây thì hai khoang lại tranh chỗ đáp?",
      "Gate A fires every 6 s, gate B every 10 s, both starting at second 0 and aimed at ONE catch pad. Every how many seconds do two capsules fight for the pad?",
    ),
    options: opt("6", "10", "16", "30", "60"),
    answer: "30",
  },
  bench: {
    note: L("Bàn thử: hai cửa cùng pha 0, chung một bệ đón. Ghi lại lúc hai khoang tranh chỗ đáp rồi đo thời gian giữa hai lần liên tiếp.", "Bench: one shared catch pad, both gates at phase 0; record each landing clash and measure the gap between clashes"),
    run: () => {
      const s = K.buildSim(L26);
      for (const c of l26Shared(0, 0)) s.setup(c);
      const at: number[] = [];
      let last = 0;
      for (let t = 0; t < 3 * MIN; t++) {
        s.step();
        const c = s.x5?.collide ?? 0;
        if (c > last) at.push(s.tick);
        last = c;
      }
      return at.length >= 2 ? (at[at.length - 1] - at[at.length - 2]) / SEC : 0;
    },
    option: (v) => K.nearestOpt(opt("6", "10", "16", "30", "60"), v),
    unit: L("(giây)", "(seconds)"),
  },
  judge: ({ g, layout }) => {
    const r = rate5(g);
    const clash = g.probe ? g.probe.max - g.probe.min : 0;
    return {
      pass: r >= L26_PASS,
      opt: r >= L26_OPT && clash === 0 && catchesOf(layout) === 1,
      lines: [
        L(`Phút trạm nhận ít nhất: ${fmtVi(r)} kiện/phút (cần ≥ ${L26_PASS})`, `Station's worst minute: ${fmt(r)} crates/min (need ≥ ${L26_PASS})`),
        L(
          `Tranh chỗ đáp trong 2 phút đo: ${clash} lần · ${catchesOf(layout)} bệ đón · vật tư C = ${g.cost} (★2: ≥ ${L26_OPT}/phút, 0 lần tranh, chỉ 1 bệ đón)`,
          `Landing clashes in the 2 measured minutes: ${clash} · ${catchesOf(layout)} catch pad(s) · materials C = ${g.cost} (★2: ≥ ${L26_OPT}/min, 0 clashes, a single catch pad)`,
        ),
      ],
    };
  },
  stars: {
    pass: L(`Trạm nhận ≥ ${L26_PASS} kiện mỗi phút`, `Station ≥ ${L26_PASS} crates every minute`),
    opt: L(`≥ ${L26_OPT}/phút, không lần nào tranh chỗ đáp, chỉ dùng MỘT bệ đón`, `≥ ${L26_OPT}/min, zero landing clashes, with ONE catch pad`),
    insight: L("Bệ đón cũ hơn, cần 2 s dọn sàn. Đoán xem tuyến của bạn còn giao mấy kiện mỗi phút.", "An older catch pad needs 2 s to clear: predict what your layout delivers"),
  },
  why: ({ g, layout }) => {
    const r = rate5(g);
    const clash = g.probe ? g.probe.max - g.probe.min : 0;
    if (clash > 0)
      return L(
        `${fmtVi(r)} kiện/phút, có ${clash} lần tranh chỗ đáp trong 2 phút. Hai lịch 6 s và 10 s cứ sau BCNN(6, 10) = 30 s lại trùng, mỗi lần mất cả một lượt phóng. Hai lịch chỉ trùng khi độ lệch pha chia hết cho ƯCLN(6, 10) = 2. Hãy chọn độ lệch pha LẺ.`,
        `${fmt(r)} crates/min with ${clash} landing clash(es) in 2 min. A 6 s and a 10 s schedule realign every LCM(6, 10) = 30 s and each clash costs a whole launch. They can only coincide when the phase gap is a multiple of GCD(6, 10) = 2 — pick an ODD gap.`,
      );
    return L(
      catchesOf(layout) > 1
        ? `${fmtVi(r)} kiện/phút, không tranh chỗ đáp. Mỗi cửa có bệ đón riêng nên pha nào cũng được. Bạn tốn thêm một bệ và băng gộp (C = ${g.cost}).`
        : `${fmtVi(r)} kiện/phút, không tranh chỗ đáp dù chung một bệ đón. Khoảng cách giữa hai lần đáp luôn có dạng (độ lệch pha + bội của 2). Độ lệch pha lẻ nên khoảng cách luôn ≥ 1 s.`,
      catchesOf(layout) > 1
        ? `${fmt(r)} crates/min, zero clashes: each gate has its own pad, so any phase works — at the price of an extra pad and a merge belt (C = ${g.cost}).`
        : `${fmt(r)} crates/min, zero clashes on one shared pad: every landing gap has the form (phase gap + a multiple of 2), and an odd phase gap keeps it ≥ 1 s.`,
    );
  },
  formula: { vi: "trùng mỗi BCNN(6, 10) = 30 s · trùng ⇔ độ lệch pha ⋮ ƯCLN(6, 10) = 2", en: "realign every LCM(6, 10) = 30 s · clash ⇔ phase gap divisible by GCD(6, 10) = 2" },
  hint: L(
    "Mỏ A: kéo băng ra mép đảo tây, đặt cửa thường hướng đông. Mỏ B: kéo băng xuống mép đảo bắc, đặt cửa lớn hướng nam. Đặt bệ đón ở ô hai đường bay giao nhau trên trạm rồi nối băng đến cảng. Chạm cửa phóng (hoặc bấm C) để đổi pha.",
    "Quarry A: belt to the west isle's edge, a standard gate facing east. Quarry B: belt to the north isle's edge, a large gate facing south. Their flight lines cross on one station tile — put the catch pad there and belt it to the port. Tap a gate (or press C) to change its phase.",
  ),
  variant2: {
    label: L("Bệ đón cần 2 s dọn sàn", "Catch pad needs 2 s to clear"),
    desc: L("Bệ đón cũ hơn, cần 2 s để dọn sàn. Lệch pha lẻ còn đủ để khỏi tranh chỗ đáp?", "An older pad needs 2 s between landings. Is an odd phase gap still enough?"),
    mods: { rs5: { cool: 2 * SEC } },
    q: L("Bệ cần 2 s dọn sàn. Bạn giao được mấy kiện mỗi phút?", "With 2 s to clear, how many crates/min does YOUR layout deliver?"),
    options: opt(...L26_VAR_OPTS),
    answerOf: ({ g }) => K.nearestWithin(opt(...L26_VAR_OPTS), rate5(g), 4),
    why: {
      q: L("Vì sao dọn sàn mất 2 s thì chung một bệ sẽ tranh chỗ đáp?", "Why can't a shared pad avoid clashes once clearing takes 2 s?"),
      options: [
        { id: "a", label: "Khoảng cách ngắn nhất giữa hai lần đáp chỉ là 0 hoặc 1 s (ƯCLN = 2). Cả hai đều < 2 s / The closest landing gap can only be 0 or 1 s (GCD = 2) — both under 2 s" },
        { id: "b", label: "Khoang bay chậm hơn / Capsules fly slower" },
        { id: "c", label: "Cửa lớn phóng nhiều hàng hơn / The large gate throws more" },
      ],
      answer: "a",
    },
    formula: { vi: "khoảng cách nhỏ nhất = khoảng cách từ độ lệch pha đến bội ƯCLN gần nhất ≤ ƯCLN ÷ 2 = 1 s < 2 s", en: "smallest gap = distance from the phase gap to the nearest multiple of the GCD ≤ GCD ÷ 2 = 1 s < 2 s" },
  },
  transfer: {
    q: L(
      "Bài áp dụng. Đèn A nháy mỗi 4 s, đèn B nháy mỗi 6 s. B nháy sau A 1 s. Hai đèn có bao giờ nháy cùng lúc không?",
      "Transfer: lamp A blinks every 4 s, lamp B every 6 s, B starting 1 s after A. Do they ever blink together?",
    ),
    options: [
      { id: "never", label: "Không bao giờ: 1 không chia hết cho ƯCLN(4, 6) = 2 / Never: 1 is not a multiple of GCD(4, 6) = 2" },
      { id: "12", label: "Cứ 12 s một lần (BCNN) / Every 12 s (the LCM)" },
      { id: "24", label: "Cứ 24 s một lần / Every 24 s" },
    ],
    answer: "never",
  },
  deep: {
    label: L("Lịch tuần hoàn và ƯCLN", "Periodic schedules and the GCD"),
    goal: L(
      "Ghép thử cửa mới có chu kỳ 9 s với cửa 6 s, dùng chung bệ cần 1 s dọn sàn. Trong 9 độ lệch pha 0, 1, …, 8 s, mấy độ lệch giúp tránh tranh chỗ đáp hoàn toàn? Rồi dựng tuyến của bạn: ≥ 148 kiện/phút, 0 lần tranh, chỉ một bệ đón.",
      "Suppose a new 9 s gate pairs with a 6 s gate on one pad that needs 1 s to clear. Of the 9 phase gaps 0, 1, …, 8 s, how many NEVER clash? Then build yours: ≥ 148/min, zero clashes, a single catch pad.",
    ),
    kind: "quiz",
    quiz: [{ id: "gaps", q: L("Mấy độ lệch pha (0–8 s) giúp tránh tranh chỗ đáp?", "How many phase gaps (0–8 s) never clash?"), options: opt("0", "3", "6", "9") }],
    evaluate: ({ layout, answers }: DeepCtx) => {
      const r = K.runContract(L26, layout);
      const v = r.g ? rate5(r.g) : 0;
      const clash = r.g?.probe ? r.g.probe.max - r.g.probe.min : 1;
      const want = String(clashFreeGaps(6, 9, 1));
      return {
        ok: answers?.gaps === want && v >= L26_OPT && clash === 0 && catchesOf(layout) === 1,
        lines: [L(`${fmtVi(v)} kiện/phút (cần ≥ ${L26_OPT}) · ${clash} lần tranh · ${catchesOf(layout)} bệ đón`, `${fmt(v)} crates/min (need ≥ ${L26_OPT}) · ${clash} clash(es) · ${catchesOf(layout)} catch pad(s)`)],
      };
    },
    solution: L(
      "ƯCLN(6, 9) = 3. Khoảng cách giữa hai lần đáp có dạng (độ lệch + bội của 3). Độ lệch chia hết cho 3 (0, 3, 6) sẽ có lúc trùng. Các độ lệch còn lại (1, 2, 4, 5, 7, 8) luôn cách ≥ 1 s. Vậy có 6 độ lệch an toàn.",
      "GCD(6, 9) = 3, so landing gaps look like (phase gap + a multiple of 3): gaps divisible by 3 (0, 3, 6) eventually coincide; the other six (1, 2, 4, 5, 7, 8) always stay ≥ 1 s apart — 6 safe gaps.",
    ),
  },
  refs: [
    {
      id: "twopads",
      name: L("Mỗi cửa một bệ đón, pha tuỳ ý", "A pad per gate, any phase"),
      layout: [...route([[2, 8], [5, 8]]), launch(6, 8, 0), ...route([[14, 1], [16, 1], [16, 2]]), launch(16, 3, 1, true), catcher(16, 7, 1), catcher(14, 8, 0), ...l26Out],
      expect: { rate: 150, cost: 66 },
    },
    { id: "odd", name: L("Chung một bệ, lệch pha 1 s", "One shared pad, 1 s phase gap"), layout: l26Shared(0, 1), expect: { rate: 150, cost: 56 } },
    { id: "bigbig", name: L("Hai cửa lớn, lệch pha 5 s", "Two large gates, 5 s phase gap"), layout: l26Shared(0, 5, true), expect: { rate: 150, cost: 70 } },
  ],
  ...NO_TEXT,
};
/** số độ lệch pha d ∈ [0, b) (giây) để hai lịch chu kỳ a, b KHÔNG BAO GIỜ có hai lần cách nhau < cool giây — duyệt một chu kỳ BCNN */
export function clashFreeGaps(a: number, b: number, cool: number): number {
  const gcd = (x: number, y: number): number => (y ? gcd(y, x % y) : x);
  const lcm = (a * b) / gcd(a, b);
  let n = 0;
  for (let d = 0; d < b; d++) {
    let ok = true;
    for (let i = 0; i < lcm / a && ok; i++)
      for (let j = -1; j <= lcm / b && ok; j++) {
        const dt = Math.abs(i * a - (j * b + d));
        if (dt < cool) ok = false;
      }
    if (ok) n++;
  }
  return n;
}

// ═════════════════════════ MÀN 27 · Bão Từ Không Báo Trước ═════════════════════════
// Hai mỏ phía Tây (A ở Bắc, B ở Nam — mỗi mỏ 90 kiện / phút) → cảng Đông bên kia vực 10 ô; giữa vực có ba đảo con. Vực chia ba HÀNH LANG
// (hàng 0–4 · 5–9 · 10–14); bão từ đóng MỘT hành lang 40–60 s. Bản đồ công khai: bão ở hành lang BẮC. Chấm ★2 trên 6 SEED KÍN: mỗi seed một
// cơn bão — hành lang, thời điểm, độ dài giữ kín (mỗi hành lang hai lần).
// Ý (n − 1, học thuộc seed): bố cục né đúng cơn bão đã thấy (chỉ chạy tuyến Nam) đạt bản đồ công khai nhưng rớt khi bão đổi chỗ. Dự phòng
// thật: bỏ đi BẤT KỲ một tuyến, tuyến còn lại vẫn đủ 88 — và các tuyến phải ở HÀNH LANG KHÁC NHAU (chung hành lang = hỏng cùng lúc).
// Hai mỏ độc lập → dự phòng không đi qua bộ chia (bộ chia luân phiên vẫn đổ nửa dòng vào nhánh tắc tới khi nhánh đầy — đo ở PLAN "B5").

const L27_A: [number, number] = [1, 2];
const L27_B: [number, number] = [1, 12];
const L27_W = 32;
const L27_H = 15;
const L27_PASS = 88;
const L27_GAP: [number, number] = [8, 17];
/** ba hành lang (hàng) */
export const L27_BANDS: [number, number][] = [
  [0, 4],
  [5, 9],
  [10, 14],
];
const L27_WARM = 2 * MIN;
const L27_WIN = MIN;
const L27_WINDOWS = 4;
const storm = (band: number, from: number, dur: number): Rs5Fault => ({ x0: L27_GAP[0], x1: L27_GAP[1], y0: L27_BANDS[band][0], y1: L27_BANDS[band][1], from, to: from + dur });
/** cơn bão công khai: hành lang Bắc, 50 s, bắt đầu 50 s sau khởi động */
export const L27_PUBLIC: Rs5Fault[] = [storm(0, L27_WARM + 50 * SEC, 50 * SEC)];
/** mulberry32 — số giả ngẫu nhiên tất định */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** hạt giống kín của bộ chấm (không hiện trong trò chơi) */
const HIDDEN_SEED = 0x6b742705;
/** 6 cơn bão kín: mỗi hành lang hai lần (xáo thứ tự), bắt đầu trong cửa sổ đo, dài 40–60 s — tất định theo `seed` */
export function l27HiddenStorms(seed = HIDDEN_SEED, n = 6): Rs5Fault[] {
  const r = rng(seed);
  const bands = Array.from({ length: n }, (_, i) => i % 3);
  for (let i = bands.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [bands[i], bands[j]] = [bands[j], bands[i]];
  }
  return bands.map((b) => {
    const dur = (40 + Math.floor(r() * 21)) * SEC;
    const lo = L27_WARM + 5 * SEC;
    const hi = L27_WARM + L27_WINDOWS * L27_WIN - dur - 5 * SEC;
    return storm(b, lo + Math.floor(r() * (hi - lo)), dur);
  });
}
const l27Scen = (layout: Command[]): Scenario[] =>
  l27HiddenStorms().map((f, i) => ({ id: `s${i + 1}`, label: L(`Bão bất ngờ ${i + 1}`, `Surprise storm ${i + 1}`), layout, mod: { rs5: { faults: [f] } } }));
const worstOf = (scen?: { min: number }[]) => (scen?.length ? Math.min(...scen.map((s) => s.min)) : 0);
const passedOf = (scen?: { min: number }[]) => scen?.filter((s) => s.min >= L27_PASS).length ?? 0;
/** hành lang của mỗi cửa phóng bắn qua vực (theo hàng) — cửa nhỏ, cửa lớn */
function routesOf(layout: Command[]): { band: number; big: boolean }[] {
  const out: { band: number; big: boolean }[] = [];
  for (const c of layout)
    if (c.k === "place" && c.kind === KIND.LAUNCH && c.x < L27_GAP[0]) {
      const band = L27_BANDS.findIndex(([a, b]) => c.y >= a && c.y <= b);
      if (band >= 0) out.push({ band, big: (c.p0 ?? 0) === 1 });
    }
  return out;
}
const bandsUsed = (layout: Command[]) => [...new Set(routesOf(layout).map((r) => r.band))].sort();
const BAND_NAME = [L("Bắc", "North"), L("Giữa", "Middle"), L("Nam", "South")];
/** từ cửa mỏ (2, y0) tới hàng y rồi sang đông tới x = 6 */
const l27Lead = (y0: number, y: number): Command[] => (y === y0 ? route([[2, y], [6, y]]) : route([[2, y0], [2, y], [6, y]]));
/** cảng (29, 7): băng từ bệ đón ở (18, y) sang đông tới cột 28 rồi dọc vào ô (28, 7) — trỏ đông vào cảng */
const l27Tail = (y: number): Command[] => route([[19, y], [28, y], [28, 7]], 0);
/** mỏ (A: hàng 2 · B: hàng 12) → một cửa lớn bắn thẳng qua vực ở hàng y */
const l27Big = (y0: number, y: number): Command[] => [...l27Lead(y0, y), launch(7, y, 0, true), catcher(18, y, 0), ...l27Tail(y)];
/** chuỗi trung chuyển qua đảo con ở hàng y: cửa thường (7) → bệ đón (12) → cửa thường (13) → bệ đón (18) */
const l27Relay = (y0: number, y: number): Command[] => [...l27Lead(y0, y), launch(7, y, 0), catcher(12, y, 0), launch(13, y, 0), catcher(18, y, 0), ...l27Tail(y)];
const L27_A_ROW = L27_A[1];
const L27_B_ROW = L27_B[1];
const L27_REFS: RefSolution[] = [
  { id: "south", name: L("Một cửa lớn ở hành lang Nam (né cơn bão đã thấy)", "One large gate in the South corridor (dodging the storm you saw)"), layout: l27Big(L27_B_ROW, 12), expect: { rate: 90, robust: 28, cost: 54 } },
  { id: "twobig", name: L("Mỗi mỏ một cửa lớn: Bắc + Nam", "A large gate per quarry: North + South"), layout: [...l27Big(L27_A_ROW, 2), ...l27Big(L27_B_ROW, 12)], expect: { rate: 105, robust: 105, cost: 107 } },
  { id: "bigrelay", name: L("Cửa lớn Nam + chuỗi trung chuyển nhỏ Bắc", "Large gate South + small relay chain North"), layout: [...l27Big(L27_B_ROW, 12), ...l27Relay(L27_A_ROW, 2)], expect: { rate: 102, robust: 83, cost: 113 } },
  { id: "samelane", name: L("Hai cửa lớn chung hành lang Giữa", "Two large gates sharing the Middle corridor"), layout: [...l27Big(L27_A_ROW, 6), ...l27Big(L27_B_ROW, 8)], expect: { rate: 180, robust: 59, cost: 107 } },
];
const L27_DEEP_COST = 120;
export const L27: Level2 = {
  id: "hiddenstorm",
  n: 27,
  island: "kinhphong",
  ruleset: 2,
  rs5: { faults: L27_PUBLIC },
  name: L("Bão Từ Không Báo Trước", "The Unannounced Storm"),
  goal: L(
    `Mỏ A (bắc) và mỏ B (nam) đều gửi 90 kiện/phút. Cảng ở bên kia vực rộng 10 ô. Bão từ đóng một hành lang (Bắc, Giữa hoặc Nam) trong 40–60 s, mọi khoang bay qua đó đều phải chờ. Trên bản đồ này, bão đánh vào hành lang Bắc. Khi chấm ★2, game thử thêm 6 cơn bão bất ngờ, mỗi cơn đánh vào một nơi khác. Cảng cần ≥ ${L27_PASS} kiện mỗi phút.`,
    `Quarry A (north) and quarry B (south) each ship 90 crates/min to a port across a 10-tile gorge. A magnetic storm closes ONE corridor (North, Middle or South) for 40–60 s and every capsule crossing it is postponed. On this map the storm hits the North — but the ★2 grader also runs 6 SURPRISE storms, each striking somewhere else. The port needs ≥ ${L27_PASS} crates every minute.`,
  ),
  band: L("Lớp 10 đến đại học (độ tin cậy, dự phòng n − 1, quá khớp)", "Grade 10 → university (reliability, n − 1 redundancy, overfitting)"),
  W: L27_W,
  H: L27_H,
  terrain: station(L27_W, L27_H, [{ x0: L27_GAP[0], y0: 0, x1: L27_GAP[1], y1: L27_H - 1 }], [land(12, 1, 13, 3), land(12, 6, 13, 8), land(12, 11, 13, 13)]),
  pre: [quarry5(L27_A[0], L27_A[1], 90), quarry5(L27_B[0], L27_B[1], 90), crateSink(29, 7)],
  tools: ["belt", "split", "chest", "launch", "launchBig", "catch"],
  limits: { launch: 6, launchBig: 3, catch: 6 },
  splitModes: [SPLIT_MODE.RR],
  warm: L27_WARM,
  win: L27_WIN,
  gradeOpts: { warm: L27_WARM, windows: L27_WINDOWS, win: L27_WIN, targets: [{ label: 0, item: ITEM.CRATE }] },
  axes: ["rate", "robust"],
  scenarios: (layout) => l27Scen(layout),
  predict: {
    q: L(
      "Chỉ chạy mỏ B với một cửa lớn phóng qua hành lang Nam. Bão trên bản đồ này ở hành lang Bắc nên cảng vẫn nhận đủ 90 kiện/phút. Thử thêm 6 cơn bão bất ngờ, mỗi hành lang gặp bão hai lần. Qua bao nhiêu cơn bão mà phút nào cũng ≥ 88 kiện?",
      "Run quarry B only: one large gate across the South corridor. On this map the storm hits the North, so the port gets a full 90/min. The grader runs 6 surprise storms, each corridor stormed twice. In how many storms does it stay ≥ 88 every minute?",
    ),
    options: opt("6", "4", "2", "0"),
    answer: "4",
  },
  bench: {
    note: L("Bàn thử: chỉ một cửa lớn ở hành lang Nam. Thử 6 cơn bão bất ngờ rồi đếm số cơn bão mà phút nào cũng ≥ 88 kiện.", "Bench: one large gate in the South corridor, graded on the 6 surprise storms; count the storms with ≥ 88 every minute"),
    run: () => passedOf(K.runContract(L27, l27Big(L27_B_ROW, 12)).scen),
    option: (v) => K.nearestOpt(opt("6", "4", "2", "0"), v),
    unit: L("(cơn bão qua được)", "(storms passed)"),
  },
  judge: ({ g, layout, scen }) => {
    const r = rate5(g);
    const w = worstOf(scen);
    const ok = passedOf(scen);
    const used = bandsUsed(layout);
    return {
      pass: r >= L27_PASS,
      opt: r >= L27_PASS && !!scen?.length && w >= L27_PASS,
      lines: [
        L(`Bản đồ công khai: phút ít hàng nhất ở cảng ${fmtVi(r)} kiện/phút (cần ≥ ${L27_PASS}) · hành lang: ${used.map((b) => BAND_NAME[b].vi).join(", ") || "—"}`, `Public map: port's worst minute ${fmt(r)} crates/min (need ≥ ${L27_PASS}) · corridors used: ${used.map((b) => BAND_NAME[b].en).join(", ") || "—"}`),
        L(`Bão bất ngờ: qua ${ok}/${scen?.length ?? 0} · phút ít hàng nhất ${fmtVi(w)} kiện/phút (★2: cả 6 cơn ≥ ${L27_PASS}) · vật tư C = ${g.cost}`, `Surprise storms: ${ok}/${scen?.length ?? 0} passed · worst minute ${fmt(w)} crates/min (★2: all 6 ≥ ${L27_PASS}) · materials C = ${g.cost}`),
      ],
    };
  },
  stars: {
    pass: L(`Bản đồ công khai: cảng nhận ≥ ${L27_PASS} kiện mỗi phút`, `Public map: port ≥ ${L27_PASS} crates every minute`),
    opt: L(`Qua cả 6 cơn bão bất ngờ: ≥ ${L27_PASS} kiện mỗi phút, dù bão ở hành lang nào`, `All 6 surprise storms ≥ ${L27_PASS} every minute, wherever the storm strikes`),
    insight: L("Mùa bão: Bắc và Nam cùng gặp bão 70 s. Đoán xem tuyến của bạn có trụ nổi không.", "Storm season: North and South storm together for 70 s — predict whether your network holds"),
  },
  why: ({ g, layout, scen }) => {
    const r = rate5(g);
    const routes = routesOf(layout);
    const used = bandsUsed(layout);
    const ok = passedOf(scen);
    const w = worstOf(scen);
    if (r < L27_PASS)
      return L(
        `Bản đồ công khai chỉ được ${fmtVi(r)} kiện/phút. Bão ở hành lang Bắc giữ khoang bay qua đó lại 50 s. Một cửa thường chỉ chở 60 kiện/phút, chưa đủ ${L27_PASS}. Hãy dùng cửa lớn, hoặc chạy cả hai mỏ.`,
        `Only ${fmt(r)} crates/min on the public map: the North storm holds capsules crossing it for 50 s, and a standard gate carries only 60/min (< ${L27_PASS}). Use a large gate, or run both quarries.`,
      );
    if (scen?.length && w < L27_PASS) {
      const same = routes.length > 1 && used.length === 1;
      const weak = used.length > 1 && routes.some((x) => !x.big);
      return L(
        `Bản đồ công khai đạt ${fmtVi(r)}, nhưng chỉ qua ${ok}/${scen.length} cơn bão bất ngờ (phút ít hàng nhất ${fmtVi(w)}). ${
          same
            ? "Hai tuyến cùng đi một hành lang. Một cơn bão hạ cả hai, nên đó chưa phải dự phòng."
            : weak
              ? `Có hai hành lang, nhưng khi tuyến cửa lớn gặp bão, tuyến còn lại chỉ chở 60 kiện/phút, chưa đủ ${L27_PASS}.`
              : "Bạn đã né đúng cơn bão mình thấy. Đó là “học tủ”: bão đến hành lang của bạn là mất hàng."
        } Dự phòng n − 1: mất tuyến nào thì các tuyến còn lại vẫn phải đủ ${L27_PASS} kiện/phút, và không được chung hành lang.`,
        `${fmt(r)} on the public map, but only ${ok}/${scen.length} surprise storms pass (worst minute ${fmt(w)}). ${
          same
            ? "Both routes share one corridor: a single storm takes out both — that is not redundancy."
            : weak
              ? `Two corridors, but when the large-gate route storms, the other carries only 60/min (< ${L27_PASS}).`
              : "You dodged the storm you saw — “studying for one test”: a storm in your corridor stops everything."
        } n − 1 redundancy: remove ANY one route and the rest must still carry ${L27_PASS}/min, through different corridors.`,
      );
    }
    return L(
      `Qua bản đồ công khai (${fmtVi(r)}) và ${ok}/${scen?.length ?? 0} cơn bão bất ngờ (phút ít hàng nhất ${fmtVi(w)}), dùng ${used.length} hành lang. Bão ở hành lang nào, tuyến kia vẫn đủ ${L27_PASS} kiện/phút. Đó là dự phòng n − 1. Mỗi mỏ có tuyến riêng nên hàng không bị dồn vào nhánh đang tắc.`,
      `Passes the public map (${fmt(r)}) and ${ok}/${scen?.length ?? 0} surprise storms (worst minute ${fmt(w)}) with ${used.length} corridors: whichever corridor storms, the other still carries ${L27_PASS}/min — n − 1 redundancy, and with one route per quarry no cargo gets stuck in a jammed branch.`,
    );
  },
  formula: { vi: "n − 1: với mọi tuyến k, Σ công suất các tuyến còn lại ≥ 88 · đạt bản đồ công khai ≠ qua bão bất ngờ", en: "n − 1: for every route k, Σ capacity of the other routes ≥ 88 · passing the public map ≠ passing surprise storms" },
  hint: L(
    "Cửa lớn có tầm 16 ô, đủ vượt thẳng qua vực. Cửa thường chỉ phóng xa 10 ô nên phải ghé đảo con: đặt bệ đón hướng đông, ngay sau đó là cửa thường. Mỗi mỏ có thể có tuyến riêng. Đổi hàng đặt băng để chọn hành lang (Bắc: hàng 0–4, Giữa: 5–9, Nam: 10–14).",
    "Large gates fly 16 tiles and cross in one go; standard gates fly 10, so they hop via an islet: a catch pad facing east with a standard gate right behind it. Each quarry can have its own route — the row you run the belt on picks the corridor (North rows 0–4, Middle 5–9, South 10–14).",
  ),
  variant2: {
    label: L("Mùa bão: Bắc và Nam cùng lúc", "Storm season: North and South at once"),
    desc: L("Hai cơn bão cùng đóng hành lang Bắc và Nam trong 70 s. Tuyến của bạn còn chạy không?", "Two storms close North and South together for 70 s. Does your network survive?"),
    mods: { rs5: { faults: [storm(0, L27_WARM + 55 * SEC, 70 * SEC), storm(2, L27_WARM + 55 * SEC, 70 * SEC)] } },
    q: L(`Bắc và Nam cùng gặp bão 70 s. Tuyến bạn có giữ ≥ ${L27_PASS} kiện mỗi phút không?`, `North and South stormed together for 70 s. Does YOUR network keep ≥ ${L27_PASS} crates every minute?`),
    options: [
      { id: "ok", label: `Vẫn ≥ ${L27_PASS} mỗi phút / Still ≥ ${L27_PASS} every minute` },
      { id: "fail", label: `Có phút tụt dưới ${L27_PASS} / Some minute drops below ${L27_PASS}` },
    ],
    answerOf: ({ g }) => (rate5(g) >= L27_PASS ? "ok" : "fail"),
    why: {
      q: L("Vì sao dự phòng n − 1 không đủ khi hai hành lang cùng gặp bão?", "Why doesn't n − 1 redundancy save you when two corridors storm at once?"),
      options: [
        { id: "a", label: "n − 1 chỉ chịu được mất MỘT tuyến. Mất hai tuyến cần n − 2 (thêm tuyến hoặc kho đệm đủ lâu) / n − 1 only covers losing ONE route; two at once needs n − 2 (more routes or a long enough buffer)" },
        { id: "b", label: "Bộ chia hỏng khi có bão / Splitters break in storms" },
        { id: "c", label: "Bão làm cửa phóng chậm lại vĩnh viễn / Storms slow the gates forever" },
      ],
      answer: "a",
    },
  },
  transfer: {
    q: L(
      "Bài áp dụng. Một bệnh viện cần 90 kW. Hai máy phát chạy song song, mỗi máy 60 kW. Một máy hỏng thì sao?",
      "Transfer: a hospital needs 90 kW and runs two 60 kW generators in parallel. What happens if one fails?",
    ),
    options: [
      { id: "short", label: "Thiếu 30 kW. Hai máy 60 kW chưa phải dự phòng n − 1 cho tải 90 kW / 30 kW short — two 60 kW units are NOT n − 1 for a 90 kW load" },
      { id: "ok", label: "Vẫn đủ vì có hai máy / Fine, there are two" },
      { id: "half", label: "Còn 45 kW / 45 kW left" },
    ],
    answer: "short",
  },
  deep: {
    label: L("Dự phòng n − 1 rẻ nhất", "The cheapest n − 1 network"),
    goal: L(
      `Dựng mạng qua cả 6 cơn bão bất ngờ (≥ ${L27_PASS} kiện mỗi phút) với vật tư C ≤ ${L27_DEEP_COST}. Câu hỏi thêm: mỗi hành lang gặp bão 10% thời gian, độc lập với nhau. Nếu hai tuyến đi khác hành lang, xác suất cả hai cùng hỏng là bao nhiêu?`,
      `Build a network that passes all 6 surprise storms (≥ ${L27_PASS} every minute) with materials C ≤ ${L27_DEEP_COST}. Plus: each corridor is stormed 10 % of the time, independently. With two routes in two different corridors, how likely is it that both are down at once?`,
    ),
    kind: "quiz",
    quiz: [{ id: "p", q: L("Xác suất cả hai tuyến cùng hỏng?", "Chance both routes are down?"), options: opt("20%", "10%", "1%", "0,1%") }],
    evaluate: ({ layout, answers }: DeepCtx) => {
      const r = K.runContract(L27, layout);
      const w = worstOf(r.scen);
      const c = r.g?.cost ?? Infinity;
      return {
        ok: answers?.p === "1%" && !!r.g && rate5(r.g) >= L27_PASS && w >= L27_PASS && c <= L27_DEEP_COST,
        lines: [L(`Bão bất ngờ: phút tệ nhất ${fmtVi(w)} (cần ≥ ${L27_PASS}) · vật tư C = ${Number.isFinite(c) ? c : "—"} (cần ≤ ${L27_DEEP_COST})`, `Surprise storms: worst minute ${fmt(w)} (need ≥ ${L27_PASS}) · materials C = ${Number.isFinite(c) ? c : "—"} (need ≤ ${L27_DEEP_COST})`)],
      };
    },
    solution: L(
      "0,1 × 0,1 = 0,01 = 1%. Mỗi mỏ một cửa lớn, đặt ở hai hành lang khác nhau. Một cửa đủ 90 kiện/phút nên mất một tuyến vẫn đủ hàng. Chuỗi trung chuyển nhỏ đắt hơn mà chỉ chở 60. Hai tuyến chung hành lang không độc lập: một cơn bão hạ cả hai.",
      "0.1 × 0.1 = 0.01 = 1 %. One large gate per quarry, in two different corridors: either alone carries 90/min. A small relay chain costs more and carries only 60; two routes in one corridor aren't independent — one storm takes both.",
    ),
  },
  refs: L27_REFS,
  ...NO_TEXT,
};

// ───────────── danh mục ─────────────

export const LEVELS5: Level2[] = [L25, L26, L27];
export const ISLANDS5: { id: Island; name: L2; levels: string[] }[] = [{ id: "kinhphong", name: L("Trạm Kinh Tuyến · cửa phóng", "Meridian Station · launch gates"), levels: ["paretogate", "twobeats", "hiddenstorm"] }];
