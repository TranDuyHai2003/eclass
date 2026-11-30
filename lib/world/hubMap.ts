/**
 * Bản đồ Quảng trường (thuần — chạy được trong test): danh sách điểm đến cho bản đồ lớn (phím M / chạm bản đồ nhỏ),
 * điểm đánh dấu trên bản đồ nhỏ, nút "Dẫn đường" và nhiệm vụ.
 *
 * Quy ước hướng: bắc = −z, đông = +x (giống bản đồ nhỏ: chữ N ở trên, x sang phải, z xuống dưới).
 * Mỗi điểm đến có toạ độ ĐỨNG BẤM F (x, z) — đi tới đó là thấy lời nhắc tương tác.
 */
import { BAZAAR_DOOR, COAST_DOOR, FACTORY_DOOR, FARM_DOOR, GATE_BY_ID, HUB_WALK_R, INTERACT, MUSEUM, NPC, PAVILION, STUDY_DOOR, TORUS_DOOR, VAULT_DOOR, YARD, GARDEN } from "./hubLayout";
import type { L, Lang } from "./i18n";

export type HubDestId =
  | "farm"
  | "factory"
  | "impossible"
  | "expanse"
  | "siren"
  | "valley"
  | "study"
  | "vault"
  | "torus"
  | "coast"
  | "bazaar"
  | "museum"
  | "mirror"
  | "suong"
  | "diep"
  | "yard"
  | "garden";

export type HubDestKind = "realm" | "place" | "npc";

export interface HubDest {
  id: HubDestId;
  kind: HubDestKind;
  name: L;
  /** một dòng: vào đó làm gì */
  blurb: L;
  /** điểm đứng (bấm F) */
  x: number;
  z: number;
  /** vị trí hình (cổng / cửa / toà) — để vẽ trên bản đồ; mặc định = điểm đứng */
  mx?: number;
  mz?: number;
  /** màu biểu tượng */
  color: string;
  /** điểm đến mới (đánh dấu "Mới" trên bản đồ) */
  fresh?: boolean;
}

const g = GATE_BY_ID;

export const HUB_DESTS: readonly HubDest[] = [
  {
    id: "farm",
    kind: "realm",
    name: { en: "Ben May Village · Cloud Gate", vi: "Làng Bến Mây · Cổng Mây" },
    blurb: { en: "Farm the mountain terraces through the seasons", vi: "Gieo trồng theo mùa trên ruộng bậc thang giữa biển mây" },
    x: FARM_DOOR.x,
    z: FARM_DOOR.z,
    mx: FARM_DOOR.dx,
    mz: FARM_DOOR.dz,
    color: "#f6b8c8",
    fresh: true,
  },
  {
    id: "factory",
    kind: "realm",
    name: { en: "Factory · Binh Luu Port", vi: "Nhà máy · Bến Bình Lưu" },
    blurb: { en: "Build belts and machines: ratios, bottlenecks, throughput", vi: "Lắp máy, nối băng tải, chỉnh tỉ lệ và gỡ chỗ tắc để tăng sản lượng" },
    x: FACTORY_DOOR.x,
    z: FACTORY_DOOR.z,
    mx: FACTORY_DOOR.dx,
    mz: FACTORY_DOOR.dz,
    color: "#5fd0ff",
    fresh: true,
  },
  { id: "impossible", kind: "realm", name: { en: "Impossible Halls", vi: "Sảnh Bất Khả" }, blurb: { en: "Paradoxes you can walk through", vi: "Đi xuyên qua những nghịch lý" }, x: g.impossible.x, z: g.impossible.z, mx: g.impossible.gx, mz: g.impossible.gz, color: "#c9a7ff" },
  { id: "expanse", kind: "realm", name: { en: "Wonder Expanse", vi: "Vùng Kỳ quan" }, blurb: { en: "Open world: build, gather, explore", vi: "Xây dựng, nhặt tài nguyên và khám phá thế giới mở" }, x: g.expanse.x, z: g.expanse.z, mx: g.expanse.gx, mz: g.expanse.gz, color: "#8fe3a0" },
  { id: "siren", kind: "realm", name: { en: "Labyrinth of Harmonics", vi: "Mê cung Hoạ âm" }, blurb: { en: "Co-op boss: Fourier, waves, phase", vi: "Cùng đánh boss, khám phá Fourier, sóng và pha" }, x: g.siren.x, z: g.siren.z, mx: g.siren.gx, mz: g.siren.gz, color: "#ff8fb8" },
  { id: "valley", kind: "realm", name: { en: "Function Valley", vi: "Thung lũng Hàm số" }, blurb: { en: "Shape the terrain with functions", vi: "Nặn địa hình bằng hàm số" }, x: g.valley.x, z: g.valley.z, mx: g.valley.gx, mz: g.valley.gz, color: "#ffd27a" },
  { id: "study", kind: "realm", name: { en: "Study Together", vi: "Phòng Học cùng nhau" }, blurb: { en: "Quiet room with a shared timer", vi: "Phòng học yên tĩnh, dùng chung đồng hồ hẹn giờ" }, x: STUDY_DOOR.x, z: STUDY_DOOR.z, mx: STUDY_DOOR.dx, mz: STUDY_DOOR.dz, color: "#e8c39e" },
  { id: "vault", kind: "realm", name: { en: "The Lemma Vaults", vi: "Hầm Bổ đề" }, blurb: { en: "Co-op puzzles for 2–4 players", vi: "Lập nhóm 2–4 người cùng giải đố" }, x: VAULT_DOOR.x, z: VAULT_DOOR.z, mx: VAULT_DOOR.dx, mz: VAULT_DOOR.dz, color: "#9fb4ff" },
  { id: "torus", kind: "realm", name: { en: "Torus Archipelago", vi: "Quần đảo Xuyến" }, blurb: { en: "A square with glued edges", vi: "Ô vuông có các mép nối với nhau" }, x: TORUS_DOOR.x, z: TORUS_DOOR.z, mx: TORUS_DOOR.dx, mz: TORUS_DOOR.dz, color: "#7fe3d0" },
  { id: "coast", kind: "realm", name: { en: "Wave Coast", vi: "Bờ Sóng" }, blurb: { en: "Tides, light, resonance, interference", vi: "Khám phá thủy triều, ánh sáng, cộng hưởng và giao thoa" }, x: COAST_DOOR.x, z: COAST_DOOR.z, mx: COAST_DOOR.dx, mz: COAST_DOOR.dz, color: "#6fc3ff" },
  { id: "bazaar", kind: "realm", name: { en: "Chance Bazaar", vi: "Chợ Xác Suất" }, blurb: { en: "A night market of probability", vi: "Thử vận may ở chợ đêm" }, x: BAZAAR_DOOR.x, z: BAZAAR_DOOR.z, mx: BAZAAR_DOOR.dx, mz: BAZAAR_DOOR.dz, color: "#ffb36b" },
  { id: "museum", kind: "place", name: { en: "Museum of Discoveries", vi: "Bảo tàng Khám phá" }, blurb: { en: "Everything you have discovered", vi: "Xem lại những gì bạn đã khám phá" }, x: INTERACT.museum.x, z: INTERACT.museum.z, mx: MUSEUM.x, mz: MUSEUM.z, color: "#ecd7a9" },
  { id: "mirror", kind: "place", name: { en: "Mirror of Forms", vi: "Gương Hoá Thân" }, blurb: { en: "Change character", vi: "Đổi nhân vật" }, x: INTERACT.mirror.x, z: INTERACT.mirror.z, mx: PAVILION.x, mz: PAVILION.z, color: "#ecd7a9" },
  { id: "yard", kind: "place", name: { en: "Training yard", vi: "Bãi tập" }, blurb: { en: "Practice monsters — they only hit back", vi: "Tập đánh quái. Chúng chỉ ra đòn khi bị đánh trước." }, x: YARD.x, z: YARD.z, color: "#ff8f8f" },
  { id: "garden", kind: "place", name: { en: "Echo Garden", vi: "Vườn Hồi âm" }, blurb: { en: "Wild creatures to befriend", vi: "Thuần hoá sinh vật hoang dã" }, x: GARDEN.x, z: GARDEN.z, color: "#a6e3a1" },
  { id: "suong", kind: "npc", name: { en: "Sương (guide)", vi: "Sương (dẫn đường)" }, blurb: { en: "Quests and hints", vi: "Nhận nhiệm vụ và nghe gợi ý" }, x: NPC.guide.x, z: NPC.guide.z, color: "#ffe08a" },
  { id: "diep", kind: "npc", name: { en: "Diệp (curator)", vi: "Diệp (quản thủ)" }, blurb: { en: "Stories by the museum", vi: "Nghe kể chuyện bên bảo tàng" }, x: NPC.curator.x, z: NPC.curator.z, color: "#ffe08a" },
];

export const HUB_DEST_BY_ID = Object.fromEntries(HUB_DESTS.map((d) => [d.id, d])) as Record<HubDestId, HubDest>;

/** Cảnh (scene) → điểm đến ở Quảng trường dẫn vào cảnh đó (nhiệm vụ "vào …") */
export function destForScene(scene: string): HubDestId | null {
  return (HUB_DESTS.find((d) => d.kind === "realm" && d.id === scene)?.id as HubDestId | undefined) ?? null;
}

const DIRS: Record<Lang, string[]> = {
  vi: ["bắc", "đông bắc", "đông", "đông nam", "nam", "tây nam", "tây", "tây bắc"],
  en: ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"],
};

/** Phương vị (độ, 0 = bắc, theo chiều kim đồng hồ: 90 = đông) từ (fx, fz) tới (tx, tz) */
export function bearing(fx: number, fz: number, tx: number, tz: number): number {
  const b = (Math.atan2(tx - fx, -(tz - fz)) * 180) / Math.PI;
  return (b + 360) % 360;
}

/** Hướng 8 phương bằng chữ ("đông bắc") */
export function compassWord(deg: number, lang: Lang): string {
  return DIRS[lang][Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

/** Hướng của điểm đến nhìn từ tâm Quảng trường (dùng trong lời nhiệm vụ / bản đồ) */
export function destCompass(id: HubDestId, lang: Lang): string {
  const d = HUB_DEST_BY_ID[id];
  return compassWord(bearing(0, 0, d.mx ?? d.x, d.mz ?? d.z), lang);
}

/** Bán kính vẽ bản đồ (m) — gồm cả cổng / cửa ở mép vòng dạo */
export const HUB_MAP_R = HUB_WALK_R + 2.6;

/** Đã tới nơi (xoá điểm dẫn đường) */
export const ARRIVE_R = 2.6;
