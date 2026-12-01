"use client";
/**
 * Âm thanh "cảm giác sản xuất" của nhà máy (Lượt Vui + lượt "Sống động") — tổng hợp WebAudio THỦ TỤC (không file, không âm có bản
 * quyền), đi qua lõi âm thanh chung (components/world/audio/engine.ts: giới hạn giọng, bus Hiệu ứng, công tắc tắt tiếng chung, tự tạm
 * dừng khi ẩn tab).
 * Mọi tiếng đều có NHỊP TỐI ĐA (throttle) để dây chuyền lớn không thành tiếng ồn: máy dập ≤ 4 / s, bến ≤ 3 / s, đặt ≤ 12 / s.
 *
 * Lượt "Sống động":
 *  • hai thanh âm lượng riêng trong Cài đặt › Âm thanh (chỉ hiện ở nhà máy): "Nhà máy" (mọi tiếng sự kiện) và "Tiếng nền" (biển, gió,
 *    máy chạy, băng) — 0 = tắt; localStorage `world.vol.factory` / `world.vol.factoryAmb`;
 *  • tiếng sự kiện mới: đặt (theo loại công trình), kéo băng (chuỗi tách tách), gỡ, xoay, kẹt (hai nốt trầm, chỉ khi CHUYỂN sang kẹt);
 *  • nền liên tục `FactoryAmbience` (trộn theo factoryAmbMix.ambMix).
 * Nhật ký sự kiện âm: `sndLog` (móc dev `__factorySfx.log()`).
 */
import { audioCore, audioRunning, sfxVoice, type Core, type Voice } from "@/components/world/audio/engine";
import { modal, noiseHit, osc } from "@/components/world/audio/synth";
import { AMB_CAP, SndLog, volGain, type AmbOut } from "./factoryAmbMix";

const last = { craft: 0, sink: 0, line: 0, fire: 0, place: 0, belt: 0, remove: 0, rotate: 0, jam: 0 };
const now = () => (typeof performance !== "undefined" ? performance.now() : 0);
/** gam ngũ cung D (khớp MUSIC_KEY của game) */
const PENTA = [293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.25, 739.99, 880, 987.77, 1174.66];
const R = Math.random;

// ───────────── âm lượng riêng của nhà máy ─────────────

const KEY = { sfx: "world.vol.factory", amb: "world.vol.factoryAmb" } as const;
const DEF = { sfx: 0.8, amb: 0.7 } as const;
const volSubs = new Set<() => void>();
export function factoryVol(kind: "sfx" | "amb"): number {
  try {
    const raw = localStorage.getItem(KEY[kind]);
    const v = Number(raw);
    return raw !== null && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : DEF[kind];
  } catch {
    return DEF[kind];
  }
}
export function setFactoryVol(kind: "sfx" | "amb", v: number) {
  try {
    localStorage.setItem(KEY[kind], String(Math.max(0, Math.min(1, v))));
  } catch {
    /* bộ nhớ bị chặn */
  }
  volSubs.forEach((f) => f());
}
export function onFactoryVol(fn: () => void): () => void {
  volSubs.add(fn);
  return () => void volSubs.delete(fn);
}

export const sndLog = new SndLog(200);

/** một giọng sự kiện của nhà máy: như sfxVoice nhưng nhân âm lượng "Nhà máy" (0 → không phát) + ghi nhật ký */
function fx(k: string, cat: "impact" | "ui" | "move" | "ambient", prio: number, dur: number, send = 0.2): Voice | null {
  const g = volGain(factoryVol("sfx"));
  if (g < 1e-3) {
    sndLog.push({ t: now(), k, g: 0, note: "muted" });
    return null;
  }
  const v = sfxVoice(cat, prio, dur, send);
  sndLog.push({ t: now(), k, g: v ? +(g * v.gain).toFixed(3) : 0, note: v ? undefined : "no-voice" });
  if (!v) return null;
  v.out.gain.value *= g;
  return v;
}

/** máy ra món: tiếng "cạch" kim loại ngắn + hơi xì — cao độ theo loại máy (0 ép, 1 lắp, 2 ghép, 3 tách, 4 khác) */
export function craftThunk(kind: number, vol = 1) {
  const n = now();
  if (n - last.craft < 250) return;
  last.craft = n;
  const v = fx("craft", "impact", 1, 0.35, 0.15);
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
  const v = fx("sink", "ui", 1, 0.6, 0.3);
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
  const v = fx("line-online", "ui", 3, dur + 1.4, 0.4);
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
  const v = fx("firework", "ui", 1, 1.2, 0.5);
  if (!v) return;
  noiseHit(v.core, v.out, { t: v.t, dur: 0.18, f0: 900, f1: 220, q: 0.7, gain: 0.07, filter: "lowpass" });
  for (let i = 0; i < 4; i++) osc(v.c, v.out, { type: "sine", f0: PENTA[(5 + pitch + i * 2) % PENTA.length] * 2, t: v.t + 0.08 + i * 0.06, a: 0.002, d: 0.3, gain: 0.018 });
}

/** sao bật trong cinematic (i = 0, 1, 2 → cao dần) */
export function starPing(i: number) {
  const v = fx("star", "ui", 3, 1.2, 0.4);
  if (!v) return;
  const f = PENTA[4 + i * 2];
  osc(v.c, v.out, { type: "triangle", f0: f * 2, t: v.t, a: 0.003, d: 0.6, gain: 0.08 });
  osc(v.c, v.out, { type: "sine", f0: f * 3, t: v.t + 0.03, a: 0.003, d: 0.8, gain: 0.04 });
}

/** cinematic bắt đầu: tiếng máy tăng tốc (vút lên) */
export function spinUp(dur = 1.2) {
  const v = fx("spin-up", "ui", 2, dur + 0.6, 0.3);
  if (!v) return;
  osc(v.c, v.out, { type: "sawtooth", f0: 70, f1: 240, t: v.t, a: 0.2, d: dur, gain: 0.025, lp: 500, lpEnd: 2400 });
  noiseHit(v.core, v.out, { t: v.t, dur: dur, f0: 400, f1: 3000, q: 1.2, gain: 0.025, a: 0.3 });
}

// ───────────── lượt "Sống động": đặt / gỡ / xoay / kẹt ─────────────

/**
 * Đặt công trình: "cộp" khối nặng đáp xuống bệ thép (thấp, ngắn) + tiếng khoá chốt; cao độ theo loại (máy nặng trầm, tay / bộ chia
 * nhẹ hơn). n > 1 (dán / kéo nhiều) → thêm vài tiếng chốt rải.
 */
export function placeThunk(kind: number, n = 1) {
  const t = now();
  if (t - last.place < 80) return;
  last.place = t;
  const v = fx("place", "impact", 2, 0.5, 0.12);
  if (!v) return;
  // KIND: 3 nguồn · 4 máy · 5 kho · 6 bến = khối nặng (trầm); bộ chia / tay / hạ tầng nhẹ hơn
  const heavy = kind >= 3 && kind <= 6;
  const f = (heavy ? 78 : 112) * (0.97 + R() * 0.06);
  osc(v.c, v.out, { type: "sine", f0: f * 1.9, f1: f, t: v.t, a: 0.002, d: 0.16, gain: heavy ? 0.16 : 0.12 });
  noiseHit(v.core, v.out, { t: v.t, dur: 0.07, filter: "lowpass", f0: 1400, f1: 300, q: 0.7, gain: 0.08 });
  // chốt khoá kim loại (mode không nguyên → tiếng thép, không phải chuông)
  modal(v.c, v.out, heavy ? 620 : 820, [1, 2.76, 5.4], v.t + 0.07, 0.09, 0.03);
  for (let i = 1; i < Math.min(4, n); i++) modal(v.c, v.out, 900 + R() * 300, [1, 2.76], v.t + 0.1 + i * 0.05, 0.05, 0.014);
}

/** kéo băng: chuỗi "tách" của từng đoạn băng khớp vào nhau, cao dần (≤ 8 tiếng, rải theo số ô) */
export function beltLay(cells: number) {
  const t = now();
  if (t - last.belt < 90) return;
  last.belt = t;
  const k = Math.max(1, Math.min(8, cells));
  const v = fx("belt-lay", "move", 2, 0.25 + k * 0.045, 0.1);
  if (!v) return;
  for (let i = 0; i < k; i++) {
    const at = v.t + i * 0.042;
    noiseHit(v.core, v.out, { t: at, dur: 0.018, filter: "bandpass", f0: 2600 + i * 120, q: 3, gain: 0.05 });
    osc(v.c, v.out, { type: "triangle", f0: 210 + i * 14, f1: 160, t: at, a: 0.001, d: 0.04, gain: 0.05 });
  }
}

/** gỡ: tháo chốt (nhả kim loại) + khối nhấc lên (vút ngược nhẹ) */
export function removeSfx(n = 1) {
  const t = now();
  if (t - last.remove < 90) return;
  last.remove = t;
  const v = fx("remove", "impact", 2, 0.45, 0.12);
  if (!v) return;
  modal(v.c, v.out, 700, [1, 2.4, 4.1], v.t, 0.07, 0.03);
  osc(v.c, v.out, { type: "sine", f0: 120, f1: 210, t: v.t + 0.04, a: 0.01, d: 0.14, gain: 0.08 });
  noiseHit(v.core, v.out, { t: v.t + 0.03, dur: 0.16, filter: "bandpass", f0: 700, f1: 1900, q: 1.1, gain: 0.04 * Math.min(2, 1 + (n - 1) * 0.2), a: 0.02 });
}

/** xoay: bánh cóc hai nấc (tách – tách) */
export function rotateSfx() {
  const t = now();
  if (t - last.rotate < 70) return;
  last.rotate = t;
  const v = fx("rotate", "ui", 2, 0.25, 0.08);
  if (!v) return;
  for (let i = 0; i < 2; i++) {
    noiseHit(v.core, v.out, { t: v.t + i * 0.06, dur: 0.014, filter: "highpass", f0: 2400, q: 0.8, gain: 0.06 });
    osc(v.c, v.out, { type: "square", f0: 520 - i * 60, t: v.t + i * 0.06, a: 0.001, d: 0.025, gain: 0.02, lp: 2400 });
  }
}

/** kẹt (một công trình vừa chuyển sang bị chặn): hai nốt trầm đi xuống, mềm — báo, không doạ */
export function jamWarn() {
  const t = now();
  if (t - last.jam < 2500) return;
  last.jam = t;
  const v = fx("jam", "ui", 2, 0.9, 0.2);
  if (!v) return;
  osc(v.c, v.out, { type: "triangle", f0: 330, t: v.t, a: 0.01, d: 0.22, gain: 0.06, lp: 1600 });
  osc(v.c, v.out, { type: "triangle", f0: 262, t: v.t + 0.2, a: 0.01, d: 0.4, gain: 0.06, lp: 1400 });
}

// ───────────── nền liên tục ─────────────

/**
 * Nền nhà máy: biển (nhiễu thông thấp + nhịp thở sóng), sóng vỗ (nhiễu dải cao theo cùng nhịp), gió (nhiễu dải giữa, cơn gió ngẫu nhiên),
 * tiếng máy (ù 55 / 82,5 / 110 Hz qua thông thấp, nhịp đập điều biên), lạch cạch băng (nhiễu dải hẹp điều biên vuông mềm).
 * Mọi nút nối vào MỘT gain chung → bus Hiệu ứng; gain chung = âm lượng "Tiếng nền". Lớp nào gain 0 thì vẫn chạy (rẻ) — tắt hẳn khi
 * âm lượng 0 / âm thanh tắt / rời cảnh.
 */
export class FactoryAmbience {
  private out: GainNode;
  private nodes: AudioNode[] = [];
  private srcs: (AudioScheduledSourceNode)[] = [];
  private g: Record<"sea" | "surf" | "wind" | "hum" | "belt", GainNode>;
  private humLp: BiquadFilterNode;
  private humLfo: OscillatorNode;
  private beltLfo: OscillatorNode;
  private windF: BiquadFilterNode;
  private nextGust = 0;
  private nextGull = 0;
  private nextBuoy = 0;
  constructor(private k: Core) {
    const c = k.ctx;
    this.out = c.createGain();
    this.out.gain.value = 0;
    this.out.connect(k.sfx);
    const gain = () => {
      const g = c.createGain();
      g.gain.value = 0;
      g.connect(this.out);
      this.nodes.push(g);
      return g;
    };
    const noise = () => {
      const s = c.createBufferSource();
      s.buffer = k.noise;
      s.loop = true;
      this.srcs.push(s);
      return s;
    };
    const filt = (type: BiquadFilterType, f: number, q = 0.7) => {
      const b = c.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      this.nodes.push(b);
      return b;
    };
    const lfo = (f: number, depth: number, target: AudioParam) => {
      const o = c.createOscillator();
      o.frequency.value = f;
      const d = c.createGain();
      d.gain.value = depth;
      o.connect(d);
      d.connect(target);
      this.srcs.push(o);
      this.nodes.push(d);
      return o;
    };
    this.g = { sea: gain(), surf: gain(), wind: gain(), hum: gain(), belt: gain() };
    // biển: thông thấp 420 Hz, nhịp thở 0,09 Hz (biên độ qua một gain điều biên)
    {
      const s = noise();
      const lp = filt("lowpass", 420, 0.5);
      const am = c.createGain();
      am.gain.value = 0.7;
      this.nodes.push(am);
      lfo(0.09, 0.3, am.gain);
      s.connect(lp).connect(am).connect(this.g.sea);
    }
    // sóng vỗ: dải 1,8–3 kHz, cùng nhịp thở lệch pha (sóng vỡ sau khi dâng)
    {
      const s = noise();
      const bp = filt("bandpass", 2200, 0.6);
      const am = c.createGain();
      am.gain.value = 0.5;
      this.nodes.push(am);
      lfo(0.09, 0.5, am.gain);
      s.connect(bp).connect(am).connect(this.g.surf);
    }
    // gió: dải 600 Hz, tần trượt theo cơn gió (đặt trong tick)
    {
      const s = noise();
      this.windF = filt("bandpass", 600, 0.9);
      s.connect(this.windF).connect(this.g.wind);
    }
    // tiếng máy: ba dao động trầm qua thông thấp, điều biên nhịp đập
    {
      this.humLp = filt("lowpass", 300, 0.8);
      const am = c.createGain();
      am.gain.value = 0.75;
      this.nodes.push(am);
      this.humLfo = lfo(3, 0.22, am.gain);
      for (const [f, type, gn] of [
        [55, "sawtooth", 0.5],
        [82.5, "triangle", 0.35],
        [110, "sawtooth", 0.2],
      ] as const) {
        const o = c.createOscillator();
        o.type = type;
        o.frequency.value = f;
        o.detune.value = (R() - 0.5) * 8;
        const g = c.createGain();
        g.gain.value = gn;
        o.connect(g).connect(this.humLp);
        this.srcs.push(o);
        this.nodes.push(g);
      }
      this.humLp.connect(am).connect(this.g.hum);
    }
    // băng: nhiễu dải hẹp 1,6 kHz điều biên bởi dao động vuông đã làm mềm (lạch cạch con lăn)
    {
      const s = noise();
      const bp = filt("bandpass", 1600, 3.5);
      const am = c.createGain();
      am.gain.value = 0.5;
      this.nodes.push(am);
      const o = c.createOscillator();
      o.type = "square";
      o.frequency.value = 5;
      const lp = filt("lowpass", 40, 0.7);
      const d = c.createGain();
      d.gain.value = 0.45;
      o.connect(lp).connect(d).connect(am.gain);
      this.srcs.push(o);
      this.nodes.push(d);
      this.beltLfo = o;
      s.connect(bp).connect(am).connect(this.g.belt);
    }
    // nhiễu dùng chung một bộ đệm: mỗi nguồn bắt đầu ở vị trí khác nhau → các lớp không tương quan
    for (const s of this.srcs) {
      if (s instanceof AudioBufferSourceNode) s.start(0, R() * 1.8);
      else s.start();
    }
  }
  /** âm lượng chung (đã qua đường cong) — đổi mềm */
  setMaster(g: number) {
    this.out.gain.setTargetAtTime(Math.max(0, g), this.k.ctx.currentTime, 0.4);
  }
  /** cập nhật lớp theo bảng trộn (gọi ~4 lần / s) */
  apply(m: AmbOut, night: number) {
    const c = this.k.ctx;
    const t = c.currentTime;
    const set = (p: AudioParam, v: number, tc = 0.6) => p.setTargetAtTime(v, t, tc);
    set(this.g.sea.gain, m.sea);
    set(this.g.surf.gain, m.surf);
    set(this.g.hum.gain, m.hum, 0.9);
    set(this.g.belt.gain, m.belt, 0.5);
    set(this.humLp.frequency, m.humLp, 1.2);
    set(this.humLfo.frequency, m.humRate, 1.0);
    set(this.beltLfo.frequency, m.beltRate, 0.8);
    // gió: cơn gió mỗi 4–9 s (tần + biên độ trượt chậm)
    if (t >= this.nextGust) {
      this.nextGust = t + 4 + R() * 5;
      const gust = 0.6 + R() * 0.8;
      set(this.g.wind.gain, Math.min(AMB_CAP, m.wind * gust), 1.6);
      set(this.windF.frequency, 420 + R() * 520 - night * 120, 2.2);
    }
    // chim biển (ngày) / chuông phao — thưa
    if (m.gullEvery > 0 && t >= this.nextGull) {
      if (this.nextGull > 0) this.gull(m.sea);
      this.nextGull = t + m.gullEvery * (0.7 + R() * 0.6);
    }
    if (t >= this.nextBuoy) {
      if (this.nextBuoy > 0) this.buoy();
      this.nextBuoy = t + m.buoyEvery * (0.7 + R() * 0.6);
    }
  }
  /** tiếng chim biển xa: 2–3 tiếng "kéc" trượt cao độ qua lọc dải (nhỏ, có vang) */
  private gull(level: number) {
    const c = this.k.ctx;
    const t0 = c.currentTime + 0.01;
    sndLog.push({ t: now(), k: "amb-gull", g: +level.toFixed(3) });
    const n = 2 + Math.floor(R() * 2);
    const f = 1150 + R() * 300;
    for (let i = 0; i < n; i++) osc(c, this.out, { type: "sawtooth", f0: f * 1.25, f1: f * 0.8, t: t0 + i * 0.22, a: 0.02, d: 0.16, gain: 0.012, lp: 2600 });
  }
  /** chuông phao xa (mode chuông, trầm, rất nhỏ) */
  private buoy() {
    const c = this.k.ctx;
    sndLog.push({ t: now(), k: "amb-buoy", g: 0.012 });
    modal(c, this.out, 392, [1, 2.0, 2.76, 5.4], c.currentTime + 0.01, 2.2, 0.012);
  }
  stop() {
    const c = this.k.ctx;
    const t = c.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.linearRampToValueAtTime(0, t + 0.6);
    const srcs = this.srcs;
    const nodes = this.nodes;
    const out = this.out;
    setTimeout(() => {
      for (const s of srcs) {
        try {
          s.stop();
        } catch {
          /* đã dừng */
        }
        s.disconnect();
      }
      nodes.forEach((n) => n.disconnect());
      out.disconnect();
    }, 900);
  }
}

/** có âm thanh không (để bỏ qua tính toán) */
export function audioReady(): boolean {
  const k = audioCore();
  return !!k && k.ctx.state === "running";
}
export { audioRunning };
