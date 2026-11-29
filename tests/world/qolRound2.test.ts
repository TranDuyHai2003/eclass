import { test } from "node:test";
import assert from "node:assert/strict";
import { advancesDialogue, bindKey, modBlocks } from "@/lib/world/keymap";
import { PAD_BINDS, stickZoom } from "@/lib/world/gamepad";
import { emptyNotes, noteBadge, pushNote, retryTickMs, connPill } from "@/lib/world/notify";
import { SPOT_MAX_AGE, recordSpot, resumeSpot, sanitizeSpots, spotOk } from "@/lib/world/resumeSpot";

// QoL lượt 2 (docs/ai-reviews/qol-polish/AUDIT.md — "Lượt 2")

test("Ctrl/⌘/Alt + phím: chặn hành động game (Ctrl+F, Ctrl+J), cho qua phím bổ trợ / đi / nhảy / mũi tên / Esc", () => {
  for (const c of ["KeyF", "KeyJ", "KeyB", "KeyE", "KeyR", "Enter", "KeyL", "KeyP", "Digit1"]) assert.equal(modBlocks({}, c), true, c);
  for (const c of ["ControlLeft", "ControlRight", "AltLeft", "ShiftRight", "MetaLeft", "KeyW", "KeyA", "KeyS", "KeyD", "Space", "ArrowUp", "Escape"]) assert.equal(modBlocks({}, c), false, c);
  // đổi phím: đi tới = I → Ctrl + I vẫn đi; W (đã nhường cho hành động khác) thì bị chặn
  const b = bindKey({}, "fwd", "KeyI").binds;
  assert.equal(modBlocks(b, "KeyI"), false);
  assert.equal(modBlocks(b, "KeyW"), true);
});

test("lời thoại: sang câu bằng Enter / Space / phím Tương tác HIỆN TẠI (phím thật); sự kiện phát lại dùng F", () => {
  assert.ok(advancesDialogue({}, "Space", false));
  assert.ok(advancesDialogue({}, "Enter", false));
  assert.ok(advancesDialogue({}, "NumpadEnter", false));
  assert.ok(advancesDialogue({}, "KeyF", false));
  assert.ok(!advancesDialogue({}, "KeyB", false));
  // Space đổi cho Túi (B ↔ Space): Space vẫn sang câu (không mở Túi sau lời thoại)
  const swap = bindKey({}, "bag", "Space").binds;
  assert.ok(advancesDialogue(swap, "Space", false));
  // Tương tác đổi sang I: I sang câu, F thật thì không (F giờ không còn là Tương tác)
  const i = bindKey({}, "interact", "KeyI").binds;
  assert.ok(advancesDialogue(i, "KeyI", false));
  assert.ok(!advancesDialogue(i, "KeyF", false));
  // tay cầm Ⓧ phát F mặc định → vẫn sang câu dù đã đổi phím
  assert.ok(advancesDialogue(i, "KeyF", true));
});

test("tay cầm: giữ L3 + cần phải dọc = gần / xa (mũ, đều tay), vùng chết = 1; nhãn có ngắm cung / chat nhanh", () => {
  assert.equal(stickZoom(0.1, 0.15, 0.016), 1);
  assert.equal(stickZoom(Number.NaN, 0.15, 0.016), 1);
  const out = stickZoom(1, 0.15, 0.05);
  const inn = stickZoom(-1, 0.15, 0.05);
  assert.ok(out > 1 && inn < 1);
  assert.ok(Math.abs(out * inn - 1) < 1e-9, "đối xứng");
  assert.ok(stickZoom(1, 0.15, 5) <= Math.exp(1.6 * 0.1) + 1e-9, "dt bị kẹp");
  const lab = (btn: string) => PAD_BINDS.find((p) => p.btn === btn)!.label.vi;
  assert.match(lab("LT"), /cung/);
  assert.match(lab("BACK"), /chat nhanh/);
  assert.match(lab("L3"), /giữ/);
});

test("thông báo chung: nhặt cùng món cộng dồn số lượng (×tổng), giữ ảnh + màu; boss win/warn vẫn gộp theo chữ", () => {
  let s = emptyNotes();
  s = pushNote(s, { text: "Hổ phách", key: "pick:mat:amber", add: 2, icon: "a.webp", accent: "#fc0", prio: -1 }, 0);
  s = pushNote(s, { text: "Hổ phách", key: "pick:mat:amber", add: 3, icon: "a.webp", accent: "#fc0", prio: -1 }, 100);
  assert.equal(s.shown.length, 1);
  assert.equal(s.shown[0].amount, 5);
  assert.equal(noteBadge(s.shown[0]), "×5");
  assert.equal(s.shown[0].icon, "a.webp");
  assert.equal(s.shown[0].accent, "#fc0");
  // dòng thường: ×N theo số lần trùng; một lần → không số
  let t = emptyNotes();
  t = pushNote(t, { text: "Chiến thắng!", kind: "ok" }, 0);
  assert.equal(noteBadge(t.shown[0]), null);
  t = pushNote(t, { text: "Chiến thắng!", kind: "ok" }, 50);
  assert.equal(noteBadge(t.shown[0]), "×2");
  // nhặt đồ ưu tiên thấp: hàng đầy thì không đẩy báo boss
  let f = emptyNotes();
  for (const x of ["a", "b", "c"]) f = pushNote(f, { text: x, kind: "warn" }, 0);
  f = pushNote(f, { text: "Gỗ", key: "pick:mat:wood", add: 1, prio: -1 }, 10);
  assert.deepEqual(f.shown.map((n) => n.text), ["a", "b", "c"]);
  assert.equal(f.queue.length, 1);
});

test("đếm ngược kết nối lại: nhịp kế tiếp đúng mốc giây của giờ thử lại → số giây hiện khớp lần thử thật", () => {
  const retryAt = 10_000;
  // còn 2,3 s → hẹn sau 0,3 s (+15 ms) — lúc đó còn 2,0 s → hiện "2 s"
  const d = retryTickMs(retryAt, 7_700)!;
  assert.equal(d, 315);
  const at = 7_700 + d;
  const p = connPill("off", true, retryAt, at);
  assert.deepEqual(p, { mode: "retry", secs: 2 });
  assert.equal(retryTickMs(retryAt, 9_000), 1015);
  assert.equal(retryTickMs(retryAt, 10_000), null);
  assert.equal(retryTickMs(retryAt, 12_000), null);
  // lần nhịp cuối rơi đúng sau giờ thử → số giây về 0 (không còn "1 s" khi đã thử)
  assert.deepEqual(connPill("off", true, retryAt, 9_400 + retryTickMs(retryAt, 9_400)!), { mode: "retry", secs: 0 });
});

test("Tiếp tục đúng chỗ: chỉ nhớ chỗ đứng vững + rảnh tay trong vùng an toàn của khu; khu rủi ro luôn về điểm xuất phát", () => {
  const p = { x: 3, y: 0, z: -4 };
  assert.ok(spotOk("study", p, { grounded: true }));
  assert.ok(!spotOk("study", p, { grounded: false }), "đang nhảy / rơi");
  assert.ok(!spotOk("study", p, { grounded: true, busy: true }), "đang mở bảng / lời thoại / chuyển cảnh");
  assert.ok(!spotOk("study", p, { grounded: true, swimming: true }));
  assert.ok(!spotOk("study", { x: 3, y: -9, z: 0 }, { grounded: true }), "ngoài khoảng cao");
  assert.ok(!spotOk("bazaar", { x: 500, y: 0, z: 0 }, { grounded: true }), "ngoài bán kính");
  for (const k of ["expanse", "torus", "coast", "siren", "paradox", "archive", "hub", "vault"]) assert.ok(!spotOk(k, p, { grounded: true }), k);

  let spots = recordSpot({}, "study", { x: 3, y: 0, z: -4, yaw: 1.234567, at: 1000 });
  assert.equal(spots.study.yaw, 1.23);
  assert.equal(recordSpot(spots, "study", { x: 3.2, y: 0, z: -4, yaw: 0, at: 2000 }), spots, "đứng gần chỗ cũ → không ghi");
  spots = recordSpot(spots, "study", { x: 6, y: 0, z: -4, yaw: 0, at: 3000 });
  assert.equal(spots.study.x, 6);

  const now = 10_000;
  assert.deepEqual(resumeSpot(spots, "study", now, { x: 0, z: 4.9 }), spots.study);
  assert.equal(resumeSpot(spots, "study", now, { x: 6, z: -4 }), null, "sát điểm xuất phát");
  assert.equal(resumeSpot(spots, "babel", now), null, "chưa nhớ");
  assert.equal(resumeSpot(spots, "study", 3000 + SPOT_MAX_AGE + 1), null, "quá cũ");

  const raw = { study: { x: 1, y: 0, z: 9, yaw: "x", at: 5 }, coast: { x: 1, y: 2, z: 3, yaw: 0, at: 5 }, babel: { x: "1", y: 0, z: 0, at: 5 }, impossible: { x: 1, y: 999, z: 0, yaw: 0, at: 5 } };
  const clean = sanitizeSpots(raw, 100);
  assert.deepEqual(Object.keys(clean), ["study"]);
  assert.equal(clean.study.yaw, 0);
  assert.deepEqual(sanitizeSpots("nope", 0), {});
  assert.deepEqual(sanitizeSpots([1, 2], 0), {});
});
