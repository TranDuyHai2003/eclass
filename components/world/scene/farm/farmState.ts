"use client";
/**
 * Trạng thái client của Làng Bến Mây.
 *  • F0: chế độ quy hoạch, ô đang nhắm, gợi ý nổi; máy quay quy hoạch 2.5D (biến đổi mỗi khung, không qua React).
 *  • F1: SIM = trạng thái vòng chơi (lib/world/farm/farmSim.ts — thuần, có test), sửa tại chỗ rồi tăng `ver` để React vẽ lại;
 *    HUD đọc ảnh chụp gọn (`hud`) cập nhật khi đổi; LOOK = nhìn theo giờ (trời / nắng / sương / nước) đọc mỗi khung, ngoài React;
 *    FX = hàng sự kiện hiệu ứng (bụi cuốc, tia nước, nông sản bay vào túi, cây "pop", héo rủ) cảnh tiêu thụ mỗi khung.
 */
import { create } from "zustand";
import type { CropTile } from "@/lib/world/farm/farmLayout";
import { SEASON_LOOK, farmLook, type FarmTime, type Season, type TimedLook } from "@/lib/world/farm/farmSeasons";
import { ZOOM_DEFAULT } from "@/lib/world/farm/farmCamera";
import { SAVE_KEY, newFarm, parseSave, seasonOf, serialize, stageOf, worstThirst, type DayReport, type FarmState, type Tool } from "@/lib/world/farm/farmSim";

export type FarmToast = { id: number; vi: string; en: string; kind: "info" | "good" | "warn" | "bad"; icon?: string; at: number };
/** F1.5: talk = hộp thoại NPC, board = Bảng Việc Làng · F2: post = Hộp Thư Lá (thư / viết / ghé vườn), trade = đổi 1–1 ·
 *  F2 cộng đồng: bridge = Cầu Gom Gỗ, lantern = Đèn Trôi Bến, stall = khăn của mình, stallv = xem khăn người khác */
export type FarmPanel = "shop" | "bag" | "sleep" | "day" | "talk" | "board" | "post" | "trade" | "bridge" | "lantern" | "stall" | "stallv" | null;
export type Hud = { day: number; min10: number; stamina: number; coins: number; can: number; tool: Tool; seed: string; seeds: number; thirst: number; thirstN: number; bagN: number };

export const useFarm = create<{
  season: Season;
  /** F0: ảnh khoá phong cách (bản dev) — F1 dùng đồng hồ SIM */
  time: FarmTime;
  tiles: CropTile[];
  hint: { text: string; at: number } | null;
  plan: boolean;
  cell: { x: number; z: number; tile: boolean } | null;
  ver: number;
  hud: Hud;
  panel: FarmPanel;
  /** bảng sạp mở từ thùng giao hàng: chỉ bán (không mua hạt) */
  ship: boolean;
  report: DayReport | null;
  toasts: FarmToast[];
  /** lúc nảy túi (nông sản vừa bay vào) */
  bagBump: number;
  /** rung ô hotbar / thanh sức khi không làm được */
  deny: { what: "stamina" | "can" | "seed" | "other"; at: number } | null;
  /** tăng khi tập ô đang diễn hoạt cảnh đổi (luống dựng lại, bỏ / thêm ô đó) */
  animTick: number;
}>(() => ({
  season: "spring",
  time: "morning",
  tiles: [],
  hint: null,
  plan: false,
  cell: null,
  ver: 0,
  hud: { day: 0, min10: 360, stamina: 150, coins: 0, can: 20, tool: "hoe", seed: "radish", seeds: 0, thirst: 0, thirstN: 0, bagN: 0 },
  panel: null,
  ship: false,
  report: null,
  toasts: [],
  bagBump: 0,
  deny: null,
  animTick: 0,
}));

/** máy quay quy hoạch: nấc xoay (×90°), zoom 0…1, góc / khoảng cách đang nội suy, khoảng cách vừa ghi vào store (nhận biết lăn chuột) */
export const FARM = { step: 0, zoom: ZOOM_DEFAULT, yaw: 0, pitch: 0.8, dist: 15, written: 0, on: false };
export function rotateFarmCam(d: number) {
  FARM.step += d;
}
export function togglePlan(on?: boolean) {
  useFarm.setState((s) => ({ plan: on ?? !s.plan }));
}

// ───────── F1: trạng thái vòng chơi ─────────
export const SIM: { s: FarmState; loaded: boolean; dirtyAt: number; savedAt: number } = { s: newFarm(), loaded: false, dirtyAt: 0, savedAt: 0 };

export function loadFarm() {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SAVE_KEY);
  } catch {
    /* chế độ riêng tư */
  }
  SIM.s = parseSave(raw) ?? newFarm();
  SIM.loaded = true;
  SIM.dirtyAt = 0;
  syncFarm(true);
}
export function saveFarm() {
  if (!SIM.loaded) return;
  try {
    localStorage.setItem(SAVE_KEY, serialize(SIM.s));
    SIM.savedAt = performance.now();
    SIM.dirtyAt = 0;
  } catch {
    /* đầy / riêng tư: bỏ qua */
  }
}
/** xoá tiến độ (bản dev / nút "chơi lại") */
export function resetFarm() {
  SIM.s = newFarm();
  saveFarm();
  syncFarm(true);
}

/** F2 Ghé Vườn: đang ở vườn người khác → luống vẽ theo ảnh chụp vườn của chủ (farmNetClient ghi, tăng rev khi đổi) */
export const VISIT: { tiles: CropTile[] | null; rev: number } = { tiles: null, rev: 0 };

/** ô luống để vẽ: chữ ký đổi khi giai đoạn / ẩm (theo nấc) đổi → dựng lại lưới luống */
let bedSig = "";
function tilesOf(s: FarmState): CropTile[] {
  return s.tiles.map((t) => ({ x: t.x, z: t.z, wet: t.wet > 0, moist: t.wet, crop: t.crop?.id ?? null, state: t.crop ? stageOf(t.crop) : null, fert: t.fert }) as CropTile);
}

/** sau mỗi thay đổi SIM: cập nhật HUD + luống (rẻ: so chữ ký); dirty → hẹn lưu */
export function syncFarm(dirty = false) {
  const s = SIM.s;
  if (dirty) SIM.dirtyAt ||= performance.now();
  const th = worstThirst(s);
  let bagN = 0;
  for (const [k, n] of Object.entries(s.bag)) if (!k.startsWith("seed:")) bagN += n;
  const hud: Hud = { day: s.day, min10: Math.floor(s.min / 10) * 10, stamina: Math.round(s.stamina), coins: s.coins, can: s.can, tool: s.tool, seed: s.seed, seeds: s.bag[`seed:${s.seed}`] ?? 0, thirst: th.level, thirstN: th.count, bagN };
  const st = useFarm.getState();
  const h = st.hud;
  const sig = VISIT.tiles ? `visit:${VISIT.rev}` : s.tiles.map((t) => `${t.x},${t.z},${t.crop ? stageOf(t.crop) + t.crop.id : "-"},${t.wet > 0 ? Math.ceil(t.wet * 4) : 0},${t.fert ? 1 : 0}`).join("|");
  const patch: Partial<ReturnType<typeof useFarm.getState>> = {};
  if (h.day !== hud.day || h.min10 !== hud.min10 || h.stamina !== hud.stamina || h.coins !== hud.coins || h.can !== hud.can || h.tool !== hud.tool || h.seed !== hud.seed || h.seeds !== hud.seeds || h.thirst !== hud.thirst || h.thirstN !== hud.thirstN || h.bagN !== hud.bagN) patch.hud = hud;
  if (sig !== bedSig) {
    bedSig = sig;
    patch.tiles = VISIT.tiles ?? tilesOf(s);
  }
  const season = seasonOf(s.day);
  if (season !== st.season) patch.season = season;
  if (dirty) patch.ver = st.ver + 1;
  if (Object.keys(patch).length) useFarm.setState(patch);
}

let toastId = 0;
export function farmToast(vi: string, en: string, kind: FarmToast["kind"] = "info", icon?: string) {
  const at = performance.now();
  const t: FarmToast = { id: ++toastId, vi, en, kind, icon, at };
  // cùng nội dung trong 3 s: không lặp
  const cur = useFarm.getState().toasts.filter((x) => at - x.at < 4200 && x.vi !== vi);
  useFarm.setState({ toasts: [...cur.slice(-2), t] });
  window.setTimeout(() => useFarm.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) })), 4200);
}

// ───────── nhìn theo giờ (mỗi khung, ngoài React) ─────────
export const LOOK: { L: TimedLook; rev: number } = { L: farmLook(SEASON_LOOK.spring, 600), rev: 1 };

// ───────── hàng hiệu ứng ─────────
export type FxEvent =
  | { k: "dust"; x: number; y: number; z: number; at: number }
  | { k: "water"; x: number; y: number; z: number; fx: number; fy: number; fz: number; at: number }
  | { k: "splash"; x: number; y: number; z: number; at: number }
  | { k: "pop"; x: number; z: number; at: number }
  | { k: "wilt"; x: number; z: number; at: number }
  | { k: "die"; x: number; z: number; at: number }
  | { k: "fly"; x: number; y: number; z: number; item: string; n: number; at: number }
  | { k: "seed"; x: number; y: number; z: number; at: number }
  | { k: "sparkle"; x: number; y: number; z: number; at: number };
export const FX: FxEvent[] = [];
export function pushFx(e: FxEvent) {
  FX.push(e);
  if (FX.length > 64) FX.splice(0, FX.length - 64);
}
