/**
 * Lưới THEO TRANG (Giai đoạn 2 — B2, lib/world/factory/paged.ts): cùng luật, cùng băm với lưới đặc.
 *  • fixture vàng bộ luật 1 chạy ở lưới theo trang (trang 8 × 8, cấp NGƯỢC thứ tự → chỉ số lưu ≠ chỉ số logic) cho đúng băm vàng;
 *  • mọi fixture (bộ luật 1 + 2) + fuzz 6 hạt: lưới theo trang (cấp dần theo công trình) = lưới đặc ở TỪNG tick (băm không địa hình),
 *    cả noSleep, kèm `checkTopo` (dựng tăng dần = toàn bộ sau mỗi lần dựng);
 *  • trang là BỘ ĐỆM: cấp thêm trang (kiểm lệnh ở xa, cấp sẵn) không đổi băm / digest; ảnh chụp không mang trang;
 *  • trang rỗng (khe 0) không bao giờ bị ghi;
 *  • thế giới 4 096² nhiều tiền đồn xa nhau: bộ nhớ tỉ lệ vùng đã xây, mô phỏng chạy, ảnh chụp + nạp lại tiếp tục y hệt.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as path from "path";
import { ITEM, KIND, RECIPE, TPS } from "@/lib/world/factory/defs";
import { FactorySim, type Command, type SimOptions } from "@/lib/world/factory/sim";
import { buildGolden, checkGolden, type Golden } from "@/lib/world/factory/golden";
import { simDigest } from "@/lib/world/factory/canon";
import { stressCommands2 } from "@/lib/world/factory/stress";
import type { PagedOptions } from "@/lib/world/factory/paged";
import { DENSE_FRAME_MAX, framePaged } from "@/lib/world/factory/world/frame";
import { ORE_MASK, type Deposit } from "@/lib/world/factory/world/gen";
import { SandboxRuntime, worldSaveBytes, worldSaveFromBytes } from "@/lib/world/factory/world/runtime";
import { buildFuzz, fuzz2 } from "./factoryFuzz";

const FIX = path.join(__dirname, "fixtures", "factory");
const fixtures = () => fs.readdirSync(FIX).filter((f) => /^rs\d-[^.]+\.json$/.test(f));
const load = <T>(f: string): T => JSON.parse(fs.readFileSync(path.join(FIX, f), "utf8"));

/** trang rỗng (khe 0) còn nguyên giá trị rỗng */
function voidPristine(sim: FactorySim) {
  const A = sim.pg!.area;
  for (let i = 0; i < A; i++) {
    if (sim.cell[i] !== -1 || sim.segOf[i] !== -1 || sim.pred[i] !== -1 || sim.deck[i] !== -1) return `ô ${i}: công trình / đoạn`;
    if (sim.land[i] || sim.edge[i] || sim.under[i] || sim.headRr[i] || sim.dirtyMark[i] || sim.waiters.head[i] !== -1 || sim.pickWaiters.head[i] !== -1) return `ô ${i}: cờ`;
    if (sim.segAtKey[2 * i] !== -1 || sim.segAtKey[2 * i + 1] !== -1 || sim.sInCurK[2 * i] || sim.sInNextK[2 * i]) return `ô ${i}: khoá`;
  }
  return null;
}

/** chạy song song lưới đặc + các biến thể theo trang theo nhật ký; so băm (không địa hình) ở từng tick */
function lockstep(g: Golden, variants: SimOptions[], every = 1) {
  const a = buildGolden(g.init);
  const bs = variants.map((o) => buildGolden(g.init, o));
  const until = g.final.tick;
  let i = 0;
  const log = g.log;
  while (a.tick < until) {
    while (i < log.length && log[i].tick === a.tick + 1) {
      a.enqueue(log[i].cmd);
      for (const b of bs) b.enqueue(log[i].cmd);
      i++;
    }
    a.step();
    for (const b of bs) b.step();
    if (a.tick % every === 0 || a.tick === until)
      for (let k = 0; k < bs.length; k++) assert.equal(bs[k].hash(false), a.hash(false), `${g.name} tick ${a.tick} biến thể ${k}`);
  }
  return { a, bs };
}

test("fixture vàng bộ luật 1 ở lưới theo trang (trang 8², cấp ngược) cho đúng băm vàng ở mọi mốc (ngủ + noSleep)", () => {
  const P: PagedOptions = { bits: 3, all: true, reverse: true };
  for (const f of fixtures().filter((f) => f.startsWith("rs1-"))) {
    const g = load<Golden>(f);
    assert.equal(checkGolden(g, { paged: P }), null, `${f} (ngủ)`);
    assert.equal(checkGolden(g, { paged: P, noSleep: true }), null, `${f} (noSleep)`);
  }
});

test("mọi fixture: lưới theo trang (cấp sẵn ngược / cấp dần, trang 8² và 32²) = lưới đặc ở TỪNG tick, kể cả noSleep + checkTopo", () => {
  for (const f of fixtures()) {
    const g = load<Golden>(f);
    const every = f.includes("stress") ? 25 : 1;
    const { bs } = lockstep(
      g,
      [
        { paged: { bits: 3, all: true, reverse: true } },
        { paged: { bits: 3 }, checkTopo: !f.includes("stress") },
        { paged: { bits: 3 }, noSleep: true },
        { paged: {} },
      ],
      every,
    );
    for (const b of bs) assert.equal(voidPristine(b), null, `${f}: trang rỗng bị ghi`);
    // bộ luật 2: phần địa hình của băm ở lưới theo trang = sổ sửa địa hình (ảnh chụp nạp lại đúng)
    if (g.ruleset === 2) {
      const lazy = bs[1];
      const back = FactorySim.fromSnapshot(lazy.snapshot(), { paged: { bits: 3 } });
      assert.equal(back.hash(), lazy.hash(), `${f}: băm sau khi nạp ảnh chụp`);
    }
  }
});

test("fuzz bộ luật 2 (6 hạt): lưới theo trang cấp dần = lưới đặc ở từng tick; ảnh chụp giữa chừng + nạp lại tiếp tục y hệt", () => {
  for (const seed of [1, 7, 42, 2026, 99991, 31337]) {
    const { init, cmds } = fuzz2(seed);
    const a = buildFuzz(init);
    const b = buildFuzz(init, { paged: { bits: 3 } });
    const c = buildFuzz(init, { paged: { bits: 4 }, noSleep: true });
    let i = 0;
    let restored: FactorySim | null = null;
    while (a.tick < 2400) {
      while (i < cmds.length && cmds[i].tick === a.tick + 1) {
        for (const s of [a, b, c, restored]) s?.enqueue(cmds[i].cmd);
        i++;
      }
      a.step();
      b.step();
      c.step();
      restored?.step();
      const h = a.hash(false);
      assert.equal(b.hash(false), h, `hạt ${seed} tick ${a.tick} (theo trang)`);
      assert.equal(c.hash(false), h, `hạt ${seed} tick ${a.tick} (theo trang, noSleep)`);
      if (restored) assert.equal(restored.hash(), b.hash(), `hạt ${seed} tick ${a.tick} (nạp lại)`);
      if (a.tick === 1200) restored = FactorySim.fromSnapshot(b.snapshot(), { paged: { bits: 3 } });
    }
    assert.equal(voidPristine(b), null, `hạt ${seed}: trang rỗng`);
  }
});

test("trang là BỘ ĐỆM: kiểm lệnh ở xa / cấp sẵn mọi trang không đổi băm, digest, ảnh chụp", () => {
  const { init, cmds } = fuzz2(42);
  const a = buildFuzz(init, { paged: { bits: 3 } });
  const b = buildFuzz(init, { paged: { bits: 3, all: true } });
  let i = 0;
  while (a.tick < 1500) {
    while (i < cmds.length && cmds[i].tick === a.tick + 1) {
      a.enqueue(cmds[i].cmd);
      b.enqueue(cmds[i].cmd);
      i++;
    }
    // bóng ma / kiểm lệnh lung tung trên a (cấp trang ở chỗ chưa xây)
    if (a.tick % 97 === 0) a.check({ k: "place", x: (a.tick * 7) % a.W, y: (a.tick * 13) % a.H, kind: KIND.BELT, dir: 0 });
    a.step();
    b.step();
    assert.equal(a.hash(), b.hash(), `tick ${a.tick}`);
  }
  assert.ok(a.pg!.n <= b.pg!.n);
  assert.equal(simDigest(a), simDigest(b), "digest chính tắc không phụ thuộc trang đã cấp");
  assert.deepEqual(a.snapshot(), b.snapshot());
});

test("thế giới 4 096² nhiều tiền đồn xa nhau: bộ nhớ tỉ lệ vùng xây, chạy đúng, ảnh chụp tiếp tục y hệt, = cùng tiền đồn trên lưới đặc", () => {
  const S = 4096;
  const { W, H, cmds } = stressCommands2({ modules: 40, cols: 4 });
  const offs = [
    [40, 40],
    [S - W - 40, 60],
    [100, S - H - 50],
    [S - W - 70, S - H - 90],
    [2000, 2100],
  ];
  const sim = new FactorySim(S, S, { ruleset: 2, gridPower: true, paged: {} });
  const all: Command[] = [];
  for (const [ox, oy] of offs) for (const c of cmds) all.push(c.k === "place" || c.k === "pair" ? { ...c, x: c.x + ox, y: c.y + oy } : c);
  const r = sim.setup({ k: "batch", cmds: all, atomic: true });
  assert.ok(r.ok, JSON.stringify(r));
  sim.run(60 * TPS);
  const pages = sim.pg!.n - 1;
  // mỗi tiền đồn 112 × 30 ô (+ lề 8) → ≤ 6 × 3 trang 32²; cả thế giới 4 096² = 16 384 trang
  assert.ok(pages <= offs.length * 6 * 3, `số trang ${pages}`);
  const bytesPerCell = 61;
  const mem = sim.cell.length * bytesPerCell;
  console.log(`  4 096² · ${offs.length} tiền đồn: ${pages} trang (${((pages * 1024) / (S * S) * 100).toFixed(3)} % thế giới), mảng theo ô ≈ ${(mem / 1048576).toFixed(1)} MB (lưới đặc: ${((S * S * bytesPerCell) / 1048576).toFixed(0)} MB)`);
  assert.ok(sim.cell.length <= 2 * (pages + 1) * 1024);
  // mỗi tiền đồn chạy y như chính nó trên lưới đặc vừa khung (đếm món bến nhận)
  const one = new FactorySim(W, H, { ruleset: 2, gridPower: true });
  one.setup({ k: "batch", cmds });
  one.run(60 * TPS);
  let got = 0;
  for (let e = 0; e < sim.maxId; e++) if (sim.kind[e] === KIND.SINK) got += sim.crafts[e];
  let got1 = 0;
  for (let e = 0; e < one.maxId; e++) if (one.kind[e] === KIND.SINK) got1 += one.crafts[e];
  assert.ok(got1 > 0);
  assert.equal(got, got1 * offs.length, "mỗi tiền đồn giao đúng như bản lưới đặc");
  // ảnh chụp (không mang mảng W × H) + nạp lại → chạy tiếp cùng băm
  const snap = sim.snapshot();
  assert.equal(snap.land.length, 0);
  assert.ok(JSON.stringify(snap).length < 2_000_000);
  const back = FactorySim.fromSnapshot(snap, { paged: {} });
  const before = sim.pg!.n;
  for (let t = 0; t < 200; t++) {
    // bóng ma ở chỗ chưa xây (cấp trang mới trên `sim`, không trên `back`) — không đổi trạng thái có nghĩa
    if (t % 10 === 0) sim.check({ k: "place", x: (t * 977) % S, y: (t * 1999) % S, kind: KIND.BELT, dir: 0 });
    sim.step();
    back.step();
  }
  assert.ok(sim.pg!.n > before && sim.pg!.n > back.pg!.n, "bóng ma đã cấp thêm trang");
  assert.equal(back.hash(), sim.hash());
  assert.equal(simDigest(back), simDigest(sim));
  assert.equal(voidPristine(sim), null);
});

test("lưới theo trang + nguồn địa hình: địa hình đọc từ nguồn khi cấp trang, sửa địa hình vào ảnh chụp, cạnh ở mép trang đúng", () => {
  // nguồn: bậc cao 1 ở nửa x ≥ 64, nước ở cột x = 100; cạnh giữa x = 63 | 64 phải đóng (chênh 1, không dốc)
  const src = (x0: number, y0: number, w: number, h: number, out: { land: Uint8Array; height: Uint8Array; tflags: Uint8Array; ramp: Uint8Array }) => {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const x = x0 + i;
        const k = j * w + i;
        out.height[k] = x >= 64 ? 1 : 0;
        out.tflags[k] = x === 100 ? 1 : 0;
        out.land[k] = x === 100 ? 0 : 1;
        out.ramp[k] = 0;
      }
  };
  const sim = new FactorySim(256, 256, { ruleset: 2, paged: { terrain: src } });
  assert.equal(sim.check({ k: "place", x: 100, y: 5, kind: KIND.BELT, dir: 0 }).err, "water");
  assert.ok(sim.check({ k: "place", x: 63, y: 5, kind: KIND.BELT, dir: 0 }).ok);
  sim.setup({ k: "place", x: 62, y: 5, kind: KIND.SOURCE, dir: 0, p0: ITEM.SAND, p1: 60 * 60 });
  sim.setup({ k: "place", x: 63, y: 5, kind: KIND.BELT, dir: 0 });
  sim.setup({ k: "place", x: 64, y: 5, kind: KIND.SINK, dir: 0 });
  sim.run(200);
  let got = 0;
  for (let e = 0; e < sim.maxId; e++) if (sim.kind[e] === KIND.SINK) got += sim.crafts[e];
  assert.equal(got, 0, "chênh cao không dốc → không qua");
  // dốc ở mép (63 → 64): sửa địa hình có ghi sổ
  sim.setRamp(63, 5, 0);
  sim.run(200);
  for (let e = 0; e < sim.maxId; e++) if (sim.kind[e] === KIND.SINK) got += sim.crafts[e];
  assert.ok(got > 0, "qua dốc");
  const snap = sim.snapshot();
  assert.ok(snap.paged && snap.paged.terr.length === 4, "hai ô dốc trong sổ sửa");
  const back = FactorySim.fromSnapshot(snap, { paged: { terrain: src } });
  for (let t = 0; t < 100; t++) {
    sim.step();
    back.step();
  }
  assert.equal(back.hash(), sim.hash());
  // máy lắp xa (trang mới) nhận nguồn đúng
  assert.ok(sim.check({ k: "place", x: 200, y: 200, kind: KIND.MACHINE, dir: 0, p0: RECIPE.PRESS }).ok);
});

// ───────────── Thế giới mở: khung vượt 384² (lõi theo trang) ─────────────

/** đặt tới `max` máy khoan + bến cạnh trên mỏ d (toạ độ khung) */
function rigAt(rt: SandboxRuntime, d: Deposit, max = 2) {
  const sim = rt.sim;
  const f = rt.frame;
  let n = 0;
  for (let y = d.y - d.rad; y <= d.y + d.rad && n < max; y += 2)
    for (let x = d.x - d.rad; x <= d.x + d.rad && n < max; x++) {
      const lx = x - f.x0;
      const ly = y - f.y0;
      const c = sim.idx(lx, ly);
      const e = sim.idx(lx + 1, ly);
      if (c < 0 || e < 0) continue;
      sim.ensureAround(lx, ly);
      const ci = sim.at(c);
      const ei = sim.at(e);
      if (!(sim.tflags[ci] & ORE_MASK) || !sim.land[ei] || sim.height[ei] !== sim.height[ci] || sim.cell[ci] >= 0 || sim.cell[ei] >= 0) continue;
      const r = rt.filterCmd({ k: "place", x: lx, y: ly, kind: KIND.SOURCE, dir: 0 });
      if ("err" in r) continue;
      sim.enqueue(r.cmd);
      sim.setup({ k: "place", x: lx + 1, y: ly, kind: KIND.SINK, dir: 0 });
      n++;
    }
  return n;
}
const sinkTotal = (sim: FactorySim) => {
  let n = 0;
  for (let e = 0; e < sim.maxId; e++) if (sim.kind[e] === KIND.SINK) n += sim.crafts[e];
  return n;
};
function runWorld(rt: SandboxRuntime, ticks: number) {
  for (let t = 0; t < ticks; t++) {
    rt.sim.step();
    rt.afterStep();
  }
}

test("Thế giới mở: mở rộng khung QUA 384² (lưới đặc → lưới theo trang) giữ nguyên trạng thái, bất biến tịnh tiến", () => {
  const mk = () => {
    const rt = new SandboxRuntime({ seed: 4242, size: 2048, preset: "std" }, { frameMax: 2048 });
    rigAt(rt, rt.gen.depositById(rt.gen.start().sand)!, 3);
    return rt;
  };
  const a = mk();
  const b = mk();
  runWorld(a, 30 * TPS);
  runWorld(b, 30 * TPS);
  b.spent = -1e9;
  // mở rộng Tây / Bắc / Đông / Nam xen kẽ tới > 384 mỗi chiều
  let n = 0;
  while (b.frame.W <= DENSE_FRAME_MAX || b.frame.H <= DENSE_FRAME_MAX) {
    assert.ok(b.op({ op: "expand", dir: (n % 4) as 0 | 1 | 2 | 3 }).ok, `mở rộng lần ${n}`);
    n++;
  }
  assert.ok(framePaged(b.frame) && b.sim.pg, "khung lớn chạy lõi theo trang");
  assert.ok(!a.sim.pg, "khung nhỏ vẫn lưới đặc");
  runWorld(a, 60 * TPS);
  runWorld(b, 60 * TPS);
  assert.equal(sinkTotal(b.sim), sinkTotal(a.sim));
  assert.ok(sinkTotal(a.sim) > 0);
  assert.deepEqual([...b.deps.entries()], [...a.deps.entries()]);
  // bộ nhớ lõi: chỉ các trang quanh công trình (khung ≥ 416² → lưới đặc ≥ 10 MB)
  assert.ok(b.sim.pagedCells() < 64 * 1024, `ô đã cấp ${b.sim.pagedCells()}`);
});

test("Thế giới mở headless (khung = cả thế giới 2 048²): tiền đồn ở mỏ xa, lưu / tải chạy tiếp y hệt", () => {
  const rt = new SandboxRuntime({ seed: 99, size: 2048, preset: "peace" }, { fullFrame: true });
  assert.equal(rt.frame.W, 2048);
  assert.ok(rt.sim.pg);
  const st = rt.gen.start();
  const home = rt.gen.depositById(st.sand)!;
  // mỏ xa nhất (cả thế giới)
  let far: Deposit | null = null;
  const dist = (d: Deposit) => Math.hypot(d.x - home.x, d.y - home.y);
  for (let ry = 0; ry < rt.gen.regions; ry++) for (let rx = 0; rx < rt.gen.regions; rx++) for (const d of rt.gen.deposits(rx, ry)) if (!far || dist(d) > dist(far)) far = d;
  assert.ok(far && dist(far) > 800, "có mỏ cách > 800 ô");
  assert.ok(rigAt(rt, home, 2) > 0);
  assert.ok(rigAt(rt, far!, 2) > 0);
  runWorld(rt, 40 * TPS);
  let farGot = 0;
  for (let e = 0; e < rt.sim.maxId; e++) if (rt.sim.kind[e] === KIND.SINK && Math.abs(rt.sim.ex[e] - far!.x) < 20 && Math.abs(rt.sim.ey[e] - far!.y) < 20) farGot += rt.sim.crafts[e];
  assert.ok(farGot > 0, "tiền đồn xa giao hàng");
  assert.ok(rt.sim.pagedCells() <= 40 * 1024, `ô đã cấp ${rt.sim.pagedCells()} (cả thế giới: ${2048 * 2048})`);
  const bytes = worldSaveBytes(rt.toSave());
  assert.equal(worldSaveFromBytes(bytes), null, "giao diện (trần 384²) không nhận bản lưu khung cả thế giới");
  const sv = worldSaveFromBytes(bytes, 2048)!;
  assert.ok(sv && bytes.length < 64 * 1024, `bản lưu ${bytes.length} B`);
  const back = new SandboxRuntime(sv, { fullFrame: true });
  // hồi quy: máy khoan trên ô quặng ở trang CHƯA cấp (bản nạp lại chưa chạm vùng xa) — địa hình đọc thật, không ra trang rỗng
  const far2 = rt.gen.deposits(far!.rx, far!.ry).find((d) => d.id !== far!.id) ?? far!;
  let probe: { x: number; y: number } | null = null;
  for (let y = far2.y - far2.rad; y <= far2.y + far2.rad && !probe; y++)
    for (let x = far2.x - far2.rad; x <= far2.x + far2.rad && !probe; x++) if (rt.gen.depositAt(x, y)?.id === far2.id && rt.sim.terrainAt(y * 2048 + x)[2] & ORE_MASK) probe = { x, y };
  if (probe) {
    const fresh = new SandboxRuntime(sv, { fullFrame: true });
    assert.ok(!("err" in fresh.filterCmd({ k: "place", x: probe.x, y: probe.y, kind: KIND.SOURCE, dir: 0 })), "máy khoan ở trang chưa cấp");
  }
  runWorld(rt, 20 * TPS);
  runWorld(back, 20 * TPS);
  assert.equal(back.sim.hash(), rt.sim.hash());
  assert.equal(back.credits(), rt.credits());
});
