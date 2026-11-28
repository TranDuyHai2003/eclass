/**
 * Thư khố — ánh sáng chập chờn AN TOÀN cho người nhạy cảm ánh sáng (thuần, không three.js; test: tests/world/archiveFlicker.test.ts).
 *
 * WCAG 2.3.1 (ngưỡng chớp chung): không quá 3 lần chớp trong một giây bất kỳ; một lần chớp = một CẶP thay đổi ngược chiều của độ
 * chói tương đối ≥ 10 %. Hai cấu hình:
 *  • "safe" (MẶC ĐỊNH): đèn hỏng chỉ MỜ DẦN rồi sáng lại thật chậm (chu kỳ hàng chục giây), đèn pin chỉ chùng xuống một nhịp
 *    mềm, chuyển tầng mờ đen chậm — kèm tín hiệu không nhìn (tiếng rè + phụ đề nhỏ) thay cho chớp.
 *  • "full": chớp tắt nhanh như thật — chỉ khi người chơi BẬT "Ánh sáng chập chờn" (Cài đặt › Trợ năng), độ "Chớp màn hình" > 0
 *    và không bật "Giảm chuyển động". Biên độ chớp nhân theo độ "Chớp màn hình".
 * Đếm chớp: countTransitions / maxFlashesPerSecond (dùng trong test để chứng minh cấu hình an toàn ≤ 3 lần / giây).
 */

export type FlickerProfile = "safe" | "full";

export interface FlickerPrefs {
  /** Cài đặt › Trợ năng › Ánh sáng chập chờn (mặc định tắt) */
  flicker: boolean;
  /** Cài đặt › Trợ năng › Chớp màn hình 0…1 */
  flash: number;
  /** giảm chuyển động (hệ điều hành hoặc cài đặt) */
  reduceMotion: boolean;
}

/** cấu hình đang dùng — mọi điều kiện không rõ ràng đều về "safe" */
export function flickerProfile(p: FlickerPrefs): FlickerProfile {
  return p.flicker === true && Number.isFinite(p.flash) && p.flash > 0 && !p.reduceMotion ? "full" : "safe";
}

/** đèn huỳnh quang (hạt giống sd) đang trong một "đợt hỏng" lúc time (s)? Bao chậm — hai sóng 0,53 / 0,21 rad/s */
export function flickerBurst(time: number, sd: number): boolean {
  return Math.sin(time * 0.53 + sd) * Math.sin(time * 0.21 + sd * 1.7) > 0.42;
}

/** độ sâu mờ của cấu hình an toàn (đèn còn 55 %) — đủ thấy "đèn yếu đi" mà không chớp */
export const SAFE_DIM = 0.45;

/**
 * Hệ số sáng 0…1 của một bóng huỳnh quang.
 *  • full: phần lớn thời gian 1; trong đợt hỏng chớp tắt nhanh (≈ 1,5–2,5 Hz pha × 2,3) — độ sâu theo `flash`.
 *  • safe: 1 − SAFE_DIM · bao(t), bao trơn theo cùng hai sóng chậm (đảo chiều ≤ ~0,25 lần / giây) → không có cặp đổi ≥ 10 %
 *    nào nhanh hơn 3 Hz.
 */
export function lampLevel(time: number, sd: number, profile: FlickerProfile, flash = 1): number {
  const g = Math.sin(time * 0.53 + sd) * Math.sin(time * 0.21 + sd * 1.7);
  if (profile === "safe") {
    const e = Math.min(1, Math.max(0, (g - 0.3) / 0.45));
    return 1 - SAFE_DIM * e * e * (3 - 2 * e);
  }
  if (g <= 0.42) return 1;
  const ph = time * (9 + (sd % 7)) + sd;
  const off = 1 - 0.96 * Math.min(1, Math.max(0, flash));
  return Math.sin(ph) * Math.sin(ph * 2.3 + 1.0) > 0.05 ? 0.9 : off;
}

/** thời lượng một lần "chập pin" của đèn pin (s) */
export const TORCH_DIP_S = { full: 0.5, safe: 1.6 } as const;

/**
 * Hệ số đèn pin trong một lần chập pin, `since` = giây kể từ lúc bắt đầu (ngoài khoảng → 1).
 *  • full: nhấp nháy vuông nhanh (như pin lỏng) — sâu theo `flash`;
 *  • safe: một nhịp chùng mềm (nửa sin) xuống 65 % rồi lên lại — đúng một cặp thay đổi trong 1,6 s.
 */
export function torchDip(t: number, since: number, profile: FlickerProfile, flash = 1): number {
  const dur = TORCH_DIP_S[profile];
  if (!(since >= 0 && since < dur)) return 1;
  if (profile === "safe") return 1 - 0.35 * Math.sin((Math.PI * since) / dur);
  const lo = 1 - 0.75 * Math.min(1, Math.max(0, flash));
  return Math.sin(t * 61) * Math.sin(t * 23) > 0 ? lo : 1;
}

/** màn đen chuyển tầng (ms cho mỗi chiều mờ vào / mờ ra) */
export function veilFadeMs(profile: FlickerProfile): number {
  return profile === "safe" ? 900 : 420;
}

/**
 * Các thời điểm (chỉ số mẫu) có một THAY ĐỔI độ chói ≥ `th` ngược chiều với lần trước (bộ dò cực trị có trễ). Hai thay đổi
 * liên tiếp = một lần chớp.
 */
export function countTransitions(samples: ArrayLike<number>, th = 0.1): number[] {
  const out: number[] = [];
  if (!samples.length) return out;
  let hi = samples[0];
  let lo = samples[0];
  let dir = 0;
  for (let i = 1; i < samples.length; i++) {
    const v = samples[i];
    if (dir !== -1) {
      if (v > hi) hi = v;
      if (hi - v >= th) {
        out.push(i);
        dir = -1;
        lo = v;
        continue;
      }
    }
    if (dir !== 1) {
      if (v < lo) lo = v;
      if (v - lo >= th) {
        out.push(i);
        dir = 1;
        hi = v;
      }
    }
  }
  return out;
}

/**
 * Số lần chớp lớn nhất trong một cửa sổ 1 s bất kỳ của tín hiệu fn(t), lấy mẫu `hz` lần / giây trong [t0, t1).
 * Một lần chớp = một cặp thay đổi ngược chiều → làm tròn LÊN (bảo thủ: lẻ một thay đổi cũng tính là một lần chớp).
 */
export function maxFlashesPerSecond(fn: (t: number) => number, t0: number, t1: number, hz = 240, th = 0.1): number {
  const n = Math.max(0, Math.floor((t1 - t0) * hz));
  const s = new Float64Array(n);
  for (let i = 0; i < n; i++) s[i] = fn(t0 + i / hz);
  const tr = countTransitions(s, th);
  let best = 0;
  let a = 0;
  for (let b = 0; b < tr.length; b++) {
    while (tr[b] - tr[a] >= hz) a++;
    best = Math.max(best, Math.ceil((b - a + 1) / 2));
  }
  return best;
}
