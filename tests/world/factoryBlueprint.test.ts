/**
 * Bản thiết kế (MN1.…) + bản lưu (MNSV1.…): khứ hồi tất định, xoay (4 lần = nguyên bản, cặp hầm / cầu đi theo), dán NGUYÊN TỬ
 * (một ô bị chiếm → không đặt gì), dán qua phòng co-op, chuỗi hỏng bị từ chối, bản lưu khứ hồi + nâng cấp v0 + kiểm tổng.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { KIND, SPLIT_MODE } from "@/lib/world/factory/defs";
import type { Command } from "@/lib/world/factory/sim";
import { LEVEL_BY_ID, makeSim } from "@/lib/world/factory/levels";
import { LEVELS2, buildSim } from "@/lib/world/factory/levels2";
import { layoutCommands } from "@/lib/world/factory/grading";
import { simDigest } from "@/lib/world/factory/canon";
import { BP_PREFIX, blueprintCommands, capture, decodeBlueprint, encodeBlueprint, entsOfSim, pasteCommand, rotateBlueprint, type Blueprint } from "@/lib/world/factory/blueprint";
import { cleanLayout, exportSave, importSave, migrateSave, saveBytes, saveFromBytes, type FactorySave } from "@/lib/world/factory/save";
import { FactoryRoom, actorKey } from "@/lib/world/factory/room";

/** bố cục tham chiếu có hầm / cầu (bộ luật 2) */
const withPair = LEVELS2.find((l) => l.refs.some((r) => r.layout.some((c) => c.k === "pair")))!;
const pairRef = withPair.refs.find((r) => r.layout.some((c) => c.k === "pair"))!;

function built() {
  const sim = buildSim(withPair);
  for (const c of pairRef.layout) assert.ok(sim.setup(c).ok);
  return sim;
}

test("chụp khung → chuỗi MN1 tất định → giải → cùng bố cục (cả cặp hầm / cầu, cấu hình tay lọc / bộ chia)", () => {
  const sim = built();
  const bp = capture(entsOfSim(sim), 0, 0, sim.W - 1, sim.H - 1, 2)!;
  assert.ok(bp.recs.some((r) => r.len !== undefined), "có cặp");
  assert.ok(!bp.recs.some((r) => r.kind === KIND.SOURCE || r.kind === KIND.SINK), "không lấy công trình khoá của màn");
  const s = encodeBlueprint(bp);
  assert.ok(s.startsWith(BP_PREFIX));
  assert.equal(encodeBlueprint(bp), s, "tất định");
  const d = decodeBlueprint(s);
  assert.ok(d.ok);
  assert.deepEqual(d.bp, { ruleset: bp.ruleset, W: bp.W, H: bp.H, recs: bp.recs });
  assert.ok(bp.ox !== undefined && bp.oy !== undefined, "gốc lúc chụp");
  // dán lại vào màn trống đúng gốc → cùng bố cục người chơi
  const ox = Math.min(...pairRef.layout.map((c) => (c as { x: number }).x));
  const oy = Math.min(...pairRef.layout.map((c) => (c as { y: number }).y));
  const fresh = buildSim(withPair);
  fresh.enqueue(pasteCommand(d.bp, ox, oy));
  fresh.step();
  assert.equal(fresh.lastResults[0].ok, true, `dán: ${fresh.lastResults[0].err} @${fresh.lastResults[0].at}`);
  const want = buildSim(withPair);
  for (const c of pairRef.layout) want.setup(c);
  want.step();
  assert.deepEqual(layoutCommands(fresh), layoutCommands(want));
  // gọn: ~≤ 6 byte / công trình
  assert.ok(s.length < 20 + bp.recs.length * 8, `${s.length} ký tự / ${bp.recs.length} công trình`);
});

test("xoay: 4 lần = nguyên bản; 1 lần đổi khung W×H, hướng +1, ô (x,y) → (H−1−y, x); cặp đổi trục; cấu hình tương đối giữ nguyên", () => {
  const bp: Blueprint = {
    ruleset: 2,
    W: 4,
    H: 3,
    recs: [
      { x: 0, y: 0, kind: KIND.BELT, dir: 0, p0: 0, p1: 0 },
      { x: 3, y: 0, kind: KIND.SPLIT, dir: 1, p0: SPLIT_MODE.PRIORITY, p1: 2 },
      { x: 0, y: 2, kind: KIND.TUNNEL, dir: 0, p0: 0, p1: 0, len: 3 },
    ],
  };
  assert.deepEqual(rotateBlueprint(bp, 4), { ...bp, recs: [...bp.recs].sort((a, b) => a.y - b.y || a.x - b.x) });
  const r = rotateBlueprint(bp, 1);
  assert.deepEqual([r.W, r.H], [3, 4]);
  const at = (x: number, y: number) => r.recs.find((q) => q.x === x && q.y === y);
  assert.equal(at(2, 0)?.dir, 1, "băng (0,0) hướng Đông → (2,0) hướng Nam");
  assert.deepEqual([at(2, 3)?.kind, at(2, 3)?.dir, at(2, 3)?.p1], [KIND.SPLIT, 2, 2], "bộ chia giữ ưu tiên 'phải' (tương đối)");
  const t = at(0, 0)!;
  assert.deepEqual([t.kind, t.dir, t.len], [KIND.TUNNEL, 1, 3], "hầm (0,2)→Đông thành (0,0)→Nam");
  // mã hoá chuỗi xoay vẫn giải được + miệng ra nằm trong khung
  assert.ok(decodeBlueprint(encodeBlueprint(r)).ok);
  // xoay rồi dán vào màn thật vẫn hợp lệ ở chỗ trống đủ rộng
  const sim = built();
  const cap = capture(entsOfSim(sim), 0, 0, sim.W - 1, sim.H - 1, 2)!;
  for (let q = 0; q < 4; q++) {
    const rr = rotateBlueprint(cap, q);
    assert.equal(rr.recs.length, cap.recs.length);
    assert.ok(rr.recs.every((x) => x.x >= 0 && x.y >= 0 && x.x < rr.W && x.y < rr.H));
  }
});

test("dán NGUYÊN TỬ: một ô bị chiếm → không đặt gì (digest như cũ), lỗi chỉ đúng lệnh con; dán qua phòng co-op cũng vậy", () => {
  const spec = LEVEL_BY_ID.sandbox;
  const bp = capture(
    [3, 4, 5, 6].map((x) => ({ x, y: 5, kind: KIND.BELT, dir: 0, p0: 0, p1: 0, locked: false })),
    0,
    0,
    20,
    20,
    1,
  )!;
  const sim = makeSim(spec);
  sim.setup({ k: "place", x: 8, y: 7, kind: KIND.SPLIT, dir: 0 });
  sim.step();
  const before = simDigest(makeSim(spec));
  void before;
  const d0 = simDigest(sim);
  sim.enqueue(pasteCommand(bp, 6, 7));
  sim.step();
  assert.deepEqual([sim.lastResults[0].ok, sim.lastResults[0].at], [false, 2]);
  const ref = makeSim(spec);
  ref.setup({ k: "place", x: 8, y: 7, kind: KIND.SPLIT, dir: 0 });
  ref.step();
  ref.step();
  assert.equal(simDigest(sim), simDigest(ref), "không đổi gì");
  assert.notEqual(d0, simDigest(sim));
  // phòng co-op: tin { k: "bp", s, x, y, r } → máy chủ giải + xoay + batch nguyên tử
  const room = new FactoryRoom({ key: "sandbox|BP", level: "sandbox", code: "BP" });
  const A = actorKey("a");
  room.join(A, "A", 0, "k");
  room.sim.setup({ k: "place", x: 8, y: 7, kind: KIND.SPLIT, dir: 0 });
  const s = encodeBlueprint(bp);
  assert.equal(room.submit(A, { cs: 1, b: 0, c: { k: "bp", s, x: 6, y: 7, r: 0 } }, 0), null);
  const out = room.step();
  assert.deepEqual([out.rec!.recs[0].ok, out.rec!.recs[0].at, room.rev], [false, 2, 0]);
  assert.equal(room.submit(A, { cs: 2, b: 0, c: { k: "bp", s, x: 2, y: 9, r: 1 } }, 0), null);
  const ok = room.step().rec!.recs[0];
  assert.deepEqual([ok.ok, ok.n], [true, 4]);
  // xoay 1 lần: dọc xuống
  for (let y = 9; y < 13; y++) assert.equal(room.sim.dir[room.sim.cell[room.sim.idx(2, y)]], 1);
  // bản thiết kế bộ luật khác / hỏng → 'ruleset' / 'bp'
  const rs2 = encodeBlueprint({ ...bp, ruleset: 2 });
  assert.equal(room.submit(A, { cs: 3, b: 0, c: { k: "bp", s: rs2, x: 2, y: 2, r: 0 } }, 0)?.e, "ruleset");
  assert.equal(room.submit(A, { cs: 4, b: 0, c: { k: "bp", s: s.slice(0, -3), x: 2, y: 2, r: 0 } }, 0)?.e, "bp");
});

test("chuỗi bản thiết kế hỏng bị từ chối: sai tiền tố, base64 lạ, CRC, phiên bản, loại cấm, quá lớn", () => {
  const bp = capture([{ x: 1, y: 1, kind: KIND.BELT, dir: 0, p0: 0, p1: 0, locked: false }], 0, 0, 5, 5, 1)!;
  const s = encodeBlueprint(bp);
  assert.deepEqual(decodeBlueprint("XX1." + s.slice(4)), { ok: false, err: "prefix" });
  assert.deepEqual(decodeBlueprint(s + "$"), { ok: false, err: "base64" });
  const flip = s.slice(0, 6) + (s[6] === "A" ? "B" : "A") + s.slice(7);
  assert.equal((decodeBlueprint(flip) as { err: string }).err, "crc");
  assert.deepEqual(decodeBlueprint(BP_PREFIX + "x".repeat(600 * 1024)), { ok: false, err: "size" });
  assert.throws(() => encodeBlueprint({ ruleset: 1, W: 600, H: 1, recs: [] }));
  // nguồn / bến (loại của màn) không vào được bản thiết kế
  const src = capture([{ x: 1, y: 1, kind: KIND.SOURCE, dir: 0, p0: 1, p1: 1, locked: false }], 0, 0, 5, 5, 1);
  assert.equal(src, null);
  // lệnh dán theo thứ tự ô
  const cmds = blueprintCommands(rotateBlueprint(bp, 0), 10, 10);
  assert.deepEqual(cmds, [{ k: "place", x: 10, y: 10, kind: KIND.BELT, dir: 0 }] as Command[]);
});

test("bản lưu: khứ hồi byte + tệp xuất (CRC), nâng cấp v0 (JSON thô), lọc lệnh rác, hỏng → null", () => {
  const sim = built();
  // bản lưu chuẩn hoá lệnh (bỏ p0 / p1 / p2 = 0) — cùng nghĩa với layoutCommands
  const s: FactorySave = { v: 1, level: withPair.id, mode: "main", ruleset: 2, at: 1764400000000, tick: sim.tick, layout: cleanLayout(layoutCommands(sim)) };
  assert.equal(s.layout.length, layoutCommands(sim).length);
  const b = saveBytes(s);
  assert.deepEqual(saveFromBytes(b), s);
  const file = exportSave(s);
  assert.ok(file.startsWith("MNSV1."));
  assert.deepEqual(importSave(file), s);
  const bad = new Uint8Array(b);
  bad[5] ^= 1;
  assert.equal(saveFromBytes(bad), null);
  assert.equal(importSave(file.slice(0, -4) + "AAAA"), null);
  // v0: { level, layout } thô
  const v0 = importSave(JSON.stringify({ level: "sandbox", layout: [{ k: "place", x: 2, y: 3, kind: KIND.BELT, dir: 1 }, { k: "param", x: 1, y: 3, p1: 9 }, { k: "place", x: "1", y: 0, kind: 1, dir: 0 }] }));
  assert.deepEqual(v0, { v: 1, level: "sandbox", mode: "main", ruleset: 1, at: 0, tick: 0, layout: [{ k: "place", x: 2, y: 3, kind: KIND.BELT, dir: 1 }] });
  assert.equal(migrateSave({ v: 9, level: "x", layout: [] }), null, "phiên bản lạ");
  assert.equal(migrateSave({ v: 1, level: "../../etc", layout: [] }), null, "id màn lạ");
  // áp bản lưu vào màn hiện hành = bố cục cũ
  const re = buildSim(withPair);
  for (const c of importSave(file)!.layout) re.setup(c);
  re.step();
  const want = buildSim(withPair);
  for (const c of pairRef.layout) want.setup(c);
  want.step();
  assert.deepEqual(layoutCommands(re), layoutCommands(want));
});
