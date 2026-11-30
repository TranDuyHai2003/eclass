/**
 * A3 · Hộp kính khoa học — kiểm "máy có thực sự chạy mô hình" (RESEARCH_SCIENCE_CODEX.md §8.4):
 *  • mã ↔ phương trình: từng kernel so đáp số thiết kế của §6 (số nguyên đúng từng đơn vị) và tham chiếu độc lập (số thực / giải tích)
 *  • bất biến ↔ giao dịch: bảo toàn năng lượng / thể tích / lượng khí
 *  • tham số ↔ tác động: đổi núm đổi đúng đại lượng
 *  • lõi: gắn phòng thí nghiệm không đổi hành vi xưởng; noSleep = ngủ; ảnh chụp giữa chừng tiếp tục y hệt
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { FactorySim } from "@/lib/world/factory/sim";
import { ScienceLab, val, type Device } from "@/lib/world/factory/science/lab";
import { MODELS, MATH_DEVICES, PHYSICS_DEVICES } from "@/lib/world/factory/science/catalog";
import { checkDef, initVals, varIx, type ModelDef } from "@/lib/world/factory/science/model";
import { carryDiv, floorDiv, isqrt, mulDiv } from "@/lib/world/factory/science/units";
import { pulleyEta, resonanceAmp, wheelEta } from "@/lib/world/factory/science/models/physics";
import { QUESTS, gradeQuest, nearest, runQuest } from "@/lib/world/factory/science/quests";
import { TECH, TECH_BY_ID, checkTree, available, eraOpen, missing } from "@/lib/world/factory/science/tree";
import {
  addNote,
  addReminder,
  advance,
  buyCutaway,
  cancelResearch,
  checkReminders,
  layerCap,
  newSciState,
  peekModel,
  pin,
  probeCap,
  recordQuest,
  researchProgress,
  startResearch,
  REMIND_UPKEEP_TICKS,
} from "@/lib/world/factory/science/progress";
import { factoryMaxFlow, fitLine, pairedCompare, rhythmPlan } from "@/lib/world/factory/science/models/math";

/** bàn thử thuần: lõi 1×1 (bộ luật 2) + phòng thí nghiệm */
function bench(model: string, over: Record<string, number> = {}) {
  const sim = new FactorySim(1, 1, { ruleset: 2 });
  const lab = ScienceLab.attach(sim);
  const d = lab.add(model, -1, over, sim);
  return { sim, lab, d };
}
const V = (d: Device, k: string) => val(d, k);

// ───────────── đơn vị nguyên ─────────────

test("đơn vị nguyên: floorDiv về −∞, mulDiv chính xác qua BigInt, carryDiv giữ phần dư, isqrt", () => {
  assert.equal(floorDiv(7, 2), 3);
  assert.equal(floorDiv(-7, 2), -4);
  assert.equal(floorDiv(-8, 2), -4);
  assert.equal(mulDiv(2 ** 40, 2 ** 20, 2 ** 30), 2 ** 30);
  assert.equal(mulDiv(-(2 ** 40), 3 * 2 ** 20, 2 ** 31), -(3 * 2 ** 29));
  // cộng dồn 1/3 mỗi bước: sau 3 bước đúng 1, không trôi
  let c = 0;
  let s = 0;
  for (let i = 0; i < 300; i++) {
    let q: number;
    [q, c] = carryDiv(1, 3, c);
    s += q;
  }
  assert.equal(s, 100);
  // tích 2^60 vượt 2^53 → BigInt; thương 2^60 / 1027 vẫn trong vùng an toàn
  const [q, r] = carryDiv([2 ** 30, 2 ** 30], 1027 * 1024, 5);
  assert.equal(BigInt(q) * BigInt(1027 * 1024) + BigInt(r), BigInt(2) ** BigInt(60) + BigInt(5));
  assert.ok(r >= 0 && r < 1027 * 1024);
  assert.equal(isqrt(2 ** 60), 2 ** 30);
  assert.equal(isqrt(99), 9);
});

test("mọi ModelDef hợp lệ (biến, kênh, bộ phận, định mức, phương trình, giả định, nguồn); đủ 6 máy Toán + ≥ 7 máy Vật lý", () => {
  for (const m of MODELS) assert.deepEqual(checkDef(m), [], m.id);
  assert.equal(new Set(MODELS.map((m) => m.id)).size, MODELS.length);
  assert.equal(MATH_DEVICES.length, 6);
  assert.ok(PHYSICS_DEVICES.length >= 7, `vật lý: ${PHYSICS_DEVICES.length}`);
  for (const m of MODELS)
    for (const s of m.sources) if (s.url) assert.match(s.url, /^(https:\/\/|docs\/)/, `${m.id}: nguồn phải là https hoặc tài liệu dự án`);
});

test("định mức L0 SINH từ ca chuẩn bằng chính kernel (không gõ tay)", () => {
  const rated = (m: ModelDef) => {
    const { sim, d } = bench(m.id, m.rated!.over);
    sim.run(m.rated!.ticks);
    return V(d, m.rated!.key);
  };
  const byId = (id: string) => MODELS.find((m) => m.id === id)!;
  assert.equal(rated(byId("heat.twoNode@1")), 100000, "100 J");
  assert.equal(rated(byId("gas.bulb@1")), 249420, "249 420 Pa");
  assert.equal(rated(byId("rc.step@1")), 5468750, "5,46875 V");
  assert.equal(rated(byId("lens.thin@1")), 150000, "15 cm");
  assert.ok(Math.abs(rated(byId("pipe.poiseuille@1")) - 62832) <= 1, "0,062832 mL/s");
  assert.ok(Math.abs(rated(byId("wheel.flume@1")) - 40000) < 1000, "≈ 40 W (nhãn Guồng Máng)");
  assert.equal(rated(byId("hoist.pulley@1")), Math.ceil((20000 * 9807) / (2 * pulleyEta(960, 2))));
});

// ───────────── P3a · áo nhiệt (§6 · 05) ─────────────

test("P3a áo nhiệt: 20 °C ↔ 40 °C, C = 1000 J/K, G = 100 W/K → 100 J tick đầu, 20,1 / 39,9 °C, rồi 99 J, cân bằng 30 °C; G = 50 → 50 J", () => {
  const { sim, d } = bench("heat.twoNode@1");
  sim.step();
  assert.equal(V(d, "q"), 100000);
  assert.equal(V(d, "T1"), 293250);
  assert.equal(V(d, "T2"), 313050);
  sim.step();
  assert.equal(V(d, "q"), 99000);
  const U0 = 1000 * 293150 + 1000 * 313150;
  sim.run(2000);
  assert.equal(V(d, "U1") + V(d, "U2"), U0, "bảo toàn năng lượng tới từng mJ");
  assert.ok(Math.abs(V(d, "T1") - 303150) <= 1 && Math.abs(V(d, "T2") - 303150) <= 1, "cân bằng 30 °C");
  // tham chiếu độc lập: nghiệm giải tích ΔT(t) = ΔT₀·e^(−2G t / C) — Euler h = 0,05 s, lệch < 1 %
  const ref = (t: number) => 20 * Math.exp((-2 * 100 * t) / 1000);
  const b = bench("heat.twoNode@1");
  b.sim.run(20);
  const dT = (V(b.d, "T2") - V(b.d, "T1")) / 1000;
  assert.ok(Math.abs(dT - ref(1)) / ref(1) < 0.01, `ΔT(1 s) = ${dT} so ${ref(1)}`);
  const h = bench("heat.twoNode@1", { G: 50000 });
  h.sim.step();
  assert.equal(V(h.d, "q"), 50000);
});

test("P3a áo nhiệt: G lớn → tự thêm bước con (ổn định, không dao động); rò + bếp giữ sổ năng lượng kín", () => {
  const { sim, d } = bench("heat.twoNode@1", { G: 2000000, C1: 100, C2: 100 });
  assert.ok(V(d, "nsub") > 1);
  let prev = V(d, "T2") - V(d, "T1");
  for (let i = 0; i < 40; i++) {
    sim.step();
    const now = V(d, "T2") - V(d, "T1");
    assert.ok(now >= 0 && now <= prev, `không đổi dấu / không vọt: ${prev} → ${now}`);
    prev = now;
  }
  const b = bench("heat.twoNode@1", { Ga: 20000, P1: 50000 });
  const U0 = V(b.d, "U1") + V(b.d, "U2");
  b.sim.run(1234);
  assert.equal(V(b.d, "U1") + V(b.d, "U2") + V(b.d, "Qa") - V(b.d, "Ein"), U0);
  assert.equal(V(b.d, "Ein"), Math.floor((50000 * 1234) / 20), "bếp 50 W × 61,7 s");
});

// ───────────── P3b · bầu khí (§6 · 06) ─────────────

test("P3b bầu khí: 10 mol, 300 K, 0,1 m³ → 249 420 Pa; gấp đôi thể tích, ổn nhiệt → 124 710 Pa; nén nóng lên rồi về", () => {
  const { sim, lab, d } = bench("gas.bulb@1");
  sim.step();
  assert.equal(V(d, "p"), 249420);
  lab.enqueue({ k: "set", dev: d.id, key: "Vt", v: 200000 });
  let minT = Infinity;
  for (let i = 0; i < 600; i++) {
    sim.step();
    minT = Math.min(minT, V(d, "T"));
  }
  assert.ok(minT < 300000, "giãn nhanh làm khí nguội đi trước khi bể kéo về");
  assert.equal(V(d, "V"), 200000);
  assert.equal(V(d, "T"), 300000);
  assert.equal(V(d, "p"), 124710);
  // nén lại → nóng lên
  lab.enqueue({ k: "set", dev: d.id, key: "Vt", v: 100000 });
  let maxT = 0;
  for (let i = 0; i < 600; i++) {
    sim.step();
    maxT = Math.max(maxT, V(d, "T"));
  }
  assert.ok(maxT > 300000);
  assert.equal(V(d, "p"), 249420);
});

// ───────────── P3c · ống (§6 · 07) ─────────────

test("P3c ống Poiseuille: r 2 → 4 mm tăng lưu lượng 16 lần (0,062832 → 1,00531 mL/s ±1 %), dòng tầng; sổ thể tích kín", () => {
  const a = bench("pipe.poiseuille@1");
  a.sim.step();
  const b = bench("pipe.poiseuille@1", { r: 4000 });
  b.sim.step();
  const qa = V(a.d, "q");
  const qb = V(b.d, "q");
  const ref = (r: number) => ((Math.PI * (r / 1e3) ** 4 * 100) / (8 * 0.01 * 1)) * 1e12; // nL/s
  assert.ok(Math.abs(qa - ref(2)) / ref(2) < 0.01, `${qa} so ${ref(2)}`);
  assert.ok(Math.abs(qb - ref(4)) / ref(4) < 0.01, `${qb} so ${ref(4)}`);
  assert.ok(Math.abs(qb / qa - 16) < 0.001);
  assert.equal(V(a.d, "lam"), 1);
  const V0 = V(a.d, "V1") + V(a.d, "V2");
  a.sim.run(5000);
  assert.equal(V(a.d, "V1") + V(a.d, "V2"), V0);
  assert.equal(V(a.d, "moved"), V0 - V(a.d, "V1"));
  // nửa độ nhớt → gấp đôi; ống dài gấp đôi → nửa
  const c = bench("pipe.poiseuille@1", { mu: 5000 });
  c.sim.step();
  assert.ok(Math.abs(V(c.d, "q") - 2 * qa) <= 2);
  // nước thật, chênh áp lớn, ống to → rối (ngoài miền)
  const t = bench("pipe.poiseuille@1", { mu: 1002, r: 10000, dpp: 100000 });
  t.sim.step();
  assert.equal(V(t.d, "lam"), 0);
});

test("P3c ống: cột nước hai bể tự chảy rồi cân mực (bể cạn → dừng, không âm)", () => {
  const { sim, d } = bench("pipe.poiseuille@1", { hyd: 1, dpp: 0, mu: 1002, r: 3000, V10: 2000000000, V20: 0 });
  sim.run(20 * 600);
  const h1 = V(d, "V1") / V(d, "A1");
  const h2 = V(d, "V2") / V(d, "A2");
  assert.ok(V(d, "V2") > 0 && V(d, "V1") >= 0);
  assert.ok(Math.abs(h1 - h2) < 0.05 * Math.max(h1, h2) + 1000, `mực gần bằng: ${h1} / ${h2} µm`);
});

// ───────────── P4a · RC (§6 · 08) ─────────────

test("P4a RC: bậc 8 V, RC = 0,2 s, h = 0,05 s → 2 · 3,5 · 4,625 · 5,46875 V; nghiệm liên tục 5,056964 V; tăng k thì sai số Euler giảm", () => {
  const { sim, d } = bench("rc.step@1");
  const got: number[] = [];
  for (let i = 0; i < 4; i++) {
    sim.step();
    got.push(V(d, "V"));
  }
  assert.deepEqual(got, [2000000, 3500000, 4625000, 5468750]);
  const exact = 8 * (1 - Math.exp(-1));
  assert.ok(Math.abs(exact - 5.056964) < 1e-6);
  const errOf = (k: number) => {
    const b = bench("rc.step@1", { k });
    b.sim.run(4);
    return Math.abs(V(b.d, "V") / 1e6 - exact);
  };
  const e1 = errOf(1);
  const e4 = errOf(4);
  const e16 = errOf(16);
  assert.ok(e4 < e1 && e16 < e4, `${e1} > ${e4} > ${e16}`);
  // Euler bậc 1: sai số ~ tỉ lệ bước → k gấp 4 thì sai số giảm ~4 lần (2,5–5,5)
  assert.ok(e4 / e16 > 2.5 && e4 / e16 < 5.5, `tỉ số ${e4 / e16}`);
  // ổn định: RC nhỏ hơn h → lõi tự tăng bước con, không vọt quá V_s
  const s = bench("rc.step@1", { R: 10000, Cn: 1000 });
  for (let i = 0; i < 20; i++) {
    s.sim.step();
    assert.ok(V(s.d, "V") <= 8000000);
  }
  assert.ok(V(s.d, "keff") >= 5);
});

// ───────────── P4b · thấu kính (§6 · 09) ─────────────

test("P4b thấu kính: f = 10 cm, dₒ = 30 cm → dᵢ = 15 cm, m = −0,5, ảnh 2 cm ngược; dò cực tiểu vệt nhoè đúng ±1 mm; vật trong tiêu cự → ảnh ảo", () => {
  const { sim, lab, d } = bench("lens.thin@1", { x0: 100000, xt: 100000 });
  sim.step();
  assert.equal(V(d, "di"), 150000);
  assert.equal(V(d, "mag"), -500);
  assert.equal(V(d, "hi"), -20000);
  assert.equal(V(d, "kind"), 0);
  // quét cảm biến 10 → 25 cm, tìm vệt nhoè nhỏ nhất
  lab.enqueue({ k: "set", dev: d.id, key: "xt", v: 250000 });
  let best = Infinity;
  let at = 0;
  for (let i = 0; i < 80; i++) {
    sim.step();
    if (V(d, "blur") < best) {
      best = V(d, "blur");
      at = V(d, "xs");
    }
  }
  assert.ok(Math.abs(at - 150000) <= 1000, `cực tiểu ở ${at} µm`);
  const v = bench("lens.thin@1", { dobj: 50000 });
  v.sim.step();
  assert.equal(V(v.d, "kind"), 1);
  assert.equal(V(v.d, "di"), -100000, "ảnh ảo cùng phía vật, 10 cm");
});

// ───────────── P2a · palăng, P2b · guồng ─────────────

test("P2a palăng: 1 nhánh kẹt (204 N > 150 N), 2 nhánh nâng được; hiệu suất đo Eₜₕế / E_vào → η = 0,921", () => {
  const one = bench("hoist.pulley@1", { n: 1 });
  one.sim.run(100);
  assert.equal(V(one.d, "stall"), 1);
  assert.equal(V(one.d, "lift"), 0);
  const { sim, d } = bench("hoist.pulley@1");
  assert.equal(V(d, "eta"), 921);
  sim.run(20 * 60);
  assert.ok(V(d, "trips") >= 3, `số kiện ${V(d, "trips")}`);
  const eff = V(d, "Epot") / V(d, "Ein");
  assert.ok(Math.abs(eff - 0.921) < 0.002, `η đo ${eff}`);
  // ba nhánh: kéo nhẹ hơn, chậm hơn
  const three = bench("hoist.pulley@1", { n: 3 });
  assert.ok(V(three.d, "F") < V(d, "F"));
  three.sim.run(20 * 60);
  assert.ok(V(three.d, "lift") < V(d, "lift"));
});

test("P2b guồng: P = η ρ g q H trong miền; đường hiệu suất nội suy nguyên; năng lượng cộng đúng P/20 mỗi tick", () => {
  assert.deepEqual(wheelEta(800), [750, true]);
  assert.deepEqual(wheelEta(900), [745, true]);
  assert.equal(wheelEta(100)[1], false);
  const { sim, d } = bench("wheel.flume@1");
  const P = V(d, "P");
  const ref = (V(d, "eta") / 1000) * 1000 * 9.807 * 3.9e-3 * 1.4 * 1000; // mW
  assert.ok(Math.abs(P - ref) < 2, `${P} so ${ref}`);
  sim.run(200);
  assert.equal(V(d, "E"), Math.floor((P * 200) / 20));
  // 0,2 L/s = 5 % lưu lượng thiết kế → ngoài miền đường đo (cờ, không ngoại suy âm thầm)
  const out = bench("wheel.flume@1", { q: 200 });
  assert.equal(V(out.d, "inr"), 0);
  const edge = bench("wheel.flume@1", { q: 800 });
  assert.equal(V(edge.d, "inr"), 1);
});

// ───────────── lõi + phòng thí nghiệm ─────────────

test("phòng thí nghiệm trong lõi: băm đổi khi gắn, noSleep = ngủ từng tick, ảnh chụp giữa chừng tiếp tục y hệt, lệnh đổi tham số áp ở biên tick", () => {
  const mk = (noSleep: boolean) => {
    const sim = new FactorySim(6, 3, { ruleset: 2, noSleep });
    sim.setup({ k: "place", x: 0, y: 1, kind: 3, dir: 0, p0: 1, p1: 600 * 60 });
    for (let x = 1; x <= 4; x++) sim.setup({ k: "place", x, y: 1, kind: 1, dir: 0 });
    sim.setup({ k: "place", x: 5, y: 1, kind: 6, dir: 0 });
    const lab = ScienceLab.attach(sim);
    lab.add("heat.twoNode@1", -1, {}, sim);
    lab.add("belt.meter@1", sim.idx(3, 1), { win: 200 }, sim);
    lab.add("gas.bulb@1", -1, {}, sim);
    return { sim, lab };
  };
  const a = mk(false);
  const b = mk(true);
  const plain = new FactorySim(6, 3, { ruleset: 2 });
  assert.notEqual(a.sim.hash(), plain.hash());
  for (let t = 0; t < 900; t++) {
    if (t === 300) {
      a.lab.enqueue({ k: "set", dev: 1, key: "G", v: 50000 });
      b.lab.enqueue({ k: "set", dev: 1, key: "G", v: 50000 });
    }
    a.sim.step();
    b.sim.step();
    assert.equal(a.sim.hash(), b.sim.hash(), `tick ${t}`);
  }
  assert.equal(a.lab.log[0].tick, 301, "lệnh xếp hàng ở tick 300 áp ở đầu bước kế (biên tick)");
  // ảnh chụp giữa chừng
  const snap = a.sim.snapshot();
  const c = FactorySim.fromSnapshot(JSON.parse(JSON.stringify(snap)));
  ScienceLab.attach(c, snap.sci as never);
  for (let t = 0; t < 300; t++) {
    a.sim.step();
    c.step();
  }
  assert.equal(c.hash(), a.sim.hash());
  // lệnh sai quyền bị bỏ (C₁ là điều kiện của bài, không phải núm của người chơi)
  assert.equal(a.lab.validate({ k: "set", dev: 1, key: "C1", v: 5 }), "who");
  assert.equal(a.lab.validate({ k: "set", dev: 3, key: "gm1", v: 5 }), "const");
});

test("gắn phòng thí nghiệm KHÔNG đổi hành vi xưởng: cùng bố cục, số món giao + băm lõi (trừ phần mở rộng) như không gắn", () => {
  const build = () => {
    const sim = new FactorySim(8, 3, { ruleset: 2 });
    sim.setup({ k: "place", x: 0, y: 1, kind: 3, dir: 0, p0: 2, p1: 30 * 60 });
    sim.setup({ k: "place", x: 1, y: 1, kind: 4, dir: 0, p0: 0 });
    for (let x = 2; x <= 6; x++) sim.setup({ k: "place", x, y: 1, kind: 1, dir: 0 });
    sim.setup({ k: "place", x: 7, y: 1, kind: 6, dir: 0 });
    return sim;
  };
  const a = build();
  const b = build();
  const lab = ScienceLab.attach(b);
  lab.add("machine.rhythm@1", b.idx(1, 1), {}, b);
  lab.add("belt.meter@1", b.idx(4, 1), {}, b);
  lab.add("cut.scanner@1", -1, {}, b);
  for (let t = 0; t < 2400; t++) {
    a.step();
    b.step();
    const ext = b.ext;
    b.ext = null;
    assert.equal(b.hash(), a.hash(), `tick ${t}`);
    b.ext = ext;
  }
  assert.equal(b.crafts[b.entAt(7, 1)], a.crafts[a.entAt(7, 1)]);
});

test("varIx / initVals: tham số ngoài miền bị chặn; không có biến → ném lỗi", () => {
  const m = MODELS.find((x) => x.id === "rc.step@1")!;
  const v = initVals(m, { k: 999 });
  assert.equal(v[varIx(m, "k")], 64);
  assert.throws(() => varIx(m, "nope"));
});

// ───────────── nhiệm vụ "mở hộp" (§6) — chấm bằng đo thật ─────────────

test("nhiệm vụ mở hộp: mỗi lượt đo thật trên bàn thử khớp đáp số thiết kế §6, lựa chọn gần nhất = đáp án; ≥ 4 bài", () => {
  assert.ok(QUESTS.length >= 4);
  for (const q of QUESTS)
    for (const pass of ["main", "transfer"] as const) {
      const { value } = runQuest(q, pass);
      const g = gradeQuest(q, pass, value, null);
      assert.ok(g.modelOk, `${q.id}/${pass}: đo ${value}, thiết kế ${q.expect[pass]} ± ${q.tol}`);
      assert.equal(nearest(q.passes[pass].options, q.expect[pass]).id, g.answer.id, `${q.id}/${pass}: lựa chọn đúng`);
      assert.ok(gradeQuest(q, pass, value, g.answer.id).right);
      // mô hình của bài có trong sổ, nút mở khoá có thật
      assert.ok(MODELS.some((m) => m.id === q.model), q.model);
      for (const n of [...q.reward.nodes, ...q.needs]) assert.ok(TECH_BY_ID.has(n), `${q.id}: nút ${n}`);
      assert.ok(q.explain(pass, value).vi.length > 10);
    }
});

test("bài 01 chi tiết: băng nhanh 200 kiện / 30 s đúng bằng trần q_max; mô hình ρ·v của thước khớp số đo", () => {
  const { rig } = runQuest(QUESTS[0], "main");
  assert.equal(V(rig.dev, "cap"), 400);
  assert.equal(V(rig.dev, "qMin"), 40000);
  assert.ok(Math.abs(V(rig.dev, "qModel") - V(rig.dev, "qMin")) <= 0.1 * V(rig.dev, "qMin"), `ρv ${V(rig.dev, "qModel")} so đo ${V(rig.dev, "qMin")}`);
});

test("bài 02 chi tiết: Máy quét lát cắt — luồng cực đại 30/phút (3 lắp) / 20/phút (2 lắp), lát cắt chỉ đúng cụm máy lắp", () => {
  const a = runQuest(QUESTS[1], "main").rig;
  const fa = factoryMaxFlow(a.sim);
  assert.equal(fa.value, 1800, "30/phút = 1800/giờ");
  const b = runQuest(QUESTS[1], "transfer").rig;
  const fb = factoryMaxFlow(b.sim);
  assert.equal(fb.value, 1200);
  assert.deepEqual(
    fb.bottlenecks.map((e) => b.sim.kind[e]),
    [4, 4],
  );
  assert.ok(fb.bottlenecks.every((e) => b.sim.p0[e] === 1), "hai máy lắp là lát cắt");
  const plan = rhythmPlan(80, 1, 120, 1, 2);
  assert.deepEqual([plan.common, plan.a, plan.b, plan.needB], [240, 2, 3, 3]);
});

test("bài 03 chi tiết: tủ chia watt đọc lưới thật — s = 800, mô hình ⌈W/s⌉ = 120 tick = số đo", () => {
  const { rig } = runQuest(QUESTS[2], "main");
  assert.equal(V(rig.dev, "s"), 800);
  assert.equal(V(rig.dev, "tModel"), 120);
  assert.equal(V(rig.dev, "tMeas"), 120);
  assert.equal(V(rig.dev, "S"), 80);
  assert.equal(V(rig.dev, "D"), 120);
});

test("M4c khớp đường (BigInt chính xác) · M6 so cặp cùng seed", () => {
  const f = fitLine([0, 1, 2, 3], [1, 3, 5, 7])!;
  assert.equal(f.slope, 2);
  assert.equal(f.intercept, 1);
  assert.ok(f.r2 > 0.999999);
  const p = pairedCompare([10, 12, 11, 13], [13, 15, 14, 16]);
  assert.equal(p.mean, 3);
  assert.equal(p.sd, 0);
  const q = pairedCompare([10, 12, 11, 13, 9], [12, 15, 12, 16, 11]);
  assert.ok(q.lo < q.mean && q.mean < q.hi && q.lo > 0);
});

test("M2b đồng hồ tồn: kho đầy dần, dự báo tick đầy (khớp đường) trúng tick đầy thật ± 1 mẫu", () => {
  // nguồn 120/phút vào kho; kho nhả qua băng vào máy ép (15/phút) → tồn tăng ~105/phút
  const sim = new FactorySim(8, 3, { ruleset: 2 });
  sim.setup({ k: "place", x: 0, y: 1, kind: 3, dir: 0, p0: 2, p1: 120 * 60 });
  sim.setup({ k: "place", x: 1, y: 1, kind: 5, dir: 0, p0: 24 });
  sim.setup({ k: "place", x: 2, y: 1, kind: 4, dir: 0, p0: 0 });
  sim.setup({ k: "place", x: 3, y: 1, kind: 6, dir: 0 });
  const lab = ScienceLab.attach(sim);
  const d = lab.add("chest.stock@1", sim.idx(1, 1), { every: 5 }, sim);
  let pred = -1;
  let slopeAt = 0;
  for (let t = 0; t < 1200; t++) {
    sim.step();
    // cửa sổ khớp mặc định 24 mẫu × 5 tick = 120 tick ≥ một chu kỳ máy ép (80 tick) — cửa sổ ngắn hơn bị nhịp ép làm dao động
    if (pred < 0 && V(d, "predAt") > 0 && V(d, "N") >= 12) {
      pred = V(d, "predAt");
      slopeAt = V(d, "slope");
    }
  }
  assert.ok(V(d, "fullAt") > 0, "kho đã đầy");
  assert.ok(pred > 0);
  assert.ok(Math.abs(pred - V(d, "fullAt")) <= 12, `dự báo ${pred} so thật ${V(d, "fullAt")}`);
  // ≈ 120 − 15 = 105 món/phút (±15 % — nhịp ép làm dao động)
  assert.ok(Math.abs(slopeAt / 100 - 105) < 16, `tốc độ tồn ${slopeAt / 100}/phút`);
  // kho đầy rồi: không còn tăng
  assert.equal(V(d, "N"), 24);
});

// ───────────── cây công nghệ ─────────────

test("cây công nghệ: 144 nút, 8 nhánh × 6 kỷ × 3, mọi cạnh có thật và hướng về trước; cửa kỷ theo Hồ sơ", () => {
  assert.deepEqual(checkTree(), []);
  assert.equal(TECH.length, 144);
  assert.equal(new Set(TECH.map((n) => n.branch)).size, 8);
  assert.deepEqual(TECH_BY_ID.get("A6a")!.req.sort(), ["A5b", "A5c", "B5a", "I5b", "O5a", "P5c"].sort());
  assert.ok(available("M1a", new Set(), {}));
  assert.ok(!available("M1b", new Set(), {}));
  assert.ok(!available("M2a", new Set(["M1a", "M1b", "O1a", "O1b"]), {}), "kỷ II cần 12 Hồ sơ A");
  assert.ok(available("M2a", new Set(["M1a", "M1b", "O1a", "O1b"]), { A: 12 }));
  assert.ok(eraOpen(3, { A: 24, B: 16 }) && !eraOpen(3, { A: 24, B: 15 }));
  assert.deepEqual(missing("P2c", new Set(["P2b"])), ["M1b"]);
  // mọi máy của đợt đầu có nút
  for (const m of MODELS) assert.ok(TECH_BY_ID.has(m.node), `${m.id} → ${m.node}`);
});

// ───────────── tiến trình + công cụ giảm tải có giá ─────────────

test("nghiên cứu tốn RP + thời gian chạy xưởng + kiện giao; huỷ hoàn nửa; một hàng đợi", () => {
  let s = newSciState();
  assert.equal(startResearch(s, "M1a").ok, false, "chưa có RP");
  s.rp = 10;
  const r = startResearch(s, "M1a");
  assert.ok(r.ok);
  s = r.s;
  assert.equal(s.rp, 8);
  assert.equal(startResearch(s, "P1a").ok, false, "đang bận một nút");
  // đủ thời gian nhưng chưa đủ kiện → chưa xong
  let a = advance(s, 600, 600, 5);
  assert.equal(a.finished, null);
  assert.ok(Math.abs(researchProgress(a.s) - 0.5) < 1e-9);
  a = advance(a.s, 1200, 600, 5);
  assert.equal(a.finished, "M1a");
  assert.ok(a.s.done.includes("M1a"));
  // huỷ hoàn một nửa
  const b = startResearch({ ...a.s, rp: 10 }, "M1b");
  assert.ok(b.ok);
  assert.equal(cancelResearch(b.s).rp, 9);
});

test("công cụ giảm tải có giá: sổ ghi (3 trang miễn phí rồi 1 RP/trang), nhắc nhở (1 RP đặt + phí giữ, tối đa 2), ghim đồ thị chiếm đầu đo", () => {
  let s = newSciState();
  for (let i = 0; i < 3; i++) {
    const r = addNote(s, { at: i, title: "t", lines: [] });
    assert.ok(r.ok);
    s = r.s;
  }
  assert.equal(addNote(s, { at: 4, title: "t", lines: [] }).ok, false, "trang thứ 4 cần 1 RP");
  s.rp = 3;
  const n4 = addNote(s, { at: 4, title: "t", lines: [] });
  assert.ok(n4.ok);
  s = n4.s;
  assert.equal(s.rp, 2);
  // nhắc nhở
  const r1 = addReminder(s, { watch: "k", label: "kho", op: ">=", thr: 20 }, 0);
  assert.ok(r1.ok);
  s = r1.s;
  assert.equal(s.rp, 1);
  const r2 = addReminder(s, { watch: "k2", label: "kho2", op: ">=", thr: 20 }, 0);
  assert.ok(r2.ok);
  s = r2.s;
  assert.equal(addReminder({ ...s, rp: 9 }, { watch: "k3", label: "x", op: ">=", thr: 1 }, 0).ok, false, "tối đa 2");
  // phí giữ: hết RP → nhắc nhở bị gỡ
  const up = advance(s, REMIND_UPKEEP_TICKS, 1, 0);
  assert.equal(up.dropped.length, 2);
  assert.equal(up.s.reminders.length, 0);
  // kích một lần khi vượt ngưỡng
  let t = newSciState();
  t.rp = 5;
  t = (addReminder(t, { watch: "w", label: "w", op: ">=", thr: 10 }, 0) as { s: typeof t }).s;
  let c = checkReminders(t, () => 12);
  assert.equal(c.fired.length, 1);
  c = checkReminders(c.s, () => 13);
  assert.equal(c.fired.length, 0, "không kích lặp khi vẫn trên ngưỡng");
  // ghim: 1 đầu đo cho mượn
  let u = newSciState();
  assert.equal(probeCap(u), 1);
  u = (pin(u, "a") as { s: typeof u }).s;
  assert.equal(pin(u, "b").ok, false);
  u.done.push("M1b");
  assert.ok(pin(u, "b").ok);
});

test("lớp mở + thưởng nhiệm vụ: L2 mua bằng Hồ sơ A; xem trước mô hình giảm thưởng; lặp lại không thêm bằng chứng", () => {
  let s = newSciState();
  assert.equal(layerCap(s, "heat.twoNode@1", "P3a"), 1);
  assert.equal(buyCutaway(s, "heat.twoNode@1").ok, false);
  s.dossiers.A = 1;
  s = (buyCutaway(s, "heat.twoNode@1") as { s: typeof s }).s;
  assert.equal(layerCap(s, "heat.twoNode@1", "P3a"), 2);
  const rw = { rp: 4, dossiers: { A: 1 }, nodes: ["P3a"] };
  const a = recordQuest(s, "q05", "main", true, rw, "100");
  assert.equal(a.gained.rp, 4);
  assert.deepEqual(a.gained.nodes, ["P3a"]);
  assert.equal(layerCap(a.s, "heat.twoNode@1", "P3a"), 3);
  assert.equal(recordQuest(a.s, "q05", "main", true, rw).gained.rp, 0, "lặp lại cùng lượt");
  const p = peekModel(newSciState(), "rc.step@1", "q08");
  const b = recordQuest(p, "q08", "main", true, rw);
  assert.equal(b.gained.rp, 2, "xem trước → nửa RP");
  assert.deepEqual(b.gained.dossiers, {}, "xem trước → không Hồ sơ");
  const wrong = recordQuest(newSciState(), "q01", "main", false, rw);
  assert.equal(wrong.gained.rp, 2, "dự đoán sai nhưng đo đủ → nửa");
});

// ───────────── P4c · hộp cộng hưởng ─────────────

test("P4c cộng hưởng: v = √(T/µ) = 316,2 m/s, f₁ = v/2L = 243,25 Hz; quét tần số → đỉnh biên độ đúng fₙ ± bước quét; bậc 2 gấp đôi", () => {
  const { sim, d } = bench("resonance.string@1");
  assert.equal(V(d, "v"), 316227);
  const ref = Math.sqrt(100 / 0.001) / (2 * 0.65);
  assert.ok(Math.abs(V(d, "f1") / 1000 - ref) < 0.01, `${V(d, "f1")} so ${ref}`);
  sim.run(400);
  assert.ok(V(d, "peakA") >= 990, `đỉnh ${V(d, "peakA")} ‰ (bước quét 0,5 Hz)`);
  assert.ok(Math.abs(V(d, "peakF") - V(d, "fn")) <= 500, `đỉnh ở ${V(d, "peakF")} mHz, fₙ = ${V(d, "fn")}`);
  // đáp ứng tham chiếu số thực ở r = 0,9
  const r = 0.9;
  const Q = 30;
  const want = (1 / Q / Math.sqrt((1 - r * r) ** 2 + (r / Q) ** 2)) * 1000;
  assert.ok(Math.abs(resonanceAmp(900, 30) - want) <= 2, `${resonanceAmp(900, 30)} so ${want}`);
  const h2 = bench("resonance.string@1", { nh: 2 });
  assert.equal(V(h2.d, "fn"), 2 * V(h2.d, "f1"));
});
