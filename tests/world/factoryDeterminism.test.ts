/**
 * Tất định của lõi (bộ luật 1 + 2): fixture phát lại vàng, ảnh chụp v1 cũ, và fuzz bộ luật 2 dùng mọi công trình mới:
 * ngủ = không ngủ ở TỪNG tick (băm + số liệu), ảnh chụp giữa chừng (tay đang quay, mẻ dở do brownout, món trong lòng hầm) tiếp tục
 * y hệt, phát lại = cùng băm, bảo toàn món, dựng cấu trúc tăng dần = dựng toàn bộ.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as path from "path";
import { INS_ST, KIND, POWER_Q } from "@/lib/world/factory/defs";
import { FactorySim, type Snapshot } from "@/lib/world/factory/sim";
import { checkGolden, replayLog, type Golden } from "@/lib/world/factory/golden";
import { buildFuzz, conserved, fuzz2, statsSig } from "./factoryFuzz";

const FIX = path.join(__dirname, "fixtures", "factory");
const fixtures = () => fs.readdirSync(FIX).filter((f) => /^rs\d-[^.]+\.json$/.test(f));
const load = <T>(f: string): T => JSON.parse(fs.readFileSync(path.join(FIX, f), "utf8"));

test("fixture vàng: mọi bộ (bộ luật 1 giai đoạn 0 + bộ luật 2) cho đúng băm ở mọi mốc, cả chế độ noSleep", () => {
  const fx = fixtures();
  assert.ok(fx.filter((f) => f.startsWith("rs1-")).length >= 8, "đủ fixture bộ luật 1");
  assert.ok(fx.filter((f) => f.startsWith("rs2-")).length >= 6, "đủ fixture bộ luật 2");
  for (const f of fx) {
    const g = load<Golden>(f);
    assert.equal(checkGolden(g), null, `${f} (ngủ)`);
    assert.equal(checkGolden(g, { noSleep: true }), null, `${f} (noSleep)`);
  }
});

test("ảnh chụp v1 của giai đoạn 0 vẫn nạp được: chạy tiếp theo nhật ký cho đúng băm của lõi cũ", () => {
  for (const f of fs.readdirSync(FIX).filter((f) => f.endsWith(".v1.json"))) {
    const s = load<{ of: string; tick: number; hash: number; snapshot: Snapshot }>(f);
    const g = load<Golden>(`${s.of}.json`);
    const sim = FactorySim.fromSnapshot(s.snapshot);
    assert.equal(sim.ruleset, 1);
    assert.equal(sim.hash(), s.hash, `${f}: băm ngay sau khi nạp`);
    const want = new Map(g.checkpoints.map((c) => [c.tick, c.hash]));
    replayLog(sim, g.log, g.final.tick, (x) => {
      const w = want.get(x.tick);
      if (w !== undefined) assert.equal(x.hash(), w, `${f} tick ${x.tick}`);
    });
  }
});

const SEEDS = [1, 7, 42, 2026, 99991, 31337];

test("fuzz bộ luật 2: ngủ = không ngủ ở TỪNG tick (băm) và số liệu theo sự kiện giống hệt (6 hạt giống)", () => {
  for (const seed of SEEDS) {
    const { init, cmds } = fuzz2(seed);
    const a = buildFuzz(init);
    const b = buildFuzz(init, { noSleep: true });
    let i = 0;
    let used = 0;
    while (a.tick < 2400) {
      while (i < cmds.length && cmds[i].tick === a.tick + 1) {
        a.enqueue(cmds[i].cmd);
        b.enqueue(cmds[i].cmd);
        i++;
      }
      a.step();
      b.step();
      used += a.workE + a.workS;
      assert.equal(a.hash(), b.hash(), `hạt ${seed} lệch ở tick ${a.tick}`);
    }
    assert.equal(statsSig(a), statsSig(b), `số liệu hạt ${seed}`);
    assert.ok(a.itemsOnBelts() > 0 && a.nDelivered > 0, "có hàng chạy thật");
    const kinds = new Set<number>();
    for (let e = 0; e < a.maxId; e++) if (a.kind[e]) kinds.add(a.kind[e]);
    for (const k of [KIND.INSERTER, KIND.POLE, KIND.GEN, KIND.MACHINE, KIND.TUNNEL, KIND.BRIDGE, KIND.SPLIT]) assert.ok(kinds.has(k), `hạt ${seed} có loại ${k}`);
    // ngủ thật sự làm ít việc hơn
    assert.ok(used < 2400 * 400, String(used));
  }
});

test("fuzz bộ luật 2: ảnh chụp giữa chừng (tay đang quay, mẻ dở do thiếu điện, món trong lòng cặp) chạy tiếp y hệt; phát lại = cùng băm", () => {
  let midSwing = 0;
  let partial = 0;
  let inSpan = 0;
  for (const seed of SEEDS) {
    const { init, cmds } = fuzz2(seed);
    const a = buildFuzz(init, { trace: true });
    replayLog(a, cmds, 1100);
    // trạng thái đáng kiểm ở thời điểm chụp
    for (let e = 0; e < a.maxId; e++) {
      if (a.kind[e] === KIND.INSERTER && (a.iSt[e] === INS_ST.OUT || a.iSt[e] === INS_ST.BACK)) midSwing++;
      if (a.kind[e] === KIND.MACHINE && a.finish[e] !== -1 && a.wRate[e] < POWER_Q) partial++;
    }
    for (let s = 0; s < a.segN; s++) {
      if (!a.segAlive[s]) continue;
      for (let t = 0; t < a.segTiles[s]; t++) if (a.tileList[a.segStart[s] + t] < 0) inSpan += a.rbCnt[s] > 0 ? 1 : 0;
    }
    const snap = JSON.parse(JSON.stringify(a.snapshot())) as Snapshot;
    assert.equal(snap.v, 2);
    const c = FactorySim.fromSnapshot(snap);
    assert.equal(c.hash(), a.hash(), `hạt ${seed}: băm ngay sau khi nạp`);
    const later = cmds.filter((x) => x.tick > 1100);
    let i = 0;
    while (a.tick < 2400) {
      while (i < later.length && later[i].tick === a.tick + 1) {
        a.enqueue(later[i].cmd);
        c.enqueue(later[i].cmd);
        i++;
      }
      a.step();
      c.step();
      assert.equal(c.hash(), a.hash(), `hạt ${seed} ảnh chụp lệch ở tick ${a.tick}`);
    }
    assert.equal(statsSig(c), statsSig(a), `số liệu sau ảnh chụp, hạt ${seed}`);
    // độ trễ (truy dấu) cũng tiếp tục y hệt
    const latSig = (s: FactorySim) =>
      [...s.lat.entries()]
        .sort((x, y) => x[0] - y[0])
        .map(([e, h]) => `${e}:${h.reduce((x, y, i) => x + y * (i + 1), 0)}`)
        .join(" ");
    assert.equal(latSig(c), latSig(a), `độ trễ hạt ${seed}`);
    // phát lại từ nhật ký lệnh đã ghi
    const r = buildFuzz(init);
    replayLog(r, a.log, 2400);
    assert.equal(r.hash(), a.hash(), `phát lại hạt ${seed}`);
    // truy dấu không đổi băm
    const n = buildFuzz(init);
    replayLog(n, cmds, 2400);
    assert.equal(n.hash(), a.hash(), `trace không đổi băm, hạt ${seed}`);
  }
  assert.ok(midSwing > 0, "có tay đang quay lúc chụp");
  assert.ok(partial > 0, "có mẻ dở do thiếu điện lúc chụp");
  assert.ok(inSpan > 0, "có món trong lòng cặp lúc chụp");
});

test("fuzz bộ luật 2: bảo toàn món (nhả − trừ + sinh = trên băng + bên trong + giao + mất) và dựng tăng dần = dựng toàn bộ sau MỖI lần dựng", () => {
  for (const seed of SEEDS) {
    const { init, cmds } = fuzz2(seed);
    const sim = buildFuzz(init, { checkTopo: true });
    replayLog(sim, cmds, 2400, (s) => {
      if (s.tick % 50 === 0) assert.equal(conserved(s), null, `hạt ${seed} tick ${s.tick}`);
    });
    assert.ok(sim.topoChecks > 20, `đã đối chiếu ${sim.topoChecks} lần`);
  }
});

test("bộ luật 1: dựng tăng dần = dựng toàn bộ trên fixture giai đoạn 0", () => {
  for (const f of fixtures().filter((f) => f.startsWith("rs1-"))) {
    const g = load<Golden>(f);
    assert.equal(checkGolden(g, { checkTopo: true }), null, f);
  }
});
