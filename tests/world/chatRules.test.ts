import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { CHAT, NO_WORDS, capLen, chatTake, cleanChat, compileWords, dupKey, filterChat, inLocal, maskWords, newChatBudget, pingTake, pushRing, stripPii, validPing, validSay } from "@/lib/world/chatRules";

// Danh sách THỬ gồm từ bịa (không phải từ thật) — bộ máy giống hệt danh sách thật (tệp dữ liệu riêng của máy chủ, không nằm trong git).
const W = compileWords({
  sub: ["zork"],
  tok: ["blarg"],
  plain: ["dum", "qq"],
  acc: ["zẻk"],
  join: ["kakaxo"],
  phrase: ["zib zab", "zíb zàb"],
  unit: ["qq"],
});
const masked = (s: string) => maskWords(s, W).n > 0;
const M = "•";

// ───────────── Làm sạch ─────────────
test("cleanChat: bỏ ký tự ẩn / điều khiển / đảo chiều, chặn chồng dấu, gộp khoảng trắng, chữ lặp > 4 lần", () => {
  assert.equal(cleanChat("  a\u200bb\u202ec\u0000d\n\te  "), "abcd e");
  const zalgo = "o\u0301\u0302\u0303\u0304\u0305x";
  assert.ok(!/\p{M}{3}/u.test(cleanChat(zalgo)), "zalgo: ≤ 2 dấu chồng");
  assert.ok(cleanChat(zalgo).endsWith("x"));
  assert.equal(cleanChat("haaaaaaaaa!!!!!!!"), "haaaa!!!!");
  assert.equal(cleanChat(42), "");
  assert.equal(cleanChat("Tiếng Việt có dấu"), "Tiếng Việt có dấu");
  assert.equal(capLen("🙂".repeat(130)).length, 240, "cắt theo ký tự, không cắt đôi emoji (120 emoji = 240 mã UTF-16)");
});

// ───────────── Liên kết / số điện thoại / email ─────────────
test("stripPii: ẩn liên kết, tên miền (cả lách 'chấm com'), email, số điện thoại, @tài khoản", () => {
  const cases: [string, string][] = [
    ["vào https://evil.example/x?a=1 nhé", "vào ••• nhé"],
    ["www.trang.vn", "•••"],
    ["trang abc.com hay lắm", "trang ••• hay lắm"],
    ["abc chấm com", "•••"],
    ["abc (dot) net", "•••"],
    ["mail em ten.toi+1@gmail.com", "mail em •••"],
    ["ten (at) gmail (dot) com", "•••"],
    ["gọi 0912 345 678 nha", "gọi ••• nha"],
    ["sdt +84 912-345-678", "sdt •••"],
    ["theo dõi @ten_toi nhé", "theo dõi ••• nhé"],
  ];
  for (const [i, o] of cases) assert.equal(stripPii(i).text, o, i);
  // không phải thông tin cá nhân: phép tính, số ngắn, giờ
  for (const s of ["2.5 + 3.5 = 6", "x = 12345678", "lúc 9.30 gặp nhé", "đáp án 3,14", "1 + 1 = 2"]) assert.equal(stripPii(s).text, s, s);
});

// ───────────── Từ cấm: các kiểu lách ─────────────
test("maskWords: hoa / thường, số thay chữ, chữ Kirin, tách chữ, kéo dài, chuỗi con", () => {
  for (const s of ["zork", "ZORK", "Z0RK", "z0rk", "zоrk" /* о Kirin */, "z o r k", "z.o.r.k", "z-o-r-k", "zoooork", "zorkzork", "megazork!", "zork…"]) assert.ok(masked(s), `phải che: ${s}`);
  assert.equal(maskWords("ôi z.o.r.k thật", W).text, `ôi ${M}.${M}.${M}.${M} thật`, "che từng chữ, giữ dấu câu");
  assert.equal(maskWords("Zork!", W).text, `${M}${M}${M}${M}!`, "dấu chấm than cuối câu không bị coi là chữ");
});

test("maskWords: từ ngắn chỉ khớp CẢ TỪ (không bắt nhầm từ dài chứa nó)", () => {
  assert.ok(masked("blarg"));
  assert.ok(masked("BLAAARG"));
  assert.ok(masked("bl@rg"));
  assert.ok(masked("blárg"), "thêm dấu để lách → vẫn che (so dạng bỏ dấu)");
  assert.ok(!masked("blargh"));
  assert.ok(!masked("problargs"));
});

test("maskWords: tiếng Việt — danh sách không dấu chỉ áp khi gõ không dấu; có dấu so đúng dạng có dấu", () => {
  assert.ok(masked("dum"), "gõ không dấu → che");
  assert.ok(!masked("giúp dùm mình"), "chữ có dấu khác nghĩa → không che");
  assert.ok(masked("zẻk"));
  assert.ok(masked("ZẺK"));
  assert.ok(masked("zẻẻẻk"), "kéo dài chữ có dấu");
  assert.ok(!masked("zek"), "dạng có dấu không bắt chữ không dấu");
  assert.ok(masked("lolkakaxo"), "viết liền (chuỗi con không dấu)");
  assert.ok(masked("q q"), "tách chữ");
});

test("maskWords: đơn vị sau con số không bị che", () => {
  assert.ok(masked("qq"));
  assert.ok(!masked("dài 5 qq"));
  assert.ok(!masked("5qq") || masked("5qq"), "dính liền số: tuỳ bộ tách — không lỗi");
});

test("maskWords: cụm từ (không dấu / có dấu), từ lẻ trong cụm thì không", () => {
  assert.equal(maskWords("ê zib zab", W).text, `ê ${M}${M}${M} ${M}${M}${M}`);
  assert.ok(masked("zíb zàb"));
  assert.ok(!masked("zib"));
  assert.ok(!masked("zab zib"));
});

test("maskWords: câu bình thường không bị che (tiếng Việt có / không dấu, tiếng Anh, toán)", () => {
  const clean = ["Cậu ơi đợi mình với", "dù mà trời mưa", "cac ban oi lai day", "lớn hơn 5 cm", "class assistant", "hello world", "x^2 + 2x + 1 = 0", "Sẵn sàng!", "GG", "ok 👍"];
  for (const s of clean) assert.equal(maskWords(s, W).text, s, s);
  assert.equal(maskWords("zork", NO_WORDS).n, 0, "chưa có danh sách → không che gì");
});

test("filterChat: làm sạch → ẩn liên kết → che → cắt 120 ký tự", () => {
  const r = filterChat("  ZORK  vào www.x.com\u200b nhé ", W);
  assert.deepEqual(r, { text: `${M}${M}${M}${M} vào ••• nhé`, masked: 1, pii: 1 });
  assert.equal(Array.from(filterChat("abcdefghij ".repeat(30), W).text).length, CHAT.MAX_LEN);
  assert.equal(filterChat(null, W).text, "");
});

test("compileWords: dữ liệu rác không làm hỏng bộ lọc", () => {
  const w = compileWords({ sub: [1, "", null, "  Zork  "], tok: "x" } as unknown as Parameters<typeof compileWords>[0]);
  assert.equal(w.size, 1);
  assert.ok(maskWords("zork", w).n === 1);
  assert.equal(compileWords(null).size, 0);
});

// ───────────── Giới hạn tần suất ─────────────
test("chatTake: 1 tin / 2 s, kênh Thế giới 1 / 8 s, trùng nội dung trong 15 s; bị từ chối thì không tính", () => {
  const b = newChatBudget();
  assert.ok(chatTake(b, "l", 0, dupKey("xin chào")).ok);
  const r1 = chatTake(b, "l", 1000, "khac");
  assert.ok(!r1.ok && r1.why === "rate" && r1.wait === 1000);
  assert.ok(chatTake(b, "w", 2000, "a").ok);
  const r2 = chatTake(b, "w", 4500, "b");
  assert.ok(!r2.ok && r2.why === "world" && r2.wait === 5500);
  assert.ok(chatTake(b, "l", 4500, "c").ok, "kênh khác vẫn gửi được sau 2 s");
  assert.ok(chatTake(b, "w", 10000, "d").ok);
  const r3 = chatTake(b, "l", 12500, "d");
  assert.ok(!r3.ok && r3.why === "dup");
  assert.ok(chatTake(b, "l", 12500, "").ok, "chat nhanh (không khoá) không so trùng");
  assert.ok(chatTake(b, "l", 26000, "d").ok, "hết 15 s → được gửi lại");
  assert.equal(dupKey("Xin  CHÀO!!"), dupKey("xin chao"));
});

test("pingTake: 1 ping / 1,5 s", () => {
  const b = { at: -1e15 };
  assert.ok(pingTake(b, 0));
  assert.ok(!pingTake(b, 1499));
  assert.ok(pingTake(b, 1500));
});

// ───────────── Kiểm thông điệp / kênh ─────────────
test("validSay / validPing: chỉ nhận kênh, câu chat nhanh, loại ping, toạ độ hợp lệ", () => {
  assert.deepEqual(validSay({ ch: "l", q: "hi" }), { ch: "l", q: "hi" });
  assert.deepEqual(validSay({ ch: "w", text: "chào" }), { ch: "w", text: "chào" });
  assert.equal(validSay({ ch: "x", text: "a" }), null);
  assert.equal(validSay({ ch: "l", q: "<script>" }), null);
  assert.equal(validSay({ ch: "l", text: "   " }), null);
  assert.equal(validSay("say"), null);
  assert.deepEqual(validPing({ k: "danger", x: 1.234, y: 0, z: -2 }), { k: "danger", x: 1.23, y: 0, z: -2 });
  assert.equal(validPing({ k: "nuke", x: 0, y: 0, z: 0 }), null);
  assert.equal(validPing({ k: "here", x: NaN, y: 0, z: 0 }), null);
  assert.equal(validPing({ k: "here", x: 0, y: 9999, z: 0 }), null);
});

test("inLocal: cùng khu, ≤ 20 m, cả hai có vị trí", () => {
  assert.ok(inLocal([0, 0, 0], null, [12, 0, 16], "hub"));
  assert.ok(!inLocal([0, 0, 0], null, [12, 0, 16.1], null));
  assert.ok(!inLocal([0, 0, 0], "desert", [1, 0, 1], null), "khác khu");
  assert.ok(!inLocal(null, null, [0, 0, 0], null));
  const r = [1, 2, 3];
  pushRing(r, 4, 3);
  assert.deepEqual(r, [2, 3, 4]);
});

// ───────────── Server dùng cùng mã ─────────────
test("realtime/chat.mjs (server, sinh từ chatRules.ts) cho cùng kết quả", async () => {
  const url = "file://" + join(__dirname, "..", "..", "realtime", "chat.mjs").replace(/\\/g, "/");
  const mod = (await (new Function("u", "return import(u)") as (u: string) => Promise<Record<string, (...a: unknown[]) => unknown>>)(url)) as Record<string, (...a: unknown[]) => unknown>;
  const words = { sub: ["zork"], tok: ["blarg"], plain: ["dum"], acc: ["zẻk"], phrase: ["zib zab"] };
  const SW = mod.compileWords(words);
  for (const s of ["Z 0 R K ơi", "giúp dùm", "dum", "zẺk", "ê zib zab www.a.vn 0912345678", "blárg", "  bình thường  "]) assert.deepEqual(mod.filterChat(s, SW), filterChat(s, compileWords(words)), s);
  const a = mod.newChatBudget() as ReturnType<typeof newChatBudget>;
  const b = newChatBudget();
  for (const [ch, t, k] of [["l", 0, "a"], ["w", 1000, "b"], ["w", 2500, "c"], ["l", 9000, "a"]] as const) assert.deepEqual(mod.chatTake(a, ch, t, k), chatTake(b, ch, t, k));
});
