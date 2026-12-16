/** Hợp đồng giữa máy chủ (app/api/phao-dai/duel/*) và giao diện "Đấu Pha Lê". Lỗi: { error: string } kèm mã 4xx. */
import type { BotLevel, HomeAction } from "./home";
import type { Command, Home, MatchEnd, MatchState, Orders, RoundResult } from "./types";

/** Một nhà có thể công */
export interface FoeCard {
  /** "bot:easy" | "bot:normal" | "bot:hard" | mã nhà của bạn (không phải mã tài khoản) */
  id: string;
  bot: BotLevel | null;
  /** Tên hiện ra (bạn tắt hiện tên thì là "Lâu đài giấu tên") */
  name: string;
  castle: number;
  power: number;
  /** Tinh Thạch lấy được nếu đạt 3 sao (kể cả thưởng hệ thống) */
  prize: number;
  /** null = công được ngay; khác null = lý do chưa được (đang có khiên, vừa công…) */
  blocked: string | null;
  /** Nhà này vừa công mình trong 24 giờ: công lại được dù đang có khiên */
  revenge: boolean;
}

/** Một trận đã xong, nhìn từ phía mình */
export interface LogItem {
  id: string;
  /** true = mình đi công; false = nhà mình bị công */
  attack: boolean;
  foe: string;
  stars: number;
  /** Tinh Thạch mình được (dương) hoặc mất (âm) */
  stone: number;
  at: string;
}

/** GET /api/phao-dai/duel */
export interface LobbyRes {
  home: Home;
  stone: number;
  /** Khiên tới lúc (ISO) hoặc null */
  shieldUntil: string | null;
  /** Cho bạn cùng lớp thấy tên */
  showName: boolean;
  foes: FoeCard[];
  log: LogItem[];
  /** Trận bị công từ lần xem trước (để báo "lúc em vắng nhà…") */
  unseen: number;
  /** Trận đang đánh dở (tải lại trang thì chơi tiếp) */
  match: ActiveMatch | null;
}

export interface ActiveMatch {
  id: string;
  foe: string;
  bot: BotLevel | null;
  state: MatchState;
  /** Khác null: hiệp này đã ra quân mà chưa chốt (tải lại trang giữa lúc diễn) → gọi /round để lấy kết quả */
  open?: Orders | null;
}

/** POST /api/phao-dai/duel/home */
export type HomeReq = HomeAction | { type: "showName"; on: boolean } | { type: "seen" };
export interface HomeRes {
  home: Home;
  stone: number;
  showName: boolean;
}

/** POST /api/phao-dai/duel/start */
export interface StartReq {
  foe: string;
}
export type StartRes = ActiveMatch;

/** POST /api/phao-dai/duel/question: lấy câu cho hiệp đang chuẩn bị */
export interface QuestionReq {
  match: string;
  topics: string[];
}
export interface QuestionRes {
  token: string;
  topic: string;
  topicName: string;
  stem: string;
  options: string[];
  /** Giây còn lại để trả lời (tải lại trang thì đồng hồ chạy tiếp, không quay về đầu) */
  left: number;
}

/** POST /api/phao-dai/duel/answer; choice = −1 khi hết giờ */
export interface AnswerReq {
  match: string;
  token: string;
  choice: number;
}
export interface AnswerRes {
  correct: boolean;
  correctIndex: number;
  explain: string;
  state: MatchState;
}

/**
 * POST /api/phao-dai/duel/round. `open: true` = ra quân, khoá đội hình, nhận OpenRes rồi diễn. Diễn xong gọi lại với cùng đội hình, kèm `cmds`
 * (lệnh đã bấm) và `auto` (false = tự hô từ đầu): máy chủ đánh hiệp đó và trả RoundRes.
 */
export interface RoundReq {
  match: string;
  round: number;
  orders: Orders;
  open?: boolean;
  cmds?: Command[];
  auto?: boolean;
}
/** `state`: trạng thái trước hiệp, số câu đúng trong đó quyết định số lượt Hiệu Lệnh */
export interface OpenRes {
  open: true;
  state: MatchState;
}
export interface RoundRes extends RoundResult {
  /** Có khi trận kết thúc */
  end: (MatchEnd & { loot: number; prize: number; fromAnswers: number; stone: number }) | null;
}

/** POST /api/phao-dai/duel/quit: bỏ trận đang đánh; không ai mất gì */
export interface QuitReq {
  match: string;
}
