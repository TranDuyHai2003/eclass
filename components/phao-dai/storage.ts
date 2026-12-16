"use client";
import type { Difficulty } from "@/lib/phao-dai/config";

/** Lưu lựa chọn + kỷ lục + cài đặt trên máy (chưa lưu máy chủ) */

export interface Setup {
  topics: string[];
  difficulty: Difficulty;
  /** Mã bản đồ (lib/phao-dai/map.ts) */
  map: string;
}

export interface Best {
  won: boolean;
  wave: number;
  correct: number;
  lives: number;
}

export type Quality = "auto" | "high" | "mid" | "low";

/** Mức vẽ thật: high = thêm hiệu ứng hậu kỳ; mid = bóng đổ thật, nét căng; low = bóng vẽ sẵn trên đất */
export type Tier = "high" | "mid" | "low";

export interface Settings {
  muted: boolean;
  quality: Quality;
  /** Đã xem (hoặc bỏ qua) hướng dẫn lần đầu */
  tutorialDone: boolean;
}

const SETUP_KEY = "phao-dai:setup";
/** GĐ 1: kỷ lục theo độ khó (chỉ có Thung Lũng) — đọc làm kỷ lục của Thung Lũng */
const BEST_KEY_V1 = "phao-dai:best";
const BEST_KEY = "phao-dai:best2";
const SETTINGS_KEY = "phao-dai:settings";
const SLOW_KEY = "phao-dai:slow";

function read<T>(key: string): T | null {
  try {
    const s = localStorage.getItem(key);
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* hết chỗ / chế độ riêng tư: bỏ qua */
  }
}

export const loadSetup = () => read<Partial<Setup>>(SETUP_KEY);
export const saveSetup = (s: Setup) => write(SETUP_KEY, s);

const DEFAULT_SETTINGS: Settings = { muted: false, quality: "auto", tutorialDone: false };
export const loadSettings = (): Settings => ({ ...DEFAULT_SETTINGS, ...(read<Partial<Settings>>(SETTINGS_KEY) ?? {}) });
export function saveSettings(patch: Partial<Settings>) {
  const s = { ...loadSettings(), ...patch };
  write(SETTINGS_KEY, s);
  return s;
}

/** Máy từng phải hạ xuống mức Thấp: nhớ lại để lần sau vào thẳng mức Thấp, khỏi giật lúc đầu */
export const rememberSlow = () => write(SLOW_KEY, true);

/** Máy yếu (ít bộ nhớ, ít nhân hoặc từng chạy chậm): chế độ Tự động bắt đầu luôn ở mức Thấp. Máy không cho biết bộ nhớ thì coi như đủ */
export function weakDevice() {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & { deviceMemory?: number };
  return (nav.deviceMemory ?? 8) <= 4 || (nav.hardwareConcurrency || 4) < 4 || read<boolean>(SLOW_KEY) === true;
}

const ENDLESS_KEY = "phao-dai:endless";
/** Kỷ lục Vô Tận: đợt xa nhất theo bản đồ + độ khó */
export const loadEndless = () => read<Record<string, number>>(ENDLESS_KEY) ?? {};
export function recordEndless(map: string, d: Difficulty, wave: number) {
  const all = loadEndless();
  const k = bestKey(map, d);
  if (wave <= (all[k] ?? 0)) return false;
  write(ENDLESS_KEY, { ...all, [k]: wave });
  return true;
}

/** Khoá kỷ lục: `<bản đồ>:<độ khó>` */
export const bestKey = (map: string, d: Difficulty) => `${map}:${d}`;

export function loadBest(): Record<string, Best> {
  const all = read<Record<string, Best>>(BEST_KEY);
  if (all) return all;
  const v1 = read<Partial<Record<Difficulty, Best>>>(BEST_KEY_V1) ?? {};
  return Object.fromEntries(Object.entries(v1).map(([d, b]) => [bestKey("valley", d as Difficulty), b as Best]));
}

/** Kết quả tốt hơn: thắng > thua; cùng thì nhiều đợt hơn, rồi nhiều mạng hơn, rồi nhiều câu đúng hơn */
export function better(a: Best, b: Best | undefined) {
  if (!b) return true;
  if (a.won !== b.won) return a.won;
  if (a.wave !== b.wave) return a.wave > b.wave;
  if (a.lives !== b.lives) return a.lives > b.lives;
  return a.correct > b.correct;
}

/** Ghi kỷ lục nếu tốt hơn; trả về true khi là kỷ lục mới */
export function recordBest(map: string, d: Difficulty, r: Best) {
  const all = loadBest();
  const k = bestKey(map, d);
  if (!better(r, all[k])) return false;
  all[k] = r;
  write(BEST_KEY, all);
  return true;
}
