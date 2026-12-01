/**
 * Màn 22–24 (lib/world/factory/levels4.ts — B4 đường thuỷ): danh mục, đầu không đạt, bàn thử = đáp án, ≥ 3 lời giải khác cấu trúc
 * đúng số đo (chạy lạnh), ★2 đạt được nhưng loại ít nhất một lời giải, biến thể chạy ổn + đáp án khác nhau, bài Sâu đạt / trượt,
 * chặn lách (công cụ ngoài màn, tham số lạ), máy chủ realtime chấm = Worker (cùng lõi), ngủ = không ngủ.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { AXES, ALL_LEVELS, ISLANDS, LEVEL2_BY_ID, LEVELS3, LEVELS4, ORDER, axisValue, buildSim, runContract, validateLayout, variantViable, type JudgeCtx, type Level2 } from "@/lib/world/factory/levels2";
import { KIND } from "@/lib/world/factory/defs";
import type { Command } from "@/lib/world/factory/sim";


/** lời giải bài Sâu của từng màn (id lời giải tham chiếu, hoặc bố cục riêng) */
const DEEP_OK: Record<string, string> = { bargeclock: "loop", onelane: "signals", fleet: "loop2" };
const DEEP_LAYOUT: Record<string, Command[]> = {};
const DEEP_ANS: Record<string, Record<string, string>> = { onelane: { breaks: "hold" }, fleet: { price: "27" } };

const ctxOf = (spec: Level2, layout: Command[], mode: "main" | "variant" | "deep" = "main"): JudgeCtx => {
  const r = runContract(spec, layout, mode);
  assert.ok(r.g, `${spec.id}/${mode}: ${r.err}`);
  return { g: r.g!, layout, scen: r.scen, mode };
};

test("danh mục: màn 22–24 nối sau 21, bộ luật 4 bật, đủ chữ hai thứ tiếng, đảo Vịnh Thuỷ Lộ", () => {
  assert.equal(LEVELS4.length, 3);
  assert.deepEqual(ORDER.slice(12 + LEVELS3.length, 12 + LEVELS3.length + LEVELS4.length), LEVELS4.map((l) => l.id));
  assert.equal(new Set(ALL_LEVELS.map((l) => l.id)).size, ALL_LEVELS.length);
  const isl = ISLANDS.find((i) => i.id === "thuylo");
  assert.ok(isl && isl.levels.length === 3);
  for (const [i, l] of LEVELS4.entries()) {
    assert.equal(l.n, 22 + i);
    assert.equal(l.rs4, true);
    assert.equal(LEVEL2_BY_ID[l.id], l);
    assert.ok(l.predict.options.some((o) => o.id === l.predict.answer), l.id);
    assert.ok(l.transfer.options.some((o) => o.id === l.transfer.answer), l.id);
    assert.ok(l.variant2.why.options.some((o) => o.id === l.variant2.why.answer), l.id);
    assert.ok(l.refs.length >= 3, l.id);
    assert.equal(new Set(l.refs.map((r) => r.id)).size, l.refs.length);
    for (const a of l.axes) assert.ok(AXES[a], a);
    for (const t of [l.name, l.goal, l.band, l.hint, l.stars.pass, l.stars.opt, l.stars.insight, l.deep.goal, l.deep.label, l.variant2.label, l.variant2.desc]) assert.ok(t.vi && t.en, l.id);
    assert.ok(buildSim(l).x4, l.id);
  }
});

test("trạng thái đầu không đạt", () => {
  for (const l of LEVELS4) assert.equal(l.judge(ctxOf(l, [])).pass, false, l.id);
});

test("đáp án câu dự đoán = số đo bàn thử trên lõi thật", () => {
  for (const l of LEVELS4) {
    const v = l.bench.run();
    assert.equal(l.bench.option(v), l.predict.answer, `${l.id}: bàn thử đo ${v}`);
  }
});

test("lời giải tham chiếu: ≥ 3 cấu trúc / màn, đều qua, đúng số đo (chạy lạnh); ★2 đạt được nhưng loại ít nhất một lời giải", () => {
  for (const l of LEVELS4) {
    let optN = 0;
    for (const ref of l.refs) {
      const c = ctxOf(l, ref.layout);
      const j = l.judge(c);
      assert.ok(j.pass, `${l.id}/${ref.id} phải qua: ${j.lines.map((x) => x.vi).join(" | ")}`);
      if (j.opt) optN++;
      for (const [axis, want] of Object.entries(ref.expect)) {
        const v = axisValue(l, axis as never, c);
        assert.ok(v !== null && Math.abs(v - (want as number)) <= Math.max(0.6, Math.abs(want as number) * 0.02), `${l.id}/${ref.id} ${axis}: đo ${v} ≠ ${want}`);
      }
      // chữ "vì sao" + gợi ý không ném lỗi
      assert.ok(l.why(c).vi.length > 10);
    }
    assert.ok(optN >= 1, `${l.id}: ★2 đạt được`);
    assert.ok(optN < l.refs.length, `${l.id}: ★2 loại ít nhất một lời giải`);
  }
});

test("biến thể (★3): mọi lời giải chạy ổn, đáp án nằm trong lựa chọn; các lời giải không cùng một đáp án", () => {
  for (const l of LEVELS4) {
    const ans = new Set<string>();
    for (const ref of l.refs) {
      const a = l.variant2.answerOf(ctxOf(l, ref.layout, "variant"));
      assert.ok(variantViable(l, a), `${l.id}/${ref.id}: biến thể ${a}`);
      ans.add(a);
    }
    assert.ok(ans.size >= 2, `${l.id}: biến thể phân biệt lời giải (${[...ans].join(",")})`);
  }
});

test("bài Sâu: lời giải mẫu đạt, lời giải đầu tiên (đơn giản nhất) trượt", () => {
  for (const l of LEVELS4) {
    const deepRef = l.refs.find((r) => r.id === DEEP_OK[l.id]);
    assert.ok(deepRef, l.id);
    const ok = l.deep.evaluate({ layout: DEEP_LAYOUT[l.id] ?? deepRef!.layout, answers: DEEP_ANS[l.id] });
    assert.ok(ok.ok, `${l.id}: ${ok.lines.map((x) => x.vi).join(" | ")}`);
    const bad = l.deep.evaluate({ layout: l.refs[0].layout, answers: {} });
    assert.equal(bad.ok, false, l.id);
  }
});

test("chặn lách: công cụ ngoài màn, sà lan có tham số, bến luật lạ, lệnh khoá", () => {
  const l = LEVEL2_BY_ID.bargeclock;
  assert.match(validateLayout(l, [{ k: "place", x: 9, y: 2, kind: KIND.SIGNAL, dir: 0 }]) ?? "", /tool/);
  assert.match(validateLayout(l, [{ k: "place", x: 9, y: 2, kind: KIND.BARGE, dir: 0, p0: 3 }]) ?? "", /tool/);
  assert.match(validateLayout(l, [{ k: "place", x: 9, y: 2, kind: KIND.DOCK, dir: 0, p0: 0, p1: 9999 }]) ?? "", /tool/);
  assert.equal(validateLayout(l, [{ k: "place", x: 9, y: 2, kind: KIND.LANE, dir: 0, locked: true }]), "locked");
});

test("ngủ = không ngủ trên lời giải của mọi màn (băm mỗi 200 tick)", () => {
  for (const l of LEVELS4) {
    const ref = l.refs[l.refs.length - 1];
    const a = buildSim(l);
    const b = buildSim(l, undefined, { noSleep: true });
    for (const c of ref.layout) {
      a.setup(c);
      b.setup(c);
    }
    for (let k = 0; k < 20; k++) {
      a.run(200);
      b.run(200);
      assert.equal(a.hash(), b.hash(), `${l.id} tick ${a.tick}`);
    }
  }
});
