/**
 * Lượt Vui — cảm giác chơi + VFX (docs/ai-reviews/factory-map/PLAN.md "Lượt Vui — cảm giác chơi + VFX"):
 * sản lượng tổng + mốc (thuần), tuyến "mạch thông" (loang ngược từ bến), lịch đốm sáng, "dập" máy, cinematic (đường lướt, an toàn
 * ánh sáng), và FactoryRender phát hiện món tới bến → mạch thông một lần / "+N" / cộng sản lượng (không tính lúc tua nhanh).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { INS, KIND } from "../../lib/world/factory/defs";
import { MILESTONES, crossed, milestoneProgress, newTools, nextMilestone, sinkDeltas } from "../../lib/world/factory/milestones";
import { kickScale, upstreamCells, waveSchedule, type GridEnt } from "../../components/world/factory/factoryJuice";
import { CINE_BOOST_MAX, CINE_DUR, CINE_FIRES, along, cinePath } from "../../components/world/factory/factoryCine";
import { BLINK_HZ, FactoryRender, type RenderSrc } from "../../components/world/factory/factoryRender";
import { onFactoryEvent, resetSinkCounters, useFactoryOutput, type FactoryEvent } from "../../components/world/factory/factoryEvents";
import type { MirrorEnt } from "../../components/world/factory/factoryState";
import type { FrameMsg } from "../../lib/world/factory/host";

let nextId = 1;
function ent(x: number, y: number, kind: number, dir = 0, p0 = 0, p1 = 0): MirrorEnt {
  return { id: nextId++, kind, dir, x, y, p0, p1, locked: false, entry: dir, seg: -1 };
}
function gridOf(W: number, es: MirrorEnt[]) {
  const g = new Map<number, MirrorEnt>();
  for (const e of es) g.set(e.y * W + e.x, e);
  return g;
}

test("mốc sản lượng: tăng dần, vượt đúng mốc, mốc kế + tiến độ, công cụ mới", () => {
  for (let i = 1; i < MILESTONES.length; i++) assert.ok(MILESTONES[i].at > MILESTONES[i - 1].at, "mốc tăng dần");
  assert.deepEqual(
    crossed(0, 60).map((m) => m.at),
    [1, 10, 50],
  );
  assert.deepEqual(crossed(50, 50), []);
  assert.deepEqual(crossed(60, 40), [], "giảm (chạy lại) không vượt mốc");
  assert.equal(nextMilestone(0)!.at, 1);
  assert.equal(nextMilestone(100)!.at, 250);
  assert.equal(nextMilestone(1e9), null);
  assert.equal(milestoneProgress(175), 0.5);
  assert.equal(milestoneProgress(1e9), 1);
  assert.deepEqual(newTools(new Set(["belt"]), ["belt", "split", "tunnel"]), ["split", "tunnel"]);
});

test("cộng món giao theo bộ đếm bến: lần đầu chỉ ghi mốc, chạy lại (giảm) không trừ, tua nhanh không tính", () => {
  const last = new Map<number, number>();
  assert.equal(sinkDeltas(last, [7, 8], [5, 0], false), 0, "lần đầu thấy: chỉ ghi");
  assert.equal(sinkDeltas(last, [7, 8], [8, 2], false), 5);
  assert.equal(sinkDeltas(last, [7, 8], [0, 2], false), 0, "bến về 0 (chạy lại)");
  assert.equal(sinkDeltas(last, [7, 8], [3, 2], false), 3);
  assert.equal(sinkDeltas(last, [7, 8], [400, 2], true), 0, "tua ×40 khi chấm: không tính");
  assert.equal(sinkDeltas(last, [7, 8], [401, 2], false), 1, "sau tua: tính tiếp từ mốc mới");
});

test("mạch thông: loang ngược từ bến qua băng / máy / bộ chia / tay gắp / hầm; bỏ nhánh không đổ vào", () => {
  const W = 14;
  const H = 6;
  // nguồn (1,2) → băng (2..4,2) → máy (5,2) → băng (6,2) → bộ chia (7,2) → băng (8,2) → bến (9,2)
  const src = ent(1, 2, KIND.SOURCE, 0);
  const es = [src, ent(2, 2, KIND.BELT), ent(3, 2, KIND.BELT), ent(4, 2, KIND.BELT), ent(5, 2, KIND.MACHINE), ent(6, 2, KIND.BELT), ent(7, 2, KIND.SPLIT), ent(8, 2, KIND.BELT)];
  const sink = ent(9, 2, KIND.SINK);
  es.push(sink);
  // nhánh lạc: băng (3,3) chạy SANG PHẢI (không đổ vào (3,2)), băng (8,1) đi lên — không thuộc tuyến
  es.push(ent(3, 3, KIND.BELT, 0), ent(8, 1, KIND.BELT, 3));
  // tay gắp (9,4) nhặt từ (9,5) thả vào (9,3) → băng (9,3) đi lên vào bến
  es.push(ent(9, 3, KIND.BELT, 3), ent(9, 4, KIND.INSERTER, 3, INS.NORMAL), ent(9, 5, KIND.CHEST, 0));
  const g = gridOf(W, es) as unknown as Map<number, GridEnt>;
  const cells = upstreamCells(sink, g, W, H);
  const key = new Set(cells.map((c) => `${c.x},${c.y}`));
  for (const c of ["1,2", "2,2", "4,2", "5,2", "7,2", "8,2", "9,3", "9,4", "9,5"]) assert.ok(key.has(c), `thiếu ${c}`);
  assert.ok(!key.has("3,3") && !key.has("8,1"), "nhánh không đổ vào không thuộc tuyến");
  assert.equal(cells.find((c) => c.x === 1)!.d, 8, "nguồn sâu 8");
  // hầm: miệng ra (aux = ô miệng vào) nối ngược qua lòng đất
  const W2 = 10;
  const a = ent(1, 1, KIND.BELT, 0);
  const tin = ent(2, 1, KIND.TUNNEL, 0, 0);
  const tout = { ...ent(6, 1, KIND.TUNNEL, 0, 1), aux: 1 * W2 + 2 };
  const s2 = ent(7, 1, KIND.SINK);
  const g2 = gridOf(W2, [a, tin, tout, s2]) as unknown as Map<number, GridEnt>;
  const c2 = upstreamCells(s2, g2, W2, 3);
  assert.deepEqual(
    c2.map((c) => c.x),
    [7, 6, 2, 1],
  );
});

test("đốm mạch thông: chạy từ nguồn về bến, trễ đơn điệu, tổng ≤ thời lượng, ô cuối là bến", () => {
  const cells = Array.from({ length: 30 }, (_, i) => ({ x: i, y: 0, d: i, kind: i ? KIND.BELT : KIND.SINK }));
  const w = waveSchedule(cells, 40, 4, 1.5);
  assert.ok(w[0].end && w[0].delay === Math.max(...w.map((p) => p.delay)), "bến sáng cuối cùng");
  assert.equal(w[29].delay, 0, "nguồn sáng đầu tiên");
  for (let i = 1; i < w.length; i++) assert.ok(w[i].delay <= w[i - 1].delay);
  assert.ok(w[0].delay <= 1.5 + 1e-9);
});

test("dập máy: liên tục, nén ≤ 8 %, về đúng 1 ở cuối; ngoài [0, 1) = 1", () => {
  let prev = kickScale(0);
  assert.deepEqual(prev, [1, 1]);
  let minY = 1;
  for (let u = 0.01; u < 1; u += 0.01) {
    const k = kickScale(u);
    assert.ok(Math.abs(k[1] - prev[1]) < 0.03, `nhảy ở u=${u.toFixed(2)}`);
    minY = Math.min(minY, k[1]);
    prev = k;
  }
  assert.ok(minY > 0.92 && minY < 0.96);
  assert.deepEqual(kickScale(1), [1, 1]);
  assert.deepEqual(kickScale(-0.1), [1, 1]);
});

test("cinematic: đường lướt từ nguồn về bến; an toàn ánh sáng (pháo ≤ 2 chùm / s, đèn tắc ≤ 3 Hz khi tăng tốc)", () => {
  const cells = [
    { x: 9, y: 2, d: 0 },
    { x: 8, y: 2, d: 1 },
    { x: 5, y: 2, d: 4 },
    { x: 1, y: 2, d: 8 },
  ];
  const p = cinePath([{ cells }], 12, 6);
  assert.equal(p[0].x, 1 + 0.5 - 6, "bắt đầu ở nguồn");
  assert.deepEqual(along(p, 1), { x: 9 + 0.5 - 6, z: 2 + 0.5 - 3 });
  assert.deepEqual(along(p, 0), p[0]);
  const mid = along(p, 0.5);
  assert.ok(mid.x > p[0].x && mid.x < along(p, 1).x);
  for (let i = 1; i < CINE_FIRES.length; i++) assert.ok(CINE_FIRES[i] - CINE_FIRES[i - 1] >= 0.5);
  assert.ok(CINE_FIRES[CINE_FIRES.length - 1] < CINE_DUR);
  assert.ok(BLINK_HZ * CINE_BOOST_MAX <= 3);
});

test("FactoryRender: món đầu tới bến → mạch thông MỘT lần + sự kiện; +N theo nhịp; cộng sản lượng; tua nhanh chỉ ghi số", () => {
  resetSinkCounters();
  useFactoryOutput.setState({ total: 0, loaded: true, last: null, tools: [] });
  const W = 12;
  const H = 6;
  const s: RenderSrc = { W, H, grid: new Map(), frame: null, frameAt: 0, tickDur: 50, entIx: new Map(), stats: null };
  const put = (e: MirrorEnt) => (s.grid.set(e.y * W + e.x, e), e);
  put(ent(1, 2, KIND.SOURCE, 0));
  for (let x = 2; x < 9; x++) put(ent(x, 2, KIND.BELT, 0));
  const sink = put(ent(9, 2, KIND.SINK));
  const r = new FactoryRender(s);
  r.setLayout();
  const ev: FactoryEvent[] = [];
  const off = onFactoryEvent((e) => ev.push(e));
  s.entIx.set(sink.id, 0);
  const frame = (count: number, speed = 1) => {
    const f = { t: "frame", tick: 0, speed, n: 0, items: new Float32Array(0), ents: new Float32Array([sink.id, 0, 0, count]), nEnts: 1 } as unknown as FrameMsg;
    s.frame = f;
  };
  const step = (t: number, calm = false) => (r as unknown as { tickSinks(t: number, c: boolean): void }).tickSinks(t, calm);
  frame(0);
  step(0);
  frame(1);
  step(0.1);
  frame(3);
  step(0.2);
  frame(4);
  step(0.8);
  assert.equal(ev.filter((e) => e.k === "line-online").length, 1, "mạch thông một lần");
  const lo = ev.find((e) => e.k === "line-online") as Extract<FactoryEvent, { k: "line-online" }>;
  assert.equal(lo.cells, 9, "bến + 7 băng + nguồn");
  assert.equal(r.info.onlines, 1);
  assert.equal(r.info.plus, 2, "+N dồn: t = 0,1 (+1) và 0,8 (+3); 0,2 bị gộp");
  assert.equal(useFactoryOutput.getState().total, 4);
  assert.ok(ev.some((e) => e.k === "milestone" && e.m.at === 1), "mốc Kiện hàng đầu tiên");
  // tua nhanh (chấm ×40): không +N, không cộng sản lượng
  frame(300, 40);
  step(2);
  assert.equal(r.info.plus, 2);
  assert.equal(useFactoryOutput.getState().total, 4);
  // giảm chuyển động: vẫn sự kiện, không hạt
  r.resetSession();
  frame(0);
  step(3, true);
  frame(1);
  step(3.1, true);
  assert.equal(r.info.onlines, 2);
  off();
  r.dispose();
});
