"use client";
/**
 * Tiếng tơ nhện (tổng hợp WebAudio qua lõi âm thanh chung — không file): bắn "thwip", móc "tốc", thả / kéo "vút", hụt.
 * Tắt âm thanh chung (Cài đặt › Âm thanh) thì sfxVoice trả null → im lặng.
 */
import { sfxVoice } from "../audio/engine";
import { noiseHit, osc } from "../audio/synth";

export const ropeSfx = {
  /** bắn dây: tiếng xé gió ngắn quét cao → thấp + "pứt" nhỏ */
  shoot() {
    const v = sfxVoice("move", 2, 0.35, 0.12);
    if (!v) return;
    noiseHit(v.core, v.out, { t: v.t, dur: 0.16, f0: 5200, f1: 1400, q: 1.4, gain: 0.11 });
    osc(v.c, v.out, { type: "triangle", f0: 1500, f1: 520, t: v.t, a: 0.002, d: 0.08, gain: 0.05 });
  },
  /** dây móc vào điểm bám */
  attach() {
    const v = sfxVoice("move", 2, 0.3, 0.18);
    if (!v) return;
    osc(v.c, v.out, { type: "sine", f0: 420, f1: 180, t: v.t, a: 0.002, d: 0.09, gain: 0.08 });
    noiseHit(v.core, v.out, { t: v.t, dur: 0.05, f0: 2600, f1: 900, q: 2.2, gain: 0.05 });
  },
  /** bị kéo vút đi / thả dây bay tiếp */
  whoosh(power = 1) {
    const v = sfxVoice("move", 1, 0.6, 0.15);
    if (!v) return;
    const p = Math.min(1.4, Math.max(0.3, power));
    noiseHit(v.core, v.out, { t: v.t, dur: 0.42, f0: 600, f1: 2400, q: 0.8, gain: 0.07 * p, a: 0.08 });
  },
  /** không có điểm bám / đang hồi chiêu */
  dud() {
    const v = sfxVoice("ui", 0, 0.2, 0.05);
    if (!v) return;
    osc(v.c, v.out, { type: "triangle", f0: 300, f1: 240, t: v.t, a: 0.003, d: 0.06, gain: 0.04 });
  },
};
