import { test } from "node:test";
import assert from "node:assert/strict";
import { NOTE_MAX, NOTE_MAX_MS, NOTE_MIN_MS, NOTE_QUEUE_MAX, connPill, dismissNote, emptyNotes, noteMs, pushNote, stepPrompt, tickNotes, type NoteState } from "@/lib/world/notify";

// Thông báo ngắn / lời nhắc tương tác / huy hiệu kết nối (docs/ai-reviews/qol-polish)

test("notify: gộp trùng — bấm L sáu lần chỉ còn MỘT dòng (khoá chung), đếm ×N khi cùng chữ", () => {
  let s: NoteState = emptyNotes();
  for (let i = 0; i < 6; i++) s = pushNote(s, { text: i % 2 ? "Đã ẩn chữ trên đầu (L)" : "Đã hiện chữ trên đầu (L)", key: "labels" }, i * 60);
  assert.equal(s.shown.length, 1);
  assert.equal(s.shown[0].text, "Đã ẩn chữ trên đầu (L)", "giữ trạng thái mới nhất");
  assert.equal(s.shown[0].count, 1, "chữ đổi → không đếm dồn");
  s = emptyNotes();
  for (let i = 0; i < 4; i++) s = pushNote(s, { text: "Chưa kết nối máy chủ" }, i * 100);
  assert.equal(s.shown.length, 1);
  assert.equal(s.shown[0].count, 4);
  assert.ok(s.shown[0].until >= 300 + NOTE_MIN_MS, "dòng trùng được gia hạn");
});

test("notify: tối đa NOTE_MAX dòng, thừa thì xếp hàng rồi lần lượt hiện (không mất)", () => {
  let s = emptyNotes();
  for (let i = 0; i < NOTE_MAX + 2; i++) s = pushNote(s, { text: `tin ${i}`, ms: 1000 }, 0);
  assert.equal(s.shown.length, NOTE_MAX);
  assert.equal(s.queue.length, 2);
  s = tickNotes(s, 500);
  assert.equal(s.shown.length, NOTE_MAX, "chưa hết hạn → chưa đổi");
  s = tickNotes(s, 1001);
  assert.deepEqual(s.shown.map((x) => x.text), ["tin 3", "tin 4"]);
  assert.equal(s.queue.length, 0);
  assert.equal(s.shown[0].until, 2001, "dòng vừa ra được tính giờ từ lúc hiện");
  // không đổi gì → trả đúng đối tượng cũ (React không vẽ lại)
  assert.equal(tickNotes(s, 1500), s);
});

test("notify: ưu tiên — cảnh báo đẩy dòng thường khi đầy; hàng đợi có trần", () => {
  let s = emptyNotes();
  for (let i = 0; i < NOTE_MAX; i++) s = pushNote(s, { text: `thường ${i}` }, i);
  s = pushNote(s, { text: "Mất kết nối", kind: "warn" }, 10);
  assert.ok(s.shown.some((x) => x.text === "Mất kết nối"));
  assert.ok(!s.shown.some((x) => x.text === "thường 0"), "dòng thường cũ nhất nhường chỗ");
  assert.equal(s.shown.length, NOTE_MAX);
  for (let i = 0; i < 20; i++) s = pushNote(s, { text: `x${i}` }, 20);
  assert.equal(s.queue.length, NOTE_QUEUE_MAX);
  s = pushNote(s, { text: "quan trọng", prio: 5 }, 30, true);
  assert.equal(s.queue[0].text, "quan trọng", "ưu tiên cao đứng đầu hàng");
  assert.equal(s.queue.length, NOTE_QUEUE_MAX);
});

test("notify: đang chuyển cảnh (giữ) → chỉ xếp hàng; hết giữ mới hiện", () => {
  let s = pushNote(emptyNotes(), { text: "Đã vào tổ (2/4)" }, 0, true);
  assert.equal(s.shown.length, 0);
  assert.equal(s.queue.length, 1);
  s = tickNotes(s, 3000, true);
  assert.equal(s.shown.length, 0, "vẫn giữ");
  s = tickNotes(s, 5000, false);
  assert.equal(s.shown.length, 1);
  assert.equal(s.shown[0].until, 5000 + noteMs("Đã vào tổ (2/4)"));
});

test("notify: thời gian theo độ dài chữ, chạm để tắt, chữ rỗng bị bỏ", () => {
  assert.equal(noteMs("Đã lưu ảnh PNG"), NOTE_MIN_MS);
  assert.ok(noteMs("x".repeat(60)) > NOTE_MIN_MS);
  assert.equal(noteMs("x".repeat(400)), NOTE_MAX_MS);
  let s = pushNote(emptyNotes(), { text: "a" }, 0);
  assert.equal(pushNote(s, { text: "   " }, 0), s);
  s = dismissNote(s, s.shown[0].id);
  assert.equal(s.shown.length, 0);
  assert.equal(dismissNote(s, 999), s);
});

test("prompt: đi ngang mép vùng tương tác không nhấp nháy (giữ ngắn rồi mới ẩn)", () => {
  const A = { id: "a" };
  const B = { id: "b" };
  let p = stepPrompt({ shown: null as typeof A | null, lostAt: 0 }, A, 0);
  assert.equal(p.shown, A);
  p = stepPrompt(p, null, 100);
  assert.equal(p.shown, A, "vừa mất → vẫn hiện");
  p = stepPrompt(p, A, 150);
  assert.equal(p.shown, A);
  assert.equal(p.lostAt, 0, "quay lại trong lúc giữ → không tắt / bật lại");
  p = stepPrompt(p, null, 200);
  p = stepPrompt(p, null, 300);
  assert.equal(p.shown, A, "chưa đủ thời gian giữ");
  p = stepPrompt(p, null, 400);
  assert.equal(p.shown, null, "mất hẳn → ẩn");
  p = stepPrompt(stepPrompt(p, A, 500), B, 510);
  assert.equal(p.shown, B, "đổi mục tiêu → đổi ngay");
  const same = stepPrompt(p, B, 520);
  assert.equal(same, p, "không đổi → cùng đối tượng");
});

test("connPill: chơi một mình không làm phiền; rớt mạng → đếm ngược thử lại", () => {
  assert.equal(connPill("off", false, 0, 0), null, "chưa từng nối được (không có máy chủ) → ẩn");
  assert.deepEqual(connPill("connecting", false, 0, 0), { mode: "connecting" });
  assert.deepEqual(connPill("online", true, 0, 0), { mode: "online" });
  assert.deepEqual(connPill("off", true, 4200, 1000), { mode: "retry", secs: 4 });
  assert.deepEqual(connPill("connecting", true, 0, 1000), { mode: "retry", secs: 0 });
  assert.deepEqual(connPill("off", true, 500, 1000), { mode: "retry", secs: 0 }, "không âm");
});
