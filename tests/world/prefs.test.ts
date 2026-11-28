import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PREFS, KEYBINDS, LIMITS, findKeyConflicts, keyOf, lookDelta, sanitizePrefs, type KeyBind } from "@/lib/world/prefs";
import { GFX_COST, PRESETS, PRESET_IDS, PRESET_TIER, capTick, fpsBounds, presetAfter, presetGfx, sanitizeGfx, superSample, viewTier } from "@/lib/world/gfxPresets";
import { capGfx, renderDpr } from "@/lib/world/perfGate";

// ───────────── Tuỳ chọn người chơi ─────────────
test("prefs: dữ liệu rỗng / hỏng → mặc định", () => {
  assert.deepEqual(sanitizePrefs(null), DEFAULT_PREFS);
  assert.deepEqual(sanitizePrefs("rác"), DEFAULT_PREFS);
  assert.deepEqual(sanitizePrefs({}), DEFAULT_PREFS);
  assert.equal(DEFAULT_PREFS.guide, true, "mặc định hiện hướng dẫn");
  assert.equal(DEFAULT_PREFS.hideLabels, false);
});

test("prefs: giá trị ngoài khoảng bị kẹp, sai kiểu lấy mặc định, khoá lạ bị bỏ", () => {
  const p = sanitizePrefs({ sens: 99, fov: 10, shake: -1, flash: "x", uiScale: 2, invertY: "yes", hideLabels: true, evil: 1, lastScene: "../hub" });
  assert.equal(p.sens, LIMITS.sens[1]);
  assert.equal(p.fov, LIMITS.fov[0]);
  assert.equal(p.shake, 0);
  assert.equal(p.flash, DEFAULT_PREFS.flash);
  assert.equal(p.uiScale, LIMITS.uiScale[1]);
  assert.equal(p.invertY, false);
  assert.equal(p.hideLabels, true);
  assert.equal(p.lastScene, "", "tên khu lạ không được nhận");
  assert.ok(!("evil" in p));
  assert.equal(sanitizePrefs({ lastScene: "siren" }).lastScene, "siren");
  assert.equal(sanitizePrefs({ sens: Number.NaN }).sens, DEFAULT_PREFS.sens);
});

test("lookDelta: độ nhạy nhân cả hai trục, đảo trục chỉ đổi dấu trục dọc", () => {
  assert.deepEqual(lookDelta(10, 4, 0.01, { sens: 1, invertY: false }), [0.1, 0.04]);
  const [y, p] = lookDelta(10, 4, 0.01, { sens: 2, invertY: true });
  assert.ok(Math.abs(y - 0.2) < 1e-12);
  assert.ok(Math.abs(p + 0.08) < 1e-12);
});

// ───────────── Bảng phím ─────────────
test("bảng phím: không có hai hành động trùng phím trong cùng phạm vi", () => {
  assert.deepEqual(findKeyConflicts(KEYBINDS), []);
});

test("bảng phím: bộ dò trùng phát hiện trùng (không phân biệt hoa thường) và bỏ qua phạm vi khác nhau", () => {
  const a: KeyBind = { id: "a", keys: ["L"], group: "ui", label: { en: "", vi: "" } };
  const b: KeyBind = { id: "b", keys: ["l"], group: "ui", label: { en: "", vi: "" } };
  assert.deepEqual(findKeyConflicts([a, b]), [["L", "a", "b"]]);
  const c: KeyBind = { id: "c", keys: ["C"], group: "world", scope: "vault", label: { en: "", vi: "" } };
  const d: KeyBind = { id: "d", keys: ["C"], group: "world", scope: "expanse", label: { en: "", vi: "" } };
  assert.deepEqual(findKeyConflicts([c, d]), []);
  // phím toàn cục đụng mọi phạm vi
  assert.equal(findKeyConflicts([{ ...a, keys: ["C"] }, c]).length, 1);
});

test("bảng phím: phím tắt mới (L, P, K, ?/F1) không đè phím chơi cũ", () => {
  assert.equal(keyOf("labels"), "L");
  assert.equal(keyOf("photo"), "P");
  assert.equal(keyOf("shot"), "K");
  const used = new Set(KEYBINDS.filter((b) => !["labels", "photo", "shot", "help"].includes(b.id)).flatMap((b) => b.keys.map((k) => k.toLowerCase())));
  for (const k of ["l", "p", "k", "f1", "?"]) assert.ok(!used.has(k), `phím ${k} đã dùng`);
  // mọi mục có nhãn hai thứ tiếng
  for (const b of KEYBINDS) assert.ok(b.label.en && b.label.vi, b.id);
});

// ───────────── Đồ hoạ ─────────────
test("mức sẵn: tăng dần chi phí (không mức cao nào tắt thứ mức thấp hơn đã bật)", () => {
  const order = ["low", "medium", "high", "ultra", "sota"] as const;
  assert.deepEqual([...PRESET_IDS], [...order]);
  const flags = ["aa", "bloom", "ao", "reflections", "godrays", "shadows", "msaa", "aoHq", "shadowHq"] as const;
  for (let i = 1; i < order.length; i++)
    for (const f of flags) if (PRESETS[order[i - 1]][f]) assert.ok(PRESETS[order[i]][f], `${order[i]}.${f}`);
  for (let i = 1; i < order.length; i++) assert.ok(PRESETS[order[i]].scale >= PRESETS[order[i - 1]].scale);
});

test("mức Đỉnh cao (SOTA): cả chuỗi tốt nhất, bậc cao", () => {
  const s = PRESETS.sota;
  assert.ok(s.ao && s.aoHq && s.shadows && s.shadowHq && s.msaa && s.aa && s.bloom && s.reflections && s.godrays);
  assert.equal(s.tone, "agx");
  assert.equal(PRESET_TIER.sota, "high");
  assert.equal(PRESET_TIER.low, "low");
  assert.equal(PRESET_TIER.medium, "mid");
});

test("mức Cao không siêu lấy mẫu trên màn DPR 1 (Iris Xe: 1,5× = 2,25× điểm ảnh); Siêu / Đỉnh cao / trần DPR > 1 vẫn bật", () => {
  const HIGH: [number, number] = [1.5, 2];
  const dpr = (p: "high" | "ultra" | "sota", device: number) => {
    const g = presetGfx(p);
    const range: [number, number] = g.dprCap ? [Math.min(HIGH[0], g.dprCap), g.dprCap] : HIGH;
    return renderDpr(device, range, g.scale, 1, superSample(g, PRESET_TIER[p]));
  };
  assert.equal(dpr("high", 1), 1, "Cao trên màn DPR 1: tối đa 1×");
  assert.ok(dpr("high", 0.9) <= 1);
  assert.equal(dpr("high", 2), 2, "màn DPR 2 vẫn vẽ đúng DPR của màn");
  assert.equal(dpr("ultra", 1), 1.5, "Siêu: siêu lấy mẫu là lựa chọn chủ động");
  assert.equal(dpr("sota", 1), 1.5);
  assert.equal(superSample({ preset: "custom", dprCap: 2 }, "high"), true, "tự đặt trần DPR 2 = chủ động");
  assert.equal(superSample({ preset: "custom", dprCap: 0 }, "high"), false);
  assert.equal(superSample({ preset: "sota", dprCap: 2 }, "mid"), false, "đã tự hạ bậc → không siêu lấy mẫu");
});

test("sanitizeGfx: dữ liệu lưu bản cũ (chưa có mục mới) giữ lựa chọn cũ, mục mới lấy theo mức", () => {
  const old = { preset: "high", scale: 0.85, aa: false, bloom: true, ao: false, reflections: true, godrays: false, dof: false, shadows: false, grain: true, vfx: 2, fps: true };
  const g = sanitizeGfx(old);
  assert.equal(g.preset, "high");
  assert.equal(g.scale, 0.85);
  assert.equal(g.aa, false, "giữ lựa chọn cũ");
  assert.equal(g.fps, true);
  assert.equal(g.ink, true);
  assert.equal(g.msaa, PRESETS.high.msaa);
  assert.equal(g.fpsCap, 0);
  assert.equal(g.autoQ, true);
  assert.equal(g.tone, "neutral");
});

test("sanitizeGfx: giá trị sai kiểu / ngoài khoảng", () => {
  const g = sanitizeGfx({ preset: "mega", scale: 7, vfx: 9, view: 8, fpsCap: 45, dprCap: 3, tone: "aces", aa: "on" }, "low");
  assert.equal(g.preset, "low");
  assert.equal(g.scale, 1);
  assert.equal(g.vfx, PRESETS.low.vfx);
  assert.equal(g.view, 0);
  assert.equal(g.fpsCap, 0);
  assert.equal(g.dprCap, 0);
  assert.equal(g.tone, "neutral");
  assert.equal(g.aa, PRESETS.low.aa);
  assert.equal(sanitizeGfx({ scale: 0.1 }).scale, 0.5);
  assert.equal(sanitizeGfx(null, "medium").preset, "medium");
  // "custom" giữ nguyên, mục thiếu lấy theo mức dự phòng
  const c = sanitizeGfx({ preset: "custom" }, "low");
  assert.equal(c.preset, "custom");
  assert.equal(c.bloom, PRESETS.low.bloom);
});

test("presetAfter: đổi mục thuộc mức → tuỳ chỉnh; đổi FPS / giới hạn FPS / tự chỉnh → giữ mức; trùng khít mức khác → nhận mức đó", () => {
  const g = presetGfx("medium");
  assert.equal(presetAfter(g, { fps: true }), "medium");
  assert.equal(presetAfter(g, { fpsCap: 30, autoQ: false, perf: true }), "medium");
  assert.equal(presetAfter(g, { bloom: false }), "custom");
  // bật lại đúng giá trị của mức → về lại tên mức
  const custom = { ...g, bloom: false, preset: "custom" as const };
  assert.equal(presetAfter(custom, { bloom: true }), "medium");
  assert.equal(presetAfter(g, { preset: "ultra" }), "ultra");
});

test("tự hạ chất lượng không bật thêm gì và tắt các mục đắt mới", () => {
  const s = presetGfx("sota");
  const mid = capGfx(s, "mid");
  assert.equal(mid.ao, false);
  assert.equal(mid.shadows, false);
  const low = capGfx(s, "low");
  assert.equal(low.bloom, false);
  assert.equal(low.reflections, false);
  assert.equal(low.vfx, 0);
});

test("viewTier: 0 theo bậc chất lượng, 1–3 cố định", () => {
  assert.equal(viewTier(0, "mid"), "mid");
  assert.equal(viewTier(1, "high"), "low");
  assert.equal(viewTier(3, "low"), "high");
});

test("fpsBounds: giới hạn 30 FPS không bị coi là chậm; không giới hạn giữ ngưỡng drei", () => {
  assert.deepEqual(fpsBounds(60, 0), [40, 60]);
  assert.deepEqual(fpsBounds(144, 0), [60, 100]);
  assert.deepEqual(fpsBounds(144, 60), [40, 60]);
  const [lo, hi] = fpsBounds(60, 30);
  assert.ok(lo < 30 && hi <= 30 && lo < hi, `${lo} ${hi}`);
  assert.ok(28 >= lo, "28–30 FPS khi giới hạn 30 không phải 'chậm'");
  assert.deepEqual(fpsBounds(0, 0), [40, 60]);
});

test("capTick: 30 FPS trên màn 60 Hz vẽ đúng mỗi khung thứ hai, không vẽ dồn sau khi tab ngủ", () => {
  let due = 0;
  let n = 0;
  for (let i = 0; i < 120; i++) {
    const r = capTick(i * (1000 / 60), due, 30);
    due = r.due;
    if (r.draw) n++;
  }
  assert.ok(n >= 59 && n <= 61, `vẽ ${n} khung / 2 s`);
  // tab ngủ 5 s rồi quay lại: chỉ một khung, hạn kế tiếp tính từ bây giờ
  const r = capTick(10000, 2000, 30);
  assert.equal(r.draw, true);
  assert.ok(r.due > 10000);
  assert.equal(capTick(5, 1000, 0).draw, true, "không giới hạn luôn vẽ");
});

test("mọi mục đồ hoạ có nhãn chi phí hợp lệ (0–3)", () => {
  for (const [k, c] of Object.entries(GFX_COST)) {
    assert.ok(c.gpu >= 0 && c.gpu <= 3 && c.cpu >= 0 && c.cpu <= 3, k);
  }
  assert.ok(GFX_COST.ao!.gpu >= 3, "AO là mục nặng nhất");
});
