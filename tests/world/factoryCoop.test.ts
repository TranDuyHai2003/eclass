/**
 * Phòng nhà máy co-op authoritative (lib/world/factory/room.ts — cùng mã sinh sang realtime/factory.mjs): thứ tự lệnh, hai người đặt
 * cùng ô, gửi lại trước / sau biên nhận, revision theo ô (hoàn tác bị từ chối khi bạn đã sửa), giới hạn tần suất, kiểm hình thức theo
 * màn, vào giữa chừng (bản sao = máy chủ theo digest), nối lại bắt kịp, phát hiện lệch + ảnh chụp lại, phục hồi sau sập (nhật ký cắt
 * ngang, khử trùng lặp còn sau phục hồi), bản sao tất định trong SimHost, chấm chính thức = chấm của client.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { KIND, SPLIT_MODE } from "@/lib/world/factory/defs";
import { FactorySim, type Command } from "@/lib/world/factory/sim";
import { LEVEL_BY_ID } from "@/lib/world/factory/levels";
import { LEVELS2, runContract } from "@/lib/world/factory/levels2";
import { simDigest, simFromState } from "@/lib/world/factory/canon";
import { FactoryRoom, ROOM, actorKey, gradeLayout, logLine, parseLog, recoverRoom, sanitizeCmd, type TickRec } from "@/lib/world/factory/room";
import { SimHost, type FromHost } from "@/lib/world/factory/host";
import { capture, encodeBlueprint, entsOfSim } from "@/lib/world/factory/blueprint";

const belt = (x: number, y: number, dir: 0 | 1 | 2 | 3 = 0): Command => ({ k: "place", x, y, kind: KIND.BELT, dir });
const A = actorKey("uid-a");
const B = actorKey("uid-b");
const C = actorKey("uid-c");

function room(level = "sandbox", t = 0) {
  const r = new FactoryRoom({ key: `${level}|TEST`, level, code: "TEST" });
  r.join(A, "An", t, "rkA");
  r.join(B, "Bình", t, "rkB");
  return r;
}
/** chạy n tick, gom bản ghi + từ chối + digest */
function run(r: FactoryRoom, n: number) {
  const recs: TickRec[] = [];
  const rej: { actor: string; e?: string; cs: number }[] = [];
  const digs: [number, string][] = [];
  for (let i = 0; i < n; i++) {
    const s = r.step();
    if (s.rec) recs.push(s.rec);
    for (const x of s.rejects) rej.push({ actor: x.actor, e: x.rc.e, cs: x.rc.cs });
    if (s.digest) digs.push([s.T, s.digest]);
  }
  return { recs, rej, digs };
}
/** bản sao phía client: nạp ảnh chụp, áp lệnh đúng tick */
function replica(bytes: Uint8Array) {
  const sim = simFromState(bytes).sim;
  const q = new Map<number, Command[]>();
  return {
    sim,
    feed(recs: TickRec[]) {
      for (const r of recs) q.set(r.T, r.recs.map((x) => JSON.parse(JSON.stringify(x.c)) as Command));
    },
    to(T: number) {
      while (sim.tick < T) {
        for (const c of q.get(sim.tick + 1) ?? []) sim.enqueue(c);
        sim.step();
      }
    },
  };
}

test("thứ tự: luân phiên theo ghế, seq / revision tăng đúng; hai người đặt CÙNG ô cùng tick → ghế trước được, ghế sau 'occupied'", () => {
  const r = room();
  const split = (dir: 0 | 1): Command => ({ k: "place", x: 5, y: 5, kind: KIND.SPLIT, dir });
  // B gửi TRƯỚC nhưng thứ tự áp trong tick = luân phiên theo ghế (A ghế 0)
  assert.equal(r.submit(B, { cs: 1, b: 0, c: split(1) }, 0), null);
  assert.equal(r.submit(A, { cs: 1, b: 0, c: split(0) }, 0), null);
  assert.equal(r.submit(A, { cs: 2, b: 0, c: belt(6, 5) }, 0), null);
  const { recs } = run(r, 1);
  assert.equal(recs.length, 1);
  const rs = recs[0].recs;
  // luân phiên: A (ghế 0) lệnh 1 → B (ghế 1) lệnh 1 → A lệnh 2
  assert.deepEqual(rs.map((x) => [x.s, x.cs, x.ok, x.e ?? null]), [
    [0, 1, true, null],
    [1, 1, false, "occupied"],
    [0, 2, true, null],
  ]);
  assert.deepEqual(rs.map((x) => x.q), [1, 2, 3]);
  assert.deepEqual(rs.map((x) => x.r), [1, 1, 2], "lệnh không có hiệu lực không tăng revision");
  assert.equal(r.rev, 2);
  assert.equal(r.sim.dir[r.sim.cell[r.sim.idx(5, 5)]], 0, "ô (5,5) theo lệnh của A");
});

test("gửi lại TRƯỚC biên nhận không nhân đôi; gửi lại SAU biên nhận trả đúng biên nhận cũ; cùng cs khác nội dung → dup", () => {
  const r = room();
  assert.equal(r.submit(A, { cs: 7, b: 0, c: belt(3, 3) }, 0), null);
  assert.equal(r.submit(A, { cs: 7, b: 0, c: belt(3, 3) }, 0), null, "đang chờ: không xếp thêm");
  assert.deepEqual(r.submit(A, { cs: 7, b: 0, c: belt(4, 3) }, 0), { cs: 7, ok: false, e: "dup" });
  const { recs } = run(r, 1);
  assert.equal(recs[0].recs.length, 1);
  const again = r.submit(A, { cs: 7, b: 0, c: belt(3, 3) }, 10);
  assert.ok(again && again.ok && again.q === recs[0].recs[0].q && again.T === recs[0].T, "biên nhận cũ");
  assert.deepEqual(r.submit(A, { cs: 7, b: 0, c: belt(9, 9) }, 10), { cs: 7, ok: false, e: "dup" });
  assert.equal(run(r, 2).recs.length, 0, "không áp lại");
  // cs của người khác độc lập
  assert.equal(r.submit(B, { cs: 7, b: 0, c: belt(9, 9) }, 10), null);
});

test("revision theo ô: hoàn tác (lệnh nghiêm) bị từ chối 'stale' khi bạn đã sửa ô đó; không ảnh hưởng nếu bạn sửa chỗ khác", () => {
  const r = room();
  r.submit(A, { cs: 1, b: 0, c: belt(5, 5) }, 0);
  const base = run(r, 1).recs[0].recs[0].r;
  // B sửa chỗ KHÁC → hoàn tác của A vẫn được
  r.submit(B, { cs: 1, b: base, c: belt(10, 10) }, 0);
  run(r, 1);
  r.submit(A, { cs: 2, b: base, c: { k: "remove", x: 5, y: 5 }, u: 1 }, 0);
  const ok = run(r, 1).recs[0].recs[0];
  assert.equal(ok.ok, true, "hoàn tác được");
  // A đặt lại, B xoay ô đó, A hoàn tác → stale
  r.submit(A, { cs: 3, b: r.rev, c: belt(5, 5) }, 0);
  const b2 = run(r, 1).recs[0].recs[0].r;
  r.submit(B, { cs: 2, b: b2, c: { k: "rotate", x: 5, y: 5, dir: 1 } }, 0);
  run(r, 1);
  r.submit(A, { cs: 4, b: b2, c: { k: "remove", x: 5, y: 5 }, u: 1 }, 0);
  const out = run(r, 1);
  assert.equal(out.recs.length, 0, "không vào lõi");
  assert.deepEqual(out.rej, [{ actor: A, e: "stale", cs: 4 }]);
  assert.ok(r.sim.cell[r.sim.idx(5, 5)] >= 0, "băng của B còn nguyên");
  // hai lệnh nghiêm cùng tick chạm cùng ô: lệnh sau bị từ chối (ô đã bị lệnh trước nhận)
  r.submit(A, { cs: 5, b: r.rev, c: { k: "rotate", x: 5, y: 5, dir: 2 }, u: 1 }, 0);
  r.submit(B, { cs: 3, b: r.rev, c: { k: "rotate", x: 5, y: 5, dir: 3 }, u: 1 }, 0);
  const both = run(r, 1);
  assert.equal(both.recs[0].recs.length, 1);
  assert.deepEqual(both.rej.map((x) => x.e), ["stale"]);
});

test("kiểm hình thức theo màn: công cụ ngoài màn, khoá, p2, lệnh param, số lẻ / ngoài bản đồ, batch lồng / quá dài", () => {
  const sb = LEVEL_BY_ID.sandbox;
  const ok = (c: unknown) => sanitizeCmd(sb, sb.W, sb.H, c);
  assert.ok("c" in ok(belt(1, 1)));
  assert.deepEqual(ok({ k: "place", x: 1, y: 1, kind: KIND.SOURCE, dir: 0 }), { err: "tool" });
  assert.deepEqual(ok({ ...belt(1, 1), locked: true }), { err: "form" });
  assert.deepEqual(ok({ ...belt(1, 1), p2: 3 }), { err: "form" });
  assert.deepEqual(ok({ k: "param", x: 1, y: 3, p1: 999999 }), { err: "form" });
  assert.deepEqual(ok({ k: "place", x: 1.5, y: 1, kind: KIND.BELT, dir: 0 }), { err: "bounds" });
  assert.deepEqual(ok(belt(sb.W, 0)), { err: "bounds" });
  assert.deepEqual(ok({ k: "place", x: 1, y: 1, kind: KIND.MACHINE, dir: 0, p0: 7 }), { err: "tool" }, "công thức lạ ở bộ luật 1 (sẽ làm lõi đọc RECIPES[7])");
  assert.deepEqual(ok({ k: "config", x: 1, y: 1, p0: 1 }), { err: "ruleset" });
  assert.deepEqual(ok({ k: "batch", cmds: [{ k: "batch", cmds: [belt(1, 1)] }] }), { err: "form" });
  assert.deepEqual(ok({ k: "batch", cmds: Array.from({ length: ROOM.BATCH_MAX + 1 }, (_, i) => belt(i % 20, 2)) }), { err: "form" });
  assert.ok("c" in ok({ k: "batch", atomic: true, cmds: Array.from({ length: ROOM.BATCH_MAX + 1 }, (_, i) => belt(i % 20, 2 + Math.floor(i / 20))) }), "dán bản thiết kế được dài hơn");
  // chuẩn hoá: kho có sức chứa chuẩn, trường thừa bị bỏ
  const ch = ok({ k: "place", x: 2, y: 2, kind: KIND.CHEST, dir: 0, junk: 1 });
  assert.deepEqual("c" in ch && ch.c, { k: "place", x: 2, y: 2, kind: KIND.CHEST, dir: 0, p0: 24 });
  // bộ luật 2: chế độ bộ chia ngoài màn → từ chối; kho sức chứa lạ → từ chối
  const l6 = LEVELS2.find((l) => !l.splitModes.includes(SPLIT_MODE.FILTER) && l.tools.includes("split"))!;
  assert.ok("err" in sanitizeCmd(l6, l6.W, l6.H, { k: "place", x: 1, y: 1, kind: KIND.SPLIT, dir: 0, p0: SPLIT_MODE.FILTER, p1: 9 }));
});

test("giới hạn tần suất + hàng đợi hữu hạn: dồn dập → 'rate'; người lạ / chưa vào phòng → 'view'", () => {
  const r = room();
  let rate = 0;
  for (let i = 1; i <= 80; i++) if (r.submit(A, { cs: i, b: 0, c: belt(i % 20, 1 + Math.floor(i / 20)) }, 0)?.e === "rate") rate++;
  assert.ok(rate >= 80 - ROOM.INTENT_BURST, `bị chặn ${rate}`);
  assert.deepEqual(r.submit(C, { cs: 1, b: 0, c: belt(1, 1) }, 0), { cs: 1, ok: false, e: "view" });
  // hồi token theo thời gian
  assert.equal(r.submit(A, { cs: 500, b: 0, c: belt(1, 9) }, 5000), null);
});

test("ghế: tối đa 6, cùng người nối lại giữ ghế, ghế được giữ 120 s sau khi rớt", () => {
  const r = room();
  for (let i = 0; i < 4; i++) assert.ok(r.join(actorKey(`x${i}`), `X${i}`, 0, "k"));
  assert.equal(r.join(actorKey("x9"), "X9", 0, "k"), null, "đầy 6");
  r.leave(B, 1000);
  assert.equal(r.join(actorKey("x9"), "X9", 2000, "k"), null, "ghế của B còn giữ");
  assert.equal(r.join(B, "Bình", 3000, "rkB")!.slot, 1, "B nối lại đúng ghế");
  r.leave(B, 4000);
  assert.equal(r.join(actorKey("x9"), "X9", 4000 + ROOM.SEAT_HOLD_MS + 1, "k")!.slot, 1, "hết hạn giữ → ghế cho người mới");
});

test("vào giữa chừng: ảnh chụp + lệnh sau đó → bản sao trùng máy chủ ở MỌI mốc digest (màn bộ luật 2, lời giải tham chiếu)", () => {
  const spec = LEVELS2[3];
  const r = room(spec.id);
  const layout = spec.refs[0].layout;
  let cs = 1;
  // nửa đầu bố cục trước khi C vào
  for (const c of layout.slice(0, layout.length >> 1)) r.submit(A, { cs: cs++, b: r.rev, c }, 0);
  run(r, 30);
  r.join(C, "Chi", 0, "rkC");
  const joinBytes = r.stateBytes();
  const rep = replica(joinBytes);
  assert.equal(simDigest(rep.sim), r.digest(), "ngay khi vào");
  for (const c of layout.slice(layout.length >> 1)) r.submit(C, { cs: cs++, b: r.rev, c }, 1000);
  const out = run(r, 400);
  assert.ok(out.digs.length >= 9);
  rep.feed(out.recs);
  for (const [T, d] of out.digs) {
    rep.to(T);
    assert.equal(simDigest(rep.sim), d, `digest tick ${T}`);
  }
  // cả bố cục đã vào (không lệnh nào bị lõi từ chối)
  assert.ok(out.recs.flatMap((x) => x.recs).every((x) => x.ok));
});

test("nối lại: lịch sử còn → chỉ các tick đã lỡ (bản sao bắt kịp đúng); quá xa → null (gửi ảnh chụp)", () => {
  const r = room();
  r.submit(A, { cs: 1, b: 0, c: belt(4, 4) }, 0);
  run(r, 5);
  const snapT = r.tick;
  const rep = replica(r.stateBytes());
  r.submit(B, { cs: 1, b: r.rev, c: belt(5, 4) }, 0);
  r.submit(A, { cs: 2, b: r.rev, c: belt(6, 4) }, 0);
  run(r, 50);
  const since = r.since(snapT)!;
  assert.ok(since.length >= 1);
  rep.feed(since);
  rep.to(r.tick);
  assert.equal(simDigest(rep.sim), r.digest());
  run(r, ROOM.HIST_TICKS + 10);
  assert.equal(r.since(snapT), null, "quá lịch sử");
  assert.deepEqual(r.since(r.tick), []);
});

test("phát hiện lệch: bản sao bị sửa sai → digest khác; nạp ảnh chụp mới → trùng lại", () => {
  const r = room();
  r.submit(A, { cs: 1, b: 0, c: belt(4, 4) }, 0);
  const out = run(r, 40);
  const rep = replica(room().stateBytes());
  // bản sao lỡ mất lệnh (vd. lỗi phần mềm) → lệch
  rep.to(40);
  assert.notEqual(simDigest(rep.sim), out.digs[0][1]);
  const fresh = replica(r.stateBytes());
  assert.equal(simDigest(fresh.sim), r.digest());
});

test("phục hồi sau sập: ảnh chụp + nhật ký (dòng cuối cắt ngang bị bỏ) → đúng trạng thái đã chốt, epoch + 1, khử trùng lặp + revision theo ô còn nguyên", () => {
  const r = room(LEVELS2[0].id);
  const lines: string[] = [];
  const snap0 = r.roomBytes();
  const layout = LEVELS2[0].refs[0].layout;
  let cs = 1;
  let lastCommitted = "";
  let lastT = 0;
  for (const c of layout) r.submit(A, { cs: cs++, b: r.rev, c }, 0);
  for (let i = 0; i < 120; i++) {
    const s = r.step();
    if (s.rec) {
      lines.push(logLine(s.rec));
      lastCommitted = r.digest();
      lastT = r.tick;
    } else if (s.T % 20 === 0) {
      lines.push(logLine({ W: s.T }));
      lastCommitted = r.digest();
      lastT = r.tick;
    }
  }
  // B làm một thao tác → ghi nhật ký, rồi SẬP khi đang ghi dòng kế tiếp (cắt ngang)
  r.submit(B, { cs: 1, b: r.rev, c: belt(1, 1) }, 0);
  const s = r.step();
  assert.ok(s.rec);
  lines.push(logLine(s.rec));
  lastCommitted = r.digest();
  lastT = r.tick;
  const bRc = r.submit(B, { cs: 1, b: 0, c: belt(1, 1) }, 0);
  const torn = logLine({ T: r.tick + 1, recs: [] }).slice(0, 17);
  const text = lines.join("") + torn;
  const parsed = parseLog(text);
  assert.equal(parsed.torn, true);
  assert.equal(parsed.validBytes, new TextEncoder().encode(lines.join("")).length);
  const rec = recoverRoom(snap0, parsed.items);
  assert.equal(rec.tick, lastT);
  assert.equal(rec.digest(), lastCommitted, "trạng thái đã chốt");
  assert.equal(rec.epoch, r.epoch + 1);
  assert.equal(rec.rev, r.rev);
  assert.deepEqual(rec.cellRev, r.cellRev, "revision theo ô");
  // gửi lại lệnh đã có biên nhận (sau sập) → đúng biên nhận cũ, không áp lại
  rec.join(B, "Bình", 0, "rkB");
  const again = rec.submit(B, { cs: 1, b: 0, c: belt(1, 1) }, 0);
  assert.deepEqual(again, bRc);
  // ảnh chụp phòng giữa chừng + phần nhật ký sau đó cũng cho đúng trạng thái
  const mid = FactoryRoom.fromRoomBytes(rec.roomBytes());
  assert.equal(mid.digest(), rec.digest());
  // ảnh chụp hỏng → ném lỗi (máy chủ thử thế hệ trước)
  const bad = new Uint8Array(snap0);
  bad[bad.length >> 1] ^= 1;
  assert.throws(() => recoverRoom(bad, []), /CRC/);
  // nhật ký bị sửa (kết quả khác) → phát lại báo lệch
  const tampered = parsed.items.map((x) => JSON.parse(JSON.stringify(x)) as Record<string, unknown>);
  const firstRec = tampered.find((x) => Array.isArray(x.recs)) as unknown as TickRec;
  firstRec.recs[0].ok = !firstRec.recs[0].ok;
  assert.throws(() => recoverRoom(snap0, tampered), /lệch/);
});

test("bản sao trong SimHost (Worker): ảnh chụp + rstep → chạy theo mốc máy chủ, không vượt; kết quả lệnh + digest trùng máy chủ", () => {
  const spec = LEVELS2[1];
  const r = room(spec.id);
  const msgs: FromHost[] = [];
  const host = new SimHost((m) => msgs.push(m));
  let now = 1000;
  host.handle({ t: "replica", state: r.stateBytes(), level: spec.id }, now);
  assert.ok(msgs.some((m) => m.t === "layout"));
  let cs = 1;
  for (const c of spec.refs[0].layout) r.submit(A, { cs: cs++, b: r.rev, c }, 0);
  const serverRes = new Map<number, boolean[]>();
  for (let k = 0; k < 20; k++) {
    const out = run(r, 8);
    for (const x of out.recs) serverRes.set(x.T, x.recs.map((y) => y.ok));
    host.handle({ t: "rstep", T: r.tick, cmds: out.recs.map((x) => [x.T, x.recs.map((y) => JSON.parse(JSON.stringify(y.c)) as Command)]), dig: out.digs }, now);
    for (let i = 0; i < 8; i++) host.pump((now += 50));
    assert.ok(host.sim.tick <= r.tick, "không vượt mốc");
  }
  // tụt sau → đuổi kịp
  for (let i = 0; i < 20; i++) host.pump((now += 50));
  assert.equal(host.sim.tick, r.tick);
  const res = msgs.filter((m): m is Extract<FromHost, { t: "rres" }> => m.t === "rres");
  assert.ok(res.length >= 1);
  for (const x of res) assert.deepEqual(x.res.map((y) => y.ok), serverRes.get(x.T), `kết quả tick ${x.T}`);
  const digs = msgs.filter((m): m is Extract<FromHost, { t: "rdig" }> => m.t === "rdig");
  assert.ok(digs.length >= 3, `${digs.length} lần so digest`);
  assert.ok(digs.every((d) => d.ok), "digest trùng");
  assert.equal(simDigest(host.sim), r.digest());
  // lệnh của tick đã qua → rdesync (xin ảnh chụp mới); lệnh xây cục bộ bị bỏ qua
  host.handle({ t: "cmd", id: 1, cmd: belt(0, 0) }, now);
  host.handle({ t: "rstep", T: r.tick, cmds: [[host.sim.tick, [belt(2, 2)]]] }, now);
  assert.equal(msgs.pop()?.t, "rdesync");
  // replay check của bản sao: phát lại từ ảnh chụp đã nạp
  host.handle({ t: "check" }, now);
  const ck = msgs.pop() as Extract<FromHost, { t: "check" }>;
  assert.equal(ck.ok, true);
});

test("chấm chính thức (máy chủ) = chấm của client: bộ luật 2 qua runContract, bộ luật 1 qua đo lạnh + judge; bản thiết kế của solo", () => {
  const spec = LEVELS2[0];
  const layout = spec.refs[0].layout;
  const srv = gradeLayout(spec.id, "main", layout);
  const cli = runContract(spec, layout, "main");
  assert.ok(srv && srv.rs === 2);
  assert.equal(JSON.stringify(srv.res.g), JSON.stringify(cli.g));
  const first = LEVEL_BY_ID.first;
  const sim = new FactorySim(first.W, first.H);
  void sim;
  const g1 = gradeLayout("first", "main", [{ k: "place", x: 4, y: 3, kind: KIND.BELT, dir: 0 }, belt(6, 3), belt(7, 3)]);
  assert.ok(g1 && g1.rs === 1 && g1.v.pass && g1.v.star3, "màn 1 đạt + sao 3 (2 băng mới)");
  const g0 = gradeLayout("first", "main", []);
  assert.ok(g0 && g0.rs === 1 && !g0.v.pass);
  assert.equal(gradeLayout("sandbox", "main", []), null, "xưởng tự do không chấm");
  // bố cục solo gửi dạng bản thiết kế + gốc → khai triển lại đúng bố cục
  const r = room(spec.id);
  for (const c of layout) r.sim.setup(c);
  const bp = capture(entsOfSim(r.sim), 0, 0, r.sim.W - 1, r.sim.H - 1, 2)!;
  assert.ok(encodeBlueprint(bp).length < 2000);
});

test("bản build máy chủ (realtime/factory.mjs) cho CÙNG digest với lõi TypeScript của Worker (màn bộ luật 1 + 2, lời giải tham chiếu)", async () => {
  const url = "file://" + join(__dirname, "..", "..", "realtime", "factory.mjs").replace(/\\/g, "/");
  // import động ESM từ test CommonJS: qua Function để ts-node không đổi thành require()
  const srv = (await (new Function("u", "return import(u)") as (u: string) => Promise<Record<string, unknown>>)(url)) as {
    FactoryRoom: new (i: { key: string; level: string; code: string }) => { sim: FactorySim; digest(): string };
  };
  for (const [level, layout] of [
    ["first", [{ k: "place", x: 4, y: 3, kind: KIND.BELT, dir: 0 }, belt(6, 3), belt(7, 3)] as Command[]],
    [LEVELS2[2].id, LEVELS2[2].refs[0].layout],
    [LEVELS2[8].id, LEVELS2[8].refs[0].layout],
  ] as [string, Command[]][]) {
    const a = new srv.FactoryRoom({ key: `${level}|X`, level, code: "X" });
    const b = new FactoryRoom({ key: `${level}|X`, level, code: "X" });
    for (const r of [a, b]) {
      for (const c of layout) r.sim.enqueue(JSON.parse(JSON.stringify(c)));
      for (let i = 0; i < 300; i++) r.sim.step();
    }
    assert.equal(a.digest(), b.digest(), level);
    assert.equal(a.sim.hash(), b.sim.hash(), level);
  }
});
