/** Mức tăng giảm của 4 bài gần nhất (lib/ranking/weekly-progress-engine.ts): hàm thuần, không cần DB. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateWeeklyProgressEngine } from "@/lib/ranking/weekly-progress-engine";
import type { SessionProgressItem } from "@/lib/ranking/session-progress-engine";

const growth = (...rows: [score: number, higherThan: number][]) =>
  calculateWeeklyProgressEngine(rows.map(([score, higherThanPercent]) => ({ status: "COMPLETED", score, higherThanPercent }) as SessionProgressItem)).weeklyGrowthPercent;

test("vị trí không đổi, đi lên từ 0 điểm → null, không nhân 100", () => {
  assert.equal(growth([0, 0], [7.5, 0]), null);
});
test("vị trí không đổi, vẫn 0 điểm → 0", () => assert.equal(growth([0, 0], [0, 0]), 0));
test("vị trí không đổi, có điểm đầu → phần trăm theo điểm", () => assert.equal(growth([4, 0], [6, 0]), 50));
test("vị trí đổi → lấy chênh lệch vị trí, kể cả khi bài đầu 0 điểm", () => assert.equal(growth([0, 10], [8, 60]), 50));
