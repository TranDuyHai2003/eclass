/**
 * Đặc tả "màn" của sandbox thế giới mở cho giao diện (công cụ, chế độ bộ chia, món lọc, lưới điện). Không phải màn có chấm: mục tiêu
 * là hợp đồng tự chọn trong thế giới (contracts.ts). Bản đồ thật do vỏ sandbox dựng từ seed (runtime.ts), W / H ở đây chỉ là danh nghĩa.
 */
import { ITEM, SPLIT_MODE, TPS } from "../defs";
import type { LevelSpec, ToolId } from "../levels";
import { isLevel2 } from "../levels2";
import { FRAME_INIT, WORLD_ID } from "./runtime";

/** cấu hình công cụ dùng chung (màn 4–12 hoặc sandbox) */
export interface ToolCfg {
  tools: ToolId[];
  splitModes: number[];
  filterItems?: number[];
  gridPower?: boolean;
}

export const WORLD_TOOLS: ToolId[] = [
  "belt",
  "fastBelt",
  "split",
  "inserter",
  "filterInserter",
  "longInserter",
  "tunnel",
  "bridge",
  "pole",
  "wind",
  "wheel",
  "drill",
  "press",
  "assemble",
  "seal",
  "crack",
  "chest",
  "stab",
  "silencer",
];

export const WORLD_SPEC: LevelSpec & ToolCfg = {
  id: WORLD_ID,
  n: 0,
  name: { vi: "Thế giới mở", en: "Open world" },
  goal: {
    vi: "Đặt máy khoan trên vệt quặng → băng → bến. Nhận hợp đồng (bảng Hợp đồng), khảo sát mỏ (Bản đồ), mở rộng vùng xây.",
    en: "Put drills on ore patches → belts → a dock. Take contracts (Contracts), survey deposits (Map), grow your build area.",
  },
  band: { vi: "Mọi cấp · tự do", en: "All levels · free play" },
  W: FRAME_INIT,
  H: FRAME_INIT,
  pre: [],
  tools: WORLD_TOOLS,
  warm: 20 * TPS,
  win: 60 * TPS,
  explain: { vi: "", en: "" },
  formula: "",
  hint: { vi: "Máy khoan nhả quặng ra phía trước; lò ép cần điện: Trạm Gió + cột sứ trong 2 ô.", en: "Drills push ore forward; presses need power: a Wind Station + a pole within 2 tiles." },
  star3: { vi: "", en: "" },
  ruleset: 2,
  gridPower: true,
  splitModes: [SPLIT_MODE.RR, SPLIT_MODE.PRIORITY, SPLIT_MODE.FILTER],
  filterItems: [ITEM.SAND, ITEM.SHELL, ITEM.CORE, ITEM.FILTER, ITEM.PLATE, ITEM.SHARD, ITEM.MEMBRANE],
};

/** cấu hình công cụ của đặc tả (màn 4–12 → chính nó; sandbox → WORLD_SPEC; màn 1–3 → null) */
export function toolCfgOf(spec: LevelSpec | undefined | null): ToolCfg | null {
  if (!spec) return null;
  if (isLevel2(spec)) return spec;
  if (spec.id === WORLD_ID) return WORLD_SPEC;
  return null;
}
