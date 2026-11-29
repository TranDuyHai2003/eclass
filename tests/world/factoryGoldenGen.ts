/**
 * Sinh fixture vàng BỘ LUẬT 2 (tests/world/fixtures/factory/rs2-*.json) từ lõi hiện tại. Chỉ chạy khi CỐ Ý đổi luật
 * (ghi đè = đổi hợp đồng — phải nêu trong PLAN.md):
 *   CUSTOM_DATABASE_URL=postgresql://localhost:5432/none node --no-experimental-strip-types -r ./tests/setup/register.cjs tests/world/factoryGoldenGen.ts --write
 * Fixture bộ luật 1 (rs1-*) được ghi MỘT LẦN từ lõi giai đoạn 0 (commit 3346ade) và không bao giờ sinh lại.
 */
import * as fs from "fs";
import * as path from "path";
import { INS, ITEM, KIND, RECIPE, SPLIT_MODE, type Dir } from "@/lib/world/factory/defs";
import type { Command, LogEntry } from "@/lib/world/factory/sim";
import { buildGolden, replayLog, type Golden, type GoldenInit } from "@/lib/world/factory/golden";
import { fuzz2 } from "./factoryFuzz";

const OUT = path.join(__dirname, "fixtures", "factory");
/** công trình người chơi (sửa được bằng lệnh) */
const P = (x: number, y: number, kind: number, dir: number, p0 = 0, p1 = 0, p2 = 0): Command => ({ k: "place", x, y, kind: kind as never, dir: dir as Dir, p0, p1, p2 });
const row = (x0: number, x1: number, y: number, p0 = 0): Command[] => Array.from({ length: x1 - x0 + 1 }, (_, i) => P(x0 + i, y, KIND.BELT, 0, p0));

export function record(name: string, note: string, init: GoldenInit, log: LogEntry[], until: number, every: number): Golden {
  const sim = buildGolden(init);
  const checkpoints = [{ tick: 0, hash: sim.hash() }];
  replayLog(sim, log, until, (s) => {
    if (s.tick % every === 0) checkpoints.push({ tick: s.tick, hash: s.hash() });
  });
  return {
    format: "factory-golden/1",
    name,
    note,
    ruleset: 2,
    init,
    log: sim.log,
    checkpoints,
    final: { tick: sim.tick, hash: sim.hash(), itemsOnBelts: sim.itemsOnBelts(), itemsInside: sim.itemsInside(), lost: sim.lost },
  };
}

export function goldens2(): Golden[] {
  const out: Golden[] = [];
  for (const seed of [1, 42, 2026]) {
    const { init, cmds } = fuzz2(seed);
    out.push(record(`rs2-fuzz-${seed}`, `Bố cục ngẫu nhiên bộ luật 2 hạt ${seed} (mọi công trình mới, địa hình, lưới điện, lịch)`, init, cmds, 2400, 20));
  }
  // tay gắp: tranh món, lọc, tay dài, bộ chia giao cho tay, thả vào chỗ gộp
  out.push(
    record(
      "rs2-inserters",
      "Tay thường / lọc / dài, hai tay tranh một ô, bộ chia giao dịch với tay, tay thả vào chỗ gộp; gỡ tay đang mang",
      {
        W: 14,
        H: 9,
        ruleset: 2,
        setup: [
          P(0, 2, KIND.SOURCE, 0, ITEM.CRATE, 200 * 60),
          ...row(1, 2, 2),
          P(2, 1, KIND.INSERTER, 3),
          P(2, 0, KIND.SINK, 0),
          P(2, 3, KIND.INSERTER, 1, INS.FILTER, ITEM.CRATE),
          P(2, 4, KIND.SINK, 0),
          P(3, 2, KIND.SPLIT, 0),
          P(4, 2, KIND.INSERTER, 0),
          P(5, 2, KIND.BELT, 0),
          P(6, 2, KIND.BELT, 0),
          P(9, 2, KIND.SINK, 0),
          P(0, 5, KIND.SOURCE, 0, ITEM.SAND, 120 * 60),
          ...row(1, 10, 5),
          P(11, 5, KIND.SINK, 0),
          P(4, 7, KIND.CHEST, 3, 30),
          P(4, 6, KIND.INSERTER, 3),
          P(0, 8, KIND.SOURCE, 0, ITEM.CORE, 60 * 60),
          ...row(1, 3, 8),
          P(4, 8, KIND.BELT, 3),
        ],
      },
      [
        { tick: 300, cmd: { k: "place", x: 7, y: 2, kind: KIND.INSERTER, dir: 0, p0: INS.LONG } },
        { tick: 700, cmd: { k: "config", x: 2, y: 3, p1: ITEM.SAND } },
        { tick: 900, cmd: { k: "remove", x: 4, y: 2 } },
        { tick: 1000, cmd: { k: "place", x: 4, y: 2, kind: KIND.INSERTER, dir: 0 } },
        { tick: 1100, cmd: { k: "remove", x: 2, y: 1 } },
      ],
      1800,
      10,
    ),
  );
  // điện: brownout, mất điện, epoch giữa mẻ, cột nối / cắt
  out.push(
    record(
      "rs2-power",
      "Hai lò ép + máy dán trên lưới 80 W; gió theo lịch 80 → 40 → 0 → 80; thêm guồng 40 W; cắt cột",
      {
        W: 16,
        H: 8,
        ruleset: 2,
        gridPower: true,
        script: [
          { tick: 400, cmd: { k: "param", x: 5, y: 2, p0: 40 } },
          { tick: 700, cmd: { k: "param", x: 5, y: 2, p0: 0 } },
          { tick: 740, cmd: { k: "param", x: 5, y: 2, p0: 80 } },
        ],
        setup: [
          P(5, 4, KIND.POLE, 0),
          P(5, 2, KIND.GEN, 0, 80),
          P(4, 5, KIND.SOURCE, 3, ITEM.SAND, 60 * 60),
          P(4, 4, KIND.MACHINE, 3, RECIPE.PRESS),
          P(4, 3, KIND.SINK, 0),
          P(6, 5, KIND.SOURCE, 3, ITEM.SAND, 60 * 60),
          P(6, 4, KIND.MACHINE, 3, RECIPE.PRESS),
          P(6, 3, KIND.SINK, 0),
          P(11, 4, KIND.POLE, 0),
          P(10, 5, KIND.SOURCE, 3, ITEM.CORE, 60 * 60),
          P(9, 4, KIND.SOURCE, 0, ITEM.SHELL, 30 * 60),
          P(10, 4, KIND.MACHINE, 3, RECIPE.SEAL),
          P(10, 3, KIND.SINK, 0),
        ],
      },
      [
        { tick: 1000, cmd: { k: "place", x: 12, y: 3, kind: KIND.GEN, dir: 0, p0: 40 } },
        { tick: 1300, cmd: { k: "remove", x: 11, y: 4 } },
        { tick: 1500, cmd: { k: "place", x: 11, y: 4, kind: KIND.POLE, dir: 0 } },
      ],
      2000,
      10,
    ),
  );
  // hầm / cầu + địa hình + băng nhanh
  const terrain: [number, number, number, number][] = [];
  const W = 20;
  // hàng 0–3: sông (x = 7..10) giữa bờ Tây H0 và bờ Đông H1 → cầu chênh một bậc; hàng 4–7: vai đá H2 (x = 7..10) → hầm
  for (let y = 0; y < 8; y++) for (let x = 7; x <= 10; x++) terrain.push(y < 4 ? [y * W + x, 0, 1, 0] : [y * W + x, 2, 0, 0]);
  for (let y = 0; y < 4; y++) for (let x = 11; x < W; x++) terrain.push([y * W + x, 1, 0, 0]);
  terrain.sort((a, b) => a[0] - b[0]);
  out.push(
    record(
      "rs2-crossings",
      "Cầu qua nước (chênh 1 bậc), hầm dưới vai đá, băng nhanh, ranh giới tốc độ; gỡ cặp đang chứa hàng rồi đặt lại",
      {
        W,
        H: 8,
        ruleset: 2,
        terrain,
        setup: [
          P(0, 1, KIND.SOURCE, 0, ITEM.CRATE, 600 * 60),
          ...row(1, 5, 1, 1),
          { k: "pair", x: 6, y: 1, kind: KIND.BRIDGE, dir: 0, len: 5, locked: true },
          ...row(12, 18, 1),
          P(19, 1, KIND.SINK, 0),
          P(0, 5, KIND.SOURCE, 0, ITEM.SAND, 180 * 60),
          ...row(1, 5, 5),
          ...row(12, 18, 5),
          P(19, 5, KIND.SINK, 0),
        ],
      },
      [
        { tick: 1, cmd: { k: "pair", x: 6, y: 5, kind: KIND.TUNNEL, dir: 0, len: 5 } },
        { tick: 700, cmd: { k: "remove", x: 11, y: 5 } },
        { tick: 701, cmd: { k: "remove", x: 12, y: 5 } },
        { tick: 900, cmd: { k: "pair", x: 6, y: 5, kind: KIND.TUNNEL, dir: 0, len: 5 } },
        { tick: 900, cmd: { k: "place", x: 12, y: 5, kind: KIND.BELT, dir: 0, p0: 1 } },
        { tick: 1100, cmd: { k: "place", x: 3, y: 1, kind: KIND.BELT, dir: 0, p0: 0 } },
      ],
      1600,
      10,
    ),
  );
  // lịch: nguồn xung, kho, bến theo vé; bộ chia ưu tiên / lọc; đồng sản phẩm
  const phases = Array.from({ length: 24 }, (_, i) => 1 + 10 * i);
  const tickets = Array.from({ length: 24 }, (_, i) => 5 + 20 * i);
  out.push(
    record(
      "rs2-schedules",
      "Màn 7 (nguồn xung 24 / 480 tick → kho → bến vé), bộ chia ưu tiên 42 → 15 / 27, bộ chia lọc, máy tách vỏ (đồng sản phẩm) bị chặn đầu ra phụ",
      {
        W: 12,
        H: 12,
        ruleset: 2,
        scheds: [
          { period: 480, phases },
          { period: 480, phases: tickets },
        ],
        setup: [
          P(1, 1, KIND.SOURCE, 0, ITEM.CRATE, 0, 1),
          P(2, 1, KIND.CHEST, 0, 24),
          P(3, 1, KIND.SINK, 0, 0, 0, 2),
          P(0, 5, KIND.SOURCE, 0, ITEM.SAND, 42 * 60),
          P(1, 5, KIND.BELT, 0),
          P(2, 5, KIND.SPLIT, 0, SPLIT_MODE.PRIORITY, 1),
          P(3, 5, KIND.MACHINE, 0, RECIPE.PRESS),
          P(4, 5, KIND.SPLIT, 0, SPLIT_MODE.FILTER, ITEM.CORE * 4 + 1),
          P(5, 5, KIND.SINK, 0),
          P(4, 4, KIND.SINK, 0),
          P(2, 4, KIND.BELT, 3),
          P(2, 3, KIND.SINK, 0),
          P(0, 9, KIND.SOURCE, 0, ITEM.SHELL, 60 * 60),
          P(1, 9, KIND.MACHINE, 0, RECIPE.CRACK),
          P(2, 9, KIND.SINK, 0),
        ],
      },
      [
        { tick: 1200, cmd: { k: "place", x: 1, y: 10, kind: KIND.SINK, dir: 0 } },
        { tick: 1500, cmd: { k: "config", x: 2, y: 5, p0: SPLIT_MODE.RR, p1: 0 } },
      ],
      2400,
      20,
    ),
  );
  return out;
}

if (process.argv.includes("--write"))
  for (const g of goldens2()) {
    fs.writeFileSync(path.join(OUT, `${g.name}.json`), JSON.stringify(g));
    console.log(g.name, g.log.length, "lệnh", g.checkpoints.length, "mốc", g.final);
  }
