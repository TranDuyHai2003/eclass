"use client";
import type { Difficulty } from "@/lib/phao-dai/config";

/** Lưu lựa chọn + kỷ lục trên máy (GĐ 1 chưa lưu máy chủ) */

export interface Setup {
  topics: string[];
  difficulty: Difficulty;
}

export interface Best {
  won: boolean;
  wave: number;
  correct: number;
  lives: number;
}

const SETUP_KEY = "phao-dai:setup";
const BEST_KEY = "phao-dai:best";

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

export const loadSetup = () => read<Setup>(SETUP_KEY);
export const saveSetup = (s: Setup) => write(SETUP_KEY, s);
export const loadBest = () => read<Partial<Record<Difficulty, Best>>>(BEST_KEY) ?? {};

/** Kết quả tốt hơn: thắng > thua; cùng thì nhiều đợt hơn, rồi nhiều mạng hơn, rồi nhiều câu đúng hơn */
export function better(a: Best, b: Best | undefined) {
  if (!b) return true;
  if (a.won !== b.won) return a.won;
  if (a.wave !== b.wave) return a.wave > b.wave;
  if (a.lives !== b.lives) return a.lives > b.lives;
  return a.correct > b.correct;
}

/** Ghi kỷ lục nếu tốt hơn; trả về true khi là kỷ lục mới */
export function recordBest(d: Difficulty, r: Best) {
  const all = loadBest();
  if (!better(r, all[d])) return false;
  all[d] = r;
  write(BEST_KEY, all);
  return true;
}
