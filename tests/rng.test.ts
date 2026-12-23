import { test } from "node:test";
import assert from "node:assert/strict";
import { createRng } from "@/lib/rng";

// lib/rng.ts chuyển từ lib/world/rng.ts khi gỡ game Thế giới Toán (23/12/2026); game Pháo Đài dựa vào việc cùng seed ra cùng dãy
test("cùng seed ra cùng dãy, khác seed ra dãy khác", () => {
  const a = createRng(42), b = createRng(42), c = createRng(43);
  const sa = Array.from({ length: 20 }, () => a.next());
  const sb = Array.from({ length: 20 }, () => b.next());
  const sc = Array.from({ length: 20 }, () => c.next());
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa, sc);
  // giữ đúng thuật toán mulberry32 cũ: dãy đổi là câu hỏi / bản đồ Pháo Đài đã lưu theo seed sẽ khác
  assert.equal(createRng(1).next().toFixed(10), "0.6270739406");
});

test("int / pick / shuffle / chance nằm trong miền", () => {
  const r = createRng(7);
  for (let i = 0; i < 500; i++) {
    const n = r.int(-3, 5);
    assert.ok(Number.isInteger(n) && n >= -3 && n <= 5);
    assert.ok(["a", "b", "c"].includes(r.pick(["a", "b", "c"])));
  }
  const arr = [1, 2, 3, 4, 5, 6];
  const s = r.shuffle(arr);
  assert.deepEqual([...s].sort(), arr);
  assert.deepEqual(arr, [1, 2, 3, 4, 5, 6], "không đụng mảng gốc");
  assert.equal(r.chance(0), false);
  assert.equal(r.chance(1), true);
});
