/**
 * Màn 4–12 (lib/world/factory/levels2.ts — RESEARCH_PHASE1_CODEX.md §2): mỗi màn
 *  • trạng thái đầu KHÔNG đạt; đáp án câu dự đoán = số đo của BÀN THỬ trên lõi thật;
 *  • ≥ 3 lời giải tham chiếu KHÁC kiến trúc (dựng bằng lệnh công khai) đều đạt, đúng số kỳ vọng, nằm ở các điểm khác nhau trên mặt đánh đổi;
 *  • ngưỡng sao "tối ưu" đạt được nhưng không phải lời giải nào cũng đạt; biến thể / biến thể sâu chạy và có mục tiêu đo được;
 *  • các cách lách (tồn có sẵn, lạm dụng cửa sổ đo, kho làm nguồn vô hạn, đổi bố cục giữa lúc đo, tay gắp lách vách / lấy trước điểm trộn,
 *    công cụ / tham số ngoài màn) bị giao thức chạy lạnh + kiểm bố cục chặn.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHEST_CAP, GEN_WHEEL, GEN_WIND, INS, ITEM, KIND, SPLIT_MODE, TPS } from "@/lib/world/factory/defs";
import type { Command } from "@/lib/world/factory/sim";
import { layoutCommands, grade } from "@/lib/world/factory/grading";
import {
  ALL_LEVELS,
  AXES,
  LEVELS2,
  LEVELS3,
  LEVELS4,
  LEVELS5,
  LEVEL2_BY_ID,
  ORDER,
  axisValue,
  boolCases,
  buildSim,
  mdOne,
  runContract,
  validateLayout,
  type JudgeCtx,
  type Level2,
} from "@/lib/world/factory/levels2";
import { belt, ins, pair, place, pole, route } from "@/lib/world/factory/layoutKit";

const L10_TOP_TEST = [pole(4, 8), pole(7, 5), pole(12, 5)];
const ctxOf = (spec: Level2, layout: Command[], mode: "main" | "variant" | "deep" = "main"): JudgeCtx => {
  const r = runContract(spec, layout, mode);
  assert.ok(r.g, `${spec.id}: ${r.err}`);
  return { g: r.g!, layout, scen: r.scen, mode };
};

test("danh mục: 12 màn theo thứ tự, mỗi màn 4–12 đủ dữ liệu (dự đoán có đáp án trong lựa chọn, 2 trục, 3 lời giải, chuyển giao, biến thể sâu)", () => {
  assert.equal(ORDER.length, 12 + LEVELS3.length + LEVELS4.length + LEVELS5.length);
  assert.deepEqual(ORDER.slice(3, 12), LEVELS2.map((l) => l.id));
  assert.equal(new Set(ALL_LEVELS.map((l) => l.id)).size, ALL_LEVELS.length);
  for (const l of LEVELS2) {
    assert.equal(l.ruleset, 2);
    assert.ok(l.predict.options.some((o) => o.id === l.predict.answer), l.id);
    assert.ok(l.transfer.options.some((o) => o.id === l.transfer.answer), l.id);
    assert.ok(l.variant2.why.options.some((o) => o.id === l.variant2.why.answer), l.id);
    assert.ok(l.refs.length >= 3, l.id);
    assert.equal(new Set(l.refs.map((r) => r.id)).size, l.refs.length);
    for (const a of l.axes) assert.ok(AXES[a], a);
    assert.ok(l.W * l.H >= 24 * 15, `${l.id}: bản đồ đủ rộng`);
    // mọi chữ có cả hai thứ tiếng
    for (const t of [l.name, l.goal, l.band, l.hint, l.stars.pass, l.stars.opt, l.stars.insight, l.deep.goal, l.deep.label, l.variant2.label]) assert.ok(t.vi && t.en, l.id);
  }
});

test("trạng thái đầu không đạt (bố cục rỗng) ở mọi màn 4–12", () => {
  for (const l of LEVELS2) {
    const c = ctxOf(l, []);
    assert.equal(l.judge(c).pass, false, l.id);
  }
});

test("đáp án câu dự đoán = số đo bàn thử trên lõi thật", () => {
  for (const l of LEVELS2) {
    const v = l.bench.run();
    assert.equal(l.bench.option(v), l.predict.answer, `${l.id}: bàn thử đo ${v}`);
  }
});

test("lời giải tham chiếu: ≥ 3 kiến trúc / màn, số đo đúng kỳ vọng, đều qua hợp đồng (trừ mẫu được đánh dấu chưa đạt)", () => {
  for (const l of LEVELS2) {
    const seen = new Set<string>();
    for (const r of l.refs) {
      assert.equal(validateLayout(l, r.layout), null, `${l.id}/${r.id}`);
      const c = ctxOf(l, r.layout);
      for (const [k, want] of Object.entries(r.expect)) {
        const got = axisValue(l, k as never, c);
        assert.ok(got !== null && Math.abs(got - (want as number)) < 0.06, `${l.id}/${r.id}: ${k} = ${got}, kỳ vọng ${want}`);
      }
      const j = l.judge(c);
      // màn 6 · chia đều 3 ngả (14/28) và màn 10 · hai mạng 80/40 (25) là mẫu QUA nhưng không tối ưu
      assert.ok(j.pass, `${l.id}/${r.id} phải đạt: ${JSON.stringify(j.lines)}`);
      // khác kiến trúc: bộ (C, F) khác nhau
      seen.add(`${c.g.cost}/${c.g.footprint}`);
    }
    assert.ok(seen.size >= 2, `${l.id}: các lời giải nằm ở điểm khác nhau trên mặt đánh đổi`);
  }
});

test("sao tối ưu: đạt được bằng ít nhất một lời giải, nhưng không phải mọi lời giải đều đạt (không tầm thường)", () => {
  const optOf = (l: Level2) => l.refs.map((r) => l.judge(ctxOf(l, r.layout)).opt);
  for (const l of LEVELS2) {
    const o = optOf(l);
    assert.ok(o.some(Boolean), `${l.id}: có lời giải tối ưu`);
  }
  // các màn mà tiêu chí tối ưu loại ít nhất một kiến trúc đạt hợp đồng
  for (const id of ["slots", "sort", "priority", "night", "shoulder", "wires", "brownout", "membrane"]) {
    const l = LEVEL2_BY_ID[id];
    assert.ok(optOf(l).some((x) => !x), `${id}: tối ưu không tầm thường`);
  }
  // màn 12: hai mẫu hai hành lang đạt nhờ F ≤ 77, mẫu ba hành lang đạt nhờ ĐỘ BỀN (đường khác nhau tới cùng sao)
  const l12 = LEVEL2_BY_ID.seaways;
  const three = ctxOf(l12, l12.refs[2].layout);
  assert.ok(three.g.footprint > 77);
  assert.deepEqual(three.scen!.map((s) => s.min), [330, 360, 330]);
  assert.ok(l12.judge(three).opt);
});

test("màn 4 · Nhịp Qua Khe: ổ chỉ nhận tay (băng qua vách bị từ chối); 1 tay = 60; nguồn 150 → 2 tay giữ 120, 3 tay 150; biến thể sâu công bằng", () => {
  const l = LEVEL2_BY_ID.slots;
  const through = route([[2, 8], [21, 8]]);
  assert.match(runContract(l, through).err ?? "", /slot/);
  // tay dài không có trong màn (lách vách dày)
  assert.match(validateLayout(l, [ins(9, 8, 0, INS.LONG)]) ?? "", /longInserter/);
  const serial = l.refs.find((r) => r.id === "serial")!.layout;
  const three = l.refs.find((r) => r.id === "split3")!.layout;
  const v2 = ctxOf(l, serial, "variant");
  assert.equal(v2.g.minPerMin, 120);
  assert.equal(l.variant2.answerOf(v2), "120");
  // phần dư bị giữ ở nguồn: nguồn chỉ nhả 120/phút, không mất món
  assert.equal(v2.g.lost, 0);
  const v3 = ctxOf(l, three, "variant");
  assert.equal(l.variant2.answerOf(v3), "150");
  // biến thể sâu: chia đều ba ngả NHƯNG trong ngân sách C ≤ 55 → phải đặt bộ chia sát vách; mẫu "ba ngả" của hợp đồng chính (C 61)
  // không đạt nguyên vẹn (chơi thử C: biến thể sâu đạt luôn bằng lời giải chính)
  const d3 = l.deep.evaluate({ layout: three });
  assert.equal(d3.ok, false, JSON.stringify(d3.lines));
  const compact = [...route([[2, 8], [6, 8]]), place(7, 8, KIND.SPLIT, 0), belt(8, 8, 0), ...route([[7, 7], [7, 4], [8, 4]]), ...route([[7, 9], [7, 12], [8, 12]]), ins(9, 4, 0), ins(9, 8, 0), ins(9, 12, 0), ...route([[10, 4], [10, 7]], 1), ...route([[10, 12], [10, 9]], 3), ...route([[10, 8], [21, 8]])];
  const dc = l.deep.evaluate({ layout: compact });
  assert.ok(dc.ok, JSON.stringify(dc.lines));
  for (const r of l.refs) assert.equal(l.deep.evaluate({ layout: r.layout }).ok, false, `${r.id}: lời giải chính không tự đạt biến thể sâu`);
  const serial3 = [...route([[2, 8], [7, 8]]), ...route([[8, 8], [8, 12]], 1), ...route([[8, 7], [8, 4]], 3).slice(0, 0), ins(9, 8, 0), ins(9, 12, 0), ...route([[10, 12], [10, 9]], 3), ...route([[10, 8], [21, 8]])];
  const d = l.deep.evaluate({ layout: serial3 });
  assert.equal(d.ok, false);
});

test("màn 5 · Màu Đi, Màu Ở: tay THƯỜNG trộn lại → kẹt; lấy trước điểm trộn bị chặn (khu nguồn khoá); 4 ca Boolean đúng luật", () => {
  const l = LEVEL2_BY_ID.sort;
  const plain = [...route([[8, 8], [19, 8]]), ...route([[20, 8], [20, 4]], 0), ins(9, 9, 1), ...route([[9, 10], [9, 12], [20, 12]])];
  const c = ctxOf(l, plain);
  assert.equal(l.judge(c).pass, false, "tay thường lấy món đầu bất kể loại → cát lẫn sang bến kiện");
  // lách: tay đặt cạnh tuyến nguồn khoá (trước điểm trộn) → ô không xây được
  const r = runContract(l, [ins(5, 6, 0, INS.FILTER, ITEM.CRATE)]);
  assert.match(r.err ?? "", /water/);
  // lách: tay lọc thả thẳng vào bến (bến chỉ nhận qua băng dẫn) → ô quanh bến không xây được
  assert.match(runContract(l, [ins(23, 5, 3, INS.FILTER, ITEM.CRATE)]).err ?? "", /water/);
  const truth = boolCases();
  assert.deepEqual(
    Object.fromEntries(Object.entries(truth).map(([k, v]) => [k, v.outcome])),
    { mr: "drop", mf: "hold", nr: "pass", nf: "pass" },
  );
  assert.ok(Object.values(truth).every((v) => v.conserved));
  assert.ok(l.deep.evaluate({ layout: [], answers: { mr: "drop", mf: "hold", nr: "pass", nf: "pass" } }).ok);
  assert.equal(l.deep.evaluate({ layout: [], answers: { mr: "drop", mf: "drop", nr: "pass", nf: "pass" } }).ok, false);
  // biến thể cát 40: cả ba kiến trúc theo kịp (trần tay 60)
  for (const ref of l.refs) assert.equal(l.variant2.answerOf(ctxOf(l, ref.layout, "variant")), "40", ref.id);
});

test("màn 6 · Phần Nước Giữ Lại: nguồn 24 tách ưu tiên (15/9) khỏi luân phiên (12/12) — câu biến thể do mô phỏng tính", () => {
  const l = LEVEL2_BY_ID.priority;
  const prio = l.refs[0].layout;
  assert.equal(l.variant2.answerOf(ctxOf(l, prio, "variant")), "15/9");
  const rr2 = prio.map((c) => (c.k === "place" && c.kind === KIND.SPLIT ? { ...c, p0: SPLIT_MODE.RR, p1: 0 } : c));
  const c42 = ctxOf(l, rr2);
  assert.ok(l.judge(c42).pass && l.judge(c42).opt, "ở nguồn 42 luân phiên hai ngả cũng ra 15/27");
  assert.equal(l.variant2.answerOf(ctxOf(l, rr2, "variant")), "12/12");
  assert.equal(l.variant2.answerOf(ctxOf(l, l.refs[2].layout, "variant")), "8/16");
  // chế độ lọc chưa mở ở màn 6
  assert.match(validateLayout(l, [place(10, 6, KIND.SPLIT, 0, SPLIT_MODE.FILTER, (ITEM.SAND << 2) | 1)]) ?? "", /split/);
  // biến thể sâu (nguồn 60, thêm 1 lò ép): ưu tiên → máy 1, dư luân phiên máy 2 / bến
  const deep = [...route([[2, 6], [9, 6]]), place(10, 6, KIND.SPLIT, 0, SPLIT_MODE.PRIORITY, 1), ...route([[10, 7], [10, 10], [21, 10]]), ...route([[12, 6], [16, 6], [16, 4], [21, 4]]), ...route([[10, 5], [10, 4]], 3), place(10, 3, KIND.MACHINE, 3, 0), ...route([[10, 2], [10, 1], [17, 1], [17, 4]], 1).slice(0, -1), belt(17, 3, 1)];
  const dv = l.deep.evaluate({ layout: deep });
  assert.ok(dv.ok, JSON.stringify(dv.lines));
});

test("màn 7 · Mẻ Hàng Đêm: hai ô băng thẳng 19/chu kỳ + 5 phát hụt mỗi chu kỳ; cửa sổ khớp chu kỳ; biến thể 18 kiện / 6 s → tồn đỉnh ≈ 12; M/D/1 thoả Little", () => {
  const l = LEVEL2_BY_ID.night;
  const c = ctxOf(l, [belt(11, 6, 0), belt(12, 6, 0)]);
  assert.deepEqual(c.g.sinks[0].perWindow.map((v) => (v * 480) / 1200), [19, 19, 19, 19, 19]);
  assert.equal(c.g.missedRelease, 25);
  assert.equal(c.g.start % 480, 0, "cửa sổ đo bắt đầu đúng đầu chu kỳ");
  assert.equal(l.judge(c).pass, false);
  // tồn đỉnh = chênh lũy kế lý tưởng 12 (18 phát − 6 vé trong 6 s) + món đang đi trên băng của từng bố cục; câu hỏi biến thể hỏi số
  // kiện ĐỨNG CHỜ (đã trừ thời gian đi đường) = 12 với mọi bố cục chạy ổn (chơi thử D · bug 2: trước băng vòng ra "18" ≠ đề)
  const want: Record<string, string> = { chest: "12", beltLoop: "12", twoQueues: "12" };
  for (const r of l.refs) {
    const v = ctxOf(l, r.layout, "variant");
    assert.ok((v.g.inventory.peak ?? 0) >= 12, r.id);
    assert.equal(l.variant2.answerOf(v), want[r.id], `${r.id}: tồn đỉnh ${v.g.inventory.peak}`);
    assert.equal(v.g.missedRelease, 0);
    assert.deepEqual(v.g.sinks[0].perWindow, [45, 45, 45, 45, 45], "18 kiện / chu kỳ");
  }
  const md = mdOne(2, 3 * 60 * TPS, 10 * 60 * TPS);
  assert.ok(Math.abs(md.lambda - 0.6) < 0.08, String(md.lambda));
  assert.ok(Math.abs(md.Lq - md.lambda * md.Wq) <= 0.05, JSON.stringify(md));
});

test("màn 7 · đánh đổi thật: kho gọn (F 2) nhưng đắt (C 11), băng vòng rẻ (C 4) nhưng chiếm chỗ — ★2 là hai đầu Pareto", () => {
  const l = LEVEL2_BY_ID.night;
  const [chest, loop, two] = l.refs.map((r) => ctxOf(l, r.layout));
  assert.ok(chest.g.cost > loop.g.cost && chest.g.footprint < loop.g.footprint, "kho không còn thắng mọi trục");
  assert.ok(l.judge(chest).opt && l.judge(loop).opt && !l.judge(two).opt);
  // băng vòng 6 ô: đạt hợp đồng nhưng không tối ưu (C 6, F 6)
  const loop6 = route([[11, 6], [11, 4], [12, 4], [12, 6]], 0);
  const c6 = ctxOf(l, loop6);
  assert.ok(l.judge(c6).pass && !l.judge(c6).opt);
});

test("màn 7 · biến thể sâu = bài thiết kế theo P95: kho bảo trì, một vòng băng đủ chỗ thì quá chậm, hai làn song song đạt", () => {
  const l = LEVEL2_BY_ID.night;
  // lời giải chính (kho) bị từ chối ở biến thể sâu
  assert.equal(l.deep.evaluate({ layout: l.refs[0].layout }).ok, false);
  for (const r of l.refs) assert.equal(l.deep.evaluate({ layout: r.layout }).ok, false, `${r.id}: lời giải chính không tự đạt`);
  // một vòng băng: ngắn → phát hụt; đủ chỗ (12 ô) → P95 ≈ 23 s > 15
  const loop = (k: number) => route([[11, 6], [11, 6 - k], [12, 6 - k], [12, 6]], 0);
  assert.equal(l.deep.evaluate({ layout: loop(3) }).ok, false);
  const big = l.deep.evaluate({ layout: loop(5) });
  assert.equal(big.ok, false, JSON.stringify(big.lines));
  // hai làn song song qua bộ chia: đủ chỗ mà ít ô nối tiếp → P95 ≈ 14 s
  const lanes = [place(11, 6, KIND.SPLIT, 0), ...route([[11, 5], [11, 4], [12, 4], [12, 5]], 1), ...route([[11, 7], [11, 8], [12, 8], [12, 7]], 3), belt(12, 6, 0)];
  const ok = l.deep.evaluate({ layout: lanes });
  assert.ok(ok.ok, JSON.stringify(ok.lines));
  // kho vẫn bị chặn ở bố cục biến thể sâu (công cụ bị bớt)
  assert.match(validateLayout(l, [place(11, 6, KIND.CHEST, 0, CHEST_CAP)], l.deep.mods) ?? "", /chest/);
});

test("màn 8 · Qua Vai Đá: Pareto (hầm nhanh nhất, dốc rẻ nhất, cầu bị trội); cấm khoan → hầm bị từ chối, cầu / dốc vẫn 180; chứng chỉ sâu từ kỷ lục", () => {
  const l = LEVEL2_BY_ID.shoulder;
  const [tun, bri, ramp] = l.refs.map((r) => ctxOf(l, r.layout).g);
  assert.ok(tun.tFirst! < bri.tFirst! && bri.tFirst! < ramp.tFirst!);
  assert.ok(ramp.cost < tun.cost && tun.cost < bri.cost);
  assert.match(runContract(l, l.refs[0].layout, "variant").err ?? "", /terrain/);
  for (const r of l.refs.slice(1)) assert.equal(l.variant2.answerOf(ctxOf(l, r.layout, "variant")), "180");
  assert.ok(l.deep.evaluate({ layout: [], bests: { cost: 32, tFirst: 21.95 } }).ok);
  assert.equal(l.deep.evaluate({ layout: [], bests: { cost: 36, tFirst: 21.95 } }).ok, false);
  // cầu không vượt được đất liền (không có ô nước / thấp hơn): luật lõi
  assert.match(runContract(l, [pair(KIND.BRIDGE, 3, 7, 0, 3)]).err ?? "", /terrain/);
});

test("màn 9 · Đường Dây Qua Mù: điểm khớp (mất cột → 0), mạng dự phòng chịu mất BẤT KỲ cột; nguồn điện không có trong màn", () => {
  const l = LEVEL2_BY_ID.wires;
  const straight = ctxOf(l, l.refs[0].layout);
  assert.ok(straight.scen!.every((s) => s.min === 0), "dây thẳng: mỗi cột là một điểm khớp");
  assert.equal(l.variant2.answerOf(straight), "0");
  const red = ctxOf(l, l.refs[2].layout);
  assert.ok(red.scen!.every((s) => s.min === 15));
  assert.equal(l.variant2.answerOf(red), "15");
  assert.ok(l.deep.evaluate({ layout: l.refs[2].layout }).ok);
  assert.equal(l.deep.evaluate({ layout: l.refs[0].layout }).ok, false);
  // lách: tự đặt nguồn điện cạnh máy
  assert.match(validateLayout(l, [place(17, 7, KIND.GEN, 0, GEN_WIND), pole(17, 6)]) ?? "", /gen/);
  // cột không đặt được trên nước
  assert.match(runContract(l, [pole(11, 6)]).err ?? "", /water/);
});

test("màn 10 · Chia Một Luồng Gió: 80 W cho hai máy → 20; biến thể trạm 40 W theo bố cục; lịch gió (biến thể sâu)", () => {
  const l = LEVEL2_BY_ID.brownout;
  const [one, two40, two80] = l.refs.map((r) => ctxOf(l, r.layout));
  assert.ok(l.judge(one).opt && !l.judge(two40).opt && !l.judge(two80).opt);
  // trạm còn 40 W: một mạng 40 + 40 = 80 W cho 120 W → 20; hai mạng 40/60 + 40/60 → 10 + 10; hai mạng 40/60 + 80/60 → 10 + 15
  assert.equal(l.variant2.answerOf(ctxOf(l, l.refs[0].layout, "variant")), "20");
  assert.equal(l.variant2.answerOf(ctxOf(l, l.refs[1].layout, "variant")), "20");
  assert.equal(l.variant2.answerOf(ctxOf(l, l.refs[2].layout, "variant")), "25");
  // nguồn điện tham số lạ (watt tuỳ ý) bị chặn
  assert.match(validateLayout(l, [place(14, 7, KIND.GEN, 0, 500)]) ?? "", /gen/);
  // biến thể sâu (lặng gió 0 W): lời giải chính (một mạng + MỘT guồng) chỉ còn 40/120 → 10 lõi → KHÔNG đạt nguyên vẹn;
  // thiết kế cho ca xấu nhất: hai guồng cùng mạng → lúc lặng 80/120 → 20, hồi phục 30
  for (const r of l.refs) assert.equal(l.deep.evaluate({ layout: r.layout }).ok, false, `${r.id}: lời giải chính không tự đạt`);
  const two = [...l.refs[0].layout, place(12, 7, KIND.GEN, 0, GEN_WHEEL)];
  const d = l.deep.evaluate({ layout: two });
  assert.ok(d.ok, JSON.stringify(d.lines));
  // tách mạng: guồng nuôi một máy, gió nuôi máy kia → lúc lặng chỉ 15
  const split = [...L10_TOP_TEST, pole(13, 13), place(13, 14, KIND.GEN, 0, GEN_WHEEL), place(12, 13, KIND.GEN, 0, GEN_WHEEL)];
  assert.equal(l.deep.evaluate({ layout: split }).ok, false);
  // gió mới bị chặn ở biến thể sâu
  assert.match(validateLayout(l, [place(12, 7, KIND.GEN, 0, GEN_WIND)], l.deep.mods) ?? "", /gen/);
});

test("màn 11 · Màng Hai Dòng: ba kiến trúc ra 12 (phụ tải 60 / 60 / 120 W); biến thể 22 + 18 → 11; LP hai máy ≥ 24", () => {
  const l = LEVEL2_BY_ID.membrane;
  // một máy: lõi giới hạn 22 ÷ 2 = 11; hai máy: chia lõi / vỏ theo lượt làm lệch cặp 2 : 1 ở từng máy → phút thấp nhất 10
  const want: Record<string, string> = { twoLines: "11", mixed: "11", twoMachines: "10" };
  for (const r of l.refs) assert.equal(l.variant2.answerOf(ctxOf(l, r.layout, "variant")), want[r.id], r.id);
  const two = l.refs[2].layout;
  const d = l.deep.evaluate({ layout: two });
  assert.ok(d.ok, JSON.stringify(d.lines));
  assert.equal(l.deep.evaluate({ layout: l.refs[0].layout }).ok, false, "một máy không vượt trần 20");
  // bến thu hồi không cộng vào hợp đồng màng
  const mixed = ctxOf(l, l.refs[1].layout);
  assert.equal(mixed.g.sinks.length, 1);
});

test("màn 12 · Ba Lối Ra Biển: một lối = 240 (lát cắt), hai lối độc lập = 360; đóng giữa → 180 / 360", () => {
  const l = LEVEL2_BY_ID.seaways;
  const c = ctxOf(l, l.refs[0].layout);
  assert.equal(l.variant2.answerOf(c), "180");
  assert.equal(l.variant2.answerOf(ctxOf(l, l.refs[2].layout)), "360");
  assert.ok(l.deep.evaluate({ layout: l.refs[2].layout }).ok);
  assert.equal(l.deep.evaluate({ layout: l.refs[0].layout }).ok, false);
});

// ───────────── chống lách (giao thức chạy lạnh + kiểm bố cục) ─────────────

test("lách · tồn có sẵn: bố cục đã chạy (băng đầy, kho có hàng, tay đang mang) chấm lạnh = bố cục mới dựng", () => {
  const l = LEVEL2_BY_ID.night;
  const layout = l.refs[0].layout;
  const live = buildSim(l);
  for (const cmd of layout) live.enqueue(cmd);
  live.run(480 * 3 + 200); // kho đang có hàng
  assert.ok(live.itemsInside() > 0);
  // đo "nóng" trên trạng thái đang có tồn: ngay cửa sổ đầu đã có hàng sẵn
  const hot = grade(live, { warm: 0, windows: 1, win: 480 });
  const cold = runContract(l, layoutCommands(live)).g!;
  assert.deepEqual(layoutCommands(live), runContract(l, layout).layout.slice().sort((a, b) => ((a as { y: number }).y - (b as { y: number }).y) || ((a as { x: number }).x - (b as { x: number }).x)).map((c) => ({ ...c, p1: (c as { p1?: number }).p1 ?? 0, p2: 0 })));
  assert.equal(cold.inventory.start, runContract(l, layout).g!.inventory.start);
  assert.ok(hot.inventory.start > 0);
});

test("lách · kho làm nguồn vô hạn: kho sức chứa tuỳ ý / kho có hàng sẵn không lọt vào bản chấm", () => {
  const l = LEVEL2_BY_ID.priority;
  assert.match(validateLayout(l, [place(9, 6, KIND.CHEST, 0, 100000)]) ?? "", /chest/);
  // kho đúng chuẩn trong bố cục: chạy lạnh bắt đầu RỖNG → không cộng thêm hàng
  const withChest = [...route([[2, 6], [8, 6]]), place(9, 6, KIND.CHEST, 0, CHEST_CAP), place(10, 6, KIND.SPLIT, 0, SPLIT_MODE.PRIORITY, 1), ...route([[10, 7], [10, 10], [21, 10]]), ...route([[12, 6], [16, 6], [16, 4], [21, 4]])];
  const c = ctxOf(l, withChest);
  assert.ok(c.g.sinks[0].minPerMin + c.g.sinks[1].minPerMin <= 42 + 0.01, "không vượt nguồn 42");
});

test("lách · công cụ / lệnh ngoài màn: đặt nguồn, bến, máy, băng nhanh, khoá, p2, lệnh param đều bị từ chối", () => {
  const l = LEVEL2_BY_ID.slots;
  assert.match(validateLayout(l, [place(5, 5, KIND.SOURCE, 0, ITEM.CRATE, 1200 * 60)]) ?? "", /kind/);
  assert.match(validateLayout(l, [place(5, 5, KIND.SINK, 0)]) ?? "", /kind/);
  assert.match(validateLayout(l, [place(5, 5, KIND.MACHINE, 0, 0)]) ?? "", /press/);
  assert.match(validateLayout(l, [belt(5, 5, 0, 1)]) ?? "", /belt/);
  assert.match(validateLayout(l, [{ k: "place", x: 5, y: 5, kind: KIND.BELT, dir: 0, locked: true }]) ?? "", /locked/);
  assert.match(validateLayout(l, [{ k: "param", x: 1, y: 8, p1: 1200 * 60 }]) ?? "", /cmd/);
  assert.match(validateLayout(l, [{ k: "place", x: 5, y: 5, kind: KIND.BELT, dir: 0, p2: 1 }]) ?? "", /p2/);
  // giới hạn số lượng của màn vẫn áp ở bản chấm (lõi đếm)
  const four = [ins(9, 4, 0), ins(9, 8, 0), ins(9, 12, 0), ins(5, 5, 0)];
  assert.match(runContract(l, four).err ?? "", /limit/);
});

test("lách · lạm dụng cửa sổ đo / đổi bố cục giữa lúc đo: chấm dùng bố cục ĐÓNG BĂNG, khởi động cố định, lấy phút THẤP NHẤT", () => {
  const l = LEVEL2_BY_ID.slots;
  const good = l.refs[1].layout;
  const r1 = runContract(l, good);
  // người chơi gỡ một tay sau khi gửi bố cục: bản chấm không đổi (bố cục là bản sao)
  const sent = good.slice();
  const r2 = runContract(l, sent);
  sent.splice(sent.findIndex((c) => c.k === "place" && c.kind === KIND.INSERTER), 1);
  assert.deepEqual(r1.g, r2.g);
  // một phút tốt không bù được phút xấu: chỉ tiêu = cửa sổ thấp nhất
  assert.equal(r1.g!.minPerMin, Math.min(...r1.g!.sinks[0].perWindow));
  assert.equal(r1.g!.start, l.gradeOpts.warm);
});

test("lách · rảnh giả / máy thừa: phụ tải lắp tính MỌI máy người chơi đặt, kể cả không nối điện", () => {
  const l = LEVEL2_BY_ID.membrane;
  const extra = [...l.refs[0].layout, place(25, 2, KIND.MACHINE, 0, 2)];
  const c = ctxOf(l, extra);
  assert.equal(axisValue(l, "load", c), 120);
  assert.equal(l.judge(c).opt, false);
});

test("lách · tay gắp: tay ở ổ không lấy được từ nguồn ở xa; tay thường cạnh vách không qua được (ô vách không xây)", () => {
  const l = LEVEL2_BY_ID.slots;
  // tay đặt ngoài ổ (trên vách) bị từ chối
  assert.match(runContract(l, [ins(9, 6, 0)]).err ?? "", /water/);
  // hai tay chung một ổ: ô đã có
  assert.match(runContract(l, [ins(9, 8, 0), ins(9, 8, 2)]).err ?? "", /occupied/);
});
