/**
 * Đo lõi nhà máy ở tải 10× (Giai đoạn 2 — B2): `node --no-experimental-strip-types -r ./tests/setup/register.cjs scripts/factory-bench.ts [mô-đun] [paged]`
 * (cần CUSTOM_DATABASE_URL trỏ localhost như bộ test — chỉ để qua cổng an toàn của register.cjs, không đụng DB).
 * In: số thực thể / món, thời gian dựng, tick trung vị / p95 / p99, writeItems toàn bản đồ + khung 64², băm, dựng lại cục bộ, bộ nhớ.
 */
import { TPS, KIND } from "../lib/world/factory/defs";
import { FactorySim } from "../lib/world/factory/sim";
import { stressCommands2 } from "../lib/world/factory/stress";

const modules = Number(process.argv[2] ?? 3000);
const mode = process.argv[3] ?? "dense";

function q(ts: number[], p: number) {
  const s = [...ts].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))];
}
const mb = () => process.memoryUsage();

const m0 = mb();
const t0 = performance.now();
const { W, H, cmds } = stressCommands2({ modules, cols: 16 });
let sim: FactorySim;
if (mode === "paged") {
  // cùng bố cục đặt ở góc một thế giới 4096² (trang thưa)
  sim = new FactorySim(4096, 4096, { ruleset: 2, gridPower: true, paged: {} });
} else if (mode === "far") {
  // 4 tiền đồn (mỗi cái 1/4 bố cục) ở 4 góc thế giới 4096²
  sim = new FactorySim(4096, 4096, { ruleset: 2, gridPower: true, paged: {} });
} else sim = new FactorySim(W, H, { ruleset: 2, gridPower: true });
if (mode === "far") {
  const off = [
    [16, 16],
    [4096 - W - 16, 16],
    [16, 4096 - H - 16],
    [4096 - W - 16, 4096 - H - 16],
  ];
  const per = Math.ceil(cmds.length / 4);
  const moved = cmds.map((c, i) => {
    const [ox, oy] = off[Math.min(3, Math.floor(i / per))];
    return c.k === "place" || c.k === "pair" ? { ...c, x: c.x + ox, y: c.y + oy } : c;
  });
  sim.setup({ k: "batch", cmds: moved });
} else sim.setup({ k: "batch", cmds });
sim.step();
const build = performance.now() - t0;
let ents = 0;
for (let e = 0; e < sim.maxId; e++) if (sim.kind[e]) ents++;
sim.run(60 * TPS);
const ts: number[] = [];
let workE = 0;
let workS = 0;
for (let i = 0; i < 1200; i++) {
  const a = performance.now();
  sim.step();
  ts.push(performance.now() - a);
  workE += sim.workE;
  workS += sim.workS;
}
const buf = new Float32Array(5 * 400000);
const wi: number[] = [];
for (let i = 0; i < 40; i++) {
  const a = performance.now();
  sim.writeItems(buf);
  wi.push(performance.now() - a);
  sim.step();
}
const hs: number[] = [];
for (let i = 0; i < 10; i++) {
  const a = performance.now();
  sim.hash();
  hs.push(performance.now() - a);
}
// dựng lại cục bộ: nét 16 ô đặt / gỡ ở ô trống (hàng dưới mô-đun đầu, x 1..16)
const ed: number[] = [];
for (let r = 0; r < 6; r++) {
  const k = r % 2 ? "remove" : "place";
  for (let x = 1; x <= 16; x++) sim.enqueue(k === "place" ? { k, x, y: 2 + 3 * 5, kind: KIND.BELT, dir: 0 } : { k, x, y: 2 + 3 * 5 });
  sim.step();
  ed.push(sim.topoMs);
}
const m1 = mb();
const pages = sim.pg ? sim.pg.n - 1 : 0;
console.log(
  JSON.stringify(
    {
      mode,
      modules,
      grid: mode === "dense" ? `${W}x${H}` : "4096x4096",
      pages,
      entities: ents,
      items: sim.itemsOnBelts(),
      buildMs: +build.toFixed(0),
      work: { e: Math.round(workE / 1200), s: Math.round(workS / 1200) },
      tick: { med: +q(ts, 0.5).toFixed(3), p95: +q(ts, 0.95).toFixed(3), p99: +q(ts, 0.99).toFixed(3) },
      writeItemsMs: { med: +q(wi, 0.5).toFixed(2), p95: +q(wi, 0.95).toFixed(2) },
      hashMs: +q(hs, 0.5).toFixed(2),
      editMs: ed.map((x) => +x.toFixed(2)),
      heapMB: +((m1.heapUsed - m0.heapUsed) / 1048576).toFixed(1),
      arrayBuffersMB: +((m1.arrayBuffers - m0.arrayBuffers) / 1048576).toFixed(1),
    },
    null,
    0,
  ),
);
