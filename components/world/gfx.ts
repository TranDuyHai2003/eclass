"use client";
/**
 * Cài đặt đồ hoạ & hiệu ứng (lưu localStorage "world.gfx"). Năm mức sẵn (Thấp / Vừa / Cao / Siêu / Đỉnh cao) + chỉnh từng mục.
 * Danh sách mục, mức sẵn, chuyển đổi dữ liệu cũ: lib/world/gfxPresets.ts (thuần, có test).
 *  scale / dprCap  độ phân giải render × trần DPR — điều chỉnh rẻ nhất cho máy yếu
 *  aa / msaa  SMAA hậu kỳ / MSAA 4× trên ảnh cảnh
 *  bloom      quầng sáng HDR (mipmap blur)
 *  ao / aoHq  che khuất môi trường thời gian thực (N8AO)
 *  reflections  phản chiếu mặt phẳng (hồ Quảng trường, sàn gương Hư Không)
 *  godrays    tia sáng thể tích (hố đen)
 *  dof        độ sâu trường ảnh kiểu bokeh
 *  shadows / shadowHq  bóng đổ thời gian thực (1024² PCF / 2048² PCF mềm)
 *  grain      hạt phim (siêu thực / Thư khố)
 *  ink        viền mực hoạt hình
 *  tone       Neutral / AgX
 *  view       tầm nhìn (Vùng Kỳ quan: bán kính khối + địa hình xa; viền mực xa)
 *  vfx        mật độ hiệu ứng hạt: 0 thấp · 1 vừa · 2 cao
 *  fpsCap / autoQ / fps / perf  giới hạn FPS · tự chỉnh chất lượng · bộ đếm FPS · bảng hiệu năng
 */
import { create } from "zustand";
import { detectQuality, useWorld, type Quality } from "./store";
import { capGfx } from "@/lib/world/perfGate";
import { PRESET_TIER, presetAfter, presetGfx, sanitizeGfx, type Gfx, type PresetId } from "@/lib/world/gfxPresets";

export type { Gfx, Preset, PresetId } from "@/lib/world/gfxPresets";
export { PRESETS } from "@/lib/world/gfxPresets";
const KEY = "world.gfx";

function initial(): Gfx {
  // Mặc định theo máy: điện thoại / máy yếu → Thấp; còn lại → Vừa (Cao / Siêu / Đỉnh cao bật tay)
  // (đọc trực tiếp theo thiết bị — lúc nạp module, store.quality vẫn là mặc định "mid")
  const q = typeof window === "undefined" ? "mid" : detectQuality();
  const fallback: PresetId = q === "low" ? "low" : "medium";
  if (typeof window !== "undefined") {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || "null");
      if (v && typeof v === "object") return sanitizeGfx(v, fallback);
    } catch {}
  }
  return presetGfx(fallback);
}

export const useGfx = create<Gfx>(() => initial());

/** Lựa chọn của người dùng trước khi máy TỰ hạ chất lượng (autoDowngrade) — thứ được lưu, không lưu giá trị đã bị hạ */
let chosen: Gfx | null = null;
/** mức chất lượng trước lần tự hạ đầu tiên (trần để tự nâng lại) */
let chosenQ: Quality | null = null;
const Q_ORDER: Quality[] = ["low", "mid", "high"];
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(chosen ?? useGfx.getState()));
  } catch {}
}
export function applyPreset(p: PresetId) {
  chosen = null; // người dùng chọn mức → bỏ trần tự động
  chosenQ = null;
  const cur = useGfx.getState();
  // giữ các mục ngoài mức sẵn (FPS, giới hạn FPS, tự chỉnh…)
  useGfx.setState({ ...presetGfx(p), fps: cur.fps, perf: cur.perf, fpsCap: cur.fpsCap, autoQ: cur.autoQ });
  useWorld.setState({ quality: PRESET_TIER[p] });
  save();
}
export function setGfx(patch: Partial<Gfx>) {
  const full = { ...patch, preset: presetAfter(chosen ?? useGfx.getState(), patch) };
  useGfx.setState(full);
  if (chosen) chosen = { ...chosen, ...full };
  // tắt tự chỉnh khi đang bị hạ → trả ngay lựa chọn của người dùng
  if (patch.autoQ === false && chosen) {
    const back = chosen;
    const q = chosenQ;
    chosen = chosenQ = null;
    useGfx.setState(back);
    if (q) useWorld.setState({ quality: q });
  }
  save();
}
/** hạ cờ đắt theo bậc (perfGate.capGfx) + MSAA / AO cao chỉ giữ ở bậc cao */
function capped(g: Gfx, q: Quality): Gfx {
  const c = capGfx(g, q);
  return q === "high" ? c : { ...c, msaa: false, aoHq: false, shadowHq: false };
}
/**
 * PerformanceMonitor hạ chất lượng (FPS thấp kéo dài): hạ luôn các cờ đắt (phản chiếu, bóng, AO, DOF, tia thể tích, mật độ hiệu ứng)
 * theo lib/world/perfGate.capGfx — trước đây chỉ `quality` đổi. Chỉ trong phiên này: localStorage vẫn giữ lựa chọn của người dùng.
 */
export function autoDowngrade(q: Quality) {
  chosenQ ??= useWorld.getState().quality;
  chosen ??= useGfx.getState();
  useWorld.setState({ quality: q });
  useGfx.setState(capped(chosen, q));
}
/** đang chạy dưới mức người dùng chọn do tự hạ */
export const autoLowered = () => chosen !== null;
/** Máy khoẻ lại lâu (lib/world/perfGate.qualityStep → "up"): nâng một bậc, không vượt mức người dùng đã chọn */
export function autoRaise() {
  if (!chosen || !chosenQ) return;
  const cur = useWorld.getState().quality;
  const next = Q_ORDER[Math.min(Q_ORDER.indexOf(cur) + 1, Q_ORDER.indexOf(chosenQ))];
  if (next === cur) return;
  useWorld.setState({ quality: next });
  if (next === chosenQ) {
    useGfx.setState(chosen);
    chosen = chosenQ = null;
  } else useGfx.setState(capped(chosen, next));
}
/** Bậc chất lượng lúc vào game: theo mức người dùng đã chọn (trước đây luôn đoán theo máy → chọn "Cao" rồi tải lại vẫn chạy bậc vừa) */
export function gfxTier(): Quality {
  const g = useGfx.getState();
  return g.preset === "custom" ? detectQuality() : PRESET_TIER[g.preset];
}
/** Hệ số mật độ hiệu ứng hạt theo cài đặt */
export function vfxScale(): number {
  return [0.35, 0.65, 1][useGfx.getState().vfx];
}
