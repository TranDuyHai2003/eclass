/**
 * Danh sách nhân vật của game: quái theo từng bản đồ, lính của Trại Lính, người canh tháp. Tất cả là mô hình riêng dựng bằng Blender
 * (scripts/phao-dai-quai*.py, phao-dai-linh.py), vẽ bằng actors.ts.
 */
import { useGLTF } from "@react-three/drei";
import { ENEMIES, type EnemyKind, type TowerKind } from "@/lib/phao-dai/config";
import type { MapDef } from "@/lib/phao-dai/map";

export const charUrl = (file: string) => `/games/phao-dai/chars/${file}.glb`;

export interface EnemyLook {
  file: string;
  /** Chiều cao trên bản đồ (không tính sừng, vương miện) */
  height: number;
  /** Chỗ cao nhất kể cả sừng, ngọn lửa trên đầu (để đặt thanh máu); bỏ trống = height */
  top?: number;
  /** Nhịp động tác đi so với tốc độ gốc trong file: đặt sao cho bàn chân chạm đất lùi đúng bằng tốc độ đi (không trượt) */
  rate: number;
  /** Độ lệch khi đi so le hai hàng (chỉ phần vẽ) */
  lane: number;
  /** Đường kính bóng dưới chân */
  shadow: number;
}

export const ENEMY_LOOK: Record<EnemyKind, EnemyLook> = {
  wolf: { file: "wolf", height: 1.3, rate: 0.74, lane: 0.4, shadow: 1.25 },
  golem: { file: "golem-da", height: 1.65, rate: 0.72, lane: 0.3, shadow: 1.55 },
  bat: { file: "bat", height: 1, rate: 1.1, lane: 0.5, shadow: 0.9 },
  boar: { file: "heo-chua", height: 2.5, rate: 0.33, lane: 0, shadow: 3 },
  shroom: { file: "nam-doc", height: 1.2, rate: 0.8, lane: 0.4, shadow: 1.1 },
  treant: { file: "cay-ma", height: 1.95, rate: 0.73, lane: 0.28, shadow: 1.5 },
  wisp: { file: "ma-troi", height: 1.15, rate: 1, lane: 0.5, shadow: 0.8 },
  stag: { file: "huou-suong", height: 2.9, rate: 0.47, lane: 0, shadow: 2.7 },
  imp: { file: "quy-lua", height: 1.2, top: 1.7, rate: 1, lane: 0.42, shadow: 1 },
  beetle: { file: "bo-giap", height: 0.92, rate: 1.4, lane: 0.28, shadow: 1.7 },
  crow: { file: "qua-lua", height: 0.95, rate: 1.15, lane: 0.5, shadow: 0.9 },
  lavaGolem: { file: "golem-v2", height: 3.1, rate: 0.49, lane: 0, shadow: 2.6 },
};

/** Tinh Anh to hơn con thường bấy nhiêu lần */
export const ELITE_SIZE = 1.35;
/** Độ cao bay của quái bay */
export const FLY_Y = 1.3;
export const hpBarY = (k: EnemyKind) => (ENEMY_LOOK[k].top ?? ENEMY_LOOK[k].height) + (ENEMIES[k].flying ? FLY_Y + 0.35 : 0.35);

/** Lính theo bậc trại (tierOf): ba cấp, rồi Thánh Kỵ, Cuồng Chiến */
export const SOLDIER_FILES = ["linh-1", "linh-2", "linh-3", "linh-4a", "linh-4b"];
export const SOLDIER_HEIGHT = 1.18;

/** Người canh tháp: mô hình, chiều cao, chỗ đứng so với tâm sàn (sau nòng pháo / nỏ, sau vạc) */
export const CREW: Partial<Record<TowerKind, { file: string; height: number; z: number; attack: number }>> = {
  cannon: { file: "thu-phao", height: 1.12, z: -0.46, attack: 1.5 },
  tesla: { file: "phap-su-set", height: 1.25, z: 0, attack: 1.8 },
  frost: { file: "phap-su-bang", height: 1.25, z: 0, attack: 1.6 },
  archer: { file: "xa-thu", height: 1.1, z: -0.46, attack: 2 },
  alchemy: { file: "gia-kim", height: 1.16, z: -0.35, attack: 1.2 },
};

/** Chỗ đứng riêng ở cấp 4: ngồi trên gáy rồng, lùi sau nòng / nỏ lớn, đứng trước kim thu lôi. `z` theo hướng bắn, `y` so với mặt sàn */
const CREW_AT: Record<string, { z: number; y: number }> = {
  "cannon:3": { z: -0.48, y: 0.6 },
  "cannon:4": { z: -0.62, y: 0 },
  "tesla:4": { z: 0.36, y: 0 },
  "archer:3": { z: -0.66, y: 0 },
};
const HOME: Partial<Record<TowerKind, { z: number; y: number }[]>> = Object.fromEntries(
  Object.entries(CREW).map(([k, c]) => [k, [0, 1, 2, 3, 4].map((tier) => CREW_AT[`${k}:${tier}`] ?? { z: c!.z, y: 0 })]),
);
export const crewAt = (kind: TowerKind, tier: number) => HOME[kind]![tier];

/** Nhân vật một bản đồ cần ngay khi vào trận */
export const mapChars = (map: Pick<MapDef, "roster">) => Object.values(map.roster).map((k) => ENEMY_LOOK[k].file);
/** Nhân vật đi theo tháp: tải dần trong lúc người chơi còn đang chọn */
export const teamChars = () => [...Object.values(CREW).map((c) => c!.file), ...SOLDIER_FILES.slice(0, 3)];

export const preloadChars = (files: string[]) => files.forEach((f) => useGLTF.preload(charUrl(f)));
