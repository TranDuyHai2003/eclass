import { test } from "node:test";
import assert from "node:assert/strict";
import { REBINDS, bindConflicts, bindKey, bindLabel, codeLabel, codeToKey, isBindable, isReserved, normCode, remapTable, resetKey, sanitizeBinds, setLiveBinds } from "@/lib/world/keymap";
import { DEFAULT_PREFS, KEYBINDS, fillKeys, kbKeyOf, keyOf, liveKeys, sanitizePrefs, setHintScene, setLastDevice } from "@/lib/world/prefs";
import { t } from "@/lib/world/i18n";

const def = (id: string) => REBINDS.find((r) => r.id === id)!.def;

test("đổi phím: bảng mặc định không trùng, phím mặc định gán được, mọi hành động có trong bảng phím ?", () => {
  assert.deepEqual(bindConflicts({}), []);
  const ids = new Set(KEYBINDS.map((b) => b.id));
  for (const r of REBINDS) {
    assert.ok(isBindable(r.def), `${r.id}: ${r.def}`);
    assert.ok(r.label.en && r.label.vi, r.id);
    if (!["fwd", "left", "back", "right"].includes(r.id)) assert.ok(ids.has(r.id), `KEYBINDS thiếu ${r.id}`);
    // nhãn phím mặc định trùng phím đầu của bảng phím (bảng ? và gợi ý cũ không đổi)
    const kb = KEYBINDS.find((b) => b.id === r.id);
    if (kb) assert.equal(codeLabel(r.def), kb.keys[0], r.id);
  }
});

test("đổi phím: phím giữ riêng / lạ bị từ chối", () => {
  for (const c of ["Escape", "F1", "Slash", "Tab", "ArrowUp", "Digit3", "F5", "MetaLeft", "PageDown"]) {
    assert.ok(isReserved(c), c);
    assert.ok(!isBindable(c), c);
    assert.equal(bindKey({}, "interact", c).error, "reserved", c);
  }
  assert.ok(!isBindable("Unidentified"));
  assert.ok(isBindable("KeyN") && isBindable("Digit0") && isBindable("ControlRight") && isBindable("Numpad5"));
  assert.equal(bindKey({}, "nope", "Digit0").error, "unknown");
});

test("đổi phím: gán phím trống; phím đang dùng → hai hành động đổi chỗ, không bao giờ trùng", () => {
  const a = bindKey({}, "interact", "Digit0");
  assert.deepEqual(a.binds, { interact: "Digit0" });
  assert.equal(a.swapped, undefined);
  // F (cũ của interact) nay trống → gán F cho emotes không đổi chỗ với ai
  const b = bindKey({}, "interact", "KeyG");
  assert.equal(b.swapped, "emotes");
  assert.deepEqual(b.binds, { interact: "KeyG", emotes: "KeyF" });
  assert.deepEqual(bindConflicts(b.binds), []);
  // gán lại đúng phím đang có → không đổi gì
  assert.deepEqual(bindKey(b.binds, "interact", "KeyG").binds, b.binds);
  // AZERTY: Z ↔ W (đi tới ↔ ống nhòm)
  const z = bindKey({}, "fwd", "KeyZ");
  assert.deepEqual(z.binds, { fwd: "KeyZ", scope: "KeyW" });
  // Shift phải = Shift trái
  assert.deepEqual(bindKey({}, "dodge", "ShiftRight").binds, {});
});

test("đổi phím: về mặc định đổi chỗ lại với hành động đang giữ phím mặc định", () => {
  const b = bindKey(bindKey({}, "interact", "Digit0").binds, "jump", "KeyF").binds; // jump = F, interact = N
  assert.deepEqual(b, { interact: "Digit0", jump: "KeyF" });
  const r = resetKey(b, "interact"); // interact về F → jump nhận N
  assert.equal(r.swapped, "jump");
  assert.deepEqual(r.binds, { jump: "Digit0" });
  assert.deepEqual(bindConflicts(r.binds), []);
  assert.deepEqual(resetKey({ skill: "Digit0" }, "skill").binds, {});
});

test("đổi phím: dữ liệu lưu hỏng / trùng / giữ riêng được làm sạch", () => {
  assert.deepEqual(sanitizeBinds(null), {});
  assert.deepEqual(sanitizeBinds([1, 2]), {});
  assert.deepEqual(sanitizeBinds({ interact: "Digit0", evil: "KeyM", jump: "Escape", skill: 5, burst: "KeyQ" }), { interact: "Digit0" });
  // hai hành động cùng một phím → bỏ bớt cho tới khi hết trùng
  const s = sanitizeBinds({ interact: "Digit0", skill: "Digit0" });
  assert.deepEqual(bindConflicts(s), []);
  // phím đổi trùng phím mặc định của hành động khác (không đổi) → bỏ phím đổi
  assert.deepEqual(sanitizeBinds({ fwd: "KeyF" }), {});
  // đổi chỗ hợp lệ được giữ
  assert.deepEqual(sanitizeBinds({ interact: "KeyG", emotes: "KeyF" }), { interact: "KeyG", emotes: "KeyF" });
  assert.deepEqual(sanitizeBinds({ dodge: "ShiftRight" }), {});
  // Prefs: keys làm sạch, mặc định rỗng
  assert.deepEqual(DEFAULT_PREFS.keys, {});
  assert.deepEqual(sanitizePrefs({ keys: { interact: "Digit0", jump: "Tab" } }).keys, { interact: "Digit0" });
  assert.equal(sanitizePrefs({ padDead: 9 }).padDead, 0.4);
  assert.equal(sanitizePrefs({ padDead: "x" }).padDead, DEFAULT_PREFS.padDead);
});

test("bảng chuyển phím: phím mới → phím mặc định, phím mặc định bị bỏ trống thì nuốt, đổi chỗ thì chéo nhau", () => {
  assert.equal(remapTable({}).size, 0);
  const t1 = remapTable({ interact: "Digit0" });
  assert.equal(t1.get("Digit0"), "KeyF");
  assert.equal(t1.get("KeyF"), null);
  assert.equal(t1.size, 2);
  const t2 = remapTable({ interact: "KeyG", emotes: "KeyF" });
  assert.equal(t2.get("KeyG"), "KeyF");
  assert.equal(t2.get("KeyF"), "KeyG");
  assert.equal(t2.size, 2);
  // nhảy sang Enter, chat sang Space
  const t3 = remapTable(bindKey({}, "jump", "Enter").binds);
  assert.equal(t3.get("Enter"), def("jump"));
  assert.equal(t3.get("Space"), def("chat"));
});

test("nhãn phím + key của sự kiện phát lại", () => {
  assert.equal(codeLabel("KeyF"), "F");
  assert.equal(codeLabel("ShiftRight"), "Shift");
  assert.equal(codeLabel("Numpad4"), "Num 4");
  assert.equal(codeLabel("Digit0"), "0");
  assert.equal(codeLabel("Semicolon"), ";");
  assert.equal(codeToKey("KeyF"), "f");
  assert.equal(codeToKey("KeyF", true), "F");
  assert.equal(codeToKey("Space"), " ");
  assert.equal(codeToKey("ShiftLeft"), "Shift");
  assert.equal(codeToKey("Enter"), "Enter");
  assert.equal(normCode("NumpadEnter"), "Enter");
  assert.equal(bindLabel({ interact: "Digit0" }, "interact"), "0");
  assert.equal(bindLabel({}, "jump"), "Space");
});

test("gợi ý phím sống: theo phím đã đổi, theo thiết bị (tay cầm → ký hiệu nút), chuỗi {key:id}", () => {
  try {
    setLiveBinds({});
    setLastDevice("kb");
    assert.equal(keyOf("interact"), "F");
    assert.equal(kbKeyOf("move"), "WASD");
    setLiveBinds(bindKey({}, "interact", "KeyG").binds);
    assert.equal(keyOf("interact"), "G");
    assert.equal(keyOf("emotes"), "F");
    assert.equal(fillKeys("press {key:interact} · {key:jump}"), "press G · Space");
    // i18n t() điền phím cho mọi chuỗi giao diện
    assert.match(t("en", "emoteHint"), /^Press F anytime/);
    // bảng phím ?: phím đã đổi + phím phụ (I của Túi đồ) — phím phụ bị hành động khác lấy thì ẩn
    const bag = KEYBINDS.find((b) => b.id === "bag")!;
    assert.deepEqual(liveKeys(bag), ["B", "I"]);
    setLiveBinds(bindKey({}, "skill", "KeyI").binds);
    assert.deepEqual(liveKeys(bag), ["B"]);
    assert.deepEqual(liveKeys(KEYBINDS.find((b) => b.id === "move")!), ["W", "A", "S", "D"]);
    // tay cầm
    setLiveBinds({});
    setLastDevice("pad");
    assert.equal(keyOf("interact"), "Ⓧ");
    assert.equal(keyOf("jump"), "Ⓐ");
    assert.equal(keyOf("move"), "LS");
    assert.equal(keyOf("labels"), "L", "hành động không có nút → vẫn phím bàn phím");
    assert.equal(fillKeys("{key:attack}"), "RT");
    setHintScene(true);
    assert.equal(keyOf("craft"), "D←");
    setHintScene(false);
    setLastDevice("touch");
    assert.equal(keyOf("interact"), "F");
  } finally {
    setLiveBinds({});
    setLastDevice("kb");
    setHintScene(false);
  }
});
