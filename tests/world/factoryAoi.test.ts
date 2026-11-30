/**
 * AOI cho phòng co-op (Giai đoạn 2 — B2, lib/world/factory/aoi.ts): chế độ CHIẾU chỉ gửi chunk 32² trong khung nhìn của từng client,
 * đăng ký / huỷ khi máy quay đi (trễ chống rung, hạn mức chunk mới / lượt), giải mã ra đúng thực thể + món của lõi, băng thông trước / sau.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { KIND, TPS } from "@/lib/world/factory/defs";
import { FactorySim, type Command } from "@/lib/world/factory/sim";
import { stressCommands2 } from "@/lib/world/factory/stress";
import { FactoryRoom } from "@/lib/world/factory/room";
import { AOI, AoiHub, aoiHash, decodeChunkDyn, decodeChunkLayout, fullView, type AoiOut, type AoiView } from "@/lib/world/factory/aoi";
import { unb64url } from "@/lib/world/factory/canon";

const S = 2048;
/** 4 tiền đồn thử tải (mỗi cái 40 mô-đun = 1 360 thực thể) xa nhau trên lưới theo trang 2 048² */
function bigRoom() {
  const { W, H, cmds } = stressCommands2({ modules: 40, cols: 4 });
  const offs: [number, number][] = [
    [64, 64],
    [1400, 96],
    [128, 1500],
    [1600, 1700],
  ];
  const sim = new FactorySim(S, S, { ruleset: 2, gridPower: true, paged: {} });
  const all: Command[] = [];
  for (const [ox, oy] of offs) for (const c of cmds) all.push(c.k === "place" || c.k === "pair" ? { ...c, x: c.x + ox, y: c.y + oy } : c);
  assert.ok(sim.setup({ k: "batch", cmds: all, atomic: true }).ok);
  sim.run(30 * TPS);
  const room = new FactoryRoom({ key: "sandbox|AOI1", level: "sandbox", code: "AOI1" }, sim);
  return { room, sim, offs, W, H };
}
const wire = (o: AoiOut, ep = 1, T = 0) => JSON.stringify({ t: "fpc", ep, T, ...o }).length;

/** chạy `secs` giây, gom tin mỗi AOI.EVERY tick → tổng byte theo client */
function run(room: FactoryRoom, hub: AoiHub, secs: number, onMsg?: (id: string, o: AoiOut) => void) {
  const bytes = new Map<string, number>();
  for (let t = 0; t < secs * TPS; t++) {
    room.step();
    if (room.sim.tick % AOI.EVERY) continue;
    for (const [id, o] of hub.collect(room.sim)) {
      bytes.set(id, (bytes.get(id) ?? 0) + wire(o));
      onMsg?.(id, o);
    }
  }
  return bytes;
}
/** client chiếu tối giản: giữ bố cục + phần động theo chunk */
class ProjClient {
  layout = new Map<number, number[]>();
  dyn = new Map<number, { items: number[]; status: number[] }>();
  se = 0;
  apply(o: AoiOut) {
    this.se = o.se;
    for (const c of o.u) {
      this.layout.delete(c);
      this.dyn.delete(c);
    }
    for (const [c, L, D, hL, hD] of o.a) {
      if (L !== null) {
        const b = unb64url(L)!;
        assert.equal(aoiHash(b), hL, "băm bố cục khớp byte");
        this.layout.set(c, decodeChunkLayout(b).ents);
      }
      if (D !== null) {
        const b = unb64url(D)!;
        assert.equal(aoiHash(b), hD, "băm phần động khớp byte");
        this.dyn.set(c, decodeChunkDyn(b));
      }
    }
  }
}
const around = (x: number, y: number, w: number, h: number): AoiView => ({ x0: x, y0: y, x1: x + w, y1: y + h });

test("AOI: băng thông trước / sau — chỉ chunk trong khung nhìn (mốc + 10 s), so với chiếu cả bản đồ và bản sao đầy đủ", () => {
  const { room, offs } = bigRoom();
  const full = new AoiHub(S, S, { maxChunks: 1e9, maxView: 1e9, newPerSend: 1e9 });
  full.setView("all", fullView(room.sim));
  const aoi = new AoiHub(S, S);
  // khung nhìn điển hình của một màn hình: 64 × 40 ô quanh tiền đồn 1
  aoi.setView("me", around(offs[0][0] + 10, offs[0][1] - 4, 64, 40));
  // mốc (lượt đầu)
  const b0full = wire(full.collect(room.sim).get("all")!);
  let b0aoi = 0;
  for (let k = 0; k < 4; k++) {
    const o = aoi.collect(room.sim).get("me");
    if (o) b0aoi += wire(o);
  }
  const steadyFull = run(room, full, 10).get("all") ?? 0;
  const roomB = new FactoryRoom({ key: "sandbox|AOI2", level: "sandbox", code: "AOI2" }, room.sim);
  void roomB;
  const aoi2 = new AoiHub(S, S);
  aoi2.setView("me", around(offs[0][0] + 10, offs[0][1] - 4, 64, 40));
  for (let k = 0; k < 4; k++) aoi2.collect(room.sim);
  const steadyAoi = run(room, aoi2, 10).get("me") ?? 0;
  const replicaJoin = Math.ceil((room.stateBytes().length * 4) / 3);
  console.log(
    `  mốc: cả bản đồ ${(b0full / 1024).toFixed(1)} KB · AOI ${(b0aoi / 1024).toFixed(1)} KB · ảnh chụp bản sao đầy đủ ${(replicaJoin / 1024).toFixed(1)} KB` +
      ` | ổn định: cả bản đồ ${(steadyFull / 10 / 1024).toFixed(2)} KB/s · AOI ${(steadyAoi / 10 / 1024).toFixed(2)} KB/s`,
  );
  assert.ok(b0aoi * 4 < b0full, "mốc AOI < ¼ chiếu cả bản đồ");
  assert.ok(b0aoi * 4 < replicaJoin, "mốc AOI < ¼ ảnh chụp bản sao");
  assert.ok(steadyAoi * 3 < steadyFull, "ổn định AOI < ⅓");
  assert.ok(steadyAoi / 10 <= 8 * 1024, `AOI ≤ 8 KB/s (ngân sách Wi-Fi trường §1): ${steadyAoi / 10} B/s`);
});

test("AOI: giải mã ra đúng thực thể + món của lõi trong các chunk đã đăng ký; không đổi thì không gửi", () => {
  const { room, offs } = bigRoom();
  const hub = new AoiHub(S, S);
  const cl = new ProjClient();
  hub.setView("c", around(offs[1][0], offs[1][1], 96, 32));
  for (let k = 0; k < 6; k++) {
    const o = hub.collect(room.sim).get("c");
    if (o) cl.apply(o);
  }
  assert.ok(cl.layout.size >= 4);
  const sim = room.sim;
  const C = AOI.CHUNK;
  const ncx = Math.ceil(S / C);
  for (const [c, ents] of cl.layout) {
    const cx = c % ncx;
    const cy = Math.floor(c / ncx);
    const want: number[] = [];
    for (let e = 0; e < sim.maxId; e++) if (sim.kind[e] && Math.floor(sim.ex[e] / C) === cx && Math.floor(sim.ey[e] / C) === cy) want.push(e);
    const got: number[] = [];
    for (let i = 0; i < ents.length; i += 9) {
      const e = ents[i];
      got.push(e);
      assert.equal(ents[i + 1], sim.kind[e]);
      assert.equal(ents[i + 3], sim.ex[e]);
      assert.equal(ents[i + 4], sim.ey[e]);
      assert.equal(ents[i + 2], sim.dir[e]);
    }
    assert.deepEqual(got.sort((a, b) => a - b), want.sort((a, b) => a - b), `chunk ${c}`);
    // món: cùng số với lõi trong chunk
    const buf = new Float32Array(5 * 200000);
    const n = sim.writeItems(buf, { x0: cx * C, y0: cy * C, x1: cx * C + C, y1: cy * C + C });
    assert.equal(cl.dyn.get(c)!.items.length / 4, n, `món chunk ${c}`);
  }
  // vùng trống (không công trình, không món): sau mốc không gửi gì nữa
  const idle = new AoiHub(S, S);
  idle.setView("x", around(900, 900, 64, 64));
  let first = 0;
  let later = 0;
  for (let t = 0; t < 10 * TPS; t++) {
    room.step();
    if (room.sim.tick % AOI.EVERY) continue;
    const o = idle.collect(room.sim).get("x");
    if (o) (first ? later++ : first++);
  }
  assert.equal(first, 1);
  assert.equal(later, 0, "vùng tĩnh: 0 tin sau mốc");
  assert.equal(room.sim.pagedCells() < 200 * 1024, true, "chiếu không cấp trang cho vùng trống");
});

test("AOI: đăng ký / huỷ khi máy quay đi (trễ 1 chunk chống rung), hạn mức chunk mới mỗi lượt, lệnh xây trong khung tới đúng chunk", () => {
  const { room, offs } = bigRoom();
  const hub = new AoiHub(S, S);
  const cl = new ProjClient();
  const v0 = around(offs[0][0], offs[0][1], 64, 40);
  hub.setView("c", v0);
  const se0 = hub.subs.get("c")!.se;
  for (let k = 0; k < 4; k++) {
    const o = hub.collect(room.sim).get("c");
    if (o) cl.apply(o);
  }
  const before = new Set(cl.layout.keys());
  // rung nhẹ (8 ô) trong lề trễ: không huỷ chunk nào
  hub.setView("c", around(offs[0][0] + 8, offs[0][1] + 8, 64, 40));
  const o1 = hub.collect(room.sim).get("c");
  assert.ok(!o1 || o1.u.length === 0, "rung nhẹ không huỷ");
  assert.ok(hub.subs.get("c")!.se > se0, "lượt khung nhìn tăng");
  // quay sang tiền đồn 4 (xa): huỷ toàn bộ chunk cũ, chunk mới theo hạn mức
  hub.setView("c", around(offs[3][0], offs[3][1], 200, 200));
  const o2 = hub.collect(room.sim).get("c")!;
  cl.apply(o2);
  for (const c of before) assert.ok(o2.u.includes(c), `huỷ chunk cũ ${c}`);
  assert.ok(o2.a.length <= AOI.NEW_PER_SEND, `≤ ${AOI.NEW_PER_SEND} chunk mới / lượt`);
  for (let k = 0; k < 10; k++) {
    const o = hub.collect(room.sim).get("c");
    if (o) cl.apply(o);
  }
  assert.ok(hub.subs.get("c")!.chunks.size <= AOI.MAX_CHUNKS);
  for (const c of before) assert.ok(!cl.layout.has(c), "chunk cũ không còn");
  assert.equal(hub.refs.size, hub.subs.get("c")!.chunks.size);
  // lệnh xây qua phòng ở trong khung → tin kế có bố cục của ĐÚNG chunk đó
  for (let t = 0; t < 8; t++) {
    room.step();
    hub.collect(room.sim);
  }
  const x = offs[3][0] + 2;
  const y = offs[3][1] + 32;
  room.join("A", "a", 0, "rk");
  const rc = room.submit("A", { cs: 1, b: 0, c: { k: "place", x, y, kind: KIND.BELT, dir: 0 } }, 0);
  assert.equal(rc, null);
  room.step();
  const o3 = hub.collect(room.sim).get("c")!;
  const ncx = Math.ceil(S / AOI.CHUNK);
  const want = Math.floor(y / AOI.CHUNK) * ncx + Math.floor(x / AOI.CHUNK);
  const lay = o3.a.filter((w) => w[1] !== null).map((w) => w[0]);
  assert.deepEqual(lay, [want], "chỉ chunk có lệnh gửi lại bố cục");
  // client rời → bỏ đăng ký
  hub.drop("c");
  assert.equal(hub.refs.size, 0);
});
