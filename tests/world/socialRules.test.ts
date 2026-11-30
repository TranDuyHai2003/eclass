import { test } from "node:test";
import assert from "node:assert/strict";
import { QUOTAS, SOCIAL, isFriendKey, pairOf, peekQuota, takeQuota, type Windows, peekRate, presenceView, safeName, takeRate, validBud, validDm, validDmh, validDmRead, validDmReport, validHide, validWho, whoPage, whoSnapshot, type Buckets } from "@/lib/world/social/rules";
import { CHAT, NO_WORDS, compileWords, filterChat, isQuick, MASK } from "@/lib/world/chatRules";

const K = "AbCdEf012345";
const K2 = "zzzzzzzzzzz_";

// ───────────── Kiểm thông điệp (schema chặt, trường lạ bỏ qua) ─────────────
test("validBud: invite theo id kết nối, block theo id HOẶC k, còn lại theo k; rác → null", () => {
  assert.deepEqual(validBud({ op: "invite", id: "ab12cd34" }), { op: "invite", id: "ab12cd34" });
  assert.equal(validBud({ op: "invite", k: K }), null, "invite phải là người đang gặp (id kết nối)");
  assert.deepEqual(validBud({ op: "accept", k: K }), { op: "accept", k: K });
  assert.deepEqual(validBud({ op: "block", id: "ab12cd34" }), { op: "block", id: "ab12cd34" });
  assert.deepEqual(validBud({ op: "block", k: K }), { op: "block", k: K });
  assert.equal(validBud({ op: "block", k: K, id: "ab12cd34" }), null, "mơ hồ → bỏ");
  for (const bad of [null, 1, "x", {}, { op: "hack", k: K }, { op: "accept" }, { op: "accept", k: "short" }, { op: "remove", k: K + "x" }, { op: "invite", id: "../etc" }, { op: "accept", k: { $ne: 1 } }]) assert.equal(validBud(bad), null, JSON.stringify(bad));
  // uid / tên do client gửi bị bỏ qua (không có trong kết quả)
  const v = validBud({ op: "accept", k: K, uid: "victim", name: "Admin" }) as Record<string, unknown>;
  assert.deepEqual(Object.keys(v).sort(), ["k", "op"]);
});

test("validDm: chữ ≤ 1200 thô hoặc chat nhanh hợp lệ (không cả hai), k bắt buộc, c số nguyên", () => {
  assert.deepEqual(validDm({ k: K, text: "chào", c: 3 }, isQuick), { k: K, c: 3, text: "chào" });
  assert.deepEqual(validDm({ k: K, q: "hi" }, isQuick), { k: K, c: 0, q: "hi" });
  assert.equal(validDm({ k: K, q: "nope" }, isQuick), null);
  assert.equal(validDm({ k: K, q: "hi", text: "x" }, isQuick), null);
  assert.equal(validDm({ k: K, text: "   " }, isQuick), null);
  assert.equal(validDm({ k: K, text: "x".repeat(SOCIAL.DM_RAW + 1) }, isQuick), null);
  assert.equal(validDm({ k: K, text: "x", c: -1 }, isQuick), null);
  assert.equal(validDm({ k: K, text: "x", c: 1.5 }, isQuick), null);
  assert.equal(validDm({ text: "x" }, isQuick), null);
  assert.equal(validDm({ k: K, text: 5 }, isQuick), null);
});

test("validWho / validHide / validDmh / validDmRead / validDmReport", () => {
  assert.deepEqual(validWho({}), { pg: 0 });
  assert.deepEqual(validWho({ pg: 3 }), { pg: 3 });
  for (const pg of [-1, 1.5, 200, "1", null]) assert.equal(validWho({ pg }), null, String(pg));
  assert.deepEqual(validHide({ on: true }), { on: true });
  assert.equal(validHide({ on: 1 }), null);
  assert.deepEqual(validDmh({ k: K }), { k: K, b: 0 });
  assert.deepEqual(validDmh({ k: K, b: 42 }), { k: K, b: 42 });
  assert.equal(validDmh({ k: K, b: -2 }), null);
  assert.deepEqual(validDmRead({ k: K2 }), { k: K2 });
  assert.equal(validDmRead({ k: "x" }), null);
  assert.deepEqual(validDmReport({ id: 7 }), { id: 7 });
  for (const id of [0, -1, 1.2, "7"]) assert.equal(validDmReport({ id }), null);
});

test("isFriendKey / pairOf / safeName (bỏ ký tự điều khiển, zero-width, đảo chiều RTL; ≤ 24 ký tự)", () => {
  assert.ok(isFriendKey(K));
  assert.ok(!isFriendKey("abc"));
  assert.ok(!isFriendKey("AbCdEf01234!"));
  assert.deepEqual(pairOf("b", "a"), ["a", "b"]);
  assert.equal(safeName("Lan​‮Anh\u0007"), "LanAnh");
  assert.equal(Array.from(safeName("x".repeat(40))).length, 24);
  assert.equal(safeName(5), "");
});

// ───────────── Hạn mức ─────────────
test("takeRate / takeQuota: thùng token — dồn tối đa, hồi theo thời gian, vượt → false (không trừ)", () => {
  const b: Buckets = {};
  for (let i = 0; i < 5; i++) assert.ok(takeRate(b, "dm", 0), `tin ${i + 1}`);
  assert.ok(!takeRate(b, "dm", 0), "tin thứ 6 cùng lúc bị từ chối (dồn 5)");
  assert.ok(!takeRate(b, "dm", 500), "0,5 s sau chưa đủ 1 token");
  assert.ok(takeRate(b, "dm", 1000), "1 s sau được 1 tin");
  assert.ok(peekRate(b, "dm", 2000));
  // lời mời: ≤ 10 trong MỌI khoảng 1 giờ (cửa sổ trượt)
  const inv: Windows = {};
  for (let i = 0; i < 10; i++) assert.ok(takeQuota(inv, "inviteHour", i));
  assert.ok(!takeQuota(inv, "inviteHour", 100));
  assert.ok(!peekQuota(inv, "inviteHour", 100 + 1800000), "nửa giờ sau vẫn chưa");
  assert.ok(peekQuota(inv, "inviteHour", 3600000 + 1), "hết 1 giờ kể từ lời mời đầu → được");
  assert.equal(inv.inviteHour!.length, 8, "mốc quá hạn (≤ now − 1 giờ) bị bỏ");
  assert.equal(QUOTAS.inviteDay[0], 30);
  assert.equal(QUOTAS.dmDay[0], 300);
  assert.equal(QUOTAS.mod[0], 30);
  // who ≤ 1 / 3 s
  const w: Buckets = {};
  assert.ok(takeRate(w, "who", 0));
  assert.ok(!takeRate(w, "who", 2000));
  assert.ok(takeRate(w, "who", 3000));
});

// ───────────── Ẩn online ─────────────
test("presenceView: ẩn online = offline với MỌI người, không lộ realm / id kết nối", () => {
  assert.deepEqual(presenceView({ online: true, hidden: false, realm: "hub", id: "c1", seen: 5 }), { on: true, realm: "hub", id: "c1" });
  assert.deepEqual(presenceView({ online: true, hidden: true, realm: "hub", id: "c1", seen: 5 }), { on: false, seen: 5 });
  assert.deepEqual(presenceView({ online: false, hidden: false, realm: "", id: "", seen: 0 }), { on: false });
});

test("whoSnapshot / whoPage: đếm theo realm bỏ người ẩn; khách chỉ được đếm; mỗi uid một dòng; bỏ mình + người chặn; ≤ trang", () => {
  const s = whoSnapshot([
    { uid: "a", name: "An", realm: "hub", hidden: false, listed: true },
    { uid: "b", name: "Bình", realm: "hub", hidden: true, listed: true },
    { uid: "c", name: "Chi", realm: "coast", hidden: false, listed: true },
    { uid: "c", name: "Chi", realm: "siren", hidden: false, listed: true },
    { uid: "g", name: "Guest", realm: "hub", hidden: false, listed: false },
    { uid: "d", name: "Dũng", realm: "", hidden: false, listed: true },
  ]);
  assert.deepEqual(s.n, { hub: 2, siren: 1 });
  assert.equal(s.tot, 3);
  assert.deepEqual(s.list.map((e) => e.uid), ["a", "c"]);
  assert.ok(!JSON.stringify(s.list).includes("Bình"), "người ẩn không ở danh sách");
  const p = whoPage(s, "a", new Set(), new Set(["c"]), 0);
  assert.deepEqual(p.list, [{ name: "Chi", realm: "siren", fr: 1 }]);
  assert.deepEqual(whoPage(s, "x", new Set(["c"]), new Set(), 0).list, [{ name: "An", realm: "hub" }]);
  // phân trang
  const many = whoSnapshot(Array.from({ length: 75 }, (_, i) => ({ uid: `u${i}`, name: `N${String(i).padStart(2, "0")}`, realm: "hub", hidden: false, listed: true })));
  const p0 = whoPage(many, "z", new Set(), new Set(), 0);
  assert.equal(p0.pages, 3);
  assert.equal(p0.list.length, SOCIAL.WHO_PAGE);
  assert.ok(SOCIAL.WHO_PAGE <= 50);
  assert.equal(whoPage(many, "z", new Set(), new Set(), 99).pg, 2, "trang quá cuối → trang cuối");
});

// ───────────── Lọc nhắn riêng: CHUNG bộ lọc chat, 300 ký tự ─────────────
test("filterChat cho nhắn riêng: từ cấm, liên kết, số điện thoại, ký tự ẩn; cắt 300 (chat thường vẫn 120)", () => {
  const W = compileWords({ sub: ["zork"], tok: ["blarg"] });
  const r = filterChat("hi zork blarg vào abc.com gọi 0912 345 678​‮", W, SOCIAL.DM_LEN);
  assert.ok(!/zork|blarg|abc\.com|0912/.test(r.text), r.text);
  assert.ok(r.text.includes(MASK));
  assert.ok(!/[​‮]/.test(r.text));
  const long = "ab ".repeat(200);
  assert.equal(Array.from(filterChat(long, NO_WORDS, SOCIAL.DM_LEN).text).length <= SOCIAL.DM_LEN, true);
  assert.ok(Array.from(filterChat(long, NO_WORDS, SOCIAL.DM_LEN).text).length > CHAT.MAX_LEN, "nhắn riêng dài hơn chat");
  assert.ok(Array.from(filterChat(long, NO_WORDS).text).length <= CHAT.MAX_LEN, "chat thường vẫn 120");
});
