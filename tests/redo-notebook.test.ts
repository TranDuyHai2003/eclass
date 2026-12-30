import { test } from "node:test";
import assert from "node:assert/strict";
import type { BookItem } from "@/lib/redo/book";
import { category, chapterIndex, searchBook } from "@/lib/redo/notebook";
import { recurringTips } from "@/lib/redo/recurring";
import { ALL_REASONS, QUICK_REASONS, reasonOf, UNSURE } from "@/lib/redo/reasons";

function row(id: string, code: string | null, n = Date.now(), chapter = "A"): BookItem {
  return { itemId: id, testId: id, chapterId: chapter, chapterTitle: "Chương 1",
    courseTitle: "Toán 12", label: "Câu 1", testTitle: "Bài", href: "/",
    reason: code, note: null, tries: 0, state: "open", dueAt: new Date(), wrongAt: new Date(n),
    doneAt: null, level: "CB", type: "SHORT_ANSWER", area: { grade: 12, topic: null }, guess: null };
}
test("Bốn lựa chọn có mã riêng và chỉ nhầm lẫn thuộc nhóm sơ suất", () => {
  assert.equal(QUICK_REASONS.length, 4);
  assert.equal(new Set(ALL_REASONS.map((r) => r.code)).size, ALL_REASONS.length);
  for (const r of QUICK_REASONS) {
    assert.equal(category(r.code), r.code);
    assert.equal(reasonOf(r.code)?.group.careless, r.code === "SO.SLIP");
    assert.ok(r.fix.endsWith(".") && r.fix.length <= 90);
  }
});
test("Không đoán mức điểm hay biến chưa rõ lý do thành chưa biết làm", () => {
  for (const code of [null, UNSURE, "OX12.DISTABS", "unknown"]) assert.equal(category(code), "other");
  assert.equal(category("TINH.MOVE"), "SO.SLIP");
});
test("Hai chương trùng tên vẫn tách biệt, giữ cả câu chưa phân loại và nhầm lẫn", () => {
  const a = row("1", null, 1), b = row("2","SO.SLIP",5), c = row("3","SO.NEW",2,"B");
  b.state = "noted"; a.state = "done";
  const chapters = chapterIndex([a,c,b]);
  assert.equal(chapters.length,2);
  assert.deepEqual(chapters[0].rows,[b,a]);
  assert.equal(chapters[0].done,1);
  assert.equal(chapters[0].counts.get("other"),1);
  assert.equal(chapters[0].counts.get("SO.SLIP"),1);
  assert.deepEqual(chapterIndex([]),[]);
});
test("Làm nhiều lần một đề vẫn chỉ tính một bài", () => {
  const a = row("1","SO.BASIC"), b = row("2","SO.BASIC");
  assert.deepEqual(recurringTips([a,a]),[]);
  assert.equal(recurringTips([a,a,b])[0].papers,2);
  b.level = "NC";
  assert.deepEqual(recurringTips([a,b]),[]);
});
test("Tối đa ba lời nhắc, không lộ ghi chú và đáp án", () => {
  const samples = QUICK_REASONS.flatMap((r) => ["1","2"].map((id) => row(id,r.code)));
  const tips = recurringTips(samples);
  assert.equal(tips.length,3);
  assert.deepEqual(Object.keys(tips[0]).sort(),["code","fix","label","papers"]);
  assert.deepEqual(recurringTips([row("1",UNSURE),row("2",UNSURE)]),[]);
});

test("Tìm không dấu theo chương, bài, lỗi và lời nhắn, kể cả chữ Đ", () => {
  const a = row("1","SO.BASIC"), b = row("2",null);
  a.chapterTitle = "Ứng dụng đạo hàm";
  a.testTitle = "Đường tiệm cận";
  a.note = "Đừng quên so hai đầu mút.";
  for (const q of [" UNG   DUNG ", "ĐẠO HÀM", "duong tiem can", "dung quen", "quên cách"]) {
    assert.deepEqual(searchBook([a,b], q), [a]);
  }
  assert.deepEqual(searchBook([a,b], "   "), [a,b]);
  assert.deepEqual(searchBook([a,b], "[.*]"), []);
});
test("Tìm câu 1 không lẫn câu 10, không tìm theo mã nội bộ", () => {
  const a = row("private-id",null), b = row("2",null);
  a.label = "Phần II · Câu 1"; b.label = "Câu 10";
  assert.deepEqual(searchBook([a,b],"cau 1"),[a]);
  assert.deepEqual(searchBook([a,b],"private-id"),[]);
});

test("Nhắc lỗi trong 60 ngày, bỏ câu đã làm lại đúng và giữ lịch sử", () => {
  const now = new Date("2026-12-30T02:00:00+07:00");
  const a = row("1", "SO.BASIC", +now - 120 * 86400000);
  const b = row("2", "SO.BASIC", +now);
  const items = [a,b];
  assert.deepEqual(recurringTips(items,now),[]);
  a.notedAt = new Date(+now - 60 * 86400000);
  assert.equal(recurringTips(items,now)[0].papers,2);
  a.notedAt = new Date(+a.notedAt - 1);
  assert.deepEqual(recurringTips(items,now),[]);
  a.notedAt = now;
  a.state = "done";
  assert.deepEqual(recurringTips(items,now),[]);
  assert.equal(chapterIndex(items)[0].rows.length,2);
  assert.equal(chapterIndex(items)[0].done,1);
  a.state = "noted";
  a.reason = b.reason = "SO.SLIP";
  assert.equal(recurringTips(items,now)[0].papers,2);
  a.notedAt = new Date(+now + 1);
  assert.deepEqual(recurringTips(items,now),[]);
});
