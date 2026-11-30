/**
 * Bảng giáo viên tối thiểu (lib/world/factory/teacher.ts): mã báo cáo / kế hoạch đi qua lại được (mã hoá ↔ giải mã), mã lạ / sửa tay bị
 * từ chối, tổng hợp lớp đúng số (báo cáo mới nhất mỗi em, phân bố sao, số lời giải khác nhau theo cặp C · F), cổng mở màn theo kế hoạch.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { classSummary, decodePlan, decodeReport, encodePlan, encodeReport, levelGate, makeReport, summaryCsv } from "@/lib/world/factory/teacher";
import { ORDER } from "@/lib/world/factory/levels2";

test("mã báo cáo: mã hoá ↔ giải mã (tiếng Việt có dấu), lọc trường lạ, từ chối mã hỏng", () => {
  const r = makeReport("Nguyễn Thị Ánh", { tidetank: 3, clinic: 1, "bad id!": 2 }, { tidetank: { pass: true, opt: true, runs: 4, best: { cost: 34.004, foot: 29 } } }, 1000);
  const code = encodeReport(r);
  assert.ok(code.startsWith("MNR1."));
  const back = decodeReport(code)!;
  assert.equal(back.name, "Nguyễn Thị Ánh");
  assert.deepEqual(back.stars, { tidetank: 3, clinic: 1 });
  assert.equal(back.prog.tidetank.best!.cost, 34);
  assert.equal(decodeReport("MNR1.@@@"), null);
  assert.equal(decodeReport("xyz"), null);
  assert.equal(decodeReport(code.slice(0, 20)), null);
  // sao ngoài miền bị kẹp
  assert.equal(decodeReport(encodeReport({ v: 1, name: "A", at: 0, stars: { first: 9 }, prog: {} }))!.stars.first, 3);
});

test("tổng hợp lớp: báo cáo mới nhất mỗi em, phân bố sao, số lời giải khác nhau theo cặp kỷ lục C · F", () => {
  const reps = [
    makeReport("An", { tidetank: 1 }, { tidetank: { pass: true, runs: 2, best: { cost: 86, foot: 26 } } }, 1),
    makeReport("an", { tidetank: 2 }, { tidetank: { pass: true, opt: true, runs: 5, best: { cost: 34, foot: 29 } } }, 2),
    makeReport("Bình", { tidetank: 2 }, { tidetank: { pass: true, opt: true, runs: 3, best: { cost: 46, foot: 23 } } }, 1),
    makeReport("Chi", {}, { tidetank: { runs: 1, best: {} } }, 1),
  ];
  const s = classSummary(reps, ORDER);
  assert.equal(s.students, 3);
  const row = s.rows.find((r) => r.id === "tidetank")!;
  assert.equal(row.tried, 3);
  assert.equal(row.passed, 2);
  assert.equal(row.opt, 2);
  assert.deepEqual(row.starHist, [1, 0, 2, 0]);
  assert.equal(row.structures, 2);
  assert.equal(row.bestCost, 34);
  assert.equal(row.bestFoot, 23);
  assert.equal(row.runs, 9);
  const csv = summaryCsv(s, { tidetank: "Bể Đầy, Lúc Nào?" });
  assert.match(csv.split("\n")[0], /^level,name,tried/);
  assert.ok(csv.includes('"Bể Đầy, Lúc Nào?"'));
});

test("kế hoạch giáo viên: giao / khoá / mở tất cả; mã kế hoạch đi qua lại; mặc định mở theo thứ tự", () => {
  const plan = { v: 1 as const, title: "Tuần 3", assigned: ["clinic"], locked: ["tidetank"], openAll: false };
  const p = decodePlan(encodePlan(plan))!;
  assert.deepEqual(p, plan);
  const stars = { [ORDER[11]]: 1 };
  // khoá thắng sao đã có
  assert.deepEqual(levelGate("tidetank", ORDER, stars, p), { open: false, reason: "teacher", assigned: false });
  // được giao → mở dù màn trước chưa có sao
  assert.deepEqual(levelGate("clinic", ORDER, {}, p), { open: true, reason: null, assigned: true });
  // không kế hoạch: màn 14 cần sao màn 13
  assert.equal(levelGate("clinic", ORDER, {}, null).open, false);
  assert.equal(levelGate("clinic", ORDER, { tidetank: 1 }, null).open, true);
  assert.equal(levelGate(ORDER[0], ORDER, {}, null).open, true);
  assert.equal(levelGate("shadow", ORDER, {}, { ...p, openAll: true }).open, true);
  assert.equal(decodePlan("MNP1.e30"), null);
});
