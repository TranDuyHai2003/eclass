/**
 * "Đấu Pha Lê" (docs/ai-reviews/phao-dai-doi-khang/PLAN.md): kiểu dữ liệu chung cho luật, máy chủ, giao diện và phần vẽ.
 * Hai phe: 0 = nhà mình (xanh, bên trái), 1 = nhà đối thủ (đỏ, bên phải).
 */
import type { TowerKind } from "../config";

export type Side = 0 | 1;

/** Năm loại quân, khắc chế vòng tròn (rules.ts `BEATS`) */
export type TroopKind = "guard" | "wolf" | "archer" | "bat" | "golem";
/** Phép chọn trước khi giao tranh, tự phát đúng lúc (fight.ts) */
export type SpellKind = "meteor" | "freeze";
/** Hiệu Lệnh hô giữa trận */
export type CallKind = "charge" | "guard";
/** Một lệnh bấm giữa lúc giao tranh: ở bước thứ mấy của hiệp (fight.ts `Fight.n`) */
export interface Command {
  at: number;
  /** auto / manual: giao cho phó tướng hô thay, lấy lại quyền hô */
  kind: CallKind | SpellKind | "auto" | "manual";
}

/** Tháp nhà: không có Trại Lính (quân xuất từ lâu đài) */
export type HomeTowerKind = Exclude<TowerKind, "barracks">;
export interface HomeTower {
  /** Ô đặt tháp của nhà (0…3) */
  slot: number;
  kind: HomeTowerKind;
  /** 0, 1, 2 */
  level: number;
}

/** Ngôi nhà của một người chơi (lưu ở máy chủ) */
export interface Home {
  /** Cấp lâu đài 1…5 */
  castle: number;
  /** Cấp quân 1…5 */
  army: number;
  towers: HomeTower[];
  /** Quân chủ lực khi nhà bị công, lần lượt từng hiệp rồi lặp lại */
  defense: [TroopKind, TroopKind, TroopKind];
}

/** Một phe trong trận */
export interface SideState {
  home: Home;
  gold: number;
  /** Pha Lê nhỏ: từ câu trả lời đúng */
  crystals: number;
  /** Khí giới trong trận 0…3: cả đạo quân mạnh thêm */
  gear: number;
  core: number;
  coreMax: number;
}

/** Lệnh ra quân của một phe trong một hiệp */
export interface Orders {
  /** Số đội của từng loại quân */
  squads: Partial<Record<TroopKind, number>>;
  /** Nâng khí giới lên mấy bậc trong hiệp này (0…3) */
  gear: number;
  spell: SpellKind | null;
  /** Lệnh đã bấm giữa trận; `auto` false = tự hô từ đầu hiệp (bỏ trống = phó tướng hô thay) */
  cmds?: Command[];
  auto?: boolean;
}

/** Trạng thái trận giữa hai hiệp; máy chủ giữ bản gốc, máy người chơi nhận bản sao */
export interface MatchState {
  seed: number;
  /** Hiệp sắp đánh, 1…RULES.rounds; > rounds hoặc `winner` khác null = hết trận */
  round: number;
  sides: [SideState, SideState];
  /** Tỉ lệ trả lời đúng của đối thủ (máy hoặc chủ nhà vắng mặt): quyết định số Pha Lê nhỏ bên kia có */
  foeSkill: number;
  /** Câu đã hỏi / đã đúng trong hiệp này (phe 0) */
  asked: number;
  correct: number;
  /** Tổng cả trận (phe 0) */
  totalAsked: number;
  totalCorrect: number;
  winner: Side | null;
}

export interface RoundResult {
  /** Trạng thái sau hiệp */
  state: MatchState;
  /** Lệnh đối thủ đã dùng (để máy người chơi diễn lại đúng trận) */
  foeOrders: Orders;
  /** Máu hai Pha Lê trước và sau */
  coreBefore: [number, number];
  coreAfter: [number, number];
  /** Số quân hạ được */
  kills: [number, number];
}

/** Tổng kết trận */
export interface MatchEnd {
  won: boolean;
  /** 0…3 */
  stars: number;
  /** Phần trăm Pha Lê đối phương đã mất (0…100) */
  damage: number;
}
