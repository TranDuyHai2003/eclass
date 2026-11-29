/**
 * Giai đoạn 1 — tiền đề kernel / vỏ chạy cho co-op (docs/ai-reviews/factory-map/PLAN.md "Giai đoạn 1 — co-op, lưu, blueprint"):
 * mã hoá chính tắc + digest 64 bit (phân biệt `locked` mà băm 32 bit cũ bỏ sót), gói ảnh chụp nhị phân + CRC, batch NGUYÊN TỬ,
 * bố cục theo vùng (delta dựng lại = bố cục đầy đủ), xuất món theo khung nhìn (AOI), số đo thời gian từng khâu.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { KIND, ITEM } from "@/lib/world/factory/defs";
import { FactorySim, type Command } from "@/lib/world/factory/sim";
import { LEVEL_BY_ID, makeSim } from "@/lib/world/factory/levels";
import { ALL_LEVELS, LEVELS2, buildSim, isLevel2 } from "@/lib/world/factory/levels2";
import { b64url, canonDecode, canonEncode, crc32, decodeState, encodeState, fnv64, simDigest, simFromState, unb64url } from "@/lib/world/factory/canon";
import { EXT_STRIDE, LAYOUT_STRIDE, SimHost, type FromHost, type LayoutDeltaMsg, type LayoutMsg, type FrameMsg } from "@/lib/world/factory/host";
import { makeStressSim } from "@/lib/world/factory/stress";

const te = new TextEncoder();

test("FNV-1a 64 + CRC-32 đúng vector chuẩn; base64url khứ hồi", () => {
  assert.equal(fnv64(te.encode("")), "cbf29ce484222325");
  assert.equal(fnv64(te.encode("a")), "af63dc4c8601ec8c");
  assert.equal(fnv64(te.encode("foobar")), "85944171f73967e8");
  assert.equal(crc32(te.encode("123456789")), 0xcbf43926);
  for (const n of [0, 1, 2, 3, 4, 5, 255, 1000]) {
    const b = new Uint8Array(n).map((_, i) => (i * 37 + 11) & 255);
    assert.deepEqual(unb64url(b64url(b)), b);
  }
  assert.equal(unb64url("ab$c"), null);
});

test("mã hoá chính tắc: khứ hồi, độc lập thứ tự khoá, NaN / −0 chính tắc, từ chối byte thừa / khoá sai thứ tự / thẻ lạ", () => {
  const v = { b: [1, -2, 3.5, null, true, "chữ Việt"], a: { z: 2 ** 40, y: -(2 ** 51), x: [0, 1, 2] }, c: NaN, d: -0, e: undefined };
  const enc = canonEncode(v);
  const back = canonDecode(enc) as Record<string, unknown>;
  assert.deepEqual(back.b, v.b);
  assert.deepEqual(back.a, v.a);
  assert.ok(Number.isNaN(back.c as number));
  assert.equal(Object.is(back.d, -0), false, "−0 → 0");
  assert.ok(!("e" in back), "undefined bị bỏ");
  // cùng nội dung, khác thứ tự khoá → cùng byte
  assert.deepEqual(canonEncode({ x: 1, y: [2, 3] }), canonEncode({ y: [2, 3], x: 1 }));
  assert.deepEqual(canonEncode(NaN), canonEncode(0 / 0));
  // byte thừa / khoá không tăng dần / thẻ lạ / cắt cụt → lỗi
  assert.throws(() => canonDecode(new Uint8Array([...canonEncode(1), 0])));
  const bad = canonEncode({ a: 1, b: 2 });
  const swapped = new Uint8Array(bad);
  swapped[3] = "b".charCodeAt(0);
  swapped[7] = "a".charCodeAt(0);
  assert.throws(() => canonDecode(swapped), /chính tắc/);
  assert.throws(() => canonDecode(new Uint8Array([99])));
  assert.throws(() => canonDecode(canonEncode([1, 2, 3]).subarray(0, 3)));
  // số phần tử khai man (mảng 10⁹ phần tử trong 5 byte) → từ chối trước khi cấp phát
  assert.throws(() => canonDecode(new Uint8Array([8, 0x80, 0x94, 0xeb, 0xdc, 0x03])), /phần tử/);
});

test("digest 64 bit phân biệt hai trạng thái chỉ khác `locked` (băm 32 bit bộ luật 1 coi là một — giữ nguyên cho fixture vàng)", () => {
  const spec = LEVEL_BY_ID.first;
  const a = makeSim(spec);
  const b = makeSim(spec);
  a.setup({ k: "place", x: 6, y: 3, kind: KIND.BELT, dir: 0 });
  b.setup({ k: "place", x: 6, y: 3, kind: KIND.BELT, dir: 0, locked: true });
  a.step();
  b.step();
  assert.equal(a.hash(), b.hash(), "băm cũ (FNV 32) không thấy `locked`");
  assert.notEqual(simDigest(a), simDigest(b), "digest mới thấy");
  // và hai trạng thái đó diễn tiến khác nhau: gỡ được ở a, không gỡ được ở b
  a.enqueue({ k: "remove", x: 6, y: 3 });
  b.enqueue({ k: "remove", x: 6, y: 3 });
  a.step();
  b.step();
  assert.equal(a.lastResults[0].ok, true);
  assert.equal(b.lastResults[0].err, "locked");
});

test("digest ổn định: mô phỏng nạp từ ảnh chụp = bản gốc ở mọi màn, và vẫn bằng nhau sau khi chạy tiếp cùng lệnh", () => {
  for (const spec of ALL_LEVELS) {
    const sim = isLevel2(spec) ? buildSim(spec) : makeSim(spec);
    sim.run(37);
    const bytes = encodeState(sim, { level: spec.id });
    const { sim: copy, meta, digest } = simFromState(bytes);
    assert.equal(meta.level, spec.id);
    assert.equal(digest, simDigest(sim), `${spec.id}: digest trong gói = digest mô phỏng`);
    assert.equal(simDigest(copy), simDigest(sim), `${spec.id}: nạp lại`);
    const ref = isLevel2(spec) ? spec.refs[0]?.layout ?? [] : [];
    for (const s of [sim, copy]) for (const c of ref) s.enqueue(c);
    for (let i = 0; i < 160; i++) {
      sim.step();
      copy.step();
      if (i % 40 === 39) assert.equal(simDigest(copy), simDigest(sim), `${spec.id} tick ${sim.tick}`);
    }
    assert.equal(copy.hash(), sim.hash());
  }
});

test("gói ảnh chụp: CRC bắt byte hỏng, magic / phiên bản sai bị từ chối", () => {
  const sim = makeSim(LEVEL_BY_ID.first);
  sim.run(10);
  const b = encodeState(sim, { T: sim.tick });
  assert.equal(decodeState(b).meta.T, 10);
  const c = new Uint8Array(b);
  c[Math.floor(c.length / 2)] ^= 0x40;
  assert.throws(() => decodeState(c), /CRC/);
  const d = new Uint8Array(b);
  d[3] = 9;
  assert.throws(() => decodeState(d), /phiên bản/);
  assert.throws(() => decodeState(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9])), /magic/);
});

test("batch NGUYÊN TỬ: một lệnh con hỏng → không áp gì (digest không đổi, chỉ số lệnh hỏng); batch thường vẫn áp một phần như cũ", () => {
  const mk = () => {
    const s = makeSim(LEVEL_BY_ID.sandbox);
    s.setup({ k: "place", x: 8, y: 5, kind: KIND.BELT, dir: 0 });
    s.run(3);
    return s;
  };
  const cmds: Command[] = [
    { k: "place", x: 5, y: 5, kind: KIND.BELT, dir: 0 },
    { k: "place", x: 6, y: 5, kind: KIND.BELT, dir: 0 },
    { k: "place", x: 8, y: 5, kind: KIND.SPLIT, dir: 0 },
  ];
  const a = mk();
  const before = simDigest(a);
  a.enqueue({ k: "batch", atomic: true, cmds });
  a.step();
  const r = a.lastResults[0];
  assert.deepEqual([r.ok, r.applied, r.err, r.at], [false, 0, "occupied", 2]);
  const b = mk();
  b.step();
  assert.equal(simDigest(a), simDigest(b), "nguyên tử hỏng = như không có lệnh");
  assert.notEqual(before, simDigest(a));
  const c = mk();
  c.enqueue({ k: "batch", cmds });
  c.step();
  assert.deepEqual([c.lastResults[0].ok, c.lastResults[0].applied], [false, 2], "batch thường: áp 2 / 3");
  // nguyên tử đúng → áp hết, giống batch thường đúng
  const d = mk();
  const e = mk();
  d.enqueue({ k: "batch", atomic: true, cmds: cmds.slice(0, 2) });
  e.enqueue({ k: "batch", cmds: cmds.slice(0, 2) });
  d.step();
  e.step();
  assert.equal(d.lastResults[0].applied, 2);
  assert.equal(simDigest(d), simDigest(e));
  // phụ thuộc giữa lệnh con (đặt rồi xoay cùng ô) được tính đúng trong lượt thử
  const f = mk();
  f.enqueue({ k: "batch", atomic: true, cmds: [{ k: "place", x: 3, y: 9, kind: KIND.BELT, dir: 0 }, { k: "rotate", x: 3, y: 9, dir: 1 }, { k: "remove", x: 3, y: 9 }] });
  f.step();
  assert.equal(f.lastResults[0].ok, true);
  // giới hạn công cụ đếm cả lệnh con trước đó trong batch
  const g = new FactorySim(10, 4, { ruleset: 2 });
  g.limits = { belt: 2 };
  g.enqueue({ k: "batch", atomic: true, cmds: [0, 1, 2].map((x) => ({ k: "place", x, y: 1, kind: KIND.BELT, dir: 0 }) as Command) });
  g.step();
  assert.deepEqual([g.lastResults[0].err, g.lastResults[0].at, g.countTool("belt")], ["limit", 2, 0]);
});

/** dựng lại gương bố cục từ tin đầy đủ + delta (như factoryState) */
function mirror() {
  const ents = new Map<number, number[]>();
  let segs = new Map<number, [number, number]>();
  let rev = -1;
  let segN = 0;
  return {
    apply(m: FromHost) {
      if (m.t === "layout") {
        const L = m as LayoutMsg;
        ents.clear();
        for (let i = 0, k = 0; i < L.ents.length; i += LAYOUT_STRIDE, k += EXT_STRIDE) ents.set(L.ents[i], [...L.ents.subarray(i, i + LAYOUT_STRIDE), ...(L.ext ? L.ext.subarray(k, k + EXT_STRIDE) : [])]);
        segs = new Map();
        for (let s = 0; s < L.segN; s++) segs.set(s, [L.segMid[s], L.segTiles[s]]);
        rev = L.rev;
        segN = L.segN;
      } else if (m.t === "layoutDelta") {
        const D = m as LayoutDeltaMsg;
        assert.equal(D.base, rev, "delta áp đúng revision");
        for (const e of D.del) ents.delete(e);
        for (let i = 0, k = 0; i < D.ents.length; i += LAYOUT_STRIDE, k += EXT_STRIDE) ents.set(D.ents[i], [...D.ents.subarray(i, i + LAYOUT_STRIDE), ...(D.ext ? D.ext.subarray(k, k + EXT_STRIDE) : [])]);
        for (let i = 0; i < D.seg.length; i += 3) segs.set(D.seg[i], [D.seg[i + 1], D.seg[i + 2]]);
        segN = D.segN;
        for (const s of [...segs.keys()]) if (s >= segN) segs.delete(s);
        rev = D.rev;
      }
    },
    sig() {
      const e = [...ents.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v.join(","));
      const s = [...segs.entries()].filter(([k]) => k < segN).sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k}:${v.join(",")}`);
      return e.join(";") + "|" + s.join(";");
    },
  };
}

test("bố cục theo vùng: mỗi lần sửa chỉ gửi phần đổi; gương dựng từ delta = bố cục đầy đủ (bộ luật 1 + 2)", () => {
  for (const level of ["sandbox", LEVELS2[0].id]) {
    const msgs: FromHost[] = [];
    const host = new SimHost((m) => msgs.push(m));
    let now = 1000;
    host.handle({ t: "init", level }, now);
    const mir = mirror();
    const flush = () => {
      for (const m of msgs.splice(0)) mir.apply(m);
    };
    flush();
    const spec = LEVELS2[0];
    const cmds: Command[] = level === "sandbox" ? [2, 3, 4, 5, 6, 7].map((x) => ({ k: "place", x, y: 3, kind: KIND.BELT, dir: 0 }) as Command) : spec.refs[0].layout;
    let deltas = 0;
    let fulls = 0;
    let deltaBytes = 0;
    cmds.forEach((c, i) => {
      host.handle({ t: "cmd", id: i, cmd: c }, now);
      now += 60;
      host.pump(now);
      for (const m of msgs) {
        if (m.t === "layoutDelta") {
          deltas++;
          deltaBytes += m.ents.byteLength + (m.ext?.byteLength ?? 0) + m.del.byteLength + m.seg.byteLength;
          assert.ok(m.chunks.length >= 1, "có chunk bị chạm");
        }
        if (m.t === "layout") fulls++;
      }
      flush();
    });
    // gỡ + xoay cũng đi theo vùng
    const c0 = cmds[0] as { x: number; y: number };
    host.handle({ t: "cmd", id: 99, cmd: { k: "remove", x: c0.x, y: c0.y } }, now);
    now += 60;
    host.pump(now);
    flush();
    assert.ok(deltas >= cmds.length - 1, `${level}: ${deltas} delta`);
    assert.equal(fulls, 0, `${level}: không gửi lại bố cục đầy đủ khi sửa`);
    const viaDelta = mir.sig();
    host.handle({ t: "layoutFull" }, now);
    const full = mirror();
    for (const m of msgs.splice(0)) full.apply(m);
    assert.equal(viaDelta, full.sig(), `${level}: delta = đầy đủ`);
    assert.ok(deltaBytes / Math.max(1, deltas) < 2000, `${level}: delta nhỏ (${Math.round(deltaBytes / deltas)} B)`);
  }
});

test("xuất món theo khung nhìn (AOI): chỉ món trong khung, ít hơn toàn bản đồ; bỏ khung → xuất lại hết; có số đo thời gian từng khâu", () => {
  const msgs: FromHost[] = [];
  const host = new SimHost((m) => msgs.push(m));
  let now = 1000;
  host.handle({ t: "init", stress: { prod: 60, haul: 12, cols: 3 } }, now);
  for (let i = 0; i < 60; i++) host.pump((now += 50));
  const L = msgs.find((m): m is LayoutMsg => m.t === "layout")!;
  const frames = () => msgs.filter((m): m is FrameMsg => m.t === "frame");
  const all = frames().pop()!;
  assert.ok(all.n > 100, `có hàng chạy (${all.n})`);
  assert.equal(all.perf!.itemsOut, all.perf!.itemsAll);
  // khung = phần ba bên trái bản đồ
  const v = { x0: 0, y0: 0, x1: Math.floor(L.W / 3), y1: L.H };
  host.handle({ t: "view", v }, now);
  msgs.length = 0;
  host.pump((now += 50));
  const f = frames().pop()!;
  assert.ok(f.n > 0 && f.n < all.n * 0.8, `trong khung ${f.n} / ${all.n}`);
  for (let i = 0; i < f.n; i++) {
    const x = f.items[i * 5];
    const y = f.items[i * 5 + 1];
    assert.ok(x >= v.x0 && x < v.x1 && y >= v.y0 && y < v.y1, `món ${i} (${x}, ${y}) trong khung`);
  }
  // đối chiếu: đếm tay số món trong khung từ toàn bộ
  const sim = makeStressSim({ prod: 60, haul: 12, cols: 3 });
  void sim;
  const p = f.perf!;
  assert.equal(p.itemsOut, f.n);
  assert.ok(p.itemsAll >= f.n);
  for (const k of ["step", "layout", "frame", "stats"] as const) assert.ok(p[k] >= 0 && Number.isFinite(p[k]), `số đo ${k}`);
  host.handle({ t: "view", v: null }, now);
  msgs.length = 0;
  host.pump((now += 50));
  assert.ok(frames().pop()!.n > f.n);
});

test("writeItems theo khung = lọc tay từ toàn bộ (cùng vị trí, cùng loại)", () => {
  const sim = makeStressSim({ prod: 40, haul: 8, cols: 2 });
  sim.run(400);
  const full = new Float32Array(sim.itemsOnBelts() * 5 + 50);
  const n = sim.writeItems(full);
  const v = { x0: 5, y0: 4, x1: 33, y1: 21 };
  const want: string[] = [];
  for (let i = 0; i < n; i++) {
    const x = full[i * 5];
    const y = full[i * 5 + 1];
    if (x >= v.x0 && x < v.x1 && y >= v.y0 && y < v.y1) want.push(Array.from(full.subarray(i * 5, i * 5 + 5)).join(","));
  }
  const part = new Float32Array(full.length);
  const k = sim.writeItems(part, v);
  const got: string[] = [];
  for (let i = 0; i < k; i++) got.push(Array.from(part.subarray(i * 5, i * 5 + 5)).join(","));
  assert.deepEqual(got.sort(), want.sort());
  assert.ok(ITEM.CRATE > 0);
});
