"use client";
/**
 * Ngày – đêm nhẹ của nhà máy (lượt "Sống động" — docs/ai-reviews/factory-map/PLAN.md). Logic THUẦN (không React / WebGL, test được):
 *
 *  • chế độ: "cycle" chu kỳ chậm (ngày 6 h → 18 h chạy 60 s / giờ game, đêm 30 s / giờ → trọn vòng 18 phút, đêm ≈ 1 / 3), "clock" theo giờ
 *    thật của máy, "off" luôn ban ngày = bảng màu đảo nguyên vẹn (không đổi gì so với trước lượt này);
 *  • trọng số: s = sin(π (h − 6) / 12) (dương = ngày), n = đêm (0…1), g = nắng vàng sát chân trời (hoàng hôn / bình minh);
 *  • bảng màu sống = trộn bảng ĐẢO (ISLANDS) → nắng vàng → đêm trăng; giữ bản sắc đảo (nước / sương trộn từ màu đảo, không thay hẳn);
 *  • hướng sáng: GIỮ phương vị nắng của đảo (bóng đổ cùng hướng đã dàn cảnh), chỉ hạ độ cao lúc sáng sớm / chiều; đêm = trăng cùng phương
 *    vị, cao 52°. Độ cao LƯỢNG TỬ HOÁ theo bước 1,5° → shadow map (đang cache, A1) chỉ vẽ lại vài lần / phút lúc chiều, không mỗi khung;
 *  • đèn ca đêm KHÔNG thêm đèn thật: tăng phát sáng (đèn trạng thái, LED, lá EMIT), vệt sáng sàn dưới cột đèn pha, cửa sổ — tất cả qua
 *    emissive + bloom có sẵn. Màu trạng thái (xanh / vàng / đỏ) không đổi tông theo giờ; đêm sáng hơn → càng đọc rõ.
 */
import * as THREE from "three";
import type { IslandLook } from "./factoryLook";

export type DayMode = "cycle" | "clock" | "off";
export const DAY_MODES: readonly DayMode[] = ["cycle", "clock", "off"];
const KEY = "world.factory.daynight";

export function loadDayMode(): DayMode {
  try {
    const v = localStorage.getItem(KEY);
    return v === "clock" || v === "off" || v === "cycle" ? v : "cycle";
  } catch {
    return "cycle";
  }
}
const subs = new Set<() => void>();
let modeNow: DayMode | null = null;
export function dayMode(): DayMode {
  if (modeNow === null) modeNow = typeof window === "undefined" ? "cycle" : loadDayMode();
  return modeNow;
}
export function setDayMode(m: DayMode) {
  modeNow = m;
  try {
    localStorage.setItem(KEY, m);
  } catch {
    /* bộ nhớ trình duyệt bị chặn → chỉ trong phiên */
  }
  subs.forEach((f) => f());
}
export function onDayMode(fn: () => void): () => void {
  subs.add(fn);
  return () => void subs.delete(fn);
}

/** chu kỳ: giờ bắt đầu khi vào cảnh, số giây thật / giờ game ngày và đêm */
export const CYCLE = { startH: 9.5, daySec: 60, nightSec: 30 } as const;
export const CYCLE_LEN = 12 * CYCLE.daySec + 12 * CYCLE.nightSec;

/** giờ game (0…24) sau `sec` giây chu kỳ, bắt đầu từ startH — ngày 6–18 h chậm, đêm nhanh gấp đôi */
export function cycleHour(sec: number, startH: number = CYCLE.startH): number {
  // đổi giờ bắt đầu ra "giây chu kỳ" tính từ 6 h
  const toSec = (h: number) => {
    const x = (((h - 6) % 24) + 24) % 24;
    return x <= 12 ? x * CYCLE.daySec : 12 * CYCLE.daySec + (x - 12) * CYCLE.nightSec;
  };
  const t = (((toSec(startH) + sec) % CYCLE_LEN) + CYCLE_LEN) % CYCLE_LEN;
  const x = t <= 12 * CYCLE.daySec ? t / CYCLE.daySec : 12 + (t - 12 * CYCLE.daySec) / CYCLE.nightSec;
  return (x + 6) % 24;
}

const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface DayW {
  /** sin độ cao mặt trời quy ước (−1…1) */
  s: number;
  /** đêm 0…1 */
  n: number;
  /** nắng vàng sát chân trời 0…1 */
  g: number;
}
/** trọng số theo giờ (0…24). "off" luôn trả {s: 1, n: 0, g: 0} = ngày nguyên bản */
export function dayWeights(h: number): DayW {
  const s = Math.sin((Math.PI * (h - 6)) / 12);
  const n = sstep(0.02, -0.22, s);
  const g = (1 - sstep(0.08, 0.42, s)) * (1 - n);
  return { s, n, g };
}

/** bước lượng tử hoá độ cao nguồn sáng (độ) — shadow map chỉ vẽ lại khi qua một bước */
export const ELEV_STEP_DEG = 1.5;
const MOON_ELEV = (52 * Math.PI) / 180;

/** hướng sáng (về phía nguồn): phương vị theo nắng đảo, độ cao theo giờ; đêm = trăng. Lượng tử hoá độ cao. */
export function lightDir(sun: readonly [number, number, number], w: DayW, out = new THREE.Vector3()): THREE.Vector3 {
  const v = out.set(sun[0], sun[1], sun[2]).normalize();
  const base = Math.asin(Math.min(1, Math.max(-1, v.y)));
  const az = Math.atan2(v.z, v.x);
  let e: number;
  if (w.n > 0.5) e = MOON_ELEV;
  else {
    const lo = (6 * Math.PI) / 180;
    e = lo + (base - lo) * sstep(0.0, 0.55, Math.max(0, w.s));
  }
  const step = (ELEV_STEP_DEG * Math.PI) / 180;
  e = Math.round(e / step) * step;
  const c = Math.cos(e);
  return out.set(Math.cos(az) * c, Math.sin(e), Math.sin(az) * c);
}

/** bảng màu sống (ghi vào uniform / đèn mỗi khung) */
export interface LiveLook {
  sunCol: THREE.Color;
  key: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemi: number;
  amb: number;
  skyZen: THREE.Color;
  skyHor: THREE.Color;
  shallow: THREE.Color;
  deep: THREE.Color;
  foam: THREE.Color;
  fogAway: THREE.Color;
  fogSun: THREE.Color;
  shTint: THREE.Color;
  /** hệ số đèn trạng thái / LED (nhân vào modelU.uGlow gốc) */
  glowK: number;
  /** hệ số lá EMIT (lửa / kính nóng) */
  emitK: number;
  /** cường độ bóng đổ (nhân) */
  shadowK: number;
  /** đêm 0…1 (uNight: sao, cửa sổ, vệt đèn sàn, phản chiếu đèn bờ) */
  night: number;
  /** nắng vàng 0…1 */
  golden: number;
}
export function newLiveLook(): LiveLook {
  const c = () => new THREE.Color();
  return { sunCol: c(), key: 0, hemiSky: c(), hemiGround: c(), hemi: 0, amb: 0, skyZen: c(), skyHor: c(), shallow: c(), deep: c(), foam: c(), fogAway: c(), fogSun: c(), shTint: c(), glowK: 1, emitK: 1, shadowK: 1, night: 0, golden: 0 };
}

/** màu đích (thiết kế gốc): nắng vàng hoàng hôn + đêm trăng biển — lam đêm sâu, không đen kịt (sân vẫn đọc được) */
const GOLD = {
  sunCol: new THREE.Color("#ffb46e"),
  hemiSky: new THREE.Color("#ffd8b4"),
  skyZen: new THREE.Color("#5f80b9"),
  skyHor: new THREE.Color("#ffbc8a"),
  fogAway: new THREE.Color("#efc8a6"),
  fogSun: new THREE.Color("#ffae70"),
  shallow: new THREE.Color("#79c2aa"),
};
const NIGHT = {
  sunCol: new THREE.Color("#b6c8f2"),
  hemiSky: new THREE.Color("#5a72a6"),
  hemiGround: new THREE.Color("#2a2f3e"),
  skyZen: new THREE.Color("#0a1531"),
  skyHor: new THREE.Color("#34497a"),
  fogAway: new THREE.Color("#243453"),
  fogSun: new THREE.Color("#3e5488"),
  shallow: new THREE.Color("#12485a"),
  deep: new THREE.Color("#08203a"),
  foam: new THREE.Color("#93a8c0"),
  shTint: new THREE.Color("#323d6c"),
};
/** đèn trăng / ánh trời đêm — đủ sáng để mặt sân + băng + món vẫn tách khối (thấp hơn thì băng tối lẫn sàn) */
export const NIGHT_LIGHT = { key: 0.62, hemi: 0.78, amb: 0.14, shadow: 0.55 } as const;

const _c = new THREE.Color();
/** trộn bảng đảo → nắng vàng → đêm (theo trọng số) vào `out` */
export function blendLook(L: IslandLook, w: DayW, out: LiveLook): LiveLook {
  const { n, g } = w;
  // nắng / đèn chính: ngày giảm dần về chân trời, đêm = trăng; lõm ở điểm đổi hướng (n ≈ 0,5) → đổi hướng bóng lúc sáng yếu nhất
  const kd = L.key * (0.38 + 0.62 * sstep(-0.02, 0.4, w.s));
  const dip = 1 - 0.7 * 4 * n * (1 - n);
  out.key = (kd + (NIGHT_LIGHT.key - kd) * n) * dip;
  out.sunCol.set(L.sunCol).lerp(GOLD.sunCol, g * 0.85).lerp(NIGHT.sunCol, n);
  out.hemiSky.set(L.hemiSky).lerp(GOLD.hemiSky, g * 0.45).lerp(NIGHT.hemiSky, n);
  out.hemiGround.set(L.hemiGround).lerp(NIGHT.hemiGround, n);
  out.hemi = L.hemi + (NIGHT_LIGHT.hemi - L.hemi) * n;
  out.amb = L.amb + (NIGHT_LIGHT.amb - L.amb) * n;
  out.skyZen.set(L.skyZen).lerp(GOLD.skyZen, g * 0.6).lerp(NIGHT.skyZen, n);
  out.skyHor.set(L.skyHor).lerp(GOLD.skyHor, g * 0.85).lerp(NIGHT.skyHor, n);
  // nước: giữ màu đảo, trộn về lam đêm (không thay hẳn → hai đảo vẫn khác nhau)
  out.shallow.set(L.shallow).lerp(GOLD.shallow, g * 0.18).lerp(NIGHT.shallow, n * 0.94);
  out.deep.set(L.deep).lerp(NIGHT.deep, n * 0.92);
  out.foam.set(L.foam).lerp(_c.set(L.foam).multiply(GOLD.sunCol), g * 0.35).lerp(NIGHT.foam, n);
  out.fogAway.set(L.fogAway).lerp(GOLD.fogAway, g * 0.7).lerp(NIGHT.fogAway, n);
  out.fogSun.set(L.fogSun).lerp(GOLD.fogSun, g * 0.8).lerp(NIGHT.fogSun, n);
  out.shTint.set(L.shadowTint).lerp(NIGHT.shTint, n);
  out.glowK = 1 + 0.9 * n + 0.25 * g;
  out.emitK = 1 + 0.5 * n;
  out.shadowK = 1 + (NIGHT_LIGHT.shadow - 1) * n;
  out.night = n;
  out.golden = g;
  return out;
}

/** giờ hiện tại theo chế độ: chu kỳ đếm từ lúc vào cảnh (sec), giờ thật đọc đồng hồ máy; "off" → 12 h */
export function hourNow(mode: DayMode, sec: number, date?: Date): number {
  if (mode === "off") return 12;
  if (mode === "clock") {
    const d = date ?? new Date();
    return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
  }
  return cycleHour(sec);
}

/** "08:30" */
export function fmtHour(h: number): string {
  const m = Math.floor((((h % 24) + 24) % 24) * 60);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/**
 * Độ tương phản đèn trạng thái so với nền ở MỌI giờ (test "đọc rõ xanh / vàng / đỏ"): độ chói phát sáng của đèn (màu × uGlow × glowK)
 * chia cho độ chói nền sàn ước lượng (albedo sàn × (key × max(0,N·L) + hemi + amb)). Trả tỉ số — càng lớn càng nổi.
 */
export function lampContrast(L: IslandLook, h: number, lamp: THREE.Color, glow = 1.25): number {
  const w = dayWeights(h);
  const look = blendLook(L, w, newLiveLook());
  const dir = lightDir(L.sun, w);
  const floor = new THREE.Color(L.deck);
  const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const irr = look.key * Math.max(0, dir.y) * lum(look.sunCol) + look.hemi * lum(look.hemiSky) * 0.5 + look.amb;
  const bg = lum(floor) * irr / Math.PI;
  return (lum(lamp) * glow * look.glowK) / Math.max(1e-4, bg);
}
