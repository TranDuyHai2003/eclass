"use client";
/**
 * Làng Bến Mây · F1.5 — âm thanh nông trại, tổng hợp bằng WebAudio trên lõi âm chung (components/world/audio/engine.ts: bus Hiệu
 * ứng / Nhạc, giới hạn giọng, công tắc + âm lượng trong Cài đặt). Không file âm mới, không dịch vụ ngoài.
 *  • farmSfx: cuốc (phập đất + vụn), tưới (rót nước + giọt), gieo (lắc hạt), thu (bật "póc" + lá xào), bán (xu leng keng),
 *    múc nước, chữ chạy hộp thoại (tiếng "lách tách" theo cao độ giọng từng NPC), xong việc, lên tim, bị từ chối, thư mới.
 *  • FarmAmbience: nhạc làng tạo sinh (ngày: sáo trúc ngũ cung Sol, chim hót · đêm: hộp nhạc Mi, dế) đổi theo giờ game
 *    + tiếng suối / ao to dần khi lại gần nước. Nhạc nền chung (ZoneMusic) không có hồ sơ cho "farm" nên không chồng tiếng.
 */
import { audioCore, audioRunning, getVol, musicVoice, onAudioChange, sfxVoice, type Core } from "../../audio/engine";
import { noiseHit, osc } from "../../audio/synth";
import { playEvent } from "../../audio/instruments";
import { Composer, ZONES, chordPcs, SCALES, type ZoneProfile } from "@/lib/world/music";
import { MUSIC_KEY } from "../../audio/sfxKit";

const R = Math.random;
const jit = (c: number) => Math.pow(2, ((R() * 2 - 1) * c) / 1200);

function v(cat: "impact" | "ui" | "move" | "ambient", prio: number, dur: number, send = 0.15) {
  return sfxVoice(cat, prio, dur, send);
}

export const farmSfx = {
  /** cuốc bổ xuống đất: phập trầm + đất vụn rơi */
  hoe() {
    const x = v("impact", 3, 0.5, 0.08);
    if (!x) return;
    osc(x.c, x.out, { f0: 120 * jit(80), f1: 52, t: x.t, d: 0.16, gain: 0.5 });
    noiseHit(x.core, x.out, { t: x.t, dur: 0.09, filter: "lowpass", f0: 900, f1: 220, q: 0.8, gain: 0.42 });
    for (let i = 0; i < 5; i++) noiseHit(x.core, x.out, { t: x.t + 0.06 + i * (0.025 + R() * 0.03), dur: 0.02, filter: "bandpass", f0: 1800 + R() * 1600, q: 2, gain: 0.08 + R() * 0.06 });
  },
  /** vung cuốc lên (vút nhẹ, không phải tiếng kiếm) */
  lift() {
    const x = v("move", 2, 0.3, 0.05);
    if (!x) return;
    noiseHit(x.core, x.out, { t: x.t, dur: 0.18, filter: "bandpass", f0: 420, f1: 1100, q: 1.4, gain: 0.12 });
  },
  /** tưới: tiếng rót (nhiễu dải rung) + giọt rơi */
  water(dur = 0.7) {
    const x = v("ambient", 3, dur + 0.4, 0.2);
    if (!x) return;
    for (let i = 0; i < 6; i++) noiseHit(x.core, x.out, { t: x.t + i * (dur / 6), dur: dur / 5, filter: "bandpass", f0: 1300 + R() * 700, f1: 900 + R() * 400, q: 3, gain: 0.1, a: 0.03 });
    for (let i = 0; i < 7; i++) {
      const t = x.t + 0.1 + R() * dur;
      osc(x.c, x.out, { f0: 900 + R() * 900, f1: 1900 + R() * 900, t, a: 0.002, d: 0.05, gain: 0.05 });
    }
  },
  /** múc nước: ục ục */
  refill() {
    const x = v("ambient", 3, 0.9, 0.25);
    if (!x) return;
    for (let i = 0; i < 4; i++) osc(x.c, x.out, { f0: 260 + i * 70, f1: 520 + i * 90, t: x.t + i * 0.12, a: 0.005, d: 0.1, gain: 0.12 });
    noiseHit(x.core, x.out, { t: x.t, dur: 0.6, filter: "lowpass", f0: 700, f1: 300, q: 0.7, gain: 0.12, a: 0.05 });
  },
  /** gieo: lắc túi hạt lạo xạo */
  plant() {
    const x = v("move", 2, 0.4, 0.1);
    if (!x) return;
    for (let i = 0; i < 6; i++) noiseHit(x.core, x.out, { t: x.t + i * 0.035, dur: 0.018, filter: "highpass", f0: 3500 + R() * 2000, q: 0.8, gain: 0.07 });
    osc(x.c, x.out, { f0: 300, f1: 180, t: x.t + 0.2, d: 0.06, gain: 0.1 });
  },
  /** thu hoạch: "póc" bật khỏi đất + lá xào + nốt hợp âm sáng */
  harvest(n = 1) {
    const x = v("ui", 3, 0.8, 0.25);
    if (!x) return;
    osc(x.c, x.out, { f0: 380 * jit(60), f1: 980, t: x.t, a: 0.002, d: 0.08, gain: 0.3 });
    noiseHit(x.core, x.out, { t: x.t + 0.02, dur: 0.16, filter: "bandpass", f0: 4800, f1: 2400, q: 2, gain: 0.12 });
    const root = MUSIC_KEY.root + 24;
    const ch = MUSIC_KEY.chord.length ? MUSIC_KEY.chord : [0, 4, 7];
    for (let i = 0; i < Math.min(3, n + 1); i++) osc(x.c, x.out, { f0: 440 * Math.pow(2, (root + ch[i % ch.length] + 12 * Math.floor(i / ch.length) - 69) / 12), t: x.t + 0.06 + i * 0.06, a: 0.003, d: 0.35, gain: 0.07 });
  },
  /** nhổ cây chết: rứt rễ */
  pull() {
    const x = v("impact", 2, 0.5, 0.08);
    if (!x) return;
    noiseHit(x.core, x.out, { t: x.t, dur: 0.22, filter: "bandpass", f0: 600, f1: 1800, q: 1.2, gain: 0.25, a: 0.05 });
    osc(x.c, x.out, { f0: 160, f1: 90, t: x.t + 0.18, d: 0.12, gain: 0.25 });
  },
  /** xu leng keng (n đồng, tối đa 6 tiếng) */
  coin(n = 1) {
    const x = v("ui", 3, 0.9, 0.3);
    if (!x) return;
    const k = Math.max(1, Math.min(6, n));
    for (let i = 0; i < k; i++) {
      const t = x.t + i * 0.055 + R() * 0.015;
      const f = 2300 * jit(120);
      osc(x.c, x.out, { f0: f, t, a: 0.001, d: 0.22, gain: 0.08 });
      osc(x.c, x.out, { f0: f * 1.48, t, a: 0.001, d: 0.15, gain: 0.04 });
    }
  },
  /** mở hộp thoại: nốt chào theo giọng NPC */
  talkOpen(pitch: number) {
    const x = v("ui", 2, 0.5, 0.25);
    if (!x) return;
    osc(x.c, x.out, { type: "triangle", f0: pitch * 1.5, t: x.t, d: 0.12, gain: 0.1 });
    osc(x.c, x.out, { type: "triangle", f0: pitch * 2, t: x.t + 0.08, d: 0.18, gain: 0.08 });
  },
  /** chữ chạy: tiếng "lách tách" ngắn, cao độ dao động quanh giọng NPC (kiểu game đồng quê) */
  blip(pitch: number) {
    const x = v("ui", 1, 0.12, 0.05);
    if (!x) return;
    const f = pitch * [1, 1.125, 1.25, 1.5][Math.floor(R() * 4)];
    osc(x.c, x.out, { type: "triangle", f0: f, f1: f * 0.92, t: x.t, a: 0.002, d: 0.045, gain: 0.07, lp: 2600 });
  },
  /** chọn lựa chọn / tiếp */
  tick() {
    const x = v("ui", 1, 0.15, 0.05);
    if (!x) return;
    osc(x.c, x.out, { type: "triangle", f0: 880, f1: 1320, t: x.t, d: 0.05, gain: 0.06 });
  },
  /** xong việc làng: hồi chuông ba nốt đi lên */
  questDone() {
    const x = v("ui", 4, 1.4, 0.35);
    if (!x) return;
    [0, 4, 7, 12].forEach((s, i) => osc(x.c, x.out, { type: "triangle", f0: 440 * Math.pow(2, (67 + s - 69) / 12), t: x.t + i * 0.09, a: 0.004, d: 0.5, gain: 0.09 }));
  },
  /** lên tim / quà được thích */
  friendUp() {
    const x = v("ui", 4, 1.2, 0.4);
    if (!x) return;
    [0, 7, 12, 16].forEach((s, i) => osc(x.c, x.out, { f0: 440 * Math.pow(2, (72 + s - 69) / 12), t: x.t + i * 0.07, a: 0.003, d: 0.6, gain: 0.06 }));
  },
  deny() {
    const x = v("ui", 2, 0.4, 0.05);
    if (!x) return;
    osc(x.c, x.out, { type: "triangle", f0: 330, f1: 250, t: x.t, d: 0.14, gain: 0.1 });
    osc(x.c, x.out, { type: "triangle", f0: 247, f1: 196, t: x.t + 0.12, d: 0.18, gain: 0.08 });
  },
  /** thư mới / khách ghé: tiếng chuông gió nhỏ */
  chime() {
    const x = v("ui", 3, 2.2, 0.5);
    if (!x) return;
    for (let i = 0; i < 4; i++) osc(x.c, x.out, { f0: 440 * Math.pow(2, (79 + [0, 2, 4, 7][i] - 69) / 12) * jit(10), t: x.t + i * 0.13 + R() * 0.05, a: 0.002, d: 1.2, gain: 0.04 });
  },
};

// ───────── nhạc làng + tiếng nước (theo giờ game) ─────────
const FARM_DAY: ZoneProfile = { ...ZONES.hubDay, id: "farmDay", root: 67, lead: "flute", bpm: 74, density: 0.7, breath: 0.7, extras: ["chirp"], bright: 3000, space: 0.4, level: 0.62 };
const FARM_NIGHT: ZoneProfile = { ...ZONES.hubNight, id: "farmNight", root: 64, lead: "musicbox", bpm: 58, density: 0.55, extras: ["cricket"], bright: 2200, space: 0.6, level: 0.55 };

type Q = { t: number; ev?: Parameters<typeof playEvent>[0]; key?: { root: number; scale: readonly number[]; chord: number[] } };
class FarmMusic {
  out: GainNode;
  comp: Composer;
  p: ZoneProfile;
  q: Q[] = [];
  next: number;
  water: { src: AudioBufferSourceNode; f: BiquadFilterNode; g: GainNode; lfo: OscillatorNode; lg: GainNode } | null = null;
  constructor(
    private k: Core,
    night: boolean,
  ) {
    this.p = night ? FARM_NIGHT : FARM_DAY;
    this.comp = new Composer(this.p, (Date.now() & 0xffff) ^ 0xfa7);
    const c = k.ctx;
    this.out = c.createGain();
    this.out.gain.value = 0;
    this.out.connect(k.duck);
    this.out.gain.setTargetAtTime(this.p.level, c.currentTime + 0.5, 1.6);
    this.next = c.currentTime + 0.8;
    // tiếng nước liền mạch: nhiễu lặp qua lọc dải, biên độ dao động chậm (suối róc rách) — vào bus Hiệu ứng
    const src = c.createBufferSource();
    src.buffer = k.noise;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 1100;
    f.Q.value = 0.9;
    const g = c.createGain();
    g.gain.value = 0;
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.37;
    const lg = c.createGain();
    lg.gain.value = 260;
    lfo.connect(lg);
    lg.connect(f.frequency);
    src.connect(f);
    f.connect(g);
    g.connect(k.sfx);
    src.start();
    lfo.start();
    this.water = { src, f, g, lfo, lg };
  }
  setNight(night: boolean) {
    const p = night ? FARM_NIGHT : FARM_DAY;
    if (p.id === this.p.id) return;
    this.p = p;
    this.comp.setProfile(p);
    this.out.gain.setTargetAtTime(p.level, this.k.ctx.currentTime, 2);
  }
  /** 0…1: gần nước */
  setWater(k: number) {
    if (this.water) this.water.g.gain.setTargetAtTime(0.05 * k * k, this.k.ctx.currentTime, 0.4);
  }
  tick() {
    const c = this.k.ctx;
    const now = c.currentTime;
    if (this.next < now - 0.5) {
      this.q = this.q.filter((x) => x.t >= now);
      this.next = now + 0.2;
    }
    while (this.next < now + 1.5) {
      const ph = this.comp.nextPhrase();
      const p = this.comp.p;
      this.q.push({ t: this.next, key: { root: p.root, scale: SCALES[p.scale], chord: chordPcs(p.chords[ph.chord]) } });
      for (const ev of ph.events) this.q.push({ t: this.next + ev.at, ev });
      this.next += ph.dur;
    }
    this.q.sort((a, b) => a.t - b.t);
    while (this.q.length && this.q[0].t < now + 0.25) {
      const x = this.q.shift()!;
      if (x.t < now - 0.05) continue;
      if (x.key) {
        MUSIC_KEY.root = x.key.root;
        MUSIC_KEY.scale = x.key.scale;
        MUSIC_KEY.chord = x.key.chord;
      } else if (x.ev) playEvent(x.ev, Math.max(x.t, now), this.out, this.p);
    }
  }
  stop() {
    const c = this.k.ctx;
    const t = c.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.linearRampToValueAtTime(0, t + 1.5);
    const w = this.water;
    if (w) {
      w.g.gain.setTargetAtTime(0, t, 0.3);
      setTimeout(() => {
        try {
          w.src.stop();
          w.lfo.stop();
        } catch {
          /* đã dừng */
        }
        w.src.disconnect();
        w.f.disconnect();
        w.g.disconnect();
        w.lfo.disconnect();
        w.lg.disconnect();
      }, 2000);
    }
    this.water = null;
    setTimeout(() => this.out.disconnect(), 3500);
  }
}

/** nhạc làng: chạy khi ở cảnh farm, âm thanh đã mở khoá, âm lượng nhạc > 0. read() trả {night, water 0…1} mỗi 50 ms */
export function startFarmAmbience(read: () => { night: boolean; water: number }): () => void {
  let m: FarmMusic | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  void musicVoice;
  const apply = () => {
    const k = audioCore(false);
    const run = !!k && audioRunning() && getVol("music") > 0.001;
    if (run && !m) m = new FarmMusic(k!, read().night);
    if (!run && m) {
      m.stop();
      m = null;
    }
  };
  const unsub = onAudioChange(apply);
  timer = setInterval(() => {
    if (!m) apply();
    if (!m) return;
    const r = read();
    m.setNight(r.night);
    m.setWater(r.water);
    m.tick();
  }, 50);
  apply();
  return () => {
    unsub();
    if (timer) clearInterval(timer);
    m?.stop();
    m = null;
  };
}
