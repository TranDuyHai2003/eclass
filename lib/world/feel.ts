/**
 * Cảm giác chơi (game feel) — logic thuần, test ở tests/world/feel.test.ts. Thiết kế: docs/ai-reviews/coop-chat/PLAN.md § 5.
 *  • nhảy: coyote time 100 ms (rời mép vẫn nhảy được) + nhớ lệnh nhảy 120 ms (bấm sớm trước khi chạm đất vẫn nhảy);
 *  • di chuyển: đường cong gia tốc (đạp mạnh lúc đầu, êm khi gần tốc độ đích) / hãm nhanh hơn tăng tốc, không vượt đích;
 *  • rung máy quay kiểu "trauma": biên độ = trauma² × thanh chỉnh × (giảm chuyển động ? 0,25 : 1), nhiễu mượt thay ngẫu nhiên;
 *  • khựng hình 40–80 ms, đẩy FOV khi lướt, co giãn nhân vật khi nhảy / tiếp đất, mẫu rung điện thoại.
 */

export const COYOTE_MS = 100;
export const JUMP_BUF_MS = 120;

/** trạng thái nhảy (mốc thời gian performance.now) */
export interface JumpFeel {
  /** lần cuối còn chạm đất */
  groundAt: number;
  /** lần nhảy gần nhất (để coyote không cho nhảy hai lần) */
  jumpAt: number;
  /** lần bấm nhảy được nhớ (−∞ = không có) */
  bufAt: number;
}
export const newJumpFeel = (): JumpFeel => ({ groundAt: -1e15, jumpAt: -1e15, bufAt: -1e15 });

/** gọi mỗi khung khi đang chạm đất */
export function feelGrounded(j: JumpFeel, now: number) {
  j.groundAt = now;
}
/** trên không: vẫn còn trong coyote time (vừa rời mép ≤ 100 ms, chưa nhảy kể từ đó) */
export function coyoteOk(j: JumpFeel, now: number): boolean {
  return now - j.groundAt <= COYOTE_MS && j.jumpAt < j.groundAt;
}
/** ghi nhận đã nhảy */
export function feelJumped(j: JumpFeel, now: number) {
  j.jumpAt = now;
  j.bufAt = -1e15;
}
/** bấm nhảy khi chưa nhảy được → nhớ */
export function bufferJump(j: JumpFeel, now: number) {
  j.bufAt = now;
}
/** vừa chạm đất: có lệnh nhảy được nhớ trong 120 ms → true (và xoá lệnh) */
export function takeBufferedJump(j: JumpFeel, now: number): boolean {
  if (now - j.bufAt <= JUMP_BUF_MS && now >= j.bufAt) {
    j.bufAt = -1e15;
    return true;
  }
  return false;
}

// ───────────── Gia tốc / hãm ─────────────

/** tham số mặc định đi bộ (m/s²): tăng tốc, hãm, đổi hướng gấp */
export const MOVE_FEEL = { accel: 38, decel: 52, turn: 70 };

/**
 * Một bước vận tốc ngang (vx, vz) về đích (tx, tz) trong dt giây. Gia tốc "đạp" mạnh hơn khi đang chậm (×1,6 lúc đứng yên →
 * ×1 khi đạt tốc độ đích); đích nhỏ hơn / ngược hướng → dùng hãm (mạnh hơn); không bao giờ vượt quá đích. Ghi vào out.
 */
export function stepVel(vx: number, vz: number, tx: number, tz: number, dt: number, out: { x: number; z: number }, p = MOVE_FEEL) {
  const dx = tx - vx;
  const dz = tz - vz;
  const d = Math.hypot(dx, dz);
  if (d < 1e-6 || dt <= 0) {
    out.x = tx;
    out.z = tz;
    return out;
  }
  const sp = Math.hypot(vx, vz);
  const ts = Math.hypot(tx, tz);
  // hướng cũ và hướng đích ngược nhau → đổi hướng gấp
  const dot = sp > 1e-3 && ts > 1e-3 ? (vx * tx + vz * tz) / (sp * ts) : 1;
  let a: number;
  if (ts < 1e-3) a = p.decel;
  else if (dot < 0) a = p.turn;
  else if (ts < sp) a = p.decel;
  else a = p.accel * (1 + 0.6 * Math.max(0, 1 - sp / ts));
  const step = Math.min(d, a * dt);
  out.x = vx + (dx / d) * step;
  out.z = vz + (dz / d) * step;
  return out;
}

// ───────────── Rung máy quay (trauma) ─────────────

export const TRAUMA_DECAY = 1.6;
/** trauma giảm tuyến tính theo thời gian (≥ 0) */
export function traumaDecay(t: number, dt: number, rate = TRAUMA_DECAY): number {
  return Math.max(0, t - rate * dt);
}
/** biên độ rung 0…1: trauma² × cường độ người chọn × (giảm chuyển động → 25 %) */
export function shakeAmp(trauma: number, pref: number, reduced: boolean): number {
  const t = Math.min(1, Math.max(0, trauma));
  return t * t * Math.min(1, Math.max(0, pref)) * (reduced ? 0.25 : 1);
}
/** nhiễu mượt −1…1 (tổng sin lệch pha — không giật như ngẫu nhiên mỗi khung) */
export function shakeNoise(t: number, seed: number): number {
  return (Math.sin(t * 31.7 + seed * 12.9) * 0.5 + Math.sin(t * 57.3 + seed * 4.1) * 0.3 + Math.sin(t * 13.1 + seed * 7.7) * 0.2) / 1;
}

// ───────────── Khựng hình / FOV / co giãn ─────────────

/** khựng hình khi trúng đòn: nhẹ 40 ms, chuẩn 55 ms, nặng 80 ms (luôn trong 40…80) */
export function hitstopMs(heavy: boolean, perfect = false): number {
  return heavy ? 80 : perfect ? 55 : 40;
}

/** đẩy FOV (độ) theo thời gian kể từ lúc lướt: bật lên nhanh 60 ms rồi giảm êm về 0 sau dur */
export function fovPunch(age: number, amt: number, dur = 320): number {
  if (age < 0 || age >= dur) return 0;
  if (age < 60) return amt * (age / 60);
  const k = (age - 60) / (dur - 60);
  return amt * (1 - k) * (1 - k);
}

/**
 * Co giãn nhân vật (tỉ lệ trục đứng; trục ngang = 1/√sy giữ thể tích): vừa nhảy → kéo dài 1,12 rồi về 1 trong 180 ms;
 * vừa tiếp đất → ép xuống theo lực (≤ 0,2) rồi nảy lại (vượt nhẹ) trong 240 ms. Lấy hiệu ứng mới hơn.
 */
export function squashY(now: number, jumpAt: number, landAt: number, landPow: number): number {
  const ja = now - jumpAt;
  const la = now - landAt;
  if (landAt >= jumpAt && la >= 0 && la < 240) {
    const p = Math.min(1, Math.max(0, landPow)) * 0.2;
    const k = la / 240;
    // ép tức thì, nảy lại với dao động tắt dần
    return 1 - p * Math.cos(k * Math.PI * 1.5) * (1 - k);
  }
  if (ja >= 0 && ja < 180) {
    const k = ja / 180;
    return 1 + 0.12 * Math.sin((1 - k) * Math.PI * 0.5);
  }
  return 1;
}

// ───────────── Rung điện thoại ─────────────

export const VIB = {
  hit: 12,
  heavy: [28] as number[],
  hurt: [40, 40, 40] as number[],
  land: 10,
  ping: [15, 40, 15] as number[],
  ui: 8,
} as const;
