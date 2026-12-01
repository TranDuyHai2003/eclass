/**
 * Hồi quy từ chơi thử mù C (docs/ai-reviews/factory-map/playtest/C-sinhvien-desktop/REPORT.md): mỗi test ghi mã lỗi Bx / mục.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHEST_CAP, ITEM, KIND } from "@/lib/world/factory/defs";
import { FactorySim, type Command } from "@/lib/world/factory/sim";
import { LEVEL_BY_ID, fmla } from "@/lib/world/factory/levels";
import { LEVEL2_BY_ID, LEVELS2, insightEarned, runContract, variantViable, type JudgeCtx, type Level2, type Mode } from "@/lib/world/factory/levels2";
import { liveRate, sourceCapPerMin } from "@/lib/world/factory/host";
import { belt, pair, place, route } from "@/lib/world/factory/layoutKit";
import { connectLast, deadEnds, layoutIssue, outIssue, protectGates, unfedStubs, type DEnt, type DMap } from "@/lib/world/factory/diag";

const ctxOf = (spec: Level2, layout: Command[], mode: Mode = "main"): JudgeCtx => {
  const r = runContract(spec, layout, mode);
  assert.ok(r.g, `${spec.id}: ${r.err}`);
  return { g: r.g!, layout, scen: r.scen, mode };
};

test("B3 · miệng cầu / hầm nhận hàng nạp cạnh từ ô băng kề bên (trước: im lặng 0/phút)", () => {
  const l = LEVEL2_BY_ID.shoulder;
  // băng lên dọc cột 11 rồi đâm vào miệng cầu (11,0) từ phía Nam — miệng hướng Đông
  const side = [...route([[3, 7], [11, 7], [11, 1]]), pair(KIND.BRIDGE, 11, 0, 0, 5), ...route([[17, 0], [24, 0], [24, 6]], 1), belt(24, 7, 0)];
  const r = runContract(l, side, "variant");
  assert.ok(r.g, r.err);
  assert.equal(r.g!.minPerMin, 180);
  // hầm trên mặt phẳng: nạp cạnh từ phía Bắc; phía trước miệng vẫn không nhận
  const sim = new FactorySim(10, 4, { ruleset: 2 });
  sim.setup({ k: "place", x: 2, y: 0, kind: KIND.SOURCE, dir: 1, p0: ITEM.CRATE, p1: 180 * 60 });
  sim.setup(belt(2, 1, 1));
  assert.ok(sim.setup(pair(KIND.TUNNEL, 2, 2, 0, 4)).ok);
  sim.setup({ k: "place", x: 7, y: 2, kind: KIND.SINK, dir: 0 });
  sim.run(1200);
  assert.ok(sim.crafts[sim.entAt(7, 2)] > 30, "hầm nhận hàng nạp cạnh");
  // phía trước miệng (băng trên mặt đất, phía trên lòng hầm, chạy ngược) vẫn bị từ chối
  const front = new FactorySim(10, 4, { ruleset: 2 });
  assert.ok(front.setup(pair(KIND.TUNNEL, 2, 2, 0, 3)).ok);
  assert.ok(front.setup({ k: "place", x: 4, y: 2, kind: KIND.SOURCE, dir: 2, p0: ITEM.CRATE, p1: 180 * 60 }).ok);
  assert.ok(front.setup(belt(3, 2, 2)).ok);
  front.setup({ k: "place", x: 6, y: 2, kind: KIND.SINK, dir: 0 });
  front.run(600);
  assert.equal(front.crafts[front.entAt(6, 2)], 0);
});

test("B1 · màn 7 ★3 (18 kiện / 6 s): chấm theo đúng lịch biến thể (≥ 17/18), lời giải thích 18 − 6, không còn 24 − 12", () => {
  const l = LEVEL2_BY_ID.night;
  const v = ctxOf(l, l.refs[0].layout, "variant");
  const j = l.judge(v);
  assert.ok(j.pass, JSON.stringify(j.lines));
  assert.match(j.lines[0].vi, /17\/18/);
  assert.doesNotMatch(j.lines[0].vi, /23\/24/);
  assert.match(l.why(v).vi, /18 kiện/);
  assert.equal(l.variant2.formula, "max(A(t) − D(t)) = 18 − 6 = 12");
  // hợp đồng chính vẫn đòi 23/24
  assert.match(l.judge(ctxOf(l, l.refs[0].layout)).lines[0].vi, /23\/24/);
});

test("B2 · màn 8 ★3: bố cục tắc (0/phút) → đáp án là số đo thật, không làm tròn thành 120; không hỏi \"vì sao vẫn giữ 180\"; lời giải thích không ghi min(180,240)=0", () => {
  const l = LEVEL2_BY_ID.shoulder;
  // tuyến dốc có hai đầu băng đâm vào nhau (như ảnh 36t) → 0/phút
  const jam = [...route([[3, 7], [3, 12], [16, 12], [16, 8]], 3), ...route([[16, 6], [16, 7]], 1), ...route([[17, 7], [24, 7]])];
  const c = ctxOf(l, jam, "variant");
  assert.equal(c.g.minPerMin, 0);
  const a = l.variant2.answerOf(c);
  assert.equal(a, "0");
  assert.equal(variantViable(l, a), false);
  assert.doesNotMatch(l.why(c).vi, /= 0 —/);
  assert.match(l.why(c).vi, /đứt hoặc tắc/);
  // tuyến thông vẫn trả lựa chọn đúng
  assert.equal(l.variant2.answerOf(ctxOf(l, l.refs[2].layout, "variant")), "180");
});

test("B4 · màn 4 ★3 (nguồn 150): lời giải thích theo đúng nguồn của bản đồ đã chấm", () => {
  const l = LEVEL2_BY_ID.slots;
  const two = l.refs.find((r) => r.id === "serial")!.layout;
  const v = ctxOf(l, two, "variant");
  const w = l.why(v).vi;
  assert.match(w, /nguồn 150/);
  assert.match(w, /min\(150, 120\) = 120/);
  assert.doesNotMatch(w, /nguồn chỉ 120 nên đo được 150/);
  assert.equal(l.variant2.formula, "min(150, k × 60)");
  const three = ctxOf(l, l.refs.find((r) => r.id === "split3")!.layout, "variant");
  assert.match(l.why(three).vi, /min\(150, 180\) = 150/);
  assert.match(l.why(ctxOf(l, two)).vi, /nguồn 120/);
});

test("B5 · màn 3: lời giải thích hiện TRƯỚC câu chuyển giao không chứa đáp án ƯCLN; lời giải riêng chỉ hiện sau khi trả lời", () => {
  const l = LEVEL_BY_ID.rhythm;
  assert.ok(l.quiz && l.quizExplain);
  for (const lang of ["vi", "en"] as const) {
    assert.doesNotMatch(l.explain[lang], /ƯCLN|GCD|18[;,] 24/);
    assert.match(l.quizExplain![lang], /6/);
  }
});

test("B7 · màn 7: gợi ý theo bố cục thật — kho xoay sai chỉ ra mặt xuất, không đổ lỗi \"hai ô băng\"", () => {
  const l = LEVEL2_BY_ID.night;
  // kho quay lên phía Bắc (xuất ra ô trống), băng tới bến vẫn có
  const wrong = [place(11, 6, KIND.CHEST, 3, CHEST_CAP), belt(12, 6, 0)];
  const c = ctxOf(l, wrong);
  assert.equal(l.judge(c).pass, false);
  const h = l.hintOf!(c)!;
  // chơi thử D · bug 7: không in toạ độ lưới — ô được tô vòng trên bản đồ (`at`)
  assert.match(h.vi, /Kho của bạn đang xuất về một ô trống/);
  assert.doesNotMatch(h.vi, /\(\d+,\d+\)/);
  assert.deepEqual(h.at, { x: 11, y: 5 });
  assert.doesNotMatch(l.hint.vi, /Hai ô băng thẳng/);
  // không kho, băng ngắn → gợi ý chỗ chứa
  const short = ctxOf(l, [belt(11, 6, 0), belt(12, 6, 0)]);
  assert.match(l.hintOf!(short)!.vi, /2 ô băng chứa tối đa ~8/);
});

test("B8 · màn 11 biến thể sâu: công thức ghi rõ s = Q·S/D = 800 trên Q = 1200 (⅔), không còn \"s = 800\" trơ trọi", () => {
  // chơi thử D · bug 3: công thức chuyển sang lời giải (hiện SAU khi kiểm chứng), đề không in sẵn đáp án
  const g = LEVEL2_BY_ID.membrane.deep.solution!;
  assert.match(g.vi, /s = Q·S\/D = 1200·80\/120 = 800/);
  assert.match(g.en, /⅔ speed/);
});

test("B9 · nhãn sống của bến: cần ≥ 10 s mẫu và không vượt tổng tốc độ nguồn (hàng tồn xả ra không đẩy nhãn lên 147 khi nguồn 120)", () => {
  // màn 4: nguồn 120/phút
  const sim = new FactorySim(24, 17, { ruleset: 2 });
  sim.setup({ k: "place", x: 1, y: 8, kind: KIND.SOURCE, dir: 0, p0: ITEM.CRATE, p1: 120 * 60 });
  assert.equal(sourceCapPerMin(sim), 120);
  // 49 món trong 20 s = 147/phút (xả tồn) → hiện 120
  assert.equal(liveRate(49, 20, 120), 120);
  assert.equal(liveRate(30, 20, 120), 90);
  assert.equal(liveRate(5, 3, 120), 0, "chưa đủ mẫu");
  // nguồn xung (màn 7): 24 pha / chu kỳ 480 tick = 60/phút
  const l7 = new FactorySim(24, 15, { ruleset: 2 });
  l7.setSchedules(LEVEL2_BY_ID.night.scheds!);
  l7.setup({ k: "place", x: 10, y: 6, kind: KIND.SOURCE, dir: 0, p0: ITEM.CRATE, p1: 0, p2: 1 });
  assert.equal(sourceCapPerMin(l7), 60);
});

// ───────────── F / G: chẩn đoán tĩnh trên gương bố cục (lib/world/factory/diag.ts) ─────────────

function mapOf(W: number, H: number, ents: DEnt[], height?: number[], ramp?: number[]): DMap {
  const g = new Map(ents.map((e) => [e.y * W + e.x, e]));
  return { W, H, at: (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? undefined : g.get(y * W + x)), height, ramp };
}
const B = (x: number, y: number, dir: number, locked = false): DEnt => ({ kind: KIND.BELT, x, y, dir, p0: 0, p1: 0, locked });

test("G · đầu băng không đổ vào đâu: ô trống / mép / công trình không nhận / vách bậc → đỏ; có tay lấy tại ô thì không", () => {
  const sink: DEnt = { kind: KIND.SINK, x: 3, y: 0, dir: 0, p0: 0, p1: 0 };
  const m = mapOf(6, 3, [B(1, 0, 0), B(2, 0, 0), sink, B(1, 2, 0), B(2, 1, 2), B(5, 2, 0)]);
  const dead = deadEnds(m, [B(1, 0, 0), B(2, 0, 0), B(1, 2, 0), B(2, 1, 2), B(5, 2, 0)]);
  const at = (x: number, y: number) => dead.find((d) => d.x === x && d.y === y)?.why;
  assert.equal(at(2, 0), undefined, "đổ vào bến");
  assert.equal(at(1, 2), "nothing");
  assert.equal(at(5, 2), "edge");
  assert.equal(at(2, 1), "nothing");
  // băng đâm vào MẶT XUẤT của máy → không nhận
  const press: DEnt = { kind: KIND.MACHINE, x: 2, y: 1, dir: 2, p0: 0, p1: 0 };
  assert.equal(outIssue(mapOf(5, 3, [B(1, 1, 0), press]), B(1, 1, 0)), "refuse");
  assert.equal(outIssue(mapOf(5, 3, [B(3, 1, 2), press]), B(3, 1, 2)), null, "mặt sau của máy nhận");
  // tay gắp lấy ngay tại ô cuối → không phải đầu cụt
  const ins: DEnt = { kind: KIND.INSERTER, x: 2, y: 1, dir: 0, p0: 0, p1: 0 };
  assert.equal(outIssue(mapOf(5, 3, [B(1, 1, 0), ins]), B(1, 1, 0)), null);
  // vách bậc không dốc
  const h = [0, 0, 1, 1, 0, 0, 1, 1];
  assert.equal(outIssue(mapOf(4, 2, [B(1, 0, 0), B(2, 0, 0)], h, new Array(8).fill(0)), B(1, 0, 0)), "cliff");
  // miệng vào hầm / cầu nhận nạp cạnh (B3) → không đỏ
  const entry: DEnt = { kind: KIND.BRIDGE, x: 2, y: 0, dir: 0, p0: 0, p1: 0, p2: 3 };
  assert.equal(outIssue(mapOf(6, 2, [B(2, 1, 3), entry]), B(2, 1, 3)), null);
});

test("F · ô cuối của nét kéo: giữ băng tuyến chính (không xoay vào tường), tự rẽ vào cổng nhận duy nhất kề bên", () => {
  // tuyến chính chạy Đông ở hàng 2; kéo nhánh từ (3,0) xuống (3,2) → ô cuối nằm TRÊN tuyến chính
  const main = [B(1, 2, 0), B(2, 2, 0), B(3, 2, 0), B(4, 2, 0)];
  const m = mapOf(8, 4, main);
  const p = connectLast([{ x: 3, y: 0, dir: 1 }, { x: 3, y: 1, dir: 1 }, { x: 3, y: 2, dir: 1 }], m);
  assert.deepEqual(p, [{ x: 3, y: 0, dir: 1 }, { x: 3, y: 1, dir: 1 }], "không ghi đè ô tuyến chính");
  // kéo ngược chiều cả tuyến (đảo hướng) → vẫn ghi đè
  assert.equal(connectLast([{ x: 5, y: 2, dir: 2 }, { x: 4, y: 2, dir: 2 }], m).length, 2);
  // ô cuối mới hướng ra chỗ trống, máy nằm cạnh (mặt nhận) → rẽ vào máy
  const press: DEnt = { kind: KIND.MACHINE, x: 4, y: 1, dir: 0, p0: 0, p1: 0 };
  const q = connectLast([{ x: 2, y: 2, dir: 0 }, { x: 3, y: 2, dir: 0 }, { x: 4, y: 2, dir: 0 }], mapOf(8, 4, [press]));
  assert.equal(q[q.length - 1].dir, 3, "rẽ lên máy ở phía Bắc");
  // băng song song cạnh nét không phải chỗ nối
  const par = connectLast([{ x: 2, y: 2, dir: 0 }, { x: 3, y: 2, dir: 0 }], mapOf(8, 4, [B(3, 1, 0)]));
  assert.equal(par[1].dir, 0);
  // phía trước đã nhận → giữ nguyên
  const fwd = connectLast([{ x: 2, y: 2, dir: 0 }, { x: 3, y: 2, dir: 0 }], mapOf(8, 4, [B(4, 2, 1), press]));
  assert.equal(fwd[1].dir, 0);
  // hai cổng kề → không đoán
  const two = connectLast([{ x: 2, y: 2, dir: 0 }, { x: 3, y: 2, dir: 0 }], mapOf(8, 4, [{ ...press, x: 3, y: 1 }, { ...press, x: 3, y: 3, dir: 2 }]));
  assert.equal(two[1].dir, 0);
});

// ───────────── chơi thử A (lớp 7) ─────────────

test("A4 · mọi màn × biến thể: lời giải thích / dòng chấm / công thức lấy số của BẢN ĐỒ biến thể, không còn số của hợp đồng chính", () => {
  // [màn, chuỗi phải có (số của biến thể), chuỗi không được có (số cũ)]
  const want: Record<string, { has: RegExp[]; not: RegExp[] }> = {
    slots: { has: [/150/], not: [/nguồn chỉ 120/] },
    sort: { has: [/min\(40/], not: [/min\(30/] },
    priority: { has: [/Nguồn 24/, /24 −/], not: [/42 −/, /≥ 26/] },
    night: { has: [/18/], not: [/24 − 12/, /23\/24/] },
    brownout: { has: [/40/], not: [/80\/120/] },
    membrane: { has: [/22 ÷ 2/], not: [/30 ÷ 2/] },
  };
  for (const l of LEVELS2) {
    const w = want[l.id];
    if (!w) continue;
    const r = runContract(l, l.refs[0].layout, "variant");
    assert.ok(r.g, `${l.id}: ${r.err}`);
    const c: JudgeCtx = { g: r.g!, layout: l.refs[0].layout, scen: r.scen, mode: "variant" };
    const text = [l.why(c).vi, ...l.judge(c).lines.map((x) => x.vi), fmla(l.variant2.formula ?? l.formula, "vi")].join(" | ");
    for (const re of w.has) assert.match(text, re, `${l.id}: thiếu ${re} trong "${text}"`);
    for (const re of w.not) assert.doesNotMatch(text, re, `${l.id}: còn số cũ ${re} trong "${text}"`);
  }
  // màn 6 biến thể nguồn 24: bố cục ưu tiên ĐẠT ngưỡng của chính biến thể (trước: đòi cát dư ≥ 26 — không thể)
  const l6 = LEVEL2_BY_ID.priority;
  const prio = ctxOf(l6, l6.refs[0].layout, "variant");
  assert.ok(l6.judge(prio).pass, JSON.stringify(l6.judge(prio).lines));
  assert.equal(l6.variant2.answerOf(prio), "15/9");
});

test("A2 · ★3 chỉ khi biến thể chạy ổn VÀ dự đoán khớp VÀ \"vì sao\" đúng (đoán sai mà trả lời đúng \"vì sao\" không còn ★3)", () => {
  const l = LEVEL2_BY_ID.priority;
  const a = l.variant2.why.answer;
  assert.equal(insightEarned(l, "12/12", "15/9", a), false, "đoán sai");
  assert.equal(insightEarned(l, "15/9", "15/9", a), true);
  assert.equal(insightEarned(l, "15/9", "15/9", a === "a" ? "b" : "a"), false, "vì sao sai");
  assert.equal(insightEarned(l, "3/0", "3/0", a), false, "biến thể chưa chạy ổn");
  assert.equal(insightEarned(l, "15/9", null, a), false, "chưa dự đoán");
});

test("A6 · nét kéo đi qua ô cửa bến không ghi đè hướng của nó", () => {
  const sink: DEnt = { kind: KIND.SINK, x: 5, y: 2, dir: 0, p0: 0, p1: 0 };
  const gate = B(4, 2, 0);
  const m = mapOf(8, 5, [sink, gate]);
  const r = protectGates([{ x: 4, y: 0, dir: 1 }, { x: 4, y: 1, dir: 1 }, { x: 4, y: 2, dir: 1 }, { x: 4, y: 3, dir: 1 }], m);
  assert.equal(r.kept, 1);
  assert.ok(!r.path.some((p) => p.x === 4 && p.y === 2));
  // cùng hướng → không phải ghi đè
  assert.equal(protectGates([{ x: 3, y: 2, dir: 0 }, { x: 4, y: 2, dir: 0 }], m).kept, 0);
});

test("A7 · gợi ý theo bố cục: đầu cụt / vòng kín / tay thả vào ô trống / máy không ai cấp", () => {
  assert.deepEqual(layoutIssue(mapOf(6, 3, [B(1, 1, 0)]), [B(1, 1, 0)]), { k: "dead", x: 1, y: 1, why: "nothing" });
  const loop = [B(1, 1, 0), B(2, 1, 1), B(2, 2, 2), B(1, 2, 3)];
  assert.equal(layoutIssue(mapOf(6, 4, loop), loop)?.k, "loop");
  const sink: DEnt = { kind: KIND.SINK, x: 3, y: 1, dir: 0, p0: 0, p1: 0, locked: true };
  const ins: DEnt = { kind: KIND.INSERTER, x: 2, y: 2, dir: 1, p0: 0, p1: 0 };
  const ok = [B(1, 1, 0), B(2, 1, 0), sink, ins];
  assert.deepEqual(layoutIssue(mapOf(6, 5, ok), ok), { k: "drop", x: 2, y: 2, dx: 2, dy: 3 });
  const fine = [B(1, 1, 0), B(2, 1, 0), sink];
  assert.equal(layoutIssue(mapOf(6, 5, fine), fine), null);
});

test("B7 (phone) · cuống bến chưa ai đổ vào được chỉ ra; băng dừng cách cuống một ô → đầu cụt + gợi ý cuống", () => {
  const sink: DEnt = { kind: KIND.SINK, x: 6, y: 2, dir: 0, p0: 0, p1: 0, locked: true };
  const stub = [B(4, 2, 0, true), B(5, 2, 0, true)];
  const gap = [B(1, 2, 0), B(2, 2, 0)];
  const ents = [sink, ...stub, ...gap];
  const m = mapOf(8, 4, ents);
  assert.deepEqual(unfedStubs(m, ents).map((e) => [e.x, e.y]), [[4, 2]]);
  assert.deepEqual(layoutIssue(m, ents), { k: "dead", x: 2, y: 2, why: "nothing" });
  // nối vào tận cuống → hết
  const ok = [...ents, B(3, 2, 0)];
  const m2 = mapOf(8, 4, ok);
  assert.equal(unfedStubs(m2, ok).length, 0);
  assert.equal(layoutIssue(m2, ok), null);
  // chưa xây gì: gợi ý chỉ ra cuống
  const bare = [sink, ...stub];
  assert.deepEqual(layoutIssue(mapOf(8, 4, bare), bare), { k: "stub", x: 4, y: 2 });
});
