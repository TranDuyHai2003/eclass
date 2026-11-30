"use client";
/**
 * Âm thanh "cảm giác sản xuất" của nhà máy (Lượt Vui) — tổng hợp WebAudio (không file), đi qua lõi âm thanh chung
 * (components/world/audio/engine.ts: giới hạn giọng, bus Hiệu ứng, công tắc tắt tiếng chung).
 * Mọi tiếng đều có NHỊP TỐI ĐA (throttle) để dây chuyền lớn không thành tiếng ồn: máy dập ≤ 4 / s, bến ≤ 3 / s.
 */
import { audioCore, sfxVoice } from "@/components/world/audio/engine";
import { noiseHit, osc } from "@/components/world/audio/synth";

const last = { craft: 0, sink: 0, line: 0, fire: 0 };
const now = () => (typeof performance !== "undefined" ? performance.now() : 0);
/** gam ngũ cung D (khớp MUSIC_KEY của game) */
const PENTA = [293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.25, 739.99, 880, 987.77, 1174.66];

/** máy ra món: tiếng "cạch" kim loại ngắn + hơi xì — cao độ theo loại máy (0 ép, 1 lắp, 2 ghép, 3 tách, 4 khác) */
export function craftThunk(kind: number, vol = 1) {
  const n = now();
  if (n - last.craft < 250) return;
  last.craft = n;
  const v = sfxVoice("impact", 1, 0.35, 0.15);
  if (!v) return;
  const base = [92, 140, 118, 104, 126][kind] ?? 120;
  osc(v.c, v.out, { type: "triangle", f0: base * 2, f1: base, t: v.t, a: 0.002, d: 0.12, gain: 0.09 * vol });
  osc(v.c, v.out, { type: "sine", f0: base * 5.4, t: v.t, a: 0.001, d: 0.05, gain: 0.035 * vol });
  noiseHit(v.core, v.out, { t: v.t + 0.01, dur: 0.16, f0: 5200, f1: 1800, q: 0.8, gain: 0.03 * vol, filter: "bandpass" });
}

/** bến nhận món: "ting" nhỏ, cao dần theo chuỗi liên tiếp (combo ≤ 6) */
let combo = 0;
export function sinkTing() {
  const n = now();
  if (n - last.sink < 330) return;
  combo = n - last.sink < 2500 ? Math.min(6, combo + 1) : 0;
  last.sink = n;
  const v = sfxVoice("ui", 1, 0.6, 0.3);
  if (!v) return;
  const f = PENTA[3 + combo];
  osc(v.c, v.out, { type: "triangle", f0: f * 2, t: v.t, a: 0.003, d: 0.35, gain: 0.05 });
  osc(v.c, v.out, { type: "sine", f0: f * 4, t: v.t + 0.04, a: 0.002, d: 0.25, gain: 0.025 });
}

/** "mạch thông": rải hợp âm đi lên chạy cùng đốm sáng + tiếng ù máy mở lên (dur ≈ thời gian sóng chạy) */
export function lineOnline(dur = 1.4) {
  const n = now();
  if (n - last.line < 1200) return;
  last.line = n;
  const v = sfxVoice("ui", 3, dur + 1.4, 0.4);
  if (!v) return;
  const steps = 6;
  for (let i = 0; i < steps; i++) osc(v.c, v.out, { type: "triangle", f0: PENTA[i + 1] * 2, t: v.t + (i * dur) / steps, a: 0.005, d: 0.5, gain: 0.05 });
  osc(v.c, v.out, { type: "sawtooth", f0: 55, f1: 110, t: v.t, a: dur * 0.8, d: 0.9, gain: 0.03, lp: 300, lpEnd: 1400 });
  osc(v.c, v.out, { type: "sine", f0: PENTA[5] * 2, t: v.t + dur, a: 0.01, d: 1.3, gain: 0.06 });
  osc(v.c, v.out, { type: "sine", f0: PENTA[8] * 2, t: v.t + dur, a: 0.01, d: 1.3, gain: 0.04 });
}

/** pháo sáng: tiếng "bụp" mềm + lấp lánh (không nổ to) */
export function fireworkPop(pitch = 0) {
  const n = now();
  if (n - last.fire < 300) return;
  last.fire = n;
  const v = sfxVoice("ui", 1, 1.2, 0.5);
  if (!v) return;
  noiseHit(v.core, v.out, { t: v.t, dur: 0.18, f0: 900, f1: 220, q: 0.7, gain: 0.07, filter: "lowpass" });
  for (let i = 0; i < 4; i++) osc(v.c, v.out, { type: "sine", f0: PENTA[(5 + pitch + i * 2) % PENTA.length] * 2, t: v.t + 0.08 + i * 0.06, a: 0.002, d: 0.3, gain: 0.018 });
}

/** sao bật trong cinematic (i = 0, 1, 2 → cao dần) */
export function starPing(i: number) {
  const v = sfxVoice("ui", 3, 1.2, 0.4);
  if (!v) return;
  const f = PENTA[4 + i * 2];
  osc(v.c, v.out, { type: "triangle", f0: f * 2, t: v.t, a: 0.003, d: 0.6, gain: 0.08 });
  osc(v.c, v.out, { type: "sine", f0: f * 3, t: v.t + 0.03, a: 0.003, d: 0.8, gain: 0.04 });
}

/** cinematic bắt đầu: tiếng máy tăng tốc (vút lên) */
export function spinUp(dur = 1.2) {
  const v = sfxVoice("ui", 2, dur + 0.6, 0.3);
  if (!v) return;
  osc(v.c, v.out, { type: "sawtooth", f0: 70, f1: 240, t: v.t, a: 0.2, d: dur, gain: 0.025, lp: 500, lpEnd: 2400 });
  noiseHit(v.core, v.out, { t: v.t, dur: dur, f0: 400, f1: 3000, q: 1.2, gain: 0.025, a: 0.3 });
}

/** có âm thanh không (để bỏ qua tính toán) */
export function audioReady(): boolean {
  const k = audioCore();
  return !!k && k.ctx.state === "running";
}
