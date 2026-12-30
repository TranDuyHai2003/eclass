import { test } from "node:test";
import assert from "node:assert/strict";
import type { BookItem } from "@/lib/redo/book";
import { hasDrawing, trimWorkspace } from "@/lib/redo/workspace-lines";
import { paperTopics, questionPieces, strips, wrapStem } from "@/lib/redo/question-layout";
import { category, chapterIndex, groupPapers, questionTitle, searchBook } from "@/lib/redo/notebook";
import { byNeed, kindOf, shelfCounts, shelfOf, SHELVES } from "@/lib/redo/notebook";
import { chapterName } from "@/lib/redo/chapter-name";
import { todayFor, weekNote } from "@/lib/redo/today";
import { existsSync } from "node:fs";
import { cleanGoal, coverItem, coverOf, COVER_PRICE, COVERS, GOAL_MAX } from "@/lib/redo/cover";
import { ITEM_BY_ID } from "@/lib/game/items";
import { recurringTips } from "@/lib/redo/recurring";
import { ALL_REASONS, QUICK_REASONS, reasonOf, UNSURE } from "@/lib/redo/reasons";

test("Dạng in trên đề, bỏ số câu trùng và lấy đầu đề nếu nhãn chung chung", () => {
  assert.deepEqual(paperTopics([
    ["Câu 2", "Biết | Đối xứng qua trục", "Câu 6", "Hiểu | Góc"],
    ["Câu 6", "Hiểu | Hàm số", "Câu 29", "⋆", "Vận dụng cao | Luyện tập", "Sở Ninh Bình", "Trạm", "kiểm", "soát không lưu của sân bay"],
  ]), { "Câu 2": "Đối xứng qua trục", "Câu 29": "Trạm kiểm soát không lưu…" });
});

test("Ngắt thân đề chỉ ở khoảng trắng, giữ dấu trừ mảnh và đủ bốn đáp án", () => {
  const width = 1000, height = 100;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const mark = (x: number, y: number, w: number, h: number) => {
    for (let r = y; r < y + h; r++) data.fill(0, 4 * (r * width + x), 4 * (r * width + x + w));
  };
  mark(50, 0, 230, 20);
  mark(300, 0, 312, 20);
  mark(623, 0, 110, 20);
  mark(740, 10, 12, 1);
  mark(760, 0, 180, 20);
  mark(50, 28, 48, 16);
  for (let x = 70; x <= 730; x += 220) mark(x, 70, 120, 20);
  const image = { data, width, height };
  const pieces = questionPieces(image);
  assert.equal(wrapStem(image, pieces, 0), pieces);
  const wrapped = wrapStem(image, pieces, 300);
  assert.equal(wrapped.length, 5);
  assert.ok(wrapped[0].basis! < pieces[0].width / 2);
  const ink = (parts: typeof pieces) => parts.flatMap(p => strips(p).flatMap(s => {
    const points = [];
    for (let y = p.y; y < p.y + p.height; y++) for (let x = s.x; x < s.x + s.width; x++)
      if (!data[4 * (y * width + x)]) points.push(y * width + x);
    return points;
  }));
  assert.deepEqual(ink(wrapped).sort(), ink(pieces).filter(n => n >= 20000 || n % width >= 300).sort());
  mark(280, 10, 20, 1);
  assert.equal(wrapStem(image, pieces, 300), pieces);
});

test("Đề hai cột giữ từng điểm mực đúng một lần, bốn lựa chọn vẫn cùng hàng", () => {
  const width = 1000, height = 260;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const ink = new Set<number>();
  function mark(x: number, y: number, w: number, h: number) {
    for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) {
      ink.add(r * width + c);
      data[4 * (r * width + c)] = 0;
    }
  }
  for (const y of [10, 35, 60, 85]) mark(40, y, 565, 15);
  for (let i = 0; i < 150; i++) mark(700 + i, i, 2, 1);
  for (const x of [80, 310, 540, 770]) mark(x, 190, 55, 18);
  mark(999, 259, 1, 1);
  data[data.length - 4] = 254;
  const pieces = questionPieces({ data, width, height });
  assert.deepEqual(pieces.map(p => p.x), [40, 700, 80, 999]);
  assert.ok(width / pieces[0].width > 1.5);
  assert.equal(pieces[2].gaps?.length, 3);
  const remaining = new Set(ink);
  let count = 0;
  for (const p of pieces) for (const s of strips(p)) {
    for (let y = p.y; y < p.y + p.height; y++) for (let x = s.x; x < s.x + s.width; x++) {
      const pos = y * width + x;
      if (ink.has(pos)) {
        assert.ok(remaining.delete(pos), "Lặp điểm mực");
        count++;
      }
    }
  }
  assert.equal(count, ink.size);
  assert.equal(remaining.size, 0);
});

test("Chỉ bỏ đầu viền xanh sát mép cắt Bài làm sau đủ bốn đáp án", () => {
  const width = 1000, height = 120;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const mark = (x: number, y: number, size: number, blue = false) => {
    for (let k = 0; k < size; k++) data.set(blue ? [0, 80, 240] : [0, 0, 0], 4 * (y * width + x + k));
  };
  mark(70, 10, 800);
  for (const x of [80, 310, 540, 770]) mark(x, 75, 55);
  mark(70, 119, 6, true);
  const img = { data, width, height };
  const offset = data.slice();
  offset.fill(255, 4 * 119 * width);
  offset.set(data.slice(4 * (119 * width + 70), 4 * (119 * width + 76)), 4 * (118 * width + 71));
  const shifted = { ...img, data: offset };
  assert.equal(questionPieces(shifted).length, 3);
  assert.equal(questionPieces(shifted, true).length, 2);
  offset.set([0, 0, 0], 4 * (118 * width + 71));
  assert.equal(questionPieces(shifted, true).length, 3);
  const full = questionPieces(img);
  assert.equal(full.length, 3);
  assert.deepEqual(questionPieces(img, true), full.slice(0, 2));
  mark(70, 118, 6, true);
  assert.deepEqual(questionPieces(img, true), full.slice(0, 2));
  const thicker = data.slice();
  thicker.copyWithin(4 * 117 * width, 4 * 118 * width, 4 * 119 * width);
  assert.deepEqual(questionPieces({ ...img, data: thicker }, true), full.slice(0, 2));
  mark(70, 118, 6);
  mark(70, 119, 6);
  assert.equal(questionPieces(img, true).length, 3);
  mark(70, 119, 6, true);
  mark(70, 118, 6, true);
  mark(70, 116, 6, true);
  assert.equal(questionPieces(img, true).length, 3);
});

test("Khoảng trống giữa hai vế công thức hoặc hai cột chữ không đủ để tách hình", () => {
  const width = 500, height = 100;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  assert.deepEqual(questionPieces({ data, width, height }), []);
  for (let y = 0; y < 90; y++) {
    const row = 4 * width * y;
    data.fill(0, row + 40, row + 1040);
    data.fill(0, row + 1360, row + 1840);
  }
  for (const columns of [false, true]) {
    if (columns) for (let y = 10; y < 90; y += 15) data.fill(255, y * width * 4, (y + 5) * width * 4);
    const pieces = questionPieces({ data, width, height });
    assert.equal(pieces.length, 1);
    assert.equal(pieces[0].width, 450);
  }
});

function row(id: string, code: string | null, n = Date.now(), chapter = "A"): BookItem {
  return { itemId: id, testId: id, chapterId: chapter, chapterTitle: "Chương 1",
    courseTitle: "Toán 12", label: "Câu 1", testTitle: "Bài", href: "/",
    reason: code, note: null, tries: 0, state: "open", dueAt: new Date(), wrongAt: new Date(n),
    doneAt: null, level: "CB", type: "SHORT_ANSWER", area: { grade: 12, topic: null }, guess: null };
}
test("Trong từng đề xếp tăng theo số toàn đề, không đổi danh sách ưu tiên ôn", () => {
  const items = ["Câu 1 (câu 15 của đề)", "Câu 9", "Câu 6", "Câu 7", "Câu 2"].map((label, n) => ({
    ...row(String(n), null), label, testId: n % 2 ? "a" : "b",
  }));
  assert.deepEqual(groupPapers(items).map(p => p.items.map(i => i.itemId)), [["4", "2", "0"], ["3", "1"]]);
  assert.deepEqual(items.map(i => i.itemId), ["0", "1", "2", "3", "4"]);
});

test("Gom câu xen kẽ theo mã đề, chỉ đưa dạng chung lên đầu nhóm", () => {
  const a = { ...row("a", null), topic: "Mặt cầu" };
  const b = row("b", null);
  const c = { ...a, itemId: "c", label: "Câu 2" };
  assert.deepEqual(groupPapers([a, b, c]), [
    { items: [a, c], topic: "Mặt cầu" },
    { items: [b], topic: undefined },
  ]);
  assert.equal(groupPapers([a, { ...c, topic: "Mặt phẳng" }])[0].topic, undefined);
});

test("Tiêu đề dùng số toàn đề, tìm được dạng bài và số cũ trong phần", () => {
  const item = { ...row("a", null), label: "Phần 2, câu 2 (câu 15 của đề)", topic: "Góc hai mặt phẳng" };
  assert.equal(questionTitle(item), "Câu 15 · Góc hai mặt phẳng");
  for (const term of ["goc hai mat", "câu 15", "câu 2"]) assert.deepEqual(searchBook([item], term), [item]);
  assert.equal(questionTitle({ ...item, topic: "", label: "Phần 1, câu 7" }), "Câu 7 · Trả lời ngắn");
});

test("Giữ nội dung trong ngoặc nếu không phải nhãn phân môn", () => {
  const title = chapterName("CHƯƠNG 1 (HÌNH HỌC KHÔNG GIAN): QUAN HỆ SONG SONG");
  assert.equal(title.part, "");
  assert.match(title.name, /hình học không gian.*quan hệ song song/i);
  assert.equal(chapterName("Chương 1 (ĐẠI SỐ): Hàm số").part, "Đại số");
});

test("Câu hay đã làm đúng vẫn ở ngăn cũ và tính đúng một lần trong tuần", () => {
  const now = new Date();
  const item: BookItem = { ...row("a", null), state: "saved", saved: { attemptId: "a", questionId: "q", subs: [] } };
  assert.equal(chapterIndex([item])[0].done, 0);
  item.doneAt = now;
  assert.equal(chapterIndex([item])[0].done, 1);
  assert.equal(shelfOf(item), "saved");
  assert.equal(weekNote([item], now), "Bảy ngày qua em làm lại đúng 1 câu.");
  assert.equal(weekNote([item], new Date(+now + 7 * 86400000)), "");
});

test("Chỉ cắt nhãn Bài làm ở cuối đề, không cắt khi còn nội dung", () => {
  const segment = { page: 1, top: 10, bottom: 50 };
  const lines = [{ top: 11, text: "Câu 18" }, { top: 32, text: "Bài làm: ..." }, { top: 36, text: "……" }];
  assert.equal(trimWorkspace(segment, lines).bottom, 31.8);
  assert.equal(trimWorkspace(segment, [...lines, { top: 40, text: "d) Tìm x" }]), segment);
  assert.equal(trimWorkspace(segment, []), segment);
});

test("BTVN 7: mép tử số Câu 3 nhô vào cuối Câu 2 không làm hiện lại Bài làm", () => {
  const segment = { page: 1, top: 31.9, bottom: 42.8 };
  const lines = [
    { top: 32.2, baseline: 33.5, text: "Câu 2" },
    { top: 40.57, baseline: 41.4, text: "Bài làm:" },
    { top: 42.55, baseline: 43.84, text: "x + 1" },
  ];
  assert.ok(Math.abs(trimWorkspace(segment, lines).bottom - 40.37) < 0.001);
  assert.equal(trimWorkspace(segment, [...lines, { top: 42, baseline: 42.7, text: "d) Tìm x" }]), segment);
});

test("Dưới chữ Bài làm còn hình vẽ thì không cắt đề", () => {
  const rows = (s: string) => [...s].map((c) => c === "#");
  assert.equal(hasDrawing(rows("######..##...##...##...")), false);
  assert.equal(hasDrawing(rows("..##..####################..")), true);
  assert.equal(hasDrawing([]), false);
});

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
  assert.equal(kindOf({ reason: null, saved: { attemptId: "a", questionId: "q", subs: [] } }), "saved");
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

test("Tên chương: tách số, viết thường lại dòng viết hoa, giữ Oxyz và phần Đại, Hình", () => {
  assert.deepEqual(chapterName("CHƯƠNG 5: OXYZ"), { no: "5", name: "Oxyz", part: "" });
  assert.deepEqual(chapterName("CHƯƠNG 2: TỌA ĐỘ VECTO "), { no: "2", name: "Tọa độ vectơ", part: "" });
  assert.equal(chapterName("Chương 2. Tọa độ vecto").name, "Tọa độ vectơ");
  assert.deepEqual(chapterName("CHƯƠNG 4 (HÌNH): QUAN HỆ SONG SONG TRONG KHÔNG GIAN"), { no: "4", name: "Quan hệ song song trong không gian", part: "Hình học" });
  assert.deepEqual(chapterName("Chương 2 (ĐẠI) - BẤT PHƯƠNG TRÌNH"), { no: "2", name: "Bất phương trình", part: "Đại số" });
  assert.deepEqual(chapterName("CHƯƠNG 4 "), { no: "4", name: "Chương 4", part: "" });
  assert.deepEqual(chapterName("CHƯƠNG VECTƠ ĐỢT 1"), { no: "", name: "Chương vectơ đợt 1", part: "" });
  assert.deepEqual(chapterName("Luyện đề Tinh hoa"), { no: "", name: "Luyện đề Tinh hoa", part: "" });
});
test("Mục lục đủ chương theo thứ tự trên web, chương trống vẫn có tên", () => {
  const c = (id: string) => ({ id, title: "Chương " + id, course: "Toán 12" });
  const list = chapterIndex([row("1", null, 9, "2"), row("2", null, 99, "4"), row("3", null, 5, "lạ")], [c("1"), c("2"), c("3"), c("4")]);
  assert.deepEqual(list.map((x) => [x.id, x.rows.length]), [["1", 0], ["2", 1], ["3", 0], ["4", 1], ["lạ", 1]]);
});
test("Các ngăn: mỗi câu đúng một ngăn, hai mức quên cách làm gộp chung, câu hay ở cuối", () => {
  const kept = row("luu:1", null); kept.saved = { attemptId: "a", questionId: "q", subs: [] };
  const items = [row("1", null), row("2", "SO.SLIP"), row("3", "SO.BASIC"), row("4", "SO.HIGH"), row("5", "SO.NEW"), row("6", "GIO.OTHER"), kept];
  assert.equal(shelfCounts(items).reduce((s, x) => s + x.n, 0), items.length);
  assert.equal(shelfOf(items[2]), "forget");
  assert.equal(shelfOf(items[3]), "forget");
  assert.equal(SHELVES.at(-1)!.key, "saved");
  assert.equal(shelfCounts(items).find((x) => x.key === "forget")!.n, 2);
});
test("Bìa: mã không trùng, có đủ tranh, giá đúng 100 xu, không đụng mã đồ của Tiệm quà, chữ đủ đậm", () => {
  assert.equal(new Set(COVERS.map((c) => c.id)).size, COVERS.length);
  assert.ok(!COVERS[0].price, "bìa mặc định phải miễn phí");
  assert.ok(COVERS.filter((c) => !c.price).length >= 5);
  const lum = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const c of COVERS) {
    assert.ok(existsSync(`public/so-loi/${c.art}.svg`), c.id);
    assert.ok(c.price === undefined || c.price === COVER_PRICE);
    assert.equal(ITEM_BY_ID[coverItem(c.id)], undefined);
    assert.ok(contrast(c.ink, c.paper) >= 4.5, `${c.id}: chữ nhấn quá nhạt`);
    assert.ok(contrast("#ffffff", c.ground) >= 4.2, `${c.id}: chữ trắng trên bìa quá nhạt`);
    assert.ok(contrast("#4d607f", c.bg) >= 4.5, c.id);
  }
});
