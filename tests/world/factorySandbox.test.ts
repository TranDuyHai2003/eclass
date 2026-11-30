/**
 * Sandbox thế giới mở (PLAN.md "Giai đoạn 2 — A2 sandbox nền"): sinh thế giới tất định theo seed + theo chunk, không bế tắc khởi đầu,
 * máy khoan / mỏ hữu hạn (suy giảm, cạn), khảo sát (khoảng tin cậy), hợp đồng chấm bằng bộ đếm thật, dời khung bất biến tịnh tiến,
 * lưu / tải (seed + ảnh chụp bỏ địa hình) chạy tiếp y hệt, phát lại nhật ký khớp băm, hiệu năng tick ở khung tối đa.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ITEM, ITEM_COUNT, KIND, TER, TPS } from "@/lib/world/factory/defs";
import { FactorySim } from "@/lib/world/factory/sim";
import { stressCommands2 } from "@/lib/world/factory/stress";
import { CHUNK, ORE, ORE_MASK, PRESETS, PRESET_IDS, WorldGen, type PresetId } from "@/lib/world/factory/world/gen";
import { DRY_SCHED, reframeSnapshot, simFromFrame, stripTerrain } from "@/lib/world/factory/world/frame";
import { estimate, meanCI, samplesOf } from "@/lib/world/factory/world/survey";
import { BOARD_PERIOD, RATE_WIN, acceptOffer, boardOffers, updateActive, type Offer } from "@/lib/world/factory/world/contracts";
import { FRAME_INIT, FRAME_MAX, SandboxRuntime, importWorldSave, exportWorldSave, worldSaveBytes, worldSaveFromBytes } from "@/lib/world/factory/world/runtime";

function sig(a: ArrayLike<number>) {
  let h = 2166136261;
  for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619) >>> 0;
  return h;
}
const chunkSig = (g: WorldGen, cx: number, cy: number) => {
  const c = g.chunk(cx, cy);
  return [sig(c.land), sig(c.height), sig(c.tflags), sig(c.ramp)].join(".");
};

test("sinh thế giới: tất định theo seed, độc lập thứ tự chunk, khối nhanh = từng ô, thế giới ≥ 2 048²", () => {
  const a = new WorldGen({ seed: 2024, size: 2048, preset: "std" });
  const b = new WorldGen({ seed: 2024, size: 2048, preset: "std" });
  assert.ok(a.size >= 2048 && a.regions === 8);
  const s = a.start();
  const cx = Math.floor(s.dockA[0] / CHUNK);
  const cy = Math.floor(s.dockA[1] / CHUNK);
  const ks: [number, number][] = [];
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) ks.push([cx + i, cy + j]);
  const sa = ks.map(([x, y]) => chunkSig(a, x, y));
  // b: thứ tự ngược + chunk xa trước (cache khác hẳn)
  b.chunk(3, 60);
  const sb = ks
    .slice()
    .reverse()
    .map(([x, y]) => chunkSig(b, x, y))
    .reverse();
  assert.deepEqual(sa, sb);
  // mép chunk khớp: ô cuối chunk trái và ô đầu chunk phải dựng từ cùng hàm (dốc hai phía đối xứng)
  const L = a.chunk(cx, cy);
  const R = a.chunk(cx + 1, cy);
  for (let j = 0; j < CHUNK; j++) {
    const l = L.ramp[j * CHUNK + CHUNK - 1];
    const r = R.ramp[j * CHUNK];
    assert.equal(!!(l & 1), !!(r & 4), `dốc mép chunk hàng ${j}`);
  }
  // khối nhanh = từng ô
  const blk = a.infoBlock(s.dockA[0] - 40, s.dockA[1] - 30, 77, 61);
  let bad = 0;
  for (let j = 0; j < 61; j++) for (let i = 0; i < 77; i++) if (blk[j * 77 + i] !== a.baseInfo(s.dockA[0] - 40 + i, s.dockA[1] - 30 + j)) bad++;
  assert.equal(bad, 0);
  // seed khác → thế giới khác
  const c = new WorldGen({ seed: 2025, size: 2048, preset: "std" });
  const sc = c.start();
  assert.notDeepEqual([sc.dockA, chunkSig(c, cx, cy)], [s.dockA, sa[12]]);
  // vân tay cố định của bộ sinh phiên bản 1 (đổi công thức → tăng WORLD_GEN_VERSION + cập nhật)
  const fp = new WorldGen({ seed: 1, size: 2048, preset: "peace" });
  const st = fp.start();
  console.log(`  seed 1: bến A ${st.dockA} · mỏ cát ${fp.depositById(st.sand)?.x},${fp.depositById(st.sand)?.y} · chunk ${chunkSig(fp, 36, 28)}`);
  assert.deepEqual(st.dockA, [1176, 913]);
});

test("không bế tắc khởi đầu: 40 seed × 4 preset — bến A trên nền phẳng, đường tới mỏ cát ≤ 96 ô, bến B tới được, đủ đất xây trong khung đầu", () => {
  const lens: number[] = [];
  for (let seed = 1; seed <= 40; seed++) {
    const preset = PRESET_IDS[seed % 4] as PresetId;
    const g = new WorldGen({ seed: seed * 7919, size: seed % 5 === 0 ? 4096 : 2048, preset });
    const s = g.start();
    const d = g.depositById(s.sand)!;
    assert.ok(d && d.item === ITEM.SAND, `seed ${seed}: mỏ cát đầu`);
    assert.ok(d.R0 >= Math.floor((6000 * PRESETS[preset].mine) / 1000), `seed ${seed}: trữ lượng mỏ đầu ${d.R0}`);
    const p = g.path(s.dockA[0], s.dockA[1], d.x, d.y, 96);
    assert.ok(p && p.len <= 96, `seed ${seed}: đường bến A → mỏ cát`);
    lens.push(p!.len);
    assert.ok(g.path(s.dockA[0], s.dockA[1], s.dockB[0], s.dockB[1], 140), `seed ${seed}: bến B`);
    // khung đầu chứa bến A, bến B, mỏ cát; ≥ 1 500 ô xây liên thông với bến A (BFS theo luật cạnh)
    const rt = new SandboxRuntime({ seed: seed * 7919, size: g.size, preset });
    const f = rt.frame;
    for (const [x, y] of [s.dockA, s.dockB, [d.x, d.y]]) assert.ok(x >= f.x0 && y >= f.y0 && x < f.x0 + f.W && y < f.y0 + f.H, `seed ${seed}: (${x},${y}) trong khung`);
    const sim = rt.sim;
    const seen = new Uint8Array(sim.N);
    const q = [sim.idx(s.dockA[0] - f.x0, s.dockA[1] - f.y0)];
    seen[q[0]] = 1;
    let n = 0;
    while (q.length) {
      const c = q.pop()!;
      n++;
      for (let k = 0; k < 4; k++) {
        if (!((sim.edge[c] >> k) & 1)) continue;
        const m = sim.nb(c, k);
        if (m >= 0 && !seen[m] && sim.land[m]) {
          seen[m] = 1;
          q.push(m);
        }
      }
    }
    assert.ok(n >= 1500, `seed ${seed}: ${n} ô liên thông`);
    // ô quặng của mỏ đầu có trong tflags của lõi
    assert.ok(sim.tflags[sim.idx(d.x - f.x0, d.y - f.y0)] & ORE.SAND);
  }
  lens.sort((a, b) => a - b);
  console.log(`  đường bến A → mỏ cát: trung vị ${lens[lens.length >> 1]} ô, dài nhất ${lens[lens.length - 1]} ô`);
});

test("chỉ dựng chunk đã chạm: khung đầu 128² dựng 16 chunk, không cấp phát cả thế giới", () => {
  const rt = new SandboxRuntime({ seed: 5, size: 4096, preset: "peace" });
  assert.equal(rt.sim.W, FRAME_INIT);
  assert.equal(rt.sim.N, FRAME_INIT * FRAME_INIT);
  const cache = (rt.gen as unknown as { chunks: Map<number, unknown> }).chunks;
  assert.ok(cache.size <= 16, `chunk đã dựng ${cache.size}`);
});

/** đặt máy khoan trên ô quặng của mỏ cát đầu + bến nhận ngay phía trước (đặt thẳng, bỏ qua lọc) */
function drillRig(rt: SandboxRuntime, max = 3) {
  const sim = rt.sim;
  const f = rt.frame;
  const st = rt.gen.start();
  const d = rt.gen.depositById(st.sand)!;
  const placed: [number, number][] = [];
  for (let y = d.y - d.rad; y <= d.y + d.rad && placed.length < max; y++)
    for (let x = d.x - d.rad; x <= d.x + d.rad && placed.length < max; x++) {
      const lx = x - f.x0;
      const ly = y - f.y0;
      const c = sim.idx(lx, ly);
      const e = sim.idx(lx + 1, ly);
      if (c < 0 || e < 0 || !(sim.tflags[c] & ORE.SAND) || !sim.land[e] || sim.height[e] !== sim.height[c] || sim.cell[c] >= 0 || sim.cell[e] >= 0) continue;
      if (placed.some(([px, py]) => Math.abs(px - lx) <= 1 && py === ly)) continue;
      const r = rt.filterCmd({ k: "place", x: lx, y: ly, kind: KIND.SOURCE, dir: 0 });
      assert.ok(!("err" in r));
      sim.enqueue(r.cmd);
      sim.setup({ k: "place", x: lx + 1, y: ly, kind: KIND.SINK, dir: 0 });
      placed.push([lx, ly]);
    }
  return { d, placed };
}

test("máy khoan: chỉ trên ô quặng, tốc độ = ẩn số của mỏ; bến / param bị chặn", () => {
  const rt = new SandboxRuntime({ seed: 77, size: 2048, preset: "std" });
  const f = rt.frame;
  const st = rt.gen.start();
  const d = rt.gen.depositById(st.sand)!;
  const ok = rt.filterCmd({ k: "place", x: d.x - f.x0, y: d.y - f.y0, kind: KIND.SOURCE, dir: 1 });
  assert.ok(!("err" in ok) && ok.cmd.k === "place");
  if (!("err" in ok) && ok.cmd.k === "place") {
    assert.equal(ok.cmd.p0, ITEM.SAND);
    assert.equal(ok.cmd.p1, Math.floor((((d.rate * d.purity) / 100) * 1000) / 1000));
  }
  // ô không quặng (bến A)
  const bad = rt.filterCmd({ k: "place", x: st.dockA[0] - f.x0, y: st.dockA[1] - f.y0, kind: KIND.SOURCE, dir: 0 });
  assert.ok("err" in bad);
  assert.ok("err" in rt.filterCmd({ k: "place", x: 3, y: 3, kind: KIND.SINK, dir: 0 }));
  assert.ok("err" in rt.filterCmd({ k: "param", x: 3, y: 3, p1: 99999 }));
  // batch nguyên tử có một lệnh hỏng → cả batch bị chặn; batch thường → bỏ lệnh hỏng
  const b1 = rt.filterCmd({ k: "batch", atomic: true, cmds: [{ k: "place", x: 1, y: 1, kind: KIND.BELT, dir: 0 }, { k: "place", x: 3, y: 3, kind: KIND.SINK, dir: 0 }] });
  assert.ok("err" in b1);
  const b2 = rt.filterCmd({ k: "batch", cmds: [{ k: "place", x: 1, y: 1, kind: KIND.BELT, dir: 0 }, { k: "place", x: 3, y: 3, kind: KIND.SINK, dir: 0 }] });
  assert.ok(!("err" in b2) && b2.cmd.k === "batch" && b2.cmd.cmds.length === 1);
});

test("mỏ hữu hạn: trữ lượng chung trừ theo món khoan, tốc độ giảm theo bậc, cạn → máy khoan ngừng hẳn; phát lại nhật ký khớp băm", () => {
  const rt = new SandboxRuntime({ seed: 314, size: 2048, preset: "std" });
  const { d, placed } = drillRig(rt, 3);
  assert.equal(placed.length, 3);
  // trữ lượng nhỏ để thử nhanh (đối tượng mỏ là dữ liệu sinh — sửa trong test)
  d.R0 = 120;
  const sim = rt.sim;
  const rates: number[] = [];
  let lastStage = -1;
  for (let t = 0; t < 400 * TPS; t++) {
    sim.step();
    rt.afterStep();
    const s = rt.deps.get(d.id);
    if (s && s.stage !== lastStage) {
      lastStage = s.stage;
      const e = sim.cell[sim.idx(placed[0][0], placed[0][1])];
      rates.push(sim.p1[e]);
    }
  }
  const s = rt.deps.get(d.id)!;
  assert.ok(s.dry, "mỏ phải cạn");
  // vượt trữ lượng tối đa (số máy khoan − 1) món cùng tick
  assert.ok(s.mined >= d.R0 && s.mined <= d.R0 + placed.length - 1, `đã khai thác ${s.mined}`);
  let got = 0;
  for (let e = 0; e < sim.maxId; e++) if (sim.kind[e] === KIND.SINK && !sim.locked[e]) got += sim.got[e * ITEM_COUNT + ITEM.SAND];
  assert.equal(got, s.mined, "mọi món khoan đều tới bến (bảo toàn)");
  for (const [x, y] of placed) assert.equal(sim.p2[sim.cell[sim.idx(x, y)]], DRY_SCHED);
  // tốc độ giảm dần theo bậc (không tăng)
  for (let i = 1; i < rates.length; i++) assert.ok(rates[i] <= rates[i - 1], `bậc ${i}: ${rates[i]} > ${rates[i - 1]}`);
  assert.ok(rates[rates.length - 1] < rates[0]);
  const before = s.mined;
  sim.run(60 * TPS);
  rt.afterStep();
  assert.equal(rt.deps.get(d.id)!.mined, before, "cạn rồi không khoan thêm");
  // máy khoan mới trên mỏ cạn bị từ chối
  assert.ok("err" in rt.filterCmd({ k: "place", x: d.x - rt.frame.x0, y: d.y - rt.frame.y0 + 1, kind: KIND.SOURCE, dir: 0 }));
});

test("phát lại: ảnh chụp gốc + nhật ký lệnh (gồm lệnh param của vỏ sandbox) → cùng băm", () => {
  const rt = new SandboxRuntime({ seed: 99, size: 2048, preset: "peace" });
  const sim = rt.sim;
  const f = rt.frame;
  const st = rt.gen.start();
  const d = rt.gen.depositById(st.sand)!;
  d.R0 = 60;
  // máy khoan qua lọc của vỏ + băng một ô phía trước (mọi lệnh qua enqueue → vào nhật ký)
  const cmds = [];
  for (let y = d.y - d.rad; y <= d.y + d.rad; y++)
    for (let x = d.x - d.rad; x <= d.x + d.rad; x++) {
      const c = sim.idx(x - f.x0, y - f.y0);
      if (c >= 0 && sim.tflags[c] & ORE.SAND && cmds.length < 4) {
        const r = rt.filterCmd({ k: "place", x: x - f.x0, y: y - f.y0, kind: KIND.SOURCE, dir: 0 });
        if (!("err" in r) && r.cmd.k === "place" && sim.cell[sim.idx(r.cmd.x + 1, r.cmd.y)] < 0) {
          cmds.push(r.cmd, { k: "place" as const, x: r.cmd.x + 1, y: r.cmd.y, kind: KIND.CHEST, dir: 0 as const });
          x++;
        }
      }
    }
  for (const c of cmds) sim.enqueue(c);
  for (let t = 0; t < 120 * TPS; t++) {
    sim.step();
    rt.afterStep();
  }
  const r = FactorySim.fromSnapshot(rt.base);
  let i = 0;
  while (r.tick < sim.tick) {
    while (i < sim.log.length && sim.log[i].tick === r.tick + 1) r.enqueue(sim.log[i++].cmd);
    r.step();
  }
  assert.equal(r.hash(), sim.hash());
  assert.ok(sim.log.some((l) => l.cmd.k === "param"), "có lệnh param của vỏ sandbox trong nhật ký");
});

test("dời khung (mở rộng vùng xây) bất biến tịnh tiến: cùng bố cục chạy tiếp trên khung cũ / khung mở rộng → cùng số món mọi bến", () => {
  const mk = () => {
    const rt = new SandboxRuntime({ seed: 4242, size: 2048, preset: "std" });
    drillRig(rt, 3);
    return rt;
  };
  const a = mk();
  const b = mk();
  for (const rt of [a, b])
    for (let t = 0; t < 30 * TPS; t++) {
      rt.sim.step();
      rt.afterStep();
    }
  // b: mở rộng về TÂY (dịch toạ độ) rồi BẮC
  const credits = b.credits();
  assert.ok(b.op({ op: "expand", dir: 2 }).ok);
  assert.ok(b.op({ op: "expand", dir: 3 }).ok);
  assert.equal(b.frame.W, FRAME_INIT + CHUNK);
  assert.ok(b.credits() < credits, "mở rộng tốn xu");
  for (const rt of [a, b])
    for (let t = 0; t < 90 * TPS; t++) {
      rt.sim.step();
      rt.afterStep();
    }
  const tot = (rt: SandboxRuntime) => {
    const out: number[] = [];
    for (let e = 0; e < rt.sim.maxId; e++) if (rt.sim.kind[e] === KIND.SINK) out.push(e, ...rt.sim.got.subarray(e * ITEM_COUNT, e * ITEM_COUNT + ITEM_COUNT));
    return out;
  };
  assert.deepEqual(tot(b), tot(a));
  assert.equal(b.sim.tick, a.sim.tick);
  assert.deepEqual([...b.deps.entries()], [...a.deps.entries()]);
  // khung không vượt trần
  const c = new SandboxRuntime({ seed: 4242, size: 2048, preset: "peace" });
  let n = 0;
  c.spent = -1e9;
  while (c.op({ op: "expand", dir: (n % 2) as 0 | 1 }).ok) n++;
  assert.ok(c.frame.W <= FRAME_MAX && c.frame.H <= FRAME_MAX);
  assert.equal(c.frame.W, FRAME_MAX);
});

test("khảo sát: mẫu tất định, khoảng tin cậy hẹp dần theo số mẫu, phần lớn khoảng chứa giá trị thật; tốn xu + thời gian", () => {
  const g = new WorldGen({ seed: 11, size: 2048, preset: "std" });
  const st = g.start();
  const d = g.depositById(st.sand)!;
  assert.deepEqual(samplesOf(11, d, 8), samplesOf(11, d, 8));
  const e4 = estimate(11, d, 4)!;
  const e32 = estimate(11, d, 32)!;
  const w = (x: [number, number, number]) => x[2] - x[1];
  assert.ok(w(e32.purity) < w(e4.purity), "tinh khiết: khoảng hẹp dần");
  assert.ok(w(e32.reserve) < w(e4.reserve), "trữ lượng: khoảng hẹp dần");
  assert.equal(estimate(11, d, 1)!.reserve[2], Infinity, "1 mẫu: chưa có khoảng tin cậy");
  assert.ok(e4.purity[2] <= 100 && e4.purity[1] >= 0, "tinh khiết chặn 0–100 %");
  // phủ ~95 %: trên 120 mỏ khác nhau, khoảng 8 mẫu chứa độ tinh khiết thật ≥ 85 %
  let cover = 0;
  let tot = 0;
  for (let rx = 0; rx < 8; rx++)
    for (let ry = 0; ry < 8; ry++)
      for (const dd of g.deposits(rx, ry)) {
        const [, lo, hi] = meanCI(samplesOf(11, dd, 8).purity);
        tot++;
        if (dd.purity >= lo - 0.5 && dd.purity <= hi + 0.5) cover++;
      }
  assert.ok(tot > 60 && cover / tot >= 0.85, `phủ ${cover}/${tot}`);
  // vòng thao tác: lấy mẫu tốn xu, xong sau 30 s mô phỏng
  const rt = new SandboxRuntime({ seed: 11, size: 2048, preset: "std" });
  const c0 = rt.credits();
  assert.ok(rt.op({ op: "assay", dep: st.sand }).ok);
  assert.ok(rt.credits() < c0);
  assert.equal(rt.stats().deposits.find((x) => x.id === st.sand)?.est, null);
  for (let t = 0; t < 30 * TPS; t++) {
    rt.sim.step();
    rt.afterStep();
  }
  assert.equal(rt.stats().deposits.find((x) => x.id === st.sand)?.est?.n, 4);
  // vùng chưa khảo sát: không lộ mỏ
  const [sx, sy] = g.startRegion();
  const far = g.deposits(sx + 1, sy).length ? [sx + 1, sy] : [sx - 1, sy];
  const before = rt.stats().deposits.length;
  assert.ok(rt.op({ op: "scout", rx: far[0], ry: far[1] }).ok);
  assert.ok(!rt.op({ op: "scout", rx: far[0], ry: far[1] }).ok, "không khảo sát trùng");
  rt.sim.run(60 * TPS);
  for (let t = 0; t < 2; t++) rt.afterStep();
  assert.ok(rt.stats().deposits.length >= before);
});

test("hợp đồng: bảng đơn tất định theo kỳ; giao lượng / giữ nhịp chấm bằng bộ đếm thật (2 cửa sổ 60 s, cửa yếu hơn)", () => {
  const p = PRESETS.std;
  assert.deepEqual(boardOffers(5, 3, 1, p), boardOffers(5, 3, 1, p));
  assert.notDeepEqual(boardOffers(5, 3, 1, p), boardOffers(5, 4, 1, p));
  const q: Offer = { key: "0:0", kind: "qty", item: ITEM.SAND, n: 50, dock: 0, minutes: 10, reward: 120, tier: 0 };
  const a = acceptOffer(q, 100, 1000);
  assert.equal(updateActive(a, 200, 1030), null);
  assert.equal(a.got, 30);
  assert.equal(updateActive(a, 300, 1050), "done");
  const late = acceptOffer(q, 0, 0);
  assert.equal(updateActive(late, 10 * 60 * TPS, 10), "late");
  // giữ nhịp 20/phút: cửa 1 = 25, cửa 2 = 15 (yếu) → chưa; cửa 3 = 22 → 2 cửa gần nhất 15 / 22 → chưa; cửa 4 = 21 → đạt
  const r: Offer = { key: "0:1", kind: "rate", item: ITEM.CORE, n: 20, dock: 1, minutes: 10, reward: 200, tier: 1 };
  const b = acceptOffer(r, 0, 0);
  let g = 0;
  for (const [w, want] of [
    [25, null],
    [15, null],
    [22, null],
    [21, "done"],
  ] as const) {
    g += w;
    assert.equal(updateActive(b, b.winAt + RATE_WIN - 1, g - 1), null);
    assert.equal(updateActive(b, b.winAt + RATE_WIN, g), want);
  }
  // vòng đời trong vỏ: nhận đơn → bến nhận đủ → thưởng cộng vào xu
  const rt = new SandboxRuntime({ seed: 8, size: 2048, preset: "peace" });
  const off = rt.offers()[0];
  assert.ok(rt.op({ op: "accept", key: off.key }).ok);
  assert.ok(!rt.offers().some((o) => o.key === off.key), "đơn đã nhận rời bảng");
  assert.ok(!rt.op({ op: "accept", key: off.key }).ok);
  assert.equal(rt.stats().active.length, 1);
  assert.ok(BOARD_PERIOD === 6000);
});

test("lưu / tải: seed + ảnh chụp bỏ địa hình → chạy tiếp y hệt; bản lưu nhỏ, hỏng thì từ chối", () => {
  const rt = new SandboxRuntime({ seed: 2718, size: 2048, preset: "class" });
  drillRig(rt, 2);
  assert.ok(rt.op({ op: "accept", key: rt.offers()[0].key }).ok);
  assert.ok(rt.op({ op: "assay", dep: rt.gen.start().sand }).ok);
  for (let t = 0; t < 45 * TPS; t++) {
    rt.sim.step();
    rt.afterStep();
  }
  const sv = rt.toSave();
  assert.equal(sv.sim.land.length, 0, "không lưu địa hình");
  assert.ok(sv.chunks.length >= 1 && sv.chunks.length <= 4);
  const bytes = worldSaveBytes(sv);
  console.log(`  bản lưu: ${bytes.length} byte (${sv.chunks.length} chunk đã chạm, khung ${sv.frame[2]}×${sv.frame[3]})`);
  assert.ok(bytes.length < 64 * 1024);
  const back = worldSaveFromBytes(bytes)!;
  assert.ok(back);
  const rt2 = new SandboxRuntime(back);
  const t2 = new SandboxRuntime(importWorldSave(exportWorldSave(sv))!);
  for (const r of [rt, rt2, t2])
    for (let t = 0; t < 90 * TPS; t++) {
      r.sim.step();
      r.afterStep();
    }
  assert.equal(rt2.sim.hash(), rt.sim.hash());
  assert.equal(t2.sim.hash(), rt.sim.hash());
  assert.equal(rt2.credits(), rt.credits());
  assert.deepEqual(rt2.stats().active, rt.stats().active);
  assert.deepEqual([...rt2.deps.entries()], [...rt.deps.entries()]);
  // hỏng 1 byte → CRC từ chối
  const bad = bytes.slice();
  bad[10] ^= 0xff;
  assert.equal(worldSaveFromBytes(bad), null);
  assert.equal(stripTerrain(rt.sim.snapshot()).height?.length, 0);
});

test("hiệu năng: khung tối đa 384² (san phẳng) + thử tải bộ luật 2 ≈ 20 000 thực thể + máy khoan trên mỏ + vỏ sandbox — tick trung vị ≤ 2 ms", () => {
  const rt = new SandboxRuntime({ seed: 1, size: 2048, preset: "peace" });
  rt.spent = -1e9;
  let n = 0;
  while (rt.op({ op: "expand", dir: (n % 4) as 0 | 1 | 2 | 3 }).ok || rt.op({ op: "expand", dir: ((n + 1) % 4) as 0 | 1 | 2 | 3 }).ok) n++;
  assert.equal(rt.frame.W, FRAME_MAX);
  assert.equal(rt.frame.H, FRAME_MAX);
  const sim = rt.sim;
  // tải tham chiếu như factoryPerf (600 mô-đun ≈ 20 000 thực thể) cần nền phẳng: san phẳng khung (giữ cờ quặng) — đo trần chi phí
  // của khung tối đa, không phải địa hình
  for (let c = 0; c < sim.N; c++) {
    sim.land[c] = 1;
    sim.height[c] = 0;
    sim.ramp[c] = 0;
    sim.tflags[c] &= ORE_MASK;
  }
  sim.computeEdges();
  sim.topoDirty = sim.topoFull = true;
  const { cmds } = stressCommands2({ modules: 600 });
  let ok = 0;
  for (const c of cmds) if (rt.sim.setup(c).ok) ok++;
  // máy khoan trên mọi ô quặng còn trống của khung (đi qua lọc của vỏ)
  let drills = 0;
  for (let c = 0; c < sim.N; c++)
    if (sim.tflags[c] & ORE_MASK && sim.land[c] && sim.cell[c] < 0) {
      const r = rt.filterCmd({ k: "place", x: c % sim.W, y: Math.floor(c / sim.W), kind: KIND.SOURCE, dir: 0 });
      if (!("err" in r)) {
        sim.enqueue(r.cmd);
        drills++;
      }
    }
  let ents = 0;
  sim.step();
  rt.afterStep();
  for (let e = 0; e < sim.maxId; e++) if (sim.kind[e]) ents++;
  for (let t = 0; t < 60 * TPS; t++) {
    sim.step();
    rt.afterStep();
  }
  const ts: number[] = [];
  const tw: number[] = [];
  for (let i = 0; i < 400; i++) {
    const a = performance.now();
    sim.step();
    const b = performance.now();
    rt.afterStep();
    const c = performance.now();
    ts.push(c - a);
    tw.push(c - b);
  }
  ts.sort((x, y) => x - y);
  tw.sort((x, y) => x - y);
  const t0 = performance.now();
  const st = rt.stats();
  const statsMs = performance.now() - t0;
  console.log(
    `  khung ${rt.frame.W}×${rt.frame.H} · ${ents} thực thể (${ok} lệnh thử tải, ${drills} máy khoan, ${rt.drills.size} ghi nhận) · ${sim.itemsOnBelts()} món — tick trung vị ${ts[200].toFixed(3)} ms, p95 ${ts[380].toFixed(3)} ms; riêng vỏ sandbox trung vị ${(tw[200] * 1000).toFixed(1)} µs; số liệu thế giới ${statsMs.toFixed(2)} ms (${st.deposits.length} mỏ)`,
  );
  assert.ok(ts[200] <= 2, `trung vị ${ts[200]}`);
  assert.ok(tw[200] <= 0.25, `vỏ sandbox ${tw[200]}`);
  void TER;
});
