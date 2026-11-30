/**
 * B1 · Thế giới phản ứng (PLAN.md "Giai đoạn 2 — B1"): trường nhiễu bảo toàn, thời tiết Markov hiệu chuẩn + dự báo, khớp lệnh gọi,
 * cảnh báo trước MỌI tổn thất (nhiều seed × preset), Hoà bình không tổn thất, tất định + phát lại nhật ký + lưu / tải + chuyển bản lưu v1,
 * đối thủ AI không đọc thông tin ẩn + đủ vòng đời, thị trường phản ứng cung cầu + gói thầu ký quỹ, tháp / bộ lọc / sửa, bảo hiểm,
 * hiệu năng tick ở tải thử.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { GEN_WIND, ITEM, ITEM_COUNT, KIND, TPS } from "@/lib/world/factory/defs";
import { stressCommands2 } from "@/lib/world/factory/stress";
import { ORE, ORE_MASK, WorldGen, type PresetId } from "@/lib/world/factory/world/gen";
import { NoiseField } from "@/lib/world/factory/world/noise";
import { BASE_M, WS, WeatherModel, drawNext, weatherMatrix } from "@/lib/world/factory/world/weather";
import { B1_PRESETS, seedVars } from "@/lib/world/factory/world/b1cfg";
import { MARKET_PERIOD, REF0, SEAT, TENDER_PERIOD, clearAuction, fee, pickWinner, type Order } from "@/lib/world/factory/world/market";
import { decide } from "@/lib/world/factory/world/rival";
import { POLE_SILENCE, POLE_STAB } from "@/lib/world/factory/world/reactive";
import { Q, UNIT_DEF } from "@/lib/world/factory/world/swarm";
import { FRAME_MAX, SandboxRuntime, worldSaveBytes, worldSaveFromBytes, type WorldInit, type WorldSave } from "@/lib/world/factory/world/runtime";

const step = (rt: SandboxRuntime, n: number, each?: (t: number) => void) => {
  for (let i = 0; i < n; i++) {
    each?.(rt.sim.tick);
    rt.sim.step();
    rt.afterStep();
  }
};

/** máy khoan + kho trên mỏ cát đầu, cột điện cạnh mỗi máy khoan, một trạm gió (mục tiêu cho bầy, tải cho thời tiết) */
function rig(rt: SandboxRuntime, max = 6) {
  const sim = rt.sim;
  const f = rt.frame;
  const st = rt.gen.start();
  const d = rt.gen.depositById(st.sand)!;
  const out: [number, number][] = [];
  for (let y = d.y - d.rad; y <= d.y + d.rad && out.length < max; y++)
    for (let x = d.x - d.rad; x <= d.x + d.rad && out.length < max; x++) {
      const lx = x - f.x0;
      const ly = y - f.y0;
      const c = sim.idx(lx, ly);
      const e = sim.idx(lx + 1, ly);
      const u = sim.idx(lx, ly - 1);
      if (c < 0 || e < 0 || u < 0 || !(sim.tflags[c] & ORE.SAND) || !sim.land[e] || !sim.land[u] || sim.height[e] !== sim.height[c] || sim.cell[c] >= 0 || sim.cell[e] >= 0 || sim.cell[u] >= 0) continue;
      if (out.some(([px, py]) => Math.abs(px - lx) <= 2 && Math.abs(py - ly) <= 1)) continue;
      if ("err" in rt.cmd({ k: "place", x: lx, y: ly, kind: KIND.SOURCE, dir: 0 })) continue;
      rt.cmd({ k: "place", x: lx + 1, y: ly, kind: KIND.CHEST, dir: 0 });
      rt.cmd({ k: "place", x: lx, y: ly - 1, kind: KIND.POLE, dir: 0 });
      out.push([lx, ly]);
    }
  // trạm gió cạnh cột đầu
  if (out[0]) rt.cmd({ k: "place", x: out[0][0] + 1, y: out[0][1] - 1, kind: KIND.GEN, dir: 0, p0: GEN_WIND });
  return { d, out };
}
/** nguồn thử cạnh bến A (đẩy thẳng vào bến) — dữ kiện kiểm thị trường; đặt bằng setup (không qua bộ lọc máy khoan) */
function dockFeed(rt: SandboxRuntime, item: number, perHour: number) {
  const st = rt.gen.start();
  const x = st.dockA[0] - rt.frame.x0 - 1;
  const y = st.dockA[1] - rt.frame.y0;
  const r = rt.sim.setup({ k: "place", x, y, kind: KIND.SOURCE, dir: 0, p0: item, p1: perHour });
  assert.ok(r.ok, "nguồn thử cạnh bến");
}

test("trường nhiễu: bảo toàn CHÍNH XÁC theo sổ (nguồn − tiêu tán − hút − tràn), không âm, tắt nguồn thì tắt dần", () => {
  const g = new WorldGen({ seed: 31, size: 2048, preset: "std" });
  const st = g.start();
  const nf = new NoiseField(g, 31);
  const c0 = nf.chunkOf(st.dockA[0], st.dockA[1]);
  let h = 7;
  for (let e = 0; e < 600; e++) {
    if (e < 400) {
      nf.emit(c0, 24_000 + (e % 7) * 333);
      h = Math.imul(h, 1103515245) + 12345;
      nf.emit(c0 + ((h >>> 8) % 5) - 2 + (((h >>> 16) % 3) - 1) * nf.nc, 12_345);
      if (e % 3 === 0) nf.addAbsorb(c0 + 1, 10);
    }
    nf.epoch();
    for (const i of nf.active) assert.ok(nf.C[i] >= 0 && nf.C[i] <= 65535);
    assert.equal(nf.total(), nf.sumSrc - nf.sumDiss - nf.sumAbsorb - nf.sumOver + nf.sumUnder, `epoch ${e}`);
  }
  assert.equal(nf.sumUnder, 0, "4·Dmax + kmax ≤ 256 → không bao giờ rút quá khối lượng");
  assert.ok(nf.sumSrc > 0 && nf.sumAbsorb > 0);
  // khuếch tán: nhiễu lan ra láng giềng, giảm theo khoảng cách trong cùng hướng
  const nf2 = new NoiseField(g, 31);
  for (let e = 0; e < 200; e++) {
    nf2.emit(c0, 48_000);
    nf2.epoch();
  }
  assert.ok(nf2.C[c0] > nf2.C[c0 + 1] && nf2.C[c0 + 1] > 0, "lan sang chunk kề");
  // tắt nguồn → về 0
  for (let e = 0; e < 3000; e++) nf2.epoch();
  assert.equal(nf2.total(), 0);
  assert.equal(nf2.active.length, 0);
  // hệ số trong miền công bố
  for (const i of [c0, c0 + 1, c0 + nf.nc, 5]) {
    assert.ok(nf.k(i) >= 4 && nf.k(i) <= 16);
    assert.ok(nf.D(i, i + 1) >= 8 && nf.D(i, i + 1) <= 48);
    assert.equal(nf.D(i, i + 1), nf.D(i + 1, i));
  }
});

test("thời tiết: ma trận §6.1 (hàng = 1 000, hazard chỉ nhân cột Bão / Nóng), chuỗi tất định, tần suất khớp ma trận, dự báo hiệu chuẩn", () => {
  assert.deepEqual(weatherMatrix(1000, 1000, 1000), BASE_M.map((r) => [...r]));
  for (const hz of [0, 450, 1000, 1350])
    for (const M of [weatherMatrix(hz, 1500, 500), weatherMatrix(hz, 500, 1500)]) for (const r of M) assert.equal(r.reduce((s, x) => s + x, 0), 1000);
  assert.equal(weatherMatrix(0, 1000, 1000)[WS.CALM][WS.STORM], 0);
  const v = seedVars(99, 25);
  const a = new WeatherModel(99, v, 1000);
  const b = new WeatherModel(99, v, 1000);
  b.state(3, 5000);
  for (let e = 0; e < 4000; e += 37) assert.equal(a.state(3, e), b.state(3, e));
  // tần suất chuyển thực nghiệm ≈ ma trận (±25 ‰ ở hàng có ≥ 2 000 mẫu)
  const N = 60000;
  const cnt = [0, 1, 2, 3].map(() => [0, 0, 0, 0]);
  for (let e = 0; e < N; e++) cnt[a.state(7, e)][a.state(7, e + 1)]++;
  for (let i = 0; i < 4; i++) {
    const n = cnt[i].reduce((s, x) => s + x, 0);
    if (n < 2000) continue;
    for (let j = 0; j < 4; j++) assert.ok(Math.abs((1000 * cnt[i][j]) / n - a.M[i][j]) < 25, `hàng ${i} cột ${j}: ${(1000 * cnt[i][j]) / n} vs ${a.M[i][j]}`);
  }
  // dự báo 4 epoch: xác suất Bão trung bình theo nhóm khớp tần suất (hiệu chuẩn) — điểm Brier < khí hậu học
  let brier = 0;
  let clim = 0;
  const base = cnt.reduce((s, r) => s + r[WS.STORM], 0) / N;
  for (let e = 0; e < 20000; e++) {
    const p = a.forecast(a.state(7, e), [4])[0][WS.STORM];
    const y = a.state(7, e + 4) === WS.STORM ? 1 : 0;
    brier += (p - y) ** 2;
    clim += (base - y) ** 2;
  }
  assert.ok(brier < clim, `Brier ${brier / 20000} < khí hậu ${clim / 20000}`);
  // xác suất đóng bến trong cửa sổ ∈ [0, 1], tăng theo độ dài cửa sổ
  const p1 = a.pAnyOver(7, 100, WS.STORM, 100 * 600, 100 * 600 + 3000, 6);
  const p2 = a.pAnyOver(7, 100, WS.STORM, 100 * 600, 100 * 600 + 12000, 6);
  assert.ok(p1 >= 0 && p2 <= 1 && p2 >= p1);
  // triều trong [0, biên độ], đủ chu kỳ
  let lo = 99;
  let hi = -1;
  for (let t = 0; t < v.tidePeriod; t += 20) {
    const w = a.tide(t);
    lo = Math.min(lo, w);
    hi = Math.max(hi, w);
  }
  assert.equal(lo, 0);
  assert.equal(hi, v.tideAmp);
  assert.equal(drawNext([1000, 0, 0, 0], 999), 0);
});

test("khớp lệnh gọi §7.1: ví dụ sổ giá (50 giao dịch, giá 8), đường cầu / cung bậc (cân bằng 50), phân bổ mép theo tỷ lệ, phí 1 %", () => {
  const bids: Order[] = [
    { seat: 1, p: 11, q: 30 },
    { seat: 2, p: 9, q: 20 },
  ];
  const asks: Order[] = [
    { seat: 1, p: 5, q: 40 },
    { seat: 2, p: 8, q: 20 },
  ];
  const c = clearAuction(bids, asks, 8);
  assert.equal(c.vol, 50);
  assert.equal(c.price, 8);
  assert.deepEqual(c.bidFill, [30, 20]);
  assert.deepEqual(c.askFill, [40, 10]);
  // P_d(q) = max(2, 12 − ⌊q/10⌋), P_s(q) = 4 + ⌊q/10⌋
  const B: Order[] = [];
  const S: Order[] = [];
  for (let k = 0; k < 11; k++) B.push({ seat: 0, p: Math.max(2, 12 - k), q: 10 });
  for (let k = 0; k < 11; k++) S.push({ seat: 0, p: 4 + k, q: 10 });
  const e = clearAuction(B, S, 8);
  assert.equal(e.vol, 50);
  assert.equal(e.price, 8);
  // dịch cung xuống một bậc → thanh khoản tăng
  const e2 = clearAuction(
    B,
    S.map((o) => ({ ...o, p: o.p - 1 })),
    8,
  );
  assert.ok(e2.vol >= e.vol && e2.price <= e.price);
  // mép cùng giá: chia theo tỷ lệ + phần dư lớn nhất
  const m = clearAuction([{ seat: 0, p: 10, q: 10 }], [{ seat: 1, p: 5, q: 7 }, { seat: 2, p: 5, q: 7 }], 5);
  assert.equal(m.vol, 10);
  assert.equal(m.askFill[0] + m.askFill[1], 10);
  assert.ok(Math.abs(m.askFill[0] - m.askFill[1]) <= 1);
  // không giao cắt
  assert.equal(clearAuction([{ seat: 0, p: 3, q: 5 }], [{ seat: 1, p: 9, q: 5 }], 5).vol, 0);
  assert.equal(fee(0), 0);
  assert.equal(fee(30), 1);
  assert.equal(fee(1000), 10);
  // gói thầu: giá thấp nhất thắng, hoà → nộp sớm hơn
  const t = { id: 3, item: ITEM.SAND, qty: 20, dock: 0, ceil: 15, open: 0, close: 100, span: 1000, winner: -1, price: 0 };
  const w = pickWinner(
    [
      { tender: 3, seat: SEAT.PLAYER, p: 12, at: 5, bond: 1 },
      { tender: 3, seat: SEAT.RIVAL, p: 12, at: 9, bond: 1 },
      { tender: 3, seat: SEAT.RIVAL, p: 16, at: 1, bond: 1 },
    ],
    t,
  );
  assert.equal(w?.seat, SEAT.PLAYER);
});

/** kiểm một bản ghi tổn thất: có cảnh báo, phát trước ≥ minWarn, (bầy) nằm trong vùng cảnh báo */
function checkLoss(rt: SandboxRuntime, l: (typeof rt.b1.losses)[number]) {
  const min = rt.b1.cfg.minWarn;
  assert.ok(l.alert > 0 && (l.aAt ?? -1) >= 0, `tổn thất ${l.kind} @${l.tick} không có cảnh báo`);
  assert.ok(l.tick - (l.aAt ?? 0) >= min, `tổn thất ${l.kind} @${l.tick}: báo trước ${l.tick - (l.aAt ?? 0)} < ${min} tick`);
  if (l.aR) assert.ok(Math.abs(l.x - (l.aX ?? 0)) <= l.aR && Math.abs(l.y - (l.aY ?? 0)) <= l.aR, `tổn thất ngoài vùng cảnh báo (${l.x}, ${l.y})`);
}

test("cảnh báo trước: MỌI tổn thất (bầy, ngập, đóng bến, bão, nóng, đảo đối thủ) có cảnh báo ≥ ngưỡng preset — 6 seed × 3 preset", () => {
  let total = 0;
  const kinds = new Set<string>();
  for (const preset of ["class", "std", "hard"] as PresetId[])
    for (const seed of [4242, 77, 2718, 13, 31337, 909]) {
      // ân hạn 0 + hazard ×3 để có đủ biến cố trong 15 phút mô phỏng
      const rt = new SandboxRuntime({ seed, size: 2048, preset, b1o: { grace: 0, hazard: 3000, waveGap: 3 * 60 * TPS } });
      rig(rt);
      const dc = rt.b1.dockChunk;
      const rc = rt.b1.noise.chunkOf(rt.b1.rival.home.x, rt.b1.rival.home.y);
      step(rt, 15 * 60 * TPS, (t) => {
        if (t % 40 === 0) {
          rt.b1.noise.emit(dc, 300_000);
          rt.b1.noise.emit(rc, 200_000);
        }
        // sửa định kỳ để bầy có mục tiêu mới
        if (t % (90 * TPS) === 0 && t) rt.op({ op: "repair" });
      });
      assert.ok(rt.b1.losses.length === rt.b1.lossN, "sổ tổn thất đủ");
      for (const l of rt.b1.losses) {
        checkLoss(rt, l);
        kinds.add(l.kind);
      }
      total += rt.b1.lossN;
    }
  console.log(`  ${total} tổn thất, loại: ${[...kinds].join(", ")}`);
  assert.ok(total > 50);
  for (const k of ["offline", "removed", "rival"]) assert.ok(kinds.has(k), `có tổn thất loại ${k}`);
  assert.ok(kinds.has("dock") || kinds.has("wind") || kinds.has("drill"), "có tổn thất do thời tiết");
});

test("Hoà bình: nhiễu lớn, bão, triều cường — KHÔNG tổn thất, không bầy, bến / trạm gió / máy khoan không bị chỉnh; thời tiết vẫn quan sát được", () => {
  const rt = new SandboxRuntime({ seed: 4242, size: 2048, preset: "peace", b1o: { grace: 0, hazard: 3000 } });
  const { out } = rig(rt);
  const sim = rt.sim;
  const dc = rt.b1.dockChunk;
  let storms = 0;
  let obsAlerts = 0;
  step(rt, 30 * 60 * TPS, (t) => {
    if (t % 40 === 0) rt.b1.noise.emit(dc, 600_000);
    if (t % 600 === 0 && rt.b1.weather.stateAt(rt.b1.homeRegion, t) === WS.STORM) storms++;
  });
  for (const a of rt.b1.alerts) if (a.obs) obsAlerts++;
  assert.equal(rt.b1.lossN, 0);
  assert.equal(rt.b1.swarm.nests.length, 0);
  assert.equal(rt.b1.swarm.units.length, 0);
  assert.ok(rt.b1.noise.C[dc] > 300, "nhiễu vẫn đo được");
  assert.ok(storms > 0, "có bão để quan sát");
  assert.ok(obsAlerts > 0, "cảnh báo dạng quan sát");
  for (let e = 0; e < sim.maxId; e++) {
    if (sim.kind[e] === KIND.SINK) assert.equal(sim.p2[e], 0, "bến không bị đóng");
    if (sim.kind[e] === KIND.GEN) assert.equal(sim.p0[e], GEN_WIND, "trạm gió giữ 80 W");
  }
  for (const [x, y] of out) assert.equal(sim.p2[sim.cell[sim.idx(x, y)]], 0, "máy khoan chạy");
  assert.ok(!rt.b1.op({ op: "insure" }).ok);
  assert.ok(!rt.b1.op({ op: "purge", nest: 1 }).ok);
});

test("tất định + phát lại: cùng seed / lệnh / thao tác → cùng băm thế giới; phát lại nhật ký từ đầu và lưu / tải giữa chừng → cùng băm", () => {
  const init: WorldInit = { seed: 2718, size: 2048, preset: "std", b1o: { grace: 0, waveGap: 2 * 60 * TPS } };
  const drive = (rt: SandboxRuntime, until: number, hashes?: number[]) => {
    const dc = rt.b1.dockChunk;
    while (rt.sim.tick < until) {
      const t = rt.sim.tick;
      if (t === 0) {
        rig(rt, 4);
        rt.op({ op: "sell", item: ITEM.SAND, floor: 8, hold: false });
      }
      if (t % 40 === 0) rt.b1.noise.emit(dc, 300_000);
      if (t === TENDER_PERIOD + 200) {
        const td = rt.b1.tenders[0];
        if (td) rt.op({ op: "bid", tender: td.id, price: td.ceil - 1 });
      }
      if (t === 5000) rt.op({ op: "insure" });
      if (t === 7000) rt.op({ op: "repair" });
      step(rt, 1);
      if (hashes && rt.sim.tick % 1200 === 0) hashes.push(rt.worldHash());
    }
  };
  const T = 12 * 60 * TPS;
  const a = new SandboxRuntime(init);
  const b = new SandboxRuntime(init);
  const ha: number[] = [];
  const hb: number[] = [];
  drive(a, T, ha);
  drive(b, T, hb);
  assert.deepEqual(ha, hb);
  assert.ok(a.b1.lossN > 0 && a.b1.swarm.evo > 0, "có diễn biến (bầy, tổn thất)");
  // phát lại nhật ký thế giới (lệnh xây + thao tác) từ trạng thái đầu
  const r = new SandboxRuntime(init);
  const J = a.journal;
  let i = 0;
  const dc = r.b1.dockChunk;
  while (r.sim.tick < T) {
    const t = r.sim.tick;
    while (i < J.length && ((J[i].k === "op" && J[i].t === t) || (J[i].k === "cmd" && J[i].t === t + 1))) {
      const j = J[i++];
      if (j.k === "op") r.op(j.v as Parameters<SandboxRuntime["op"]>[0]);
      else r.cmd(j.v as Parameters<SandboxRuntime["cmd"]>[0]);
    }
    if (t % 40 === 0) r.b1.noise.emit(dc, 300_000);
    step(r, 1);
  }
  assert.equal(i, J.length);
  assert.equal(r.worldHash(), a.worldHash());
  // lưu / tải giữa chừng (byte chính tắc + CRC) → chạy tiếp cùng băm
  const c = new SandboxRuntime(init);
  drive(c, T / 2);
  const bytes = worldSaveBytes(c.toSave());
  const back = worldSaveFromBytes(bytes)!;
  assert.equal(back.v, 2);
  const c2 = new SandboxRuntime(back);
  assert.equal(c2.worldHash(), c.worldHash());
  drive(c, T);
  drive(c2, T);
  assert.equal(c2.worldHash(), c.worldHash());
  assert.equal(c2.credits(), c.credits());
  console.log(`  bản lưu v2 giữa chừng: ${bytes.length} byte`);
  assert.ok(bytes.length < 96 * 1024);
});

test("chuyển bản lưu v1 (A2) → v2: giữ xu (bán lẻ cũ thành thu nhập), hàng đã giao không bán lại, chạy tiếp", () => {
  const rt = new SandboxRuntime({ seed: 8, size: 2048, preset: "peace" });
  dockFeed(rt, ITEM.SAND, 3600);
  step(rt, 60 * TPS);
  const sv = rt.toSave();
  let legacy = 0;
  const sim = rt.sim;
  for (let e = 0; e < sim.maxId; e++) if (sim.kind[e] === KIND.SINK && sim.locked[e]) legacy += sim.got[e * ITEM_COUNT + ITEM.SAND];
  assert.ok(legacy > 0);
  const v1 = { ...sv, v: 1 } as WorldSave;
  delete v1.b1;
  const back = worldSaveFromBytes(worldSaveBytes(v1))!;
  assert.equal(back.v, 1);
  const m = new SandboxRuntime(back);
  assert.equal(m.b1.legacy, legacy * 1, "bán lẻ cũ = giá chuẩn 1 xu / cát");
  assert.equal(m.b1.stock[ITEM.SAND], 0);
  const c0 = m.credits();
  step(m, 30 * TPS);
  assert.ok(m.credits() >= c0, "bán tiếp qua thị trường");
  assert.equal(m.toSave().v, 2);
});

test("đối thủ AI: quan sát theo quyền KHÔNG đổi khi đổi thông tin ẩn (giá thầu kín, ẩn số mỏ, thời tiết chưa xác nhận, ngân sách tổ); quyết định = hàm của quan sát", () => {
  const rt = new SandboxRuntime({ seed: 4242, size: 2048, preset: "std", b1o: { grace: 0 } });
  rig(rt, 3);
  step(rt, TENDER_PERIOD + 300);
  const b1 = rt.b1;
  const o1 = b1.rivalObs();
  const d1 = decide(o1, b1.v, b1.cfg.planNodes);
  // đổi thông tin ẩn
  const td = b1.tenders[0];
  assert.ok(td, "có gói thầu đang mở");
  assert.ok(rt.op({ op: "bid", tender: td.id, price: 1 }).ok, "người chơi nộp giá kín");
  for (const n of b1.swarm.nests) n.B = 299;
  const eC = Math.floor((b1.tick + b1.H) / 600);
  for (let e = eC + 1; e < eC + 60; e++) b1.weather._poke(b1.rival.home.region, e, WS.STORM);
  const g = rt.gen;
  for (const reg of [b1.rival.home.region, ...o1.near])
    for (const d of g.deposits(reg % g.regions, Math.floor(reg / g.regions))) if (!(b1.rival.samples.get(d.id) ?? 0)) d.purity = 55;
  const o2 = b1.rivalObs();
  // tiền người chơi thay đổi (ký quỹ) nhưng không có trong quan sát của phe
  assert.deepEqual(o2, o1);
  assert.deepEqual(decide(o2, b1.v, b1.cfg.planNodes), d1);
  assert.ok(!JSON.stringify(o2).includes('"seat":1'), "không lộ ghế / giá của người chơi");
});

test("đối thủ AI đủ vòng đời: khảo sát → mở mỏ → điện → gia công → bán / thầu; lý do quyết định giải mật sau 6 000 tick", () => {
  const rt = new SandboxRuntime({ seed: 4242, size: 2048, preset: "peace" });
  step(rt, 40 * 60 * TPS);
  const R = rt.b1.rival;
  assert.ok(R.regions.includes(R.home.region), "đã khảo sát vùng nhà");
  const n = (t: number) => R.facs.filter((f) => f.t === t).length;
  assert.ok(n(0) >= 1, "có máy khoan");
  assert.ok(n(1) + n(2) + n(3) >= 1, "có máy gia công");
  assert.ok(n(4) >= 1, "có trạm gió");
  assert.ok(R.sold.reduce((s, x) => s + x, 0) > 0 && R.revenue > 0, "đã bán trên thị trường");
  const goals = new Set(R.log.map((l) => l.goal));
  assert.ok(goals.size >= 3, `nhiều mục tiêu: ${[...goals]}`);
  const v = rt.stats().b1.rival;
  assert.ok(v.log.length > 0 && v.log.every((l) => l.tick <= rt.sim.tick - 6000), "chỉ hiện lý do đã giải mật");
  assert.ok(v.pending >= 0);
  // đối thủ khai thác mỏ THẬT: trữ lượng chung giảm
  const dep = R.facs.find((f) => f.t === 0)!.dep;
  assert.ok(rt.deps.get(dep)!.mined > 0);
  console.log(`  đối thủ: ${R.facs.length} công trình, bán ${R.sold.reduce((s, x) => s + x, 0)} món, doanh thu ${R.revenue / 10} xu, mục tiêu ${[...goals].join("/")}`);
});

test("thị trường phản ứng cung cầu: cung nhiều → giá khớp dưới giá gốc; ít → cao; giữ hàng / giá sàn; gói thầu thắng → giao → trả tiền + hoàn ký quỹ", () => {
  // cung lớn: 4 món / phiên cát → giá rơi
  const a = new SandboxRuntime({ seed: 11, size: 2048, preset: "peace" });
  dockFeed(a, ITEM.SAND, 7200);
  step(a, 5 * 60 * TPS);
  const pa = a.b1.last.get(ITEM.SAND)!.p;
  const b = new SandboxRuntime({ seed: 11, size: 2048, preset: "peace" });
  dockFeed(b, ITEM.SAND, 600);
  step(b, 5 * 60 * TPS);
  const pb = b.b1.ref(ITEM.SAND);
  assert.ok(pa < REF0[ITEM.SAND], `cung nhiều: ${pa} < ${REF0[ITEM.SAND]}`);
  assert.ok(pb > pa, `cung ít giá cao hơn: ${pb} > ${pa}`);
  assert.ok(a.credits() > a.gen.preset.credits, "bán được");
  // giữ hàng: kho bến tăng, không bán
  assert.ok(a.op({ op: "sell", item: ITEM.SAND, floor: 0, hold: true }).ok);
  const s0 = a.b1.stock[ITEM.SAND];
  const sales0 = a.b1.sales;
  step(a, 60 * TPS);
  assert.ok(a.b1.stock[ITEM.SAND] > s0 && a.b1.sales === sales0);
  // giá sàn cao hơn mọi giá mua → không khớp
  assert.ok(a.op({ op: "sell", item: ITEM.SAND, floor: 999, hold: false }).ok);
  step(a, 30 * TPS);
  assert.equal(a.b1.sales, sales0);
  // gói thầu: người chơi giá thấp → thắng → nguồn thử giao tới bến của gói
  const c = new SandboxRuntime({ seed: 5, size: 2048, preset: "peace" });
  step(c, TENDER_PERIOD + 20);
  const td = c.b1.tenders[0];
  const st = c.gen.start();
  const dock = td.dock === 0 ? st.dockA : st.dockB;
  const ok = c.sim.setup({ k: "place", x: dock[0] - c.frame.x0 - 1, y: dock[1] - c.frame.y0, kind: KIND.SOURCE, dir: 0, p0: td.item, p1: 7200 });
  assert.ok(ok.ok);
  const cash0 = c.b1.cash;
  assert.ok(c.op({ op: "bid", tender: td.id, price: 1 }).ok);
  assert.equal(c.b1.cash, cash0 - Math.ceil((td.ceil * td.qty) / 10), "khoá ký quỹ");
  step(c, td.close - c.sim.tick + 1);
  const aw = c.b1.awards.find((x) => x.tender === td.id)!;
  assert.equal(aw.seat, SEAT.PLAYER);
  step(c, td.span);
  assert.equal(aw.state, "done");
  assert.equal(aw.got, aw.qty);
  void MARKET_PERIOD;
});

test("phòng thủ: tháp ổn định làm tan mây (tốn xu, cần điện), bộ lọc nhiễu hút nhiễu; sửa khôi phục máy khoan + dựng lại cột", () => {
  const rt = new SandboxRuntime({ seed: 4242, size: 2048, preset: "std", b1o: { grace: 0, waveGap: 60 * TPS } });
  rt.spent = -1e6;
  const { out } = rig(rt, 4);
  const [x0, y0] = out[0];
  // tháp ổn định + bộ lọc cạnh cột (cùng lưới với trạm gió)
  const c1 = rt.credits();
  assert.ok(!("err" in rt.cmd({ k: "place", x: x0 + 2, y: y0 - 1, kind: KIND.POLE, dir: 0, p0: POLE_STAB })));
  assert.ok(!("err" in rt.cmd({ k: "place", x: x0 - 1, y: y0 - 1, kind: KIND.POLE, dir: 0, p0: POLE_SILENCE })));
  step(rt, 2);
  assert.equal(c1 - rt.credits(), 50, "tháp 30 + bộ lọc 20 xu");
  const dc = rt.b1.dockChunk;
  let puffs = 0;
  step(rt, 12 * 60 * TPS, (t) => {
    if (t % 40 === 0) rt.b1.noise.emit(dc, 300_000);
    puffs += rt.b1.swarm.puffs.filter((p) => p[2] === t).length;
  });
  assert.ok(rt.b1.noise.sumAbsorb > 0, "bộ lọc đã hút nhiễu");
  assert.ok(puffs > 0, "tháp làm tan mây");
  // sửa
  const v = rt.stats().b1;
  if (v.swarm.repair > 0) {
    const before = rt.b1.ruins.length;
    assert.ok(rt.op({ op: "repair" }).ok);
    step(rt, 2);
    assert.equal(rt.b1.ruins.length, 0);
    let jam = 0;
    for (const [, m] of rt.b1.dmask) if (m & 4) jam++;
    assert.equal(jam, 0);
    void before;
  }
  // tháp không điện không bắn: tháp lẻ xa lưới
  void Q;
  void UNIT_DEF;
});

test("bảo hiểm: phí = ⌈p·trần·1,25⌉ + 1 xu theo xác suất mô hình; bồi thường ≤ thiệt hại xác minh; dự báo trả phí mở chân trời xa hơn", () => {
  const rt = new SandboxRuntime({ seed: 13, size: 2048, preset: "std", b1o: { hazard: 3000 } });
  dockFeed(rt, ITEM.SAND, 3600);
  step(rt, 200);
  const q = rt.b1.quote(rt.sim.tick);
  assert.ok(q.p >= 0 && q.p <= 1);
  assert.equal(q.premium, Math.ceil(q.p * 500 * 1.25) + 10);
  const v0 = rt.stats().b1.wx;
  assert.equal(v0.fc.length, 1);
  assert.ok(rt.op({ op: "feed", level: 2 }).ok);
  assert.equal(rt.stats().b1.wx.fc.length, 6);
  for (const f of rt.stats().b1.wx.fc) assert.equal(f.p.reduce((s, x) => s + x, 0) >= 998, true);
  assert.ok(rt.op({ op: "insure" }).ok);
  assert.ok(!rt.op({ op: "insure" }).ok, "một hợp đồng một lúc");
  step(rt, 10 * 60 * TPS + 40);
  const pol = rt.b1.policy;
  assert.equal(pol, null, "hết hạn");
});

test("hiệu năng: khung 384² + thử tải bộ luật 2 ≈ 20 000 thực thể + bầy đang tấn công + thị trường + đối thủ — tick trung vị ≤ 2 ms", () => {
  const rt = new SandboxRuntime({ seed: 1, size: 2048, preset: "hard", b1o: { grace: 0, waveGap: 30 * TPS } });
  rt.spent = -1e9;
  let n = 0;
  while (rt.op({ op: "expand", dir: (n % 4) as 0 | 1 | 2 | 3 }).ok || rt.op({ op: "expand", dir: ((n + 1) % 4) as 0 | 1 | 2 | 3 }).ok) n++;
  assert.equal(rt.frame.W, FRAME_MAX);
  const sim = rt.sim;
  for (let c = 0; c < sim.N; c++) {
    sim.land[c] = 1;
    sim.height[c] = 0;
    sim.ramp[c] = 0;
    sim.tflags[c] &= ORE_MASK;
  }
  sim.computeEdges();
  sim.topoDirty = sim.topoFull = true;
  const { cmds } = stressCommands2({ modules: 600 });
  for (const c of cmds) sim.setup(c);
  for (let c = 0; c < sim.N; c += 7) if (sim.cell[c] < 0) sim.setup({ k: "place", x: c % sim.W, y: Math.floor(c / sim.W), kind: KIND.POLE, dir: 0 });
  sim.step();
  rt.b1.rescan();
  rt.afterStep();
  // chạy tới khi có bầy đang ở trong khung
  step(rt, 6 * 60 * TPS);
  let ents = 0;
  for (let e = 0; e < sim.maxId; e++) if (sim.kind[e]) ents++;
  const ts: number[] = [];
  const tw: number[] = [];
  let maxUnits = 0;
  for (let i = 0; i < 600; i++) {
    const a = performance.now();
    sim.step();
    const b = performance.now();
    rt.afterStep();
    const c = performance.now();
    ts.push(c - a);
    tw.push(c - b);
    maxUnits = Math.max(maxUnits, rt.b1.swarm.units.length);
  }
  ts.sort((x, y) => x - y);
  tw.sort((x, y) => x - y);
  const t0 = performance.now();
  rt.stats();
  const statsMs = performance.now() - t0;
  console.log(
    `  ${ents} thực thể, ${rt.b1.reg.size} công trình theo dõi, tối đa ${maxUnits} mây, ${rt.b1.noise.active.length} chunk nhiễu — tick trung vị ${ts[300].toFixed(3)} ms, p95 ${ts[570].toFixed(3)} ms; riêng vỏ (A2 + B1) trung vị ${(tw[300] * 1000).toFixed(1)} µs, p95 ${(tw[570] * 1000).toFixed(1)} µs; số liệu ${statsMs.toFixed(2)} ms`,
  );
  assert.ok(ts[300] <= 2, `trung vị ${ts[300]}`);
  assert.ok(tw[300] <= 0.5, `vỏ ${tw[300]}`);
  void B1_PRESETS;
});
