import { test } from "node:test";
import assert from "node:assert/strict";
import type { BookItem } from "@/lib/redo/book";
import { category, chapterIndex, searchBook } from "@/lib/redo/notebook";
import { byNeed, kindOf } from "@/lib/redo/notebook";
import { todayFor, weekNote } from "@/lib/redo/today";
import { cleanGoal, coverOf, GOAL_MAX } from "@/lib/redo/cover";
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
  for (const code of [null, UNSURE, "unknown", "GIO.OTHER"]) assert.equal(category(code), "other");
  // Lỗi cụ thể về cách làm: theo mức của câu, không theo điểm của em
  assert.equal(category("OX12.DISTABS"), "SO.BASIC");
  assert.equal(category("OX12.DISTABS", "TB"), "SO.BASIC");
  assert.equal(category("OX12.DISTABS", "NC"), "SO.HIGH");
  assert.equal(category("TINH.MOVE", "NC"), "SO.SLIP");
  assert.equal(category("CACH.START"), "SO.NEW");
  assert.equal(category("TINH.MOVE"), "SO.SLIP");
});
test("Hai chương trùng tên vẫn tách biệt, giữ cả câu chưa phân loại và nhầm lẫn", () => {
  const a = row("1", null, 1), b = row("2","SO.SLIP",5), c = row("3","SO.NEW",2,"B");
  b.state = "noted"; a.state = "done";
  const chapters = chapterIndex([a,c,b]);
  assert.equal(chapters.length,2);
  assert.deepEqual(chapters[0].rows,[b,a]);
  assert.equal(chapters[0].done,1);
  assert.equal(chapters[0].counts.get("none"),1);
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

test("Mỗi câu vào đúng một nhóm: tự lưu, chưa ghi, bốn lý do nhanh, lỗi khác", () => {
  assert.equal(kindOf({ reason: null }), "none");
  assert.equal(kindOf({ reason: UNSURE }), "none");
  assert.equal(kindOf({ reason: "TINH.MOVE" }), "SO.SLIP");
  assert.equal(kindOf({ reason: "OX12.DISTABS" }), "SO.BASIC");
  assert.equal(kindOf({ reason: "GIO.OTHER" }), "other");
  assert.equal(kindOf({ reason: null, saved: { attemptId: "a", questionId: "q" } }), "saved");
});
test("Câu hôm nay: đã tới hẹn, câu dễ trước, bỏ câu nâng cao, câu xong và câu tự lưu", () => {
  const now = new Date("2026-12-30T08:00:00+07:00"), past = new Date(+now - 1000), future = new Date(+now + 86400000);
  const hard = row("nc", null), done = row("done", null), easy = row("cb", null), mid = row("tb", null), later = row("later", null), kept = row("luu:1", null);
  hard.level = "NC"; mid.level = "TB"; done.state = "done"; kept.state = "saved";
  for (const i of [hard, done, easy, mid, kept]) i.dueAt = past;
  later.dueAt = future;
  assert.equal(todayFor([hard, mid, done, kept, easy, later], now).item?.itemId, "cb");
  const rest = todayFor([hard, done, kept, later], now);
  assert.equal(rest.item, null);
  assert.equal(+rest.nextDueAt!, +future);
  assert.deepEqual(todayFor([], now), { item: null, why: "", nextDueAt: null });
});
test("Câu hôm nay chỉ nhắc điều em đã ghi, không đưa lỗi web đoán ra", () => {
  const now = new Date(), i = row("1", null, +now, "A");
  i.dueAt = new Date(+now - 1); i.guess = { picked: "A", reason: "OX12.DIR", why: "đọc thẳng mẫu số" };
  assert.ok(!/mẫu số|OX12/.test(todayFor([i], now).why));
  i.reason = UNSURE;
  assert.ok(!/Em đã ghi/.test(todayFor([i], now).why));
  i.reason = "SO.BASIC";
  assert.match(todayFor([i], now).why, /^Em đã ghi: Quên cách làm/);
  i.note = "nhớ xét dấu";
  assert.match(todayFor([i], now).why, /nhớ xét dấu/);
});
test("Ghi nhận bảy ngày: chỉ đếm câu tự làm lại đúng, chưa có thì im lặng", () => {
  const now = new Date("2026-12-30T08:00:00+07:00"), a = row("a", null), b = row("b", null), c = row("c", "SO.SLIP");
  a.state = b.state = "done"; c.state = "noted";
  a.doneAt = new Date(+now - 86400000); b.doneAt = new Date(+now - 8 * 86400000);
  assert.equal(weekNote([a, b, c], now), "Bảy ngày qua em làm lại đúng 1 câu.");
  assert.equal(weekNote([b, c], now), "");
});
test("Bìa: màu lạ thì về màu mặc định, mục tiêu được cắt gọn", () => {
  assert.equal(coverOf("url(x)").id, "blue");
  assert.equal(cleanGoal("  8   điểm  "), "8 điểm");
  assert.equal(cleanGoal("   "), null);
  assert.equal(cleanGoal(5), null);
  assert.equal(cleanGoal("a".repeat(200))!.length, GOAL_MAX);
});

test("Trong chương: câu còn phải làm lên đầu, câu nâng cao tuỳ chọn sau, câu đã xong xuống cuối", () => {
  const done = row("done", null, 9), slip = row("slip", "SO.SLIP", 8), hard = row("nc", null, 7), old = row("old", null, 1), fresh = row("new", null, 5), kept = row("luu:1", null, 6);
  done.state = "done"; slip.state = "noted"; hard.level = "NC"; kept.state = "saved";
  assert.deepEqual([done, slip, hard, old, fresh, kept].sort(byNeed).map((i) => i.itemId), ["new", "old", "luu:1", "nc", "slip", "done"]);
});
