import { test } from "node:test";
import assert from "node:assert/strict";
import { drainWithin } from "@/lib/world/perfGate";
import { SceneGpuSweeper, gpuResources, staleGpu, type NodeLike } from "@/lib/world/gpuSweep";

test("drainWithin: luôn chạy ít nhất một việc, dừng khi hết ngân sách", () => {
  // đồng hồ giả: mỗi lần hỏi giờ trôi 2 ms
  let t = 0;
  const clock = () => (t += 2);
  const q = [1, 2, 3, 4, 5, 6, 7, 8];
  const done: number[] = [];
  const n = drainWithin(q, 5, (x) => done.push(x), clock);
  assert.ok(n >= 1 && n < 8, `chạy ${n}`);
  assert.deepEqual(done, [1, 2, 3, 4, 5, 6, 7, 8].slice(0, n));
  assert.equal(q.length, 8 - n);
});

test("drainWithin: ngân sách 0 vẫn tiến một việc mỗi lần; hàng đợi rỗng thì 0", () => {
  const q = ["a", "b"];
  assert.equal(drainWithin(q, 0, () => {}, () => 0), 1);
  assert.deepEqual(q, ["b"]);
  assert.equal(drainWithin([], 10, () => assert.fail("không được gọi")), 0);
});

test("drainWithin: việc nhanh → chạy hết trong một lần", () => {
  const q = Array.from({ length: 50 }, (_, i) => i);
  let sum = 0;
  assert.equal(drainWithin(q, 1000, (x) => (sum += x), () => 0), 50);
  assert.equal(sum, 1225);
  assert.equal(q.length, 0);
});

// ───────────── Dọn GPU khi đổi cảnh (lib/world/gpuSweep) ─────────────

type Fake = { dispose(): void; disposed: number; isTexture?: boolean; isRenderTargetTexture?: boolean; userData?: Record<string, unknown> };
const fake = (extra: Partial<Fake> = {}): Fake => {
  const o: Fake = { disposed: 0, dispose: () => void o.disposed++, ...extra };
  return o;
};
const tex = (extra: Partial<Fake> = {}) => fake({ isTexture: true, ...extra });
/** cây giả: mỗi nút một lưới { geometry, material } */
const tree = (nodes: Partial<NodeLike>[], root: Partial<NodeLike> = {}): NodeLike => {
  const r: NodeLike = { ...root, traverse: (cb) => { cb(r); nodes.forEach((n) => cb({ traverse: () => {}, ...n } as NodeLike)); } };
  return r;
};

test("gpuResources: lấy geometry, texture trong thuộc tính vật liệu, uniform, mảng vật liệu, nền / môi trường", () => {
  const g = fake(), map = tex(), u = tex(), arr = tex(), bg = tex(), env = tex();
  const s = gpuResources(tree([{ geometry: g, material: { map, color: 1, uniforms: { uTex: { value: u }, uN: { value: 3 } } } }, { material: [{ emissiveMap: arr }] }], { background: bg, environment: env }));
  assert.deepEqual([...s.geo], [g]);
  for (const t of [map, u, arr, bg, env]) assert.ok(s.tex.has(t));
  assert.equal(s.tex.size, 5);
});

test("staleGpu: chỉ thứ cảnh mới không dùng; giữ texture render target và vật keepGpu", () => {
  const shared = fake(), old = fake(), keep = fake({ userData: { keepGpu: true } });
  const tShared = tex(), tOld = tex(), tRt = tex({ isRenderTargetTexture: true });
  const prev = { geo: new Set([shared, old, keep]), tex: new Set([tShared, tOld, tRt]) };
  const now = { geo: new Set([shared]), tex: new Set([tShared]) };
  const s = staleGpu(prev, now);
  assert.deepEqual([...s.geo], [old]);
  assert.deepEqual([...s.tex], [tOld]);
});

test("SceneGpuSweeper: Hub ↔ Valley nhiều vòng → không còn gì của cảnh cũ, đồ dùng chung không bị dọn", () => {
  const player = fake(), playerTex = tex();
  let alive = new Set<Fake>();
  const mkScene = (n: number) => {
    // mỗi lần gắn cảnh tạo hình mới (kiểu useMemo quên dispose) + dùng chung avatar người chơi
    const own = Array.from({ length: n }, () => fake());
    own.forEach((o) => alive.add(o));
    return tree([{ geometry: player, material: { map: playerTex } }, ...own.map((g) => ({ geometry: g }))]);
  };
  const sw = new SceneGpuSweeper();
  let cur = mkScene(12);
  for (let k = 0; k < 6; k++) {
    sw.leave(cur);
    cur = mkScene(k % 2 ? 12 : 5);
    sw.settle(cur);
    const inScene = gpuResources(cur).geo;
    alive = new Set([...alive].filter((o) => !o.disposed));
    // còn sống trên GPU = đúng những gì cảnh hiện tại dùng (không tăng theo số vòng)
    assert.deepEqual(new Set([...alive, player]), inScene);
  }
  assert.equal(player.disposed, 0);
  assert.equal(playerTex.disposed, 0);
  // không có leave → settle không dọn gì
  assert.deepEqual(sw.settle(cur), { geo: 0, tex: 0 });
});

test("SceneGpuSweeper: rời liền hai cảnh trước khi cảnh mới xong → gộp, không bỏ sót", () => {
  const a = fake(), b = fake(), c = fake();
  const sw = new SceneGpuSweeper();
  sw.leave(tree([{ geometry: a }]));
  sw.leave(tree([{ geometry: b }]));
  assert.deepEqual(sw.settle(tree([{ geometry: c }])), { geo: 2, tex: 0 });
  assert.equal(a.disposed + b.disposed, 2);
  assert.equal(c.disposed, 0);
});
