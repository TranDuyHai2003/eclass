import { test } from "node:test";
import assert from "node:assert/strict";
import { countTransitions, flickerBurst, flickerProfile, lampLevel, maxFlashesPerSecond, SAFE_DIM, torchDip, TORCH_DIP_S, veilFadeMs } from "../../lib/world/archiveFlicker";
import { DEFAULT_PREFS, sanitizePrefs } from "../../lib/world/prefs";

test("archiveFlicker: bộ đếm chớp đúng (WCAG 2.3.1 — cặp thay đổi ngược chiều ≥ 10 %)", () => {
  const hz = 240;
  // sóng vuông 5 Hz biên độ 0,5 → 10 thay đổi / giây → 5 lần chớp / giây
  const sq = (t: number) => (Math.floor(t * 10) % 2 ? 0.5 : 1);
  assert.equal(maxFlashesPerSecond(sq, 0, 4, hz), 5);
  // dao động nhỏ (< 10 %) không tính
  assert.equal(maxFlashesPerSecond((t) => 0.9 + 0.04 * Math.sin(t * 40), 0, 4, hz), 0);
  // một lần mờ xuống rồi sáng lên = 2 thay đổi = 1 lần chớp
  const s = Array.from({ length: 200 }, (_, i) => (i < 50 ? 1 : i < 150 ? 0.3 : 1));
  assert.equal(countTransitions(s).length, 2);
});

test("archiveFlicker: mặc định là cấu hình AN TOÀN; chỉ chớp nhanh khi bật rõ ràng", () => {
  assert.equal(DEFAULT_PREFS.flicker, false);
  assert.equal(sanitizePrefs({ flicker: "yes" }).flicker, false);
  assert.equal(sanitizePrefs({ flicker: true }).flicker, true);
  assert.equal(flickerProfile({ flicker: DEFAULT_PREFS.flicker, flash: DEFAULT_PREFS.flash, reduceMotion: false }), "safe");
  assert.equal(flickerProfile({ flicker: true, flash: 1, reduceMotion: false }), "full");
  assert.equal(flickerProfile({ flicker: true, flash: 0, reduceMotion: false }), "safe", "Chớp màn hình 0 % → an toàn");
  assert.equal(flickerProfile({ flicker: true, flash: 1, reduceMotion: true }), "safe", "giảm chuyển động → an toàn");
  assert.equal(flickerProfile({ flicker: true, flash: Number.NaN, reduceMotion: false }), "safe");
});

test("archiveFlicker: đèn huỳnh quang ở cấu hình an toàn không bao giờ quá 3 lần chớp / giây (mọi hạt giống, 2 phút)", () => {
  let worst = 0;
  let minV = 1;
  let fullWorst = 0;
  for (let sd = 0; sd < 1024; sd += 7) {
    const f = (t: number) => lampLevel(t, sd, "safe");
    worst = Math.max(worst, maxFlashesPerSecond(f, 0, 120, 120));
    for (let t = 0; t < 120; t += 0.25) minV = Math.min(minV, f(t));
    if (sd < 120) fullWorst = Math.max(fullWorst, maxFlashesPerSecond((t) => lampLevel(t, sd, "full"), 0, 120, 120));
  }
  assert.ok(worst <= 3, `an toàn vượt ngưỡng: ${worst} lần / giây`);
  assert.ok(worst <= 1, `an toàn nên chậm hẳn: ${worst}`);
  // vẫn có "đèn yếu đi" (không phải tắt hẳn hiệu ứng), nhưng không tối quá SAFE_DIM
  assert.ok(minV < 0.6 && minV >= 1 - SAFE_DIM - 1e-9, `mức mờ: ${minV}`);
  // bộ đếm thật sự bắt được cấu hình đầy đủ (chứng minh phép thử không rỗng)
  assert.ok(fullWorst > 3, `cấu hình đầy đủ: ${fullWorst}`);
  // đợt hỏng của hai cấu hình trùng nhau (tín hiệu tiếng rè / phụ đề báo đúng lúc đèn "đáng lẽ" chớp)
  let both = 0;
  for (let t = 0; t < 200; t += 0.1) if (flickerBurst(t, 33) && lampLevel(t, 33, "safe") < 0.99) both++;
  assert.ok(both > 0);
});

test("archiveFlicker: chập pin đèn pin + màn đen chuyển tầng an toàn", () => {
  const dipSafe = (t: number) => torchDip(t, t - 1, "safe");
  assert.ok(maxFlashesPerSecond(dipSafe, 0, 5) <= 1);
  assert.ok(Math.min(...Array.from({ length: 100 }, (_, i) => dipSafe(1 + (i / 100) * TORCH_DIP_S.safe))) < 0.7, "vẫn thấy pin chùng");
  assert.ok(maxFlashesPerSecond((t) => torchDip(t, t - 1, "full"), 0, 5) > 3, "đầy đủ: nhấp nháy nhanh (bộ đếm bắt được)");
  assert.equal(torchDip(10, -1, "safe"), 1);
  assert.equal(torchDip(10, 99, "full"), 1);
  // màn đen: mờ vào F ms, giữ, mờ ra F ms → đúng một lần chớp chậm
  const F = veilFadeMs("safe") / 1000;
  assert.ok(F >= veilFadeMs("full") / 1000);
  const veil = (t: number) => 1 - Math.min(1, Math.max(0, t / F)) + Math.min(1, Math.max(0, (t - F - 2) / F));
  assert.ok(maxFlashesPerSecond(veil, 0, 2 * F + 3) <= 1);
});
