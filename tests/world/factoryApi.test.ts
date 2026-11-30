/**
 * API nghiên cứu headless (Giai đoạn 2 — B2, lib/world/factory/api/*): reset / observe / apply / step thuần, gói chạy tái lập (cùng
 * digest khi phát lại), bot heuristic mẫu chơi hợp đồng Thế giới mở, CLI chạy lô (worker_threads) + phát lại.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { ITEM, KIND, TPS } from "@/lib/world/factory/defs";
import { FactoryEnv, RULES_HASH, replayBundle, type Action } from "@/lib/world/factory/api/env";
import { runContractBot } from "@/lib/world/factory/api/bot";

test("API: reset / observe / apply / step trên màn có sẵn — hành động có hiệu lực ở đầu tick kế, quan sát thuần, ngân sách", () => {
  const env = new FactoryEnv();
  const o0 = env.reset(0, { kind: "level", level: "first" });
  assert.equal(o0.tick, 0);
  const all = env.observe({ rect: { x0: 0, y0: 0, x1: o0.W, y1: o0.H }, entities: true, terrain: true });
  assert.ok(all.ents && all.ents.length >= 9 && all.terrain && all.terrain.land.length === o0.W * o0.H);
  const h0 = env.sim.hash();
  env.observe({ rect: { x0: 0, y0: 0, x1: o0.W, y1: o0.H }, entities: true, terrain: true });
  assert.equal(env.sim.hash(), h0, "quan sát không đổi trạng thái");
  // ô trống đầu tiên
  const t = all.terrain!;
  const i = t.occ.findIndex((v, k) => v < 0 && t.land[k] === 1);
  const x = i % t.w;
  const y = Math.floor(i / t.w);
  const ap = env.apply([{ a: "cmd", cmd: { k: "place", x, y, kind: KIND.BELT, dir: 0 } }]);
  assert.deepEqual(ap.checks, [{ ok: true, err: undefined }]);
  assert.equal(env.sim.entAt(x, y), -1, "chưa áp trước step");
  const r = env.step(1);
  assert.ok(r.results[0]?.ok);
  assert.ok(env.sim.entAt(x, y) >= 0);
  const big = new FactoryEnv();
  big.reset(0, { kind: "stress", modules: 600 });
  assert.throws(() => big.observe({ rect: { x0: 0, y0: 0, x1: 200, y1: 200 }, terrain: true }), /khung địa hình/);
  assert.ok(env.budget.observe > 3 && env.budget.apply === 1 && env.budget.step === 1);
});

test("API: gói chạy (lõi + luật + seed + nhật ký) phát lại ra CÙNG digest; khác nhật ký → khác digest; khác phiên bản → từ chối", () => {
  const env = new FactoryEnv();
  env.reset(5, { kind: "level", level: "first" });
  const acts: Action[] = [
    { a: "cmd", cmd: { k: "place", x: 1, y: 1, kind: KIND.BELT, dir: 0 } },
    { a: "cmd", cmd: { k: "place", x: 2, y: 1, kind: KIND.BELT, dir: 1 } },
  ];
  env.apply(acts);
  env.step(30);
  env.apply([{ a: "cmd", cmd: { k: "remove", x: 1, y: 1 } }]);
  env.step(200);
  const b = env.bundle();
  assert.equal(b.rules, RULES_HASH);
  assert.equal(b.log.length, 3);
  const r = replayBundle(JSON.parse(JSON.stringify(b)));
  assert.ok(r.ok, JSON.stringify(r));
  const bad = { ...b, log: b.log.slice(0, 2) };
  assert.equal(replayBundle(bad).ok, false);
  assert.match(replayBundle({ ...b, engine: "mn-core/0" }).why ?? "", /engine/);
});

test("bot mẫu (hợp đồng Thế giới mở): dựng tuyến bằng BFS trên quan sát, giao hàng, nhận + hoàn thành đơn; tất định; gói phát lại khớp", () => {
  const a = runContractBot(7, { kind: "world", size: 2048, preset: "peace" }, { ticks: 8 * 60 * TPS });
  console.log(`  bot seed 7: tuyến ${JSON.stringify(a.lines)} · giao cát ${a.delivered[ITEM.SAND]} vỏ ${a.delivered[ITEM.SHELL]} · đơn xong ${a.done} / quá hạn ${a.failed} · xu ${a.credits} · ${a.actions} hành động · ngân sách ${a.cost}`);
  assert.ok(a.lines.length >= 2, "ít nhất 2 tuyến");
  assert.ok(a.delivered[ITEM.SAND] + a.delivered[ITEM.SHELL] > 50, "giao hàng");
  assert.ok(a.done >= 1, "hoàn thành ít nhất một đơn");
  const b = runContractBot(7, { kind: "world", size: 2048, preset: "peace" }, { ticks: 8 * 60 * TPS });
  assert.equal(b.digest, a.digest, "cùng seed → cùng digest");
  const r = replayBundle(JSON.parse(JSON.stringify(a.bundle)));
  assert.ok(r.ok, JSON.stringify(r));
  const c = runContractBot(8, { kind: "world", size: 2048, preset: "peace" }, { ticks: 60 * TPS });
  assert.notEqual(c.digest, a.digest);
});

test("bot trên thế giới 4 096² khung cả thế giới (lõi theo trang): chạy được, phát lại khớp", () => {
  const a = runContractBot(11, { kind: "world", size: 4096, preset: "std", fullFrame: true }, { ticks: 3 * 60 * TPS });
  assert.ok(a.lines.length >= 1);
  assert.ok(replayBundle(a.bundle).ok);
});

test("CLI chạy lô: 2 seed trên 2 worker_threads → JSONL + gói; --replay gói → khớp (thoát 0)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mn-run-"));
  const root = path.join(__dirname, "..", "..");
  const out = path.join(dir, "runs.jsonl");
  const run = spawnSync(process.execPath, ["--no-experimental-strip-types", path.join(root, "scripts", "factory-run.mjs"), "--seeds", "3,4", "--ticks", "2400", "--workers", "2", "--out", out, "--bundles", dir], { encoding: "utf8", timeout: 240000 });
  assert.equal(run.status, 0, run.stderr);
  const rows = fs.readFileSync(out, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(rows.map((r) => r.seed).sort(), [3, 4]);
  for (const r of rows) assert.ok(typeof r.digest === "string" && r.digest.length === 16 && r.ticks >= 2400);
  const rep = spawnSync(process.execPath, ["--no-experimental-strip-types", path.join(root, "scripts", "factory-run.mjs"), "--replay", path.join(dir, "run-3.json")], { encoding: "utf8", timeout: 240000 });
  assert.equal(rep.status, 0, rep.stdout + rep.stderr);
  assert.equal(JSON.parse(rep.stdout.trim()).ok, true);
  fs.rmSync(dir, { recursive: true, force: true });
});
