/**
 * Cài đặt đồ hoạ (thuần, không three / React — chạy được trong test): các mức sẵn, chuyển đổi dữ liệu đã lưu, chi phí từng mục.
 * Store + áp dụng: components/world/gfx.ts. Giao diện: components/world/ui/Settings.tsx.
 */
export type Tier = "low" | "mid" | "high";
export type PresetId = "low" | "medium" | "high" | "ultra" | "sota";
export type Preset = PresetId | "custom";
/** 0 = tự động (theo mức chất lượng) · còn lại = tầm nhìn gần / vừa / xa */
export type ViewDist = 0 | 1 | 2 | 3;
/** 0 = không giới hạn */
export type FpsCap = 0 | 30 | 60;
/** 0 = tự động theo mức chất lượng */
export type DprCap = 0 | 1 | 1.5 | 2;

export interface Gfx {
  preset: Preset;
  /** độ phân giải render (nhân với DPR) — 0,5…1 */
  scale: number;
  /** trần DPR (0 = theo mức chất lượng) */
  dprCap: DprCap;
  /** SMAA (khử răng cưa hậu kỳ) */
  aa: boolean;
  /** MSAA 4× trên ảnh cảnh (WebGL2) */
  msaa: boolean;
  bloom: boolean;
  ao: boolean;
  /** N8AO chất lượng cao (thay vì "performance") */
  aoHq: boolean;
  reflections: boolean;
  godrays: boolean;
  dof: boolean;
  shadows: boolean;
  /** bóng 2048² PCF mềm (thay vì 1024² PCF) */
  shadowHq: boolean;
  grain: boolean;
  /** viền mực hoạt hình (hậu kỳ) */
  ink: boolean;
  /** tông màu: Neutral (hoạt hình) hay AgX (điện ảnh) */
  tone: "neutral" | "agx";
  view: ViewDist;
  vfx: 0 | 1 | 2;
  /** giới hạn FPS */
  fpsCap: FpsCap;
  /** tự hạ / nâng chất lượng + độ phân giải động theo FPS */
  autoQ: boolean;
  fps: boolean;
  /** bảng hiệu năng (ms / lệnh vẽ / tam giác / DPR) */
  perf: boolean;
}

/** các mục KHÔNG thuộc mức sẵn (đổi không làm mức thành "tuỳ chỉnh") */
export const NON_PRESET_KEYS = ["fps", "perf", "fpsCap", "autoQ"] as const;
type NonPreset = (typeof NON_PRESET_KEYS)[number];
export type PresetOpts = Omit<Gfx, "preset" | NonPreset>;

const BASE: PresetOpts = { scale: 1, dprCap: 0, aa: true, msaa: false, bloom: true, ao: false, aoHq: false, reflections: false, godrays: false, dof: false, shadows: false, shadowHq: false, grain: true, ink: true, tone: "neutral", view: 0, vfx: 1 };

export const PRESETS: Record<PresetId, PresetOpts> = {
  low: { ...BASE, scale: 0.75, aa: false, bloom: false, grain: false, vfx: 0 },
  medium: { ...BASE, scale: 0.9 },
  // AO (N8AO) đắt nhất sau bóng đổ — chỉ bật ở mức Siêu (đo: GPU tích hợp tụt từ ~25 → ~2 FPS khi bật ở chất lượng "medium")
  high: { ...BASE, reflections: true, vfx: 2 },
  ultra: { ...BASE, ao: true, reflections: true, godrays: true, dof: true, shadows: true, vfx: 2 },
  // Đỉnh cao: cả chuỗi tốt nhất hiện có — AO chất lượng cao, bóng mềm 2048², MSAA + SMAA, AgX, trần DPR 2, tầm nhìn xa.
  // DOF tắt (mờ nền làm khó chơi; bật tay hoặc dùng chế độ chụp ảnh).
  sota: { ...BASE, dprCap: 2, msaa: true, ao: true, aoHq: true, reflections: true, godrays: true, shadows: true, shadowHq: true, tone: "agx", view: 3, vfx: 2 },
};
export const PRESET_IDS = Object.keys(PRESETS) as PresetId[];
export const PRESET_TIER: Record<PresetId, Tier> = { low: "low", medium: "mid", high: "high", ultra: "high", sota: "high" };

export const GFX_DEFAULTS: Pick<Gfx, NonPreset> = { fps: false, perf: false, fpsCap: 0, autoQ: true };

export function presetGfx(p: PresetId): Gfx {
  return { preset: p, ...PRESETS[p], ...GFX_DEFAULTS };
}

const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const pick = <T>(v: unknown, ok: readonly T[], d: T): T => (ok.includes(v as T) ? (v as T) : d);

/**
 * Đọc dữ liệu đã lưu (mọi phiên bản cũ): giữ giá trị hợp lệ, điền mặc định của mức sẵn đang chọn cho mục thiếu / sai kiểu.
 * Bản cũ (trước 29/11/2026) chỉ có scale/aa/bloom/ao/reflections/godrays/dof/shadows/grain/vfx/fps → các mục mới lấy theo mức.
 */
export function sanitizeGfx(raw: unknown, fallback: PresetId = "medium"): Gfx {
  const v = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const preset: Preset = pick<Preset>(v.preset, [...PRESET_IDS, "custom"], fallback);
  const base = PRESETS[preset === "custom" ? fallback : preset];
  const scale = typeof v.scale === "number" && Number.isFinite(v.scale) ? Math.min(1, Math.max(0.5, Math.round(v.scale * 20) / 20)) : base.scale;
  return {
    preset,
    scale,
    dprCap: pick<DprCap>(v.dprCap, [0, 1, 1.5, 2], base.dprCap),
    aa: bool(v.aa, base.aa),
    msaa: bool(v.msaa, base.msaa),
    bloom: bool(v.bloom, base.bloom),
    ao: bool(v.ao, base.ao),
    aoHq: bool(v.aoHq, base.aoHq),
    reflections: bool(v.reflections, base.reflections),
    godrays: bool(v.godrays, base.godrays),
    dof: bool(v.dof, base.dof),
    shadows: bool(v.shadows, base.shadows),
    shadowHq: bool(v.shadowHq, base.shadowHq),
    grain: bool(v.grain, base.grain),
    ink: bool(v.ink, base.ink),
    tone: pick(v.tone, ["neutral", "agx"] as const, base.tone),
    view: pick<ViewDist>(v.view, [0, 1, 2, 3], base.view),
    vfx: pick(v.vfx, [0, 1, 2] as const, base.vfx),
    fpsCap: pick<FpsCap>(v.fpsCap, [0, 30, 60], GFX_DEFAULTS.fpsCap),
    autoQ: bool(v.autoQ, GFX_DEFAULTS.autoQ),
    fps: bool(v.fps, GFX_DEFAULTS.fps),
    perf: bool(v.perf, GFX_DEFAULTS.perf),
  };
}

/** Một thay đổi có làm mức thành "tuỳ chỉnh" không: chỉ khi đổi mục thuộc mức sẵn sang giá trị KHÁC mức đang chọn */
export function presetAfter(cur: Gfx, patch: Partial<Gfx>): Preset {
  if (patch.preset) return patch.preset;
  const next = { ...cur, ...patch };
  const keys = Object.keys(patch).filter((k) => !(NON_PRESET_KEYS as readonly string[]).includes(k)) as (keyof PresetOpts)[];
  if (!keys.length) return cur.preset;
  // trùng khít một mức sẵn → hiện đúng mức đó (vd. tắt rồi bật lại)
  for (const id of PRESET_IDS) if ((Object.keys(PRESETS[id]) as (keyof PresetOpts)[]).every((k) => PRESETS[id][k] === next[k])) return id;
  return "custom";
}

/**
 * Có siêu lấy mẫu (vẽ hơn DPR thật của màn hình — lib/world/perfGate.renderDpr) không. Chỉ khi người dùng CHỦ ĐỘNG chọn: mức Siêu /
 * Đỉnh cao, hoặc đặt trần DPR > 1. Mức Cao thì không: bậc "high" có khoảng DPR [1,5; 2] → trên laptop màn DPR 1 sẽ vẽ 1,5× = 2,25×
 * số điểm ảnh, rất nặng với GPU tích hợp (Iris Xe) — docs/ai-reviews/perf/SMOOTHNESS.md. Màn DPR ≥ 1,5 (điện thoại, Retina) vẫn
 * vẽ đúng DPR của màn như cũ.
 */
export function superSample(g: Pick<Gfx, "preset" | "dprCap">, tier: Tier): boolean {
  if (tier !== "high") return false;
  return g.preset === "ultra" || g.preset === "sota" || g.dprCap > 1;
}

/** Tầm nhìn hiệu dụng: 0 = theo mức chất lượng hiện tại */
export function viewTier(view: ViewDist, q: Tier): Tier {
  return view === 0 ? q : (["low", "mid", "high"] as const)[view - 1];
}

/**
 * Ngưỡng PerformanceMonitor (drei) [hạ, nâng] theo trần FPS: drei mặc định [40, 60] → giới hạn 30 FPS sẽ bị coi là "chậm" mãi
 * và tự hạ chất lượng nhầm. Có trần thì ngưỡng tính theo trần (trần không vượt tần số màn hình).
 */
export function fpsBounds(refresh: number, cap: FpsCap): [number, number] {
  const r = refresh > 0 && Number.isFinite(refresh) ? refresh : 60;
  const top = cap > 0 ? Math.min(cap, r) : r;
  if (top > 100) return [60, 100];
  if (top >= 50) return [40, 60];
  return [Math.round(top * 0.75), Math.round(top * 0.93)];
}

/**
 * Nhịp giới hạn FPS: có vẽ khung ở thời điểm t (ms) không, và hạn kế tiếp. Có dung sai để khớp vsync;
 * trễ quá một nhịp (tab vừa quay lại) thì đặt lại hạn, không vẽ dồn.
 */
export function capTick(t: number, due: number, cap: FpsCap): { draw: boolean; due: number } {
  if (cap <= 0) return { draw: true, due: t };
  const step = 1000 / cap;
  // dung sai 20 % nhịp: rAF lệch vài ms quanh vsync không làm lỡ khung (lỡ = khựng 1 nhịp)
  if (t < due - step * 0.2) return { draw: false, due };
  const next = due + step;
  return { draw: true, due: next < t ? t + step : next };
}

/** Chi phí ước lượng (0–3) trên GPU / CPU — hiện cạnh từng mục cho học sinh tự cân */
export const GFX_COST: Partial<Record<keyof Gfx, { gpu: number; cpu: number }>> = {
  scale: { gpu: 3, cpu: 0 },
  dprCap: { gpu: 3, cpu: 0 },
  aa: { gpu: 1, cpu: 0 },
  msaa: { gpu: 2, cpu: 0 },
  bloom: { gpu: 1, cpu: 0 },
  ao: { gpu: 3, cpu: 0 },
  aoHq: { gpu: 3, cpu: 0 },
  reflections: { gpu: 2, cpu: 2 },
  godrays: { gpu: 2, cpu: 0 },
  dof: { gpu: 2, cpu: 0 },
  shadows: { gpu: 2, cpu: 3 },
  shadowHq: { gpu: 2, cpu: 0 },
  grain: { gpu: 0, cpu: 0 },
  ink: { gpu: 1, cpu: 0 },
  tone: { gpu: 0, cpu: 0 },
  view: { gpu: 1, cpu: 3 },
  vfx: { gpu: 1, cpu: 2 },
};
