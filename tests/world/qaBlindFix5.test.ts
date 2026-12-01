/**
 * Hồi quy "Đợt 5" của chơi thử mù nhà máy (docs/ai-reviews/qa-blind/REPORT.md): lời chẩn đoán đường thuỷ bị cắt "…" ở dòng mục tiêu một
 * hàng (điện thoại ngang, màn 23) → có câu NGẮN nói ý chính; thẻ "Chọn Bộ chia mới ở thanh dưới" hiện ở màn sà lan dù màn không dùng bộ
 * chia → bài công cụ chỉ tự mở khi màn thật sự dùng công cụ đó (lời giải tham chiếu / màn ra mắt), còn lại chỉ khi người chơi tự cầm.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ALL_BY_ID, LEVEL2_BY_ID, ORDER, runContract, type JudgeCtx, type Level2 } from "@/lib/world/factory/levels2";
import { KIND } from "@/lib/world/factory/defs";
import { barge, dock, laneRoute, place, route } from "@/lib/world/factory/layoutKit";
import type { Command } from "@/lib/world/factory/sim";
import { EMPTY_SNAP, TUTORIALS, TUT_BY_ID, debutOf, focusOf, pickTutorial, type TutSnap } from "@/lib/world/factory/tutorial";
import { issueText, jamText, type WaterIssue } from "@/lib/world/factory/waterDiag";
import { optNum } from "@/components/world/factory/ui/QuestCard";

const root = path.resolve(__dirname, "../..");
const order = ORDER.map((id) => ({ id, tools: (ALL_BY_ID[id]?.tools ?? []) as readonly string[] }));
const snapOf = (id: string, extra: Partial<TutSnap> = {}): TutSnap => {
  const spec = LEVEL2_BY_ID[id] as Level2;
  return { ...EMPTY_SNAP, level: id, tools: spec.tools as string[], focus: focusOf(spec.refs, [], debutOf(order, id)), stars: 0, ...extra };
};
const eligible = (s: TutSnap) => TUTORIALS.filter((t) => t.id.startsWith("t-") && t.when(s)).map((t) => t.id);

test("Đợt 5 · màn 23 (sà lan): bài Bộ chia không tự mở; Luồng / sà lan và Đèn (ra mắt ở màn này) vẫn mở", () => {
  const s = snapOf("onelane");
  const ids = eligible(s);
  assert.ok(!ids.includes("t-split"), `bộ chia chỉ một trong ba lời giải dùng → không tự mở (có: ${ids})`);
  assert.ok(ids.includes("t-water"), "màn sà lan phải có bài Luồng và sà lan");
  assert.ok(ids.includes("t-signal"), "đèn ra mắt ở màn 23 (chỉ một lời giải dùng) vẫn phải được giới thiệu");
  // người chơi TỰ cầm bộ chia → bài của nó mở
  assert.ok(TUT_BY_ID.get("t-split")!.when({ ...s, tool: "split" }));
  // đã xem hết các bài màn 1–21 (trừ bộ chia) như người chơi thật: bài chạy đầu tiên ở màn 23 là bài đường thuỷ, không phải bộ chia
  const seen = new Set(["basics", "t-machine", "t-chest", "t-ins", "t-filter", "t-cross", "t-power", "t-fast", "t-fluid", "t-logic", "t-heat"]);
  assert.equal(pickTutorial(s, seen)?.id, "t-water");
});

test("Đợt 5 · lọc bài công cụ: đếm theo BÀI, màn ra mắt luôn giới thiệu, màn lớp 1 / Thế giới mở không lọc", () => {
  // màn 8: hầm 1/3 + cầu 1/3 lời giải — cùng bài "Hầm và cầu" → 2/3, vẫn mở
  assert.ok(eligible(snapOf("shoulder")).includes("t-cross"));
  // màn 24: có ô Đèn khối nhưng không lời giải nào dùng → chỉ mở khi tự cầm
  const s24 = snapOf("fleet");
  assert.ok(!eligible(s24).includes("t-signal"));
  assert.ok(TUT_BY_ID.get("t-signal")!.when({ ...s24, tool: "signal" }));
  // màn 25: cửa phóng ra mắt
  assert.ok(eligible(snapOf("paretogate")).includes("t-launch"));
  // màn lớp 1 (không có lời giải tham chiếu): không lọc — màn 2 vẫn dạy bộ chia
  assert.ok(TUT_BY_ID.get("t-split")!.when({ ...EMPTY_SNAP, level: "split", tools: ["belt", "split"] }));
  assert.equal(focusOf(undefined), undefined);
  // công cụ thêm của biến thể / bài Sâu tính là màn dùng
  assert.ok(focusOf([{ layout: [] }], ["press"])!.includes("press"));
  // màn có công cụ mới nào cũng có ít nhất một bài tự mở cho công cụ ra mắt (không để màn ra mắt "câm")
  for (const id of ORDER) {
    const spec = LEVEL2_BY_ID[id] as Level2 | undefined;
    if (!spec) continue;
    const deb = debutOf(order, id).filter((t) => TUTORIALS.some((x) => x.group?.includes(t)));
    if (!deb.length) continue;
    const s = snapOf(id);
    for (const t of deb) assert.ok(TUTORIALS.some((x) => x.group?.includes(t) && x.when(s)), `màn ${spec.n}: công cụ ra mắt "${t}" không có bài tự mở`);
  }
});

test("Đợt 5 · lời chẩn đoán đường thuỷ có câu NGẮN (dòng mục tiêu một hàng ở điện thoại ngang)", () => {
  const cases: WaterIssue[] = [
    { k: "nobarge" },
    { k: "nodock", role: 0 },
    { k: "nodock", role: 1 },
    { k: "face", x: 6, y: 7, role: 0 },
    { k: "face", x: 23, y: 7, role: 1 },
    { k: "hang", x: 6, y: 7, role: 0, side: true },
    { k: "hang", x: 6, y: 7, role: 1, side: false },
    { k: "noroute", x: 8, y: 8, role: 0, from: "barge", name: "A", dead: { x: 22, y: 1 } },
    { k: "noroute", x: 8, y: 8, role: 0, from: "barge", name: "A" },
    { k: "noroute", x: 6, y: 7, role: 1, from: "load" },
    { k: "noroute", x: 23, y: 7, role: 0, from: "unload" },
  ];
  const all = [...cases.map(issueText), jamText({ barges: [{ name: "A", x: 1, y: 1, phase: 1, n: 12 }, { name: "B", x: 2, y: 1, phase: 0, n: 0 }], at: { x: 1, y: 1 } }, { vi: "trong eo hẹp", en: "inside the narrow strait" })];
  for (const h of all) {
    assert.ok(h.short, `thiếu câu ngắn: ${h.vi.slice(0, 50)}`);
    for (const lang of ["vi", "en"] as const) {
      assert.ok(h.short[lang].length <= 62, `câu ngắn quá dài (${h.short[lang].length}): ${h.short[lang]}`);
      assert.ok(h.short[lang].length < h[lang].length, "câu ngắn phải ngắn hơn lời đầy đủ");
      assert.ok(!/\$\{|undefined|  /.test(h.short[lang]), `câu ngắn lỗi chữ: "${h.short[lang]}"`);
    }
  }
  // ca của ảnh f4-m-40: luồng một chiều cụt — câu ngắn nói CỤT + cách sửa, không bắt đầu bằng tên sà lan
  const dead = issueText(cases[7]);
  assert.match(dead.short!.vi, /CỤT.*(nối|xoay)/);
  assert.match(dead.short!.en, /dead-ends.*(extend|rotate)/);
});

test("Đợt 5 · dòng mục tiêu thu một hàng hiện câu ngắn, mở ▾ hiện đủ lời", () => {
  const ui = readFileSync(path.join(root, "components/world/factory/FactoryUi.tsx"), "utf8");
  assert.match(ui, /!goalOpen && hintText\?\.short/);
  const st = readFileSync(path.join(root, "components/world/factory/factoryState.ts"), "utf8");
  assert.match(st, /hintText: \{ vi: string; en: string; at\?: \{ x: number; y: number \}; short\?: \{ vi: string; en: string \} \} \| null/);
});

test("Đợt 5 · màn 23 chấm bố cục trống: nói 'chưa có sà lan', không '0 sà lan chỉ chở được ~31 kiện/phút'", () => {
  const L23 = LEVEL2_BY_ID["onelane"] as Level2;
  const r = runContract(L23, []);
  assert.ok(r.g, r.err);
  const ctx: JudgeCtx = { g: r.g!, layout: [], scen: r.scen, mode: "main" };
  const h = L23.hintOf!(ctx)!;
  assert.match(h.vi, /Chưa có sà lan/);
  assert.doesNotMatch(h.vi, /0 sà lan chỉ chở/);
  assert.ok(h.short, "có câu ngắn cho dòng mục tiêu");
  assert.doesNotMatch(L23.why(ctx).vi, /0 sà lan chỉ chở/);
});

const L24 = LEVEL2_BY_ID["fleet"] as Level2;
const chest = (x: number, y: number, d: 0 | 1 | 2 | 3) => place(x, y, KIND.CHEST, d, 24);
const quays: Command[] = [...route([[2, 3], [4, 3]]), chest(5, 3, 0), dock(6, 3, 2, 0), ...route([[15, 13], [15, 13]], 0), chest(16, 13, 0), dock(17, 13, 2, 0)];
function grade24(layout: Command[]): JudgeCtx {
  const r = runContract(L24, layout);
  assert.ok(r.g, r.err);
  return { g: r.g!, layout, scen: r.scen, mode: "main" };
}

test("Đợt 5 · màn 24: tuyến A chạy, tuyến B đứt một ô trước bến dỡ → báo đúng bến bốc B (trước: im lặng, lặp gợi ý chung)", () => {
  // bố cục người chơi (ảnh f5-m-08 / f5-m-10): luồng A xuống cột 22 vào bến dỡ (23,8) từ phía tây; luồng B lên cột 22 nhưng dừng ở hàng 10
  const layout: Command[] = [...quays, ...laneRoute([[7, 3], [22, 3], [22, 8]]), dock(23, 8, 0, 1), ...laneRoute([[18, 13], [22, 13], [22, 10]]), barge(10, 4), barge(19, 12)];
  const ctx = grade24(layout);
  assert.equal(L24.judge(ctx).pass, false);
  const h = L24.hintOf!(ctx)! as { vi: string; en: string; short?: { vi: string }; at?: { x: number; y: number } };
  assert.ok(h, "có lời chẩn đoán");
  assert.match(h.vi, /Từ bến bốc \(vòng vàng\) không có đường luồng tới bến dỡ/);
  assert.deepEqual(h.at, { x: 17, y: 13 }, "vòng vàng ở bến bốc của mỏ B");
  assert.ok(h.short);
  assert.match(L24.why(ctx).vi, /không có đường luồng tới bến dỡ/);
});

test("Đợt 5 · màn 24: mạng chung không kẹt (vòng một chiều qua A → chợ → B) → 'hai tuyến chạm nhau, sà lan dồn về mỏ B'", () => {
  const ring: Command[] = [
    ...quays,
    ...laneRoute([[7, 3], [23, 3], [23, 7]], true, 1),
    dock(23, 8, 0, 1),
    ...laneRoute([[23, 9], [23, 13], [18, 13]], true, 2),
    ...laneRoute([[17, 12], [17, 10], [6, 10], [6, 4]], true, 3),
    barge(8, 4),
    barge(12, 4),
    barge(16, 4),
  ];
  const ctx = grade24(ring);
  assert.equal(L24.judge(ctx).pass, false);
  const h = L24.hintOf!(ctx)! as { vi: string; en: string; short?: { vi: string }; at?: { x: number; y: number } };
  assert.match(h.vi, /chạm nhau/);
  assert.match(h.en, /touch/);
  assert.deepEqual(h.at, { x: 23, y: 8 }, "vòng vàng ở bến dỡ chung");
  assert.ok(h.short && h.short.vi.length <= 62);
  // lời giải tham chiếu (mạng riêng / vòng riêng) không bị báo nhầm
  for (const ref of L24.refs) assert.equal(L24.hintOf!(grade24(ref.layout)), null, ref.id);
});

test("Đợt 5 · màn ra mắt công cụ: bài công cụ MỚI chạy trước bài công cụ cũ (màn 25: Cửa phóng trước Bộ chia)", () => {
  const s = { ...snapOf("paretogate"), debut: debutOf(order, "paretogate") };
  assert.ok(s.debut!.includes("launch"));
  const seen = new Set(["basics", "t-machine", "t-chest", "t-ins", "t-filter", "t-cross", "t-power", "t-fast", "t-fluid", "t-logic", "t-heat", "t-water", "t-signal"]);
  assert.equal(pickTutorial(s, seen)?.id, "t-launch", "trước: t-split (ưu tiên 10) chiếm khe suốt màn 25");
  // không có thông tin ra mắt (test cũ / Thế giới mở): giữ thứ tự ưu tiên cũ
  assert.equal(pickTutorial(snapOf("paretogate"), seen)?.id, "t-split");
});

test("Đợt 5 · thẻ cửa phóng: phễu rỗng lúc cửa sổ mở → nhãn 'Phễu rỗng' + lời chỉ cách (trước: 'Sẵn sàng' xanh với phễu 0/15)", () => {
  const ui = readFileSync(path.join(root, "components/world/factory/FactoryUi.tsx"), "utf8");
  assert.match(ui, /why === MISS\.EMPTY\s*\n?\s*\? \{ t: T\("Phễu rỗng", "Hopper empty"\), c: "s2" \}/);
  assert.match(ui, /why === MISS\.FULL\s*\n?\s*\? \{ t: T\("Hoãn: bệ đầy", "Held: pad full"\)/);
  assert.match(ui, /phễu rỗng: chưa có hàng vào/);
});

test("Đợt 5 · màn 27: sửa xong lỗi thì dòng mục tiêu không bung khối gợi ý chung; đóng thẻ kết quả trên điện thoại về một hàng; chữ cảm ứng không nhắc phím R", () => {
  const ui = readFileSync(path.join(root, "components/world/factory/FactoryUi.tsx"), "utf8");
  // chỉ mở khi gợi ý vừa bật hoặc có lời chẩn đoán MỚI (không mở khi lời chẩn đoán vừa hết)
  assert.match(ui, /if \(hint && \(!hintWas\.current \|\| hintText\)\) setGoalOpen\(!\(compact && tool !== "view" && hintText\?\.short\)\);/);
  assert.match(ui, /if \(phase === "build" && compact && tool !== "view"\) setGoalOpen\(false\);/);
  const st = readFileSync(path.join(root, "components/world/factory/factoryState.ts"), "utf8");
  assert.match(st, /const rotVi = touch \? "Chạm ô đó rồi bấm Xoay ↻" : "Xoay \(R\)";/);
  assert.doesNotMatch(st, /hàng tắc\. Xoay \(R\) hoặc nối băng/);
});

test("Đợt 5 · bản tiếng Anh: đáp án thập phân dùng dấu chấm, '1 barge' số ít, công thức dài xuống dòng trong thẻ", () => {
  assert.equal(optNum("1,5", "en"), "1.5");
  assert.equal(optNum("2,5", "en"), "2.5");
  assert.equal(optNum("1,5", "vi"), "1,5");
  assert.equal(optNum("3,600", "en"), "3,600", "không đụng dấu phẩy hàng nghìn của tiếng Anh");
  assert.equal(optNum("24", "en"), "24");
  // màn 25: các nhãn đáp án bản en không còn dấu phẩy thập phân
  const L25 = LEVEL2_BY_ID["paretogate"] as Level2;
  for (const o of L25.predict!.options) assert.doesNotMatch(optNum(o.label, "en"), /^\d+,\d+$/);
  // màn 22: một sà lan → "1 barge"
  const L22 = LEVEL2_BY_ID["bargeclock"] as Level2;
  const one = [...route([[2, 4], [4, 4]]), chest(5, 4, 0), dock(6, 4, 2, 0, 3), ...laneRoute([[7, 4], [20, 4], [20, 6]]), dock(21, 6, 0, 1), barge(8, 5)];
  const r = runContract(L22, one);
  assert.ok(r.g, r.err);
  const lines = L22.judge({ g: r.g!, layout: one, scen: r.scen, mode: "main" }).lines.map((l) => l.en).join(" | ");
  assert.match(lines, /· 1 barge ·/);
  assert.doesNotMatch(lines, /1 barges/);
  const css = readFileSync(path.join(root, "components/world/factory/factory.css"), "utf8");
  assert.match(css, /\.w-fc__why code \{[^}]*white-space: normal;[^}]*overflow-wrap: anywhere;/);
});

test("Đợt 5 · bước 'Chạm bến bốc' chỉ vào bến BỐC, không vào bến dỡ quét trước", () => {
  const t = TUT_BY_ID.get("t-water")!;
  const step = t.steps.find((x) => x.id === "rule")!;
  // bến dỡ (p0 = 1) ở hàng trên — đứng trước trong thứ tự quét; bến bốc (p0 = 0) ở hàng dưới
  const grid: Record<string, { kind: number; dir: number; locked: boolean; p0: number }> = {
    "5,1": { kind: KIND.DOCK, dir: 0, locked: false, p0: 1 },
    "2,4": { kind: KIND.DOCK, dir: 2, locked: false, p0: 0 },
  };
  const s: TutSnap = { ...EMPTY_SNAP, level: "bargeclock", W: 8, H: 6, cell: (x, y) => grid[`${x},${y}`] ?? null };
  assert.deepEqual(step.targetOf!(s), { spots: [[2, 4]] });
});
