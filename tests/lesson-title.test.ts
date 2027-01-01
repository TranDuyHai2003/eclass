import test from "node:test";
import assert from "node:assert/strict";
import { splitLessonTitle } from "@/lib/lesson-title";

test("tách số bài khỏi tên, không làm sai nghĩa tên", () => {
  const cases: [string, string | null, string][] = [
    ["BÀI 2.2 - HÀM SỐ BẬC HAI: GTLN, GTNN (BUỔI 2 - 26/12)", "2.2", "HÀM SỐ BẬC HAI: GTLN, GTNN (BUỔI 2 - 26/12)"],
    ["BÀI 5: ĐƯỜNG TIỆM CẬN", "5", "ĐƯỜNG TIỆM CẬN"],
    ["BÀI 1(NC): TÍNH ĐƠN ĐIỆU", "1", "BÀI 1(NC): TÍNH ĐƠN ĐIỆU"],
    ["BUỔI 9 - HAI MẶT PHẲNG SONG SONG", "9", "BUỔI 9 - HAI MẶT PHẲNG SONG SONG"],
    ["BÀI 4.1 và 4.2", "4.1", "BÀI 4.1 và 4.2"],
    ["Bài 3", "3", "Bài 3"],
    ["(BTVN) ĐỀ TỔNG ÔN [2]", null, "(BTVN) ĐỀ TỔNG ÔN [2]"],
    ["BÀI TẬP 3 ĐƯỜNG CONIC", null, "BÀI TẬP 3 ĐƯỜNG CONIC"],
    ["BÀI 2026 - THỬ", null, "BÀI 2026 - THỬ"],
  ];
  for (const [title, no, name] of cases) assert.deepEqual(splitLessonTitle(title), { no, name }, title);
  assert.equal(splitLessonTitle("BÀI 7 - TÍCH PHÂN".normalize("NFD")).no, "7");
});
