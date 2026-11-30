/**
 * Màn 13–17 (lib/world/factory/levels3.ts — bộ luật 3): cùng khuôn kiểm của màn 4–12
 *  • danh mục đủ dữ liệu, đáp án nằm trong lựa chọn, chữ hai thứ tiếng, đảo mới;
 *  • trạng thái đầu không đạt; đáp án câu dự đoán = số đo bàn thử trên lõi thật;
 *  • ≥ 3 lời giải KHÁC cấu trúc, đều qua hợp đồng, đúng số đo kỳ vọng; ★2 đạt được nhưng loại ít nhất một lời giải;
 *  • biến thể: đáp án của từng lời giải nằm trong lựa chọn (★3 khả thi) và KHÁC nhau giữa các kiến trúc ở ít nhất một màn;
 *  • bài Sâu: có lời giải đạt và lời giải trượt (mục tiêu đo được);
 *  • lách: bể sức chứa lạ, cảm biến / cổng tham số ngoài miền, công cụ ngoài màn, p2 → kiểm bố cục từ chối;
 *  • ngủ = không ngủ từng tick trên một lời giải có mạch logic + lưu chất + lò mẻ.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { GATE, ITEM, KIND, SENSE, TANK_CAP } from "@/lib/world/factory/defs";
import type { Command } from "@/lib/world/factory/sim";
import { ALL_LEVELS, AXES, ISLANDS, LEVEL2_BY_ID, LEVELS3, ORDER, axisValue, buildSim, insightEarned, runContract, validateLayout, variantViable, type JudgeCtx, type Level2 } from "@/lib/world/factory/levels2";
import { gate, pipeRoute, place, pump, sensor, tank } from "@/lib/world/factory/layoutKit";

const ctxOf = (spec: Level2, layout: Command[], mode: "main" | "variant" | "deep" = "main"): JudgeCtx => {
  const r = runContract(spec, layout, mode);
  assert.ok(r.g, `${spec.id}/${mode}: ${r.err}`);
  return { g: r.g!, layout, scen: r.scen, mode };
};

test("danh mục: màn 13–21 nối sau 12, đủ dữ liệu, ba đảo mới + trạm đối chiếu (mỗi nhóm ≥ 2 màn)", () => {
  assert.equal(LEVELS3.length, 9);
  for (const id of ["damvong", "caonguyen", "dautich", "kinhtuyen"]) assert.ok(ISLANDS.find((i) => i.id === id)!.levels.length >= 2, id);
  assert.deepEqual(ORDER.slice(12, 12 + LEVELS3.length), LEVELS3.map((l) => l.id));
  assert.equal(new Set(ALL_LEVELS.map((l) => l.id)).size, ALL_LEVELS.length);
  for (const id of ["damvong", "caonguyen", "dautich"]) assert.ok(ISLANDS.some((i) => i.id === id), id);
  for (const [i, l] of LEVELS3.entries()) {
    assert.equal(l.n, 13 + i);
    assert.equal(l.ruleset, 2);
    assert.equal(l.rs3, true);
    assert.equal(LEVEL2_BY_ID[l.id], l);
    assert.ok(l.predict.options.some((o) => o.id === l.predict.answer), l.id);
    assert.ok(l.transfer.options.some((o) => o.id === l.transfer.answer), l.id);
    assert.ok(l.variant2.why.options.some((o) => o.id === l.variant2.why.answer), l.id);
    assert.ok(l.refs.length >= 3, l.id);
    assert.equal(new Set(l.refs.map((r) => r.id)).size, l.refs.length);
    for (const a of l.axes) assert.ok(AXES[a], a);
    assert.ok(l.W * l.H >= 24 * 15, l.id);
    for (const t of [l.name, l.goal, l.band, l.hint, l.stars.pass, l.stars.opt, l.stars.insight, l.deep.goal, l.deep.label, l.variant2.label, l.variant2.desc]) assert.ok(t.vi && t.en, l.id);
    // bộ luật 3 bật trong mô phỏng của màn
    assert.ok(buildSim(l).x3, l.id);
  }
});

test("trạng thái đầu không đạt ở mọi màn 13–17", () => {
  for (const l of LEVELS3) assert.equal(l.judge(ctxOf(l, [])).pass, false, l.id);
});

test("đáp án câu dự đoán = số đo bàn thử trên lõi thật", () => {
  for (const l of LEVELS3) {
    const v = l.bench.run();
    assert.equal(l.bench.option(v), l.predict.answer, `${l.id}: bàn thử đo ${v}`);
  }
});

test("lời giải tham chiếu: ≥ 3 cấu trúc / màn, đều qua hợp đồng, đúng số đo; ★2 đạt được nhưng loại ít nhất một lời giải", () => {
  for (const l of LEVELS3) {
    let opt = 0;
    for (const r of l.refs) {
      assert.equal(validateLayout(l, r.layout), null, `${l.id}/${r.id}`);
      const c = ctxOf(l, r.layout);
      for (const [k, want] of Object.entries(r.expect)) {
        const got = axisValue(l, k as never, c);
        assert.ok(got !== null && Math.abs(got - (want as number)) < 0.06, `${l.id}/${r.id}: ${k} = ${got}, kỳ vọng ${want}`);
      }
      const j = l.judge(c);
      assert.ok(j.pass, `${l.id}/${r.id} phải qua hợp đồng: ${j.lines.map((x) => x.vi).join(" | ")}`);
      if (j.opt) opt++;
      assert.ok(l.why(c).vi.length > 20);
    }
    assert.ok(opt >= 1 && opt < l.refs.length, `${l.id}: ★2 đạt ${opt}/${l.refs.length}`);
    // ba kiến trúc khác nhau thật: các bộ số đo (C, F) không trùng hết
    const sig = new Set(l.refs.map((r) => JSON.stringify(r.expect)));
    assert.equal(sig.size, l.refs.length, l.id);
  }
});

test("biến thể ★3: đáp án mỗi lời giải nằm trong lựa chọn; ở màn 13 / 15 / 17 các kiến trúc cho đáp án KHÁC nhau", () => {
  const distinct: Record<string, number> = {};
  for (const l of LEVELS3) {
    const ans = new Set<string>();
    for (const r of l.refs) {
      const c = ctxOf(l, r.layout, "variant");
      const a = l.variant2.answerOf(c);
      assert.ok(variantViable(l, a), `${l.id}/${r.id}: biến thể ${a} ngoài lựa chọn`);
      // ★3 = "vì sao" đúng + dự đoán khớp số đo
      assert.ok(insightEarned(l, a, a, l.variant2.why.answer));
      assert.equal(insightEarned(l, a, a, "zz"), false);
      ans.add(a);
    }
    distinct[l.id] = ans.size;
  }
  for (const id of ["tidetank", "heatloop", "coproduct", "mixedlots", "mincut", "shadow"]) assert.ok(distinct[id] >= 2, `${id}: ${distinct[id]}`);
});

test("bài Sâu: mục tiêu đo được — có bố cục đạt và bố cục trượt", () => {
  const L13 = LEVEL2_BY_ID.tidetank;
  const r13 = Object.fromEntries(L13.refs.map((r) => [r.id, r.layout]));
  assert.equal(L13.deep.evaluate({ layout: r13.mid }).ok, true, "13: cửa lưng chừng + 2 bể đạt");
  assert.equal(L13.deep.evaluate({ layout: r13.deep }).ok, false, "13: lạch sâu bị bồi");
  assert.equal(L13.deep.evaluate({ layout: r13.flats }).ok, false, "13: 5 bể vượt hạn");
  // 14: một bể — bệnh xá riêng có bể, làng hút thẳng từ cửa lưng chừng + bãi cạn
  const L14 = LEVEL2_BY_ID.clinic;
  const oneTank: Command[] = [
    pump(2, 5, 0),
    tank(3, 5, TANK_CAP),
    ...pipeRoute([[4, 5], [6, 5], [6, 3], [23, 3]]),
    pump(2, 9, 0),
    pump(3, 12, 0),
    pump(3, 13, 0),
    ...pipeRoute([[3, 9], [5, 9], [5, 11], [23, 11]]),
    ...pipeRoute([[4, 11], [4, 13]]),
  ];
  assert.equal(L14.deep.evaluate({ layout: oneTank }).ok, true, L14.deep.evaluate({ layout: oneTank }).lines[0].vi);
  assert.equal(L14.deep.evaluate({ layout: L14.refs[0].layout }).ok, false, "14: 2 bể vượt hạn");
  // 15: câu hỏi cân bằng năng lượng + số đo bố cục
  const L15 = LEVEL2_BY_ID.heatloop;
  const rec = L15.refs.find((r) => r.id === "recover")!.layout;
  const f = L15.deep.evaluate({ layout: rec, answers: { q1: "1", q2: "0,75", q3: "0,75" } });
  assert.equal(f.ok, true, f.lines[0].vi);
  assert.equal(L15.deep.evaluate({ layout: rec, answers: { q1: "1", q2: "0,75", q3: "1" } }).ok, false);
  // 16: lô kinh tế ở giữa
  const L16 = LEVEL2_BY_ID.batch;
  const r16 = Object.fromEntries(L16.refs.map((r) => [r.id, r.layout]));
  assert.equal(L16.deep.evaluate({ layout: r16.chest8 }).ok, true);
  assert.equal(L16.deep.evaluate({ layout: r16.direct }).ok, false, "lô 4: nhiên liệu cao");
  assert.equal(L16.deep.evaluate({ layout: r16.belt12 }).ok, false, "lô 12: chờ quá lâu");
  // 17: hệ số hồi lưu
  const L17 = LEVEL2_BY_ID.coproduct;
  const loop = L17.refs.find((r) => r.id === "loop")!.layout;
  assert.equal(L17.deep.evaluate({ layout: loop, answers: { k3: "0,6", k2: "0,67", k1: "1" } }).ok, true);
  assert.equal(L17.deep.evaluate({ layout: L17.refs[0].layout, answers: { k3: "0,6", k2: "0,67", k1: "1" } }).ok, false, "đổ bỏ: tỷ lệ 0,5");
  // 18: xích Markov — trả lời đúng + bố cục tái chế không tắc trên mẫu 20 phút
  const L18 = LEVEL2_BY_ID.mixedlots;
  const r18 = Object.fromEntries(L18.refs.map((r) => [r.id, r.layout]));
  const a18 = { pi: "0,8", run: "2,5" };
  assert.equal(L18.deep.evaluate({ layout: r18.recycle, answers: a18 }).ok, true, L18.deep.evaluate({ layout: r18.recycle, answers: a18 }).lines[0].vi);
  assert.equal(L18.deep.evaluate({ layout: r18.dump, answers: a18 }).ok, false, "đổ mảnh");
  assert.equal(L18.deep.evaluate({ layout: r18.recycle, answers: { pi: "0,9", run: "2,5" } }).ok, false, "π sai");
  // 19: van hỏng ở bài Sâu — chỉ mạch logic
  const L19 = LEVEL2_BY_ID.wellguard;
  const r19 = Object.fromEntries(L19.refs.map((r) => [r.id, r.layout]));
  assert.equal(L19.deep.evaluate({ layout: r19.latch }).ok, true, L19.deep.evaluate({ layout: r19.latch }).lines[0].vi);
  assert.equal(L19.deep.evaluate({ layout: r19.valve }).ok, false);
  // 20: lát cắt = ba hành lang (bộ giải) + luồng ≥ 405 đo trên lõi
  const L20 = LEVEL2_BY_ID.mincut;
  const r20 = Object.fromEntries(L20.refs.map((r) => [r.id, r.layout]));
  assert.equal(L20.deep.evaluate({ layout: r20.all, answers: { cut: "cor" } }).ok, true);
  assert.equal(L20.deep.evaluate({ layout: r20.all, answers: { cut: "src" } }).ok, false);
  assert.equal(L20.deep.evaluate({ layout: r20.northMid, answers: { cut: "cor" } }).ok, false);
  // 21: giá bóng (1, 2) + bố cục đạt tối ưu mới 22 ở vỏ 5
  const L21 = LEVEL2_BY_ID.shadow;
  const r21 = Object.fromEntries(L21.refs.map((r) => [r.id, r.layout]));
  const a21 = { core: "1", shell: "2" };
  const ev = L21.deep.evaluate({ layout: r21.arm, answers: a21 });
  assert.equal(ev.ok, true, ev.lines[0].vi);
  assert.equal(L21.deep.evaluate({ layout: r21.rr, answers: a21 }).ok, false);
  assert.equal(L21.deep.evaluate({ layout: r21.arm, answers: { core: "2", shell: "2" } }).ok, false);
});

test("lách bị chặn: bể sức chứa lạ, tham số cảm biến / cổng / van ngoài miền, p2, công cụ ngoài màn, khoá", () => {
  const L13 = LEVEL2_BY_ID.tidetank;
  assert.match(validateLayout(L13, [tank(5, 5, 99999)]) ?? "", /tool:tank/);
  assert.match(validateLayout(L13, [sensor(5, 5, 0, SENSE.LEVEL, 50)]) ?? "", /tool:sensor/, "màn 13 không có cảm biến");
  assert.match(validateLayout(L13, [place(5, 5, KIND.VALVE, 0, 0, 50)]) ?? "", /tool:valve/);
  const L14 = LEVEL2_BY_ID.clinic;
  assert.match(validateLayout(L14, [sensor(5, 5, 0, 9, 50)]) ?? "", /tool:sensor/);
  assert.match(validateLayout(L14, [gate(5, 5, 0, 9)]) ?? "", /tool:gate/);
  assert.match(validateLayout(L14, [place(5, 5, KIND.VALVE, 0, 0, 150)]) ?? "", /tool:valve/);
  assert.equal(validateLayout(L14, [{ k: "place", x: 5, y: 5, kind: KIND.PIPE, dir: 0, p2: 3 }]), "p2");
  assert.equal(validateLayout(L14, [{ k: "place", x: 5, y: 5, kind: KIND.PIPE, dir: 0, locked: true }]), "locked");
  assert.match(validateLayout(L14, [place(5, 5, KIND.SINK, 0, ITEM.WATER)]) ?? "", /kind/);
  // màn 15: lò nung khoá — người chơi không đặt thêm lò; tay gắp lọc ngoài màn
  const L15 = LEVEL2_BY_ID.heatloop;
  assert.match(validateLayout(L15, [place(5, 5, KIND.MACHINE, 0, 4)]) ?? "", /tool:kiln/);
  // cổng đếm / chốt hợp lệ ở màn 16
  assert.equal(validateLayout(LEVEL2_BY_ID.batch, [gate(5, 5, 0, GATE.COUNT, 4), gate(6, 5, 0, GATE.LATCH)]), null);
});

test("bản build máy chủ (realtime/factory.mjs) chấm màn bộ luật 3 giống hệt lõi TypeScript (lưu chất, lò, logic, bộ giải)", async () => {
  const url = "file://" + join(__dirname, "..", "..", "realtime", "factory.mjs").replace(/\\/g, "/");
  const srv = (await (new Function("u", "return import(u)") as (u: string) => Promise<Record<string, unknown>>)(url)) as {
    LEVEL2_BY_ID: Record<string, Level2>;
    runContract: typeof runContract;
  };
  for (const [id, ref] of [
    ["clinic", "shed"],
    ["heatloop", "recover"],
    ["mixedlots", "recycle"],
    ["mincut", "all"],
    ["shadow", "arm"],
  ] as const) {
    const l = LEVEL2_BY_ID[id];
    const lay = l.refs.find((r) => r.id === ref)!.layout;
    const a = srv.runContract(srv.LEVEL2_BY_ID[id], JSON.parse(JSON.stringify(lay)));
    const b = runContract(l, lay);
    assert.ok(a.g && b.g, id);
    assert.deepEqual(a.g!.sinks.map((s) => s.perWindow), b.g!.sinks.map((s) => s.perWindow), id);
    assert.deepEqual(srv.LEVEL2_BY_ID[id].judge({ g: a.g!, layout: lay }).lines, l.judge({ g: b.g!, layout: lay }).lines, id);
  }
});

test("ngủ = không ngủ từng tick trên lời giải có lưu chất + logic (màn 14 · cắt tải) và lò mẻ + cảm biến gom mẻ (màn 16)", () => {
  for (const [id, ref] of [
    ["clinic", "shed"],
    ["batch", "chest8"],
    ["heatloop", "recover"],
  ] as const) {
    const l = LEVEL2_BY_ID[id];
    const lay = l.refs.find((r) => r.id === ref)!.layout;
    const a = buildSim(l);
    const b = buildSim(l, undefined, { noSleep: true });
    for (const s of [a, b]) for (const c of lay) assert.ok(s.setup(c).ok);
    for (let t = 0; t < 4000; t++) {
      a.step();
      b.step();
      if (t % 50 === 0) assert.equal(a.hash(), b.hash(), `${id} tick ${t}`);
    }
    assert.equal(a.hash(), b.hash());
  }
});
