#!/usr/bin/env node
// CHẠY LÔ API nghiên cứu nhà máy (Giai đoạn 2 — B2, lib/world/factory/api/*): bot heuristic mẫu chơi hợp đồng Thế giới mở theo nhiều seed,
// song song bằng worker_threads; mỗi lượt ra một dòng JSONL (điểm + digest) và tuỳ chọn một GÓI CHẠY tái lập được.
//
//   node scripts/factory-run.mjs --seeds 1-8 --ticks 12000 --workers 2 --out runs.jsonl --bundles runs/
//   node scripts/factory-run.mjs --seeds 7 --spec world:4096:std:full        (thế giới 4 096², khung cả thế giới)
//   node scripts/factory-run.mjs --replay runs/run-7.json                    (phát lại gói → so digest; thoát 1 nếu lệch)
//
// --spec: world[:2048|4096[:peace|class|std|hard[:full]]] (mặc định world:2048:peace). Chạy bằng ts-node (transpile) trên chính mã
// TypeScript của lõi — cùng mã với Worker trình duyệt và máy chủ phòng.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";

const self = fileURLToPath(import.meta.url);
const ROOT = join(dirname(self), "..");

// Node ≥ 22.6 tự bỏ kiểu .ts (strip-types) và bỏ qua ts-node → chạy lại tiến trình với cờ tắt
if (isMainThread && process.features?.typescript && !process.execArgv.includes("--no-experimental-strip-types")) {
  const r = spawnSync(process.execPath, ["--no-experimental-strip-types", ...process.execArgv, self, ...process.argv.slice(2)], { stdio: "inherit" });
  process.exit(r.status ?? 1);
}

function loadApi() {
  const require = createRequire(join(ROOT, "package.json"));
  require("ts-node").register({ transpileOnly: true, compilerOptions: { module: "commonjs", moduleResolution: "node", target: "es2022" } });
  return { env: require(join(ROOT, "lib/world/factory/api/env.ts")), bot: require(join(ROOT, "lib/world/factory/api/bot.ts")) };
}

function parseSpec(s) {
  const [kind, size, preset, full] = (s ?? "world").split(":");
  if (kind !== "world") throw new Error(`--spec: bot mẫu chỉ chơi "world" (gặp "${kind}")`);
  return { kind: "world", size: Number(size ?? 2048) === 4096 ? 4096 : 2048, preset: preset ?? "peace", fullFrame: full === "full" };
}
function parseSeeds(s) {
  const out = [];
  for (const part of String(s ?? "1").split(",")) {
    const m = /^(\d+)-(\d+)$/.exec(part);
    if (m) for (let i = Number(m[1]); i <= Number(m[2]); i++) out.push(i);
    else if (part) out.push(Number(part));
  }
  return out;
}

function runOne(api, seed, spec, ticks) {
  const t0 = performance.now();
  const r = api.bot.runContractBot(seed, spec, { ticks });
  const ms = performance.now() - t0;
  const { bundle, env: _env, ...row } = r;
  void _env;
  return { row: { ...row, ms: Math.round(ms), tickMs: +(ms / Math.max(1, r.ticks)).toFixed(4) }, bundle };
}

if (!isMainThread) {
  const api = loadApi();
  const { seeds, spec, ticks } = workerData;
  for (const seed of seeds) parentPort.postMessage(runOne(api, seed, spec, ticks));
} else {
  const args = new Map();
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith("--")) args.set(argv[i].slice(2), argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "1");
  if (args.has("replay")) {
    const api = loadApi();
    const b = JSON.parse(readFileSync(args.get("replay"), "utf8"));
    const t0 = performance.now();
    const r = api.env.replayBundle(b);
    console.log(JSON.stringify({ replay: args.get("replay"), ...r, ticks: b.ticks, ms: Math.round(performance.now() - t0) }));
    process.exit(r.ok ? 0 : 1);
  }
  const seeds = parseSeeds(args.get("seeds"));
  const spec = parseSpec(args.get("spec"));
  const ticks = Number(args.get("ticks") ?? 12000);
  const K = Math.max(1, Math.min(seeds.length, Number(args.get("workers") ?? 1)));
  const out = args.get("out");
  const dir = args.get("bundles");
  if (dir) mkdirSync(dir, { recursive: true });
  if (out) writeFileSync(out, "");
  const t0 = performance.now();
  let left = seeds.length;
  const rows = [];
  const onResult = ({ row, bundle }) => {
    rows.push(row);
    const line = JSON.stringify(row);
    console.log(line);
    if (out) appendFileSync(out, line + "\n");
    if (dir) writeFileSync(join(dir, `run-${row.seed}.json`), JSON.stringify(bundle));
    if (--left === 0) {
      const avg = (k) => rows.reduce((s, r) => s + r[k], 0) / rows.length;
      console.error(`xong ${rows.length} lượt / ${K} luồng trong ${((performance.now() - t0) / 1000).toFixed(1)} s — TB xu ${avg("credits").toFixed(0)}, đơn xong ${avg("done").toFixed(2)}, ms/tick ${avg("tickMs").toFixed(4)}`);
    }
  };
  if (K === 1) {
    const api = loadApi();
    for (const seed of seeds) onResult(runOne(api, seed, spec, ticks));
  } else
    for (let k = 0; k < K; k++) {
      const part = seeds.filter((_, i) => i % K === k);
      const w = new Worker(self, { workerData: { seeds: part, spec, ticks }, execArgv: ["--no-experimental-strip-types"] });
      w.on("message", onResult);
      w.on("error", (e) => {
        console.error(e);
        process.exitCode = 1;
      });
    }
}
