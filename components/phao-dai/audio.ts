"use client";
/**
 * Âm thanh tổng hợp bằng WebAudio (không tải file): mỗi tiếng là vài bộ dao động / nhiễu ngắn có đường bao.
 * Giới hạn số tiếng cùng loại mỗi giây để trận đông quái không ồn; tắt tiếng lưu ở storage (Settings.muted).
 */

export type Sfx = "cannon" | "zap" | "frost" | "boom" | "coin" | "leak" | "wave" | "correct" | "wrong" | "win" | "lose" | "build" | "upgrade" | "roar" | "firework" | "meteor" | "freeze" | "click" | "arrow" | "toss" | "splat" | "clash";

/** Tối đa bao nhiêu lần / giây cho từng tiếng */
const RATE: Partial<Record<Sfx, number>> = { cannon: 6, zap: 5, frost: 5, boom: 6, coin: 8, leak: 4, arrow: 7, toss: 3, splat: 4, clash: 6 };

class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private last = new Map<Sfx, number[]>();
  muted = false;

  /** Gọi trong một thao tác của người dùng (trình duyệt chỉ cho phát âm thanh sau khi người dùng bấm) */
  unlock() {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
      const n = this.ctx.sampleRate * 0.5;
      this.noiseBuf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  setMuted(v: boolean) {
    this.muted = v;
  }

  close() {
    void this.ctx?.close();
    this.ctx = null;
    this.master = null;
  }

  private allow(s: Sfx) {
    const cap = RATE[s];
    if (!cap || !this.ctx) return true;
    const now = this.ctx.currentTime;
    const list = (this.last.get(s) ?? []).filter((t) => now - t < 1);
    if (list.length >= cap) return false;
    list.push(now);
    this.last.set(s, list);
    return true;
  }

  private tone(freq: number, dur: number, opts: { type?: OscillatorType; vol?: number; to?: number; at?: number } = {}) {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + (opts.at ?? 0);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = opts.type ?? "sine";
    o.frequency.setValueAtTime(freq, t0);
    if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(opts.vol ?? 0.3, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master!);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, opts: { vol?: number; freq?: number; q?: number; type?: BiquadFilterType; at?: number; to?: number } = {}) {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + (opts.at ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = opts.type ?? "lowpass";
    f.frequency.setValueAtTime(opts.freq ?? 800, t0);
    if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
    f.Q.value = opts.q ?? 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(opts.vol ?? 0.4, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.master!);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  play(s: Sfx) {
    if (this.muted || !this.ctx || !this.master || this.ctx.state !== "running" || !this.allow(s)) return;
    switch (s) {
      case "cannon":
        this.tone(140, 0.18, { type: "triangle", to: 50, vol: 0.35 });
        this.noise(0.12, { freq: 1200, to: 200, vol: 0.25 });
        break;
      case "boom":
        this.noise(0.35, { freq: 700, to: 80, vol: 0.4 });
        break;
      case "zap":
        this.tone(900, 0.09, { type: "sawtooth", to: 300, vol: 0.08 });
        this.noise(0.08, { type: "highpass", freq: 3000, vol: 0.12 });
        break;
      case "frost":
        this.tone(1500, 0.12, { type: "sine", to: 2400, vol: 0.07 });
        break;
      case "arrow":
        this.noise(0.07, { type: "bandpass", freq: 2600, to: 900, q: 2, vol: 0.12 });
        this.tone(420, 0.06, { type: "triangle", to: 180, vol: 0.07 });
        break;
      case "toss":
        this.tone(260, 0.16, { type: "sine", to: 620, vol: 0.09 });
        break;
      case "splat":
        this.noise(0.22, { freq: 900, to: 200, q: 3, vol: 0.2 });
        [300, 240, 360].forEach((f, i) => this.tone(f, 0.08, { type: "sine", to: f * 1.6, vol: 0.06, at: 0.08 + i * 0.07 }));
        break;
      case "clash":
        this.tone(1900, 0.06, { type: "square", to: 1300, vol: 0.025 });
        this.noise(0.06, { type: "highpass", freq: 3500, vol: 0.06 });
        break;
      case "coin":
        this.tone(1320, 0.07, { type: "square", vol: 0.05 });
        this.tone(1760, 0.12, { type: "square", vol: 0.05, at: 0.06 });
        break;
      case "leak":
        this.tone(220, 0.35, { type: "sawtooth", to: 90, vol: 0.18 });
        break;
      case "wave":
        [392, 523, 659].forEach((f, i) => this.tone(f, 0.22, { type: "triangle", vol: 0.18, at: i * 0.11 }));
        break;
      case "correct":
        [659, 880, 1175].forEach((f, i) => this.tone(f, 0.18, { type: "sine", vol: 0.22, at: i * 0.08 }));
        break;
      case "wrong":
        this.tone(330, 0.16, { type: "square", vol: 0.1 });
        this.tone(220, 0.28, { type: "square", vol: 0.1, at: 0.14 });
        break;
      case "win":
        [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, 0.25, { type: "triangle", vol: 0.2, at: i * 0.13 }));
        break;
      case "lose":
        [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.35, { type: "triangle", vol: 0.2, at: i * 0.2 }));
        break;
      case "build":
        this.noise(0.12, { freq: 400, vol: 0.3 });
        this.tone(180, 0.1, { type: "square", vol: 0.08, at: 0.05 });
        break;
      case "upgrade":
        [523, 784, 1047, 1568].forEach((f, i) => this.tone(f, 0.2, { type: "triangle", vol: 0.16, at: i * 0.07 }));
        break;
      case "roar":
        this.tone(150, 1.1, { type: "sawtooth", to: 55, vol: 0.28 });
        this.tone(98, 1.2, { type: "square", to: 40, vol: 0.14, at: 0.05 });
        this.noise(1.1, { freq: 500, to: 90, vol: 0.4 });
        break;
      case "firework":
        this.noise(0.3, { freq: 1800, to: 200, vol: 0.22 });
        this.noise(0.4, { type: "highpass", freq: 4000, vol: 0.06, at: 0.12 });
        break;
      case "meteor":
        this.noise(0.6, { freq: 300, to: 60, vol: 0.55 });
        this.tone(90, 0.5, { type: "sine", to: 35, vol: 0.4 });
        break;
      case "freeze":
        this.noise(0.6, { type: "highpass", freq: 2500, to: 6000, vol: 0.15 });
        [1568, 2093, 2637].forEach((f, i) => this.tone(f, 0.3, { vol: 0.08, at: i * 0.05 }));
        break;
      case "click":
        this.tone(880, 0.05, { type: "square", vol: 0.05 });
        break;
    }
  }
}

export const sound = new Sound();
