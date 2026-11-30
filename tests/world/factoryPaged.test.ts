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
