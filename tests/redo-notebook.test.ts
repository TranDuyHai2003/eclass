import { test } from "node:test";
import assert from "node:assert/strict";
import type { BookItem } from "@/lib/redo/book";
import { hasDrawing, trimWorkspace } from "@/lib/redo/workspace-lines";
import { byNeed, category, chapterIndex, fullShelf, kindOf, questionNumber, shelfOf } from "@/lib/redo/notebook";
import { chapterName } from "@/lib/redo/chapter-name";
import { ownWords } from "@/lib/redo/reminder";
import { todayFor } from "@/lib/redo/today";
import { existsSync } from "node:fs";
import { asCovers, coverItem, coverOf, COVER_PRICE, COVERS, SKINS } from "@/lib/redo/cover";
import { ITEM_BY_ID } from "@/lib/game/items";
import { kindCounts, KINDS, mixRound, QUICK, quickRound, ROUND, SKIN_LOOK, volumeOf } from "@/lib/redo/shelf";
import { ALL_REASONS, QUICK_REASONS, reasonOf, UNSURE } from "@/lib/redo/reasons";

function row(id: string, code: string | null, n = Date.now(), chapter = "A"): BookItem {
  return { itemId: id, testId: id, chapterId: chapter, chapterTitle: "Chương 1",
    courseTitle: "Toán 12", label: "Câu 1", testTitle: "Bài", href: "/",
    unsure: false, reason: code, note: null, tries: 0, state: "open", dueAt: new Date(), wrongAt: new Date(n),
    doneAt: null, level: "CB", type: "SHORT_ANSWER", subs: [], gradable: true, twin: null, putAwayAt: null, area: { grade: 12, topic: null }, guess: null };
}
test("Giữ nội dung trong ngoặc nếu không phải nhãn phân môn", () => {
  const title = chapterName("CHƯƠNG 1 (HÌNH HỌC KHÔNG GIAN): QUAN HỆ SONG SONG");
  assert.equal(title.part, "");
  assert.match(title.name, /hình học không gian.*quan hệ song song/i);
  assert.equal(chapterName("Chương 1 (ĐẠI SỐ): Hàm số").part, "Đại số");
});

test("Câu hay đã làm đúng vẫn ở ngăn cũ và tính là đã xong", () => {
  const now = new Date();
  const item: BookItem = { ...row("a", null), state: "saved", saved: { attemptId: "a", questionId: "q" } };
  assert.equal(chapterIndex([item])[0].done, 0);
  item.doneAt = now;
  assert.equal(chapterIndex([item])[0].done, 1);
  assert.equal(shelfOf(item), "saved");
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
test("Bìa: mã lạ thì về bìa gốc, kể cả khi lưu theo từng cuốn", () => {
  assert.equal(coverOf("url(x)").id, "blue");
  assert.deepEqual(asCovers({ a: "dem-sao", b: "url(x)", c: "green", d: 5 }), { a: "dem-sao" });
  for (const v of [null, "x", [1], 3]) assert.deepEqual(asCovers(v), {});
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
test("Kệ đủ quyển từ đầu: lớp 10, 11 chỉ học kì 2, chương chưa dạy chỉ có số", () => {
  const c = (id: string, title: string, lessons = 1) => ({ id, title, lessons });
  const web10 = [c("a", "CHƯƠNG 1 (ĐẠI): MỆNH ĐỀ VÀ TẬP HỢP"), c("b", "Chương 2 (HÌNH) - VECTƠ"), c("d", "Luyện đề trọng tâm cuối kỳ 1"), c("e", "CHƯƠNG 6 (ĐẠI): HÀM SỐ, ĐỒ THỊ VÀ ỨNG DỤNG")];
  const see = (l: ReturnType<typeof fullShelf>) => l.map((x) => [x.title.slice(0, 8), !!x.soon]);
  assert.deepEqual(see(fullShelf("10", "Lớp 10", web10, new Set())), [["CHƯƠNG 6", false], ["Chương 7", true], ["Chương 8", true], ["Chương 9", true]]);
  assert.deepEqual(fullShelf("10", "Lớp 10", web10, new Set(["b", "d"])).map((x) => x.id), ["b", "d", "e", "soon:Lớp 10:7", "soon:Lớp 10:8", "soon:Lớp 10:9"], "em có câu ở chương học kì 1 thì không mất quyển đó");
  const web12 = [0, 1, 2, 3, 4, 5].map((n) => c("k" + n, `CHƯƠNG ${n}: TÊN`)).concat(c("k6", "Chương 6", 0), c("l", "LUYỆN ĐỀ"));
  assert.deepEqual(fullShelf("12", "12", web12, new Set()).map((x) => [x.id, !!x.soon]), [["k0", false], ["k1", false], ["k2", false], ["k3", false], ["k4", false], ["k5", false], ["k6", true]]);
  assert.deepEqual(fullShelf(null, "Khác", web10, new Set()).map((x) => x.id), ["a", "b", "e"], "không rõ khối thì giữ như trên web");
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
test("Số câu lấy theo cả đề; nhãn lạ thì giữ nguyên", () => {
  const no = (label: string) => questionNumber({ ...row("a", null), label });
  assert.equal(no("Phần 2, câu 2 (câu 15 của đề)"), "Câu 15");
  assert.equal(no("Phần 1, câu 7"), "Câu 7");
  assert.equal(no("Bài thêm"), "Bài thêm");
});
test("Mỗi câu đúng một loại, hai mức quên cách làm gộp chung, bốn loại có hộp riêng", () => {
  const kept = row("luu:1", null);
  kept.saved = { attemptId: "a", questionId: "q" };
  const items = [row("1", null), row("2", "SO.SLIP"), row("3", "SO.BASIC"), row("4", "SO.HIGH"), row("5", "SO.NEW"), row("6", "GIO.OTHER"), kept];
  const n = kindCounts(items);
  assert.equal(n.reduce((s, x) => s + x.n, 0), items.length);
  assert.equal(n.find((x) => x.key === "forget")!.n, 2);
  assert.equal(Object.values(KINDS).filter((k) => k.box).length, 4);
});
test("Tên và tranh bìa: đủ ba khối, từ riêng thắng từ chung, chương lạ vẫn có tranh", () => {
  const look = (t: string) => { const v = volumeOf("c", t); return [v.no, v.name, v.art]; };
  assert.deepEqual(look("CHƯƠNG 5: OXYZ"), ["Chương 5", "Oxyz", "oxyz"]);
  assert.equal(look("Chương 5: Phương pháp toạ độ trong không gian")[1], "Oxyz");
  assert.equal(look("Chương 2: Vectơ và hệ trục toạ độ trong không gian")[1], "Vectơ");
  assert.equal(look("Chương 7: Phương pháp toạ độ trong mặt phẳng")[1], "Tọa độ Oxy");
  assert.deepEqual(look("CHƯƠNG 2: TỌA ĐỘ VECTO "), ["Chương 2", "Tọa độ vectơ", "vecto"]);
  assert.deepEqual(look("CHƯƠNG 6: HÀM SỐ MŨ VÀ LOGARIT"), ["Chương 6", "Mũ và logarit", "mu-logarit"]);
  assert.deepEqual(look("Chương 1: Ứng dụng đạo hàm để khảo sát hàm số").slice(1), ["Đạo hàm", "dao-ham"]);
  assert.deepEqual(look("CHƯƠNG 4 (HÌNH): QUAN HỆ SONG SONG TRONG KHÔNG GIAN"), ["Hình học, chương 4", "Quan hệ song song", "song-song"]);
  assert.equal(look("Chương 9: Tên hoàn toàn mới")[1], "Tên hoàn toàn mới");
  assert.equal(volumeOf("loose:x", "gì cũng được").name, "Bài chung");
  for (const t of ["xác suất", "tổ hợp", "số liệu", "nguyên hàm", "oxy", "lượng giác", "tam giác", "dãy số", "giới hạn", "vuông góc", "bất phương trình", "tập hợp", "hàm số", "kỹ năng", "luyện đề"])
    assert.ok(existsSync(`public/so-loi/ke/${volumeOf("c", t).art}.svg`), t);
  assert.deepEqual(Object.keys(SKIN_LOOK).sort(), SKINS.map((c) => c.id).sort());
});
test("Tổng ôn: tối đa 10 câu, đan các chương, câu hay nhầm trước, bỏ câu máy không chấm được", () => {
  const book = (c: string, n: number) => Array.from({ length: n }, (_, i) => row(`${c}${i}`, i === n - 1 ? "SO.SLIP" : "SO.NEW", 1, c));
  const a = book("a", 12), b = book("b", 2), c = book("c", 1);
  c[0].gradable = false;
  const round = mixRound([a, b, c]).map((i) => i.itemId);
  assert.equal(round.length, ROUND);
  assert.equal(new Set(round).size, ROUND);
  assert.deepEqual(round.slice(0, 4), ["a11", "b1", "a0", "b0"]);
  a[11].doneAt = new Date();
  assert.equal(mixRound([a]).some((i) => i.itemId === "a11"), false, "câu đã làm lại đúng xếp sau cùng");
  assert.deepEqual(mixRound([]), []);
});

test("Ôn nhanh: tối đa ba câu, câu tới hẹn trước, chỉ một câu chưa biết làm, bỏ câu đã cất", () => {
  const now = new Date("2027-01-10T12:00:00Z"), day = (n: number) => new Date(+now + n * 86400_000);
  const due = (id: string, code: string, n: number, more: Partial<BookItem> = {}): BookItem => ({ ...row(id, code), dueAt: day(n), ...more });
  const rows = [due("sau", "SO.BASIC", 2), due("moi1", "SO.NEW", -3), due("moi2", "SO.NEW", -2), due("quen", "SO.BASIC", -1),
    due("cat", "SO.BASIC", -9, { putAwayAt: now }), due("xong", "SO.BASIC", -9, { doneAt: now, state: "done" })];
  const ids = quickRound(rows, now).map((i) => i.itemId);
  assert.equal(ids.length, QUICK);
  assert.deepEqual(ids, ["moi1", "quen", "sau"]);
  assert.deepEqual(quickRound(rows, now, new Set(ids)).map((i) => i.itemId), ["moi2", "xong"]);
  assert.deepEqual(quickRound([], now), []);
});
test("Nhắc trước bài: lời em ghi ở đúng chương, chương khác thì không", () => {
  const at = (n: number) => new Date(2027, 0, n);
  const own = ownWords([{ reason: "SO.SLIP", at: at(1), note: "Xem lại dấu", here: true }, { reason: null, at: at(5), note: "Chương khác", here: false }], null);
  assert.equal(own?.note, "Xem lại dấu");
  assert.equal(ownWords([{ reason: "SO.SLIP", at: at(1), note: "Chương khác", here: false }], null), null);
});
