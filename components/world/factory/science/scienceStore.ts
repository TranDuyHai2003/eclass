"use client";
/**
 * A3 · Hộp kính khoa học — trạng thái giao diện + tiến trình (lưu cục bộ, mọi đọc / ghi bọc try/catch).
 * Logic tiến trình là hàm thuần ở lib/world/factory/science/progress.ts; ở đây chỉ giữ + lưu.
 */
import { create } from "zustand";
import { newSciState, type SciState } from "@/lib/world/factory/science/progress";

const KEY = "mn-science-v1";

function load(): SciState {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    if (raw) {
      const s = JSON.parse(raw) as SciState;
      if (s && s.v === 1) return { ...newSciState(), ...s };
    }
  } catch {
    /* bộ nhớ bị chặn → bắt đầu mới */
  }
  return newSciState();
}

/** cửa sổ hộp kính đang mở: công trình của xưởng (theo ô) hoặc máy bàn thử */
export type GlassTarget = { kind: "ent"; model: string; x: number; y: number; id: number } | { kind: "lab"; model: string; /** giá trị đã đo (vd. từ nhiệm vụ) — hiển thị ở L2 / L3 khi chưa đo lại */ v?: number[] };
export type HubTab = "quests" | "lab" | "tree" | "notes";

interface SciUi {
  s: SciState;
  hub: HubTab | null;
  glass: GlassTarget | null;
  /** nhiệm vụ đang mở trong bảng Điều tra */
  quest: string | null;
  /** lớp đang xem của hộp kính */
  layer: 0 | 1 | 2 | 3;
}

export const useSci = create<SciUi>(() => ({ s: newSciState(), hub: null, glass: null, quest: null, layer: 0 }));

let loaded = false;
/** nạp từ bộ nhớ (gọi một lần khi giao diện gắn) */
export function sciBoot() {
  if (loaded) return;
  loaded = true;
  useSci.setState({ s: load() });
}
export function sciSet(s: SciState) {
  useSci.setState({ s });
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* không lưu được — vẫn chơi tiếp trong phiên */
  }
}
