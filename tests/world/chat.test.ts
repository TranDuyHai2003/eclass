import { test } from "node:test";
import assert from "node:assert/strict";
import { BUBBLE_MS, NO_CAPS, QUICK, QUICK_EMOJI, QUICK_LINES, bubbleAlpha, inTab, isMuted, lineOf, parseSaid, pushLog, sanitizeMutes, sendBlock, toggleMute, type ChatMsg } from "@/lib/world/chat";
import { PING_KINDS, QUICK_IDS } from "@/lib/world/chatRules";
import { PING_META, PING_MS, edgePlace, pingAlpha, pingPop, wheelPick, wheelSlot } from "@/lib/world/ping";

// ───────────── Chat nhanh ─────────────
test("chat nhanh: đủ 12 câu song ngữ + 6 biểu tượng, khớp danh sách id của server", () => {
  assert.equal(QUICK_LINES.length, 12);
  assert.equal(QUICK_EMOJI.length, 6);
  assert.deepEqual(Object.keys(QUICK).sort(), [...QUICK_IDS].sort());
  for (const id of QUICK_LINES) assert.ok(QUICK[id].vi && QUICK[id].en && QUICK[id].vi.length <= 24, id);
  assert.equal(lineOf({ q: "thanks" }, "vi"), "Cảm ơn nhé!");
  assert.equal(lineOf({ q: "thanks" }, "en"), "Thanks!");
  assert.equal(lineOf({ text: "chào" }, "en"), "chào");
});

// ───────────── Bong bóng ─────────────
test("bong bóng: hiện 6 s, hiện nhanh, mờ dần cuối", () => {
  assert.equal(BUBBLE_MS, 6000);
  assert.equal(bubbleAlpha(-1), 0);
  assert.equal(bubbleAlpha(0), 0);
  assert.equal(bubbleAlpha(75), 0.5);
  assert.equal(bubbleAlpha(3000), 1);
  assert.ok(bubbleAlpha(5700) > 0 && bubbleAlpha(5700) < 1);
  assert.equal(bubbleAlpha(6000), 0);
});

// ───────────── Nhận tin / nhật ký ─────────────
const said = (o: Record<string, unknown>) => parseSaid({ mid: "m1", id: "c1", u: "uuuuuu1", name: "An", ch: "l", text: "chào", at: 10, ...o }, "me");
test("parseSaid: chuẩn hoá tin server, rác → null, đánh dấu tin của mình", () => {
  assert.equal(said({})?.self, false);
  assert.equal(said({ id: "me" })?.self, true);
  assert.equal(said({ ch: "x" }), null);
  assert.equal(said({ text: undefined }), null);
  assert.equal(said({ text: undefined, q: "hi" })?.q, "hi");
  assert.equal(said({ text: undefined, q: "evil" }), null);
  assert.equal(said({ name: "x".repeat(80) })?.name.length, 24);
});

test("nhật ký: bỏ trùng mid, sắp theo giờ, giữ N tin; thẻ kênh lọc người bị tắt tiếng", () => {
  const a = said({ mid: "a", at: 2 }) as ChatMsg;
  const b = said({ mid: "b", at: 1, ch: "w", u: "muted01" }) as ChatMsg;
  const c = said({ mid: "c", at: 3, ch: "w" }) as ChatMsg;
  let log = pushLog([], a);
  log = pushLog(log, b);
  assert.equal(pushLog(log, a), log, "trùng mid → giữ nguyên mảng");
  log = pushLog(log, c);
  assert.deepEqual(log.map((m) => m.mid), ["b", "a", "c"]);
  assert.deepEqual(inTab(log, "w", []).map((m) => m.mid), ["b", "c"]);
  assert.deepEqual(inTab(log, "w", ["muted01"]).map((m) => m.mid), ["c"]);
  assert.deepEqual(inTab(log, "l", []).map((m) => m.mid), ["a"]);
  let big: readonly ChatMsg[] = [];
  for (let i = 0; i < 80; i++) big = pushLog(big, { ...a, mid: `x${i}`, at: i }, 60);
  assert.equal(big.length, 60);
  assert.equal(big[0].mid, "x20");
});

test("tắt tiếng: bật / tắt, lọc khoá rác, giới hạn", () => {
  let m = toggleMute([], "abcdef12");
  assert.deepEqual(m, ["abcdef12"]);
  assert.ok(isMuted(m, "abcdef12"));
  m = toggleMute(m, "abcdef12");
  assert.deepEqual(m, []);
  assert.deepEqual(toggleMute([], "<b>"), []);
  assert.deepEqual(sanitizeMutes(["abcdef12", "abcdef12", 3, "x", "zzzzzzzz"]), ["abcdef12", "zzzzzzzz"]);
  assert.deepEqual(sanitizeMutes("rác"), []);
  assert.equal(sanitizeMutes(Array.from({ length: 300 }, (_, i) => `key${String(i).padStart(4, "0")}`)).length, 200);
});

test("kênh gửi được: server cũ / tắt / khách gõ chữ / chưa có tổ", () => {
  const on = { chat: true, ping: true, enabled: true, text: true, party: false };
  assert.equal(sendBlock(NO_CAPS, "l", "quick", true), "server", "server cũ không báo features");
  assert.equal(sendBlock({ ...on, enabled: false }, "l", "quick", true), "off");
  assert.equal(sendBlock(on, "l", "text", false), "user");
  assert.equal(sendBlock({ ...on, text: false }, "w", "text", true), "guest");
  assert.equal(sendBlock({ ...on, text: false }, "w", "quick", true), null, "khách vẫn chat nhanh");
  assert.equal(sendBlock(on, "p", "quick", true), "party");
  assert.equal(sendBlock({ ...on, party: true }, "p", "text", true), null);
});

// ───────────── Ping ─────────────
test("ping: đủ loại, sống 6 s, nảy lúc cắm", () => {
  assert.deepEqual(Object.keys(PING_META).sort(), [...PING_KINDS].sort());
  assert.equal(PING_MS, 6000);
  assert.equal(pingAlpha(100), 0.5);
  assert.equal(pingAlpha(3000), 1);
  assert.equal(pingAlpha(6000), 0);
  assert.ok(pingAlpha(5500) > 0 && pingAlpha(5500) < 1);
  assert.equal(pingPop(0), 1.6);
  assert.equal(pingPop(400), 1);
});

test("edgePlace: trong khung → đúng chỗ; ngoài khung / sau lưng → kẹp ở mép, mũi tên chỉ hướng", () => {
  const ep = (x: number, y: number, behind: boolean) => edgePlace(x, y, behind, 800, 400, 40, { x: 0, y: 0, ang: 0, on: false });
  const a = ep(0, 0, false);
  assert.deepEqual([a.x, a.y, a.on], [400, 200, true]);
  const b = ep(3, 0, false);
  assert.ok(!b.on && b.x === 760 && b.y === 200 && Math.abs(b.ang) < 1e-9, "bên phải ngoài khung → mép phải, mũi tên sang phải");
  const c = ep(0, -5, false);
  assert.ok(!c.on && c.y === 360 && Math.abs(c.ang - Math.PI / 2) < 1e-9, "dưới khung → mép dưới");
  const d = ep(0.2, 0, true);
  assert.ok(!d.on && d.x === 40, "sau lưng lệch phải trong phép chiếu → thực ra ở bên trái → mép trái");
  const e = ep(0, 0, true);
  assert.ok(!e.on && e.y === 360, "ngay sau lưng → mép dưới");
});

test("bánh xe: hướng kéo → ô (0 ở trên, theo chiều kim đồng hồ), vùng giữa = −1", () => {
  assert.equal(wheelPick(0, 0, 5), -1);
  assert.equal(wheelPick(5, -10, 5), -1, "chưa quá vùng chết");
  assert.equal(wheelPick(0, -80, 5), 0);
  assert.equal(wheelPick(80, -26, 5), 1);
  assert.equal(wheelPick(-80, -26, 5), 4);
  assert.equal(wheelPick(80, 0, 4), 1);
  assert.equal(wheelPick(0, 80, 12), 6);
  const [x, y] = wheelSlot(0, 4, 100, 50);
  assert.ok(Math.abs(x) < 1e-9 && y === -50);
  const [x1, y1] = wheelSlot(1, 4, 100, 50);
  assert.ok(Math.abs(x1 - 100) < 1e-9 && Math.abs(y1) < 1e-9);
});
