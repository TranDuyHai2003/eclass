/**
 * Màn 25–27 (lib/world/factory/levels5.ts — B5 Trạm Kinh Tuyến): danh mục, đầu không đạt, bàn thử = đáp án, ≥ 3 lời giải khác cấu trúc
 * đúng số đo (chạy lạnh), ★2 đạt được nhưng loại ít nhất một lời giải, biến thể chạy ổn + đáp án khác nhau, bài Sâu đạt / trượt, chặn
 * lách (công cụ ngoài màn, pha lạ), Pareto (màn 25), seed kín thật sự đổi xếp hạng thiết kế (màn 27), ngủ = không ngủ.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { AXES, ALL_LEVELS, ISLANDS, LEVEL2_BY_ID, LEVELS3, LEVELS4, LEVELS5, ORDER, axisValue, buildSim, runContract, validateLayout, variantViable, type JudgeCtx, type Level2 } from "@/lib/world/factory/levels2";
import { KIND } from "@/lib/world/factory/defs";
import type { Command } from "@/lib/world/factory/sim";
import { L25, L27, L27_PUBLIC, l25DominatedBy, l27HiddenStorms, launch } from "@/lib/world/factory/levels5";

/** lời giải bài Sâu của từng màn (id lời giải tham chiếu) */
const DEEP_OK: Record<string, string> = { paretogate: "bigsmall", twobeats: "odd", hiddenstorm: "twobig" };
const DEEP_ANS: Record<string, Record<string, string>> = { twobeats: { gaps: "6" }, hiddenstorm: { p: "1%" } };

const ctxOf = (spec: Level2, layout: Command[], mode: "main" | "variant" | "deep" = "main"): JudgeCtx => {
  const r = runContract(spec, layout, mode);
  assert.ok(r.g, `${spec.id}/${mode}: ${r.err}`);
  return { g: r.g!, layout, scen: r.scen, mode };
};

test("danh mục: màn 25–27 nối sau 24, bộ luật 5 bật, đủ chữ hai thứ tiếng, đảo Trạm Kinh Tuyến · cửa phóng", () => {
  assert.equal(LEVELS5.length, 3);
  assert.deepEqual(ORDER.slice(12 + LEVELS3.length + LEVELS4.length), LEVELS5.map((l) => l.id));
  assert.equal(new Set(ALL_LEVELS.map((l) => l.id)).size, ALL_LEVELS.length);
  assert.equal(new Set(ISLANDS.map((i) => i.id)).size, ISLANDS.length, "id đảo không trùng (khoá React của bộ chọn màn)");
  const isl = ISLANDS.find((i) => i.id === "kinhphong");
  assert.ok(isl && isl.levels.length === 3);
  for (const [i, l] of LEVELS5.entries()) {
    assert.equal(l.n, 25 + i);
    assert.ok(l.rs5, l.id);
    assert.equal(LEVEL2_BY_ID[l.id], l);
    assert.ok(l.predict.options.some((o) => o.id === l.predict.answer), l.id);
    assert.ok(l.transfer.options.some((o) => o.id === l.transfer.answer), l.id);
    assert.ok(l.variant2.why.options.some((o) => o.id === l.variant2.why.answer), l.id);
    assert.ok(l.refs.length >= 3, l.id);
    assert.equal(new Set(l.refs.map((r) => r.id)).size, l.refs.length);
    for (const a of l.axes) assert.ok(AXES[a], a);
    for (const t of [l.name, l.goal, l.band, l.hint, l.stars.pass, l.stars.opt, l.stars.insight, l.deep.goal, l.deep.label, l.variant2.label, l.variant2.desc]) assert.ok(t.vi && t.en, l.id);
    // công thức có chữ → song ngữ
    assert.equal(typeof l.formula, "object", l.id);
    assert.ok(buildSim(l).x5, l.id);
  }
});

test("trạng thái đầu không đạt", () => {
  for (const l of LEVELS5) assert.equal(l.judge(ctxOf(l, [])).pass, false, l.id);
});

test("đáp án câu dự đoán = số đo bàn thử trên lõi thật", () => {
  for (const l of LEVELS5) {
    const v = l.bench.run();
    assert.equal(l.bench.option(v), l.predict.answer, `${l.id}: bàn thử đo ${v}`);
  }
});

test("lời giải tham chiếu: ≥ 3 cấu trúc / màn, đều qua, đúng số đo (chạy lạnh); ★2 đạt được nhưng loại ít nhất một lời giải", () => {
  for (const l of LEVELS5) {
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
      assert.ok(l.why(c).vi.length > 10);
    }
    assert.ok(optN >= 1, `${l.id}: ★2 đạt được`);
    assert.ok(optN < l.refs.length, `${l.id}: ★2 loại ít nhất một lời giải`);
  }
});

test("biến thể (★3): mọi lời giải chạy ổn, đáp án nằm trong lựa chọn; các lời giải không cùng một đáp án", () => {
  for (const l of LEVELS5) {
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
  for (const l of LEVELS5) {
    const deepRef = l.refs.find((r) => r.id === DEEP_OK[l.id]);
    assert.ok(deepRef, l.id);
    const ok = l.deep.evaluate({ layout: deepRef!.layout, answers: DEEP_ANS[l.id] });
    assert.ok(ok.ok, `${l.id}: ${ok.lines.map((x) => x.vi).join(" | ")}`);
    const bad = l.deep.evaluate({ layout: l.refs[0].layout, answers: DEEP_ANS[l.id] });
    assert.equal(bad.ok, false, l.id);
  }
});

test("màn 25 — Pareto: bố cục thừa vật tư bị trội, lời giải trên biên không bị trội", () => {
  assert.equal(l25DominatedBy(60, 33), null);
  assert.equal(l25DominatedBy(120, 76), null);
  assert.equal(l25DominatedBy(120, 90)?.id, "two");
  assert.equal(l25DominatedBy(60, 40)?.id, "one");
  assert.equal(l25DominatedBy(100, 60), null, "điểm mới giữa hai lời giải mẫu");
  const j = L25.judge(ctxOf(L25, L25.refs.find((r) => r.id === "bigsmall")!.layout));
  assert.ok(j.pass && !j.opt);
});

test("màn 27 — seed kín: mỗi hành lang hai lần, bão trong cửa sổ đo; né đúng cơn bão công khai đạt ★1 mà rớt ★2, dự phòng n − 1 thì đạt cả hai", () => {
  const h = l27HiddenStorms();
  assert.equal(h.length, 6);
  for (const y0 of [0, 5, 10]) assert.equal(h.filter((f) => f.y0 === y0).length, 2, `hành lang ${y0}`);
  for (const f of h) {
    assert.ok(f.from >= L27.gradeOpts.warm && f.to <= L27.gradeOpts.warm + 4 * L27.gradeOpts.win!, "bão nằm trong cửa sổ đo");
    assert.ok(f.to - f.from >= 40 * 20 && f.to - f.from <= 60 * 20);
  }
  // seed khác → bão khác (tất định theo seed)
  assert.notDeepEqual(l27HiddenStorms(1), h);
  assert.deepEqual(l27HiddenStorms(), h);
  // biến ẩn ĐỔI xếp hạng: trên bản đồ công khai "south" (rẻ nhất) đạt; trên seed kín nó thua "twobig"
  const ref = (id: string) => L27.refs.find((r) => r.id === id)!;
  const south = ctxOf(L27, ref("south").layout);
  const two = ctxOf(L27, ref("twobig").layout);
  assert.ok(L27.judge(south).pass && !L27.judge(south).opt);
  assert.ok(L27.judge(two).opt);
  assert.ok(south.g.cost < two.g.cost);
  // cơn bão công khai ở Bắc: tuyến Bắc đơn lẻ rớt ngay bản đồ công khai
  assert.equal(L27_PUBLIC[0].y0, 0);
  const north = ctxOf(L27, ref("twobig").layout.slice(0, ref("twobig").layout.length / 2));
  assert.equal(L27.judge(north).pass, false, "tuyến Bắc đơn lẻ gặp đúng cơn bão công khai");
});

test("chặn lách: công cụ ngoài màn, pha ngoài chu kỳ, cửa phóng có p2, lệnh khoá", () => {
  const l = LEVEL2_BY_ID.paretogate;
  assert.match(validateLayout(l, [{ k: "place", x: 3, y: 2, kind: KIND.LANE, dir: 0 }]) ?? "", /tool/);
  assert.match(validateLayout(l, [launch(3, 2, 0, false, 6)]) ?? "", /tool/);
  assert.match(validateLayout(l, [launch(3, 2, 0, true, 10)]) ?? "", /tool/);
  assert.match(validateLayout(l, [{ k: "place", x: 3, y: 2, kind: KIND.CATCH, dir: 0, p0: 1 }]) ?? "", /tool/);
  assert.equal(validateLayout(l, [{ k: "place", x: 3, y: 2, kind: KIND.LAUNCH, dir: 0, p2: 1 }]), "p2");
  assert.equal(validateLayout(l, [{ ...launch(3, 2, 0), locked: true } as Command]), "locked");
});

test("ngủ = không ngủ trên lời giải của mọi màn (băm mỗi 200 tick)", () => {
  for (const l of LEVELS5) {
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
