/** Khớp nối giữa giao diện (DuelClient) và cảnh 3D (DuelStage). Giao diện không đụng three.js; cảnh 3D không biết gì về máy chủ. */
import type { DuelEvent } from "@/lib/phao-dai/duel/fight";
import type { CallKind, Command, Home, MatchState, Orders, SpellKind } from "@/lib/phao-dai/duel/types";

export interface StageTick {
  /** Giây trong hiệp */
  t: number;
  /** Máu hai Pha Lê (số thật, không phải phần trăm) */
  core: [number, number];
  /** Quân còn lại mỗi bên */
  units: [number, number];
  /** Hiệu Lệnh: còn mấy lượt, bấm được chưa, đang có tác dụng gì, địch sắp hô gì; phép còn chưa dùng */
  call: { left: number; ready: boolean; mine: CallKind | null; /** Lệnh của mình còn tác dụng 0…1 */ mineLeft: number; foe: CallKind | null; foeWarn: CallKind | null; spell: SpellKind | null; /** Đã giáp mặt, đã tự bấm gì chưa */ met: boolean; own: boolean; auto: boolean };
  line: { text: string; tone: "good" | "bad" | "info" } | null;
}

/** Giao diện điều khiển hiệp đang diễn */
export interface StageControl {
  /** false = lúc này chưa bấm được */
  command: (kind: Command["kind"]) => boolean;
  /** Các lệnh đã bấm, để gửi máy chủ */
  commands: () => Command[];
}

export interface DuelStageProps {
  /** "home" = ngắm và xếp nhà mình (máy quay ở nhà xanh); "match" = thấy cả hai nhà */
  view: "home" | "match";
  mine: Home;
  /** null khi view = "home" */
  theirs: Home | null;
  /** Máu hai Pha Lê lúc không giao tranh, 0…1 */
  coreLeft: [number, number];
  /**
   * Khác null thì diễn một hiệp: `match` là trạng thái TRƯỚC hiệp, `mine` là lệnh đã gửi máy chủ. Đổi `id` = hiệp mới.
   * Diễn xong gọi `onFightEnd` một lần. Kết quả máy chủ và cảnh diễn luôn khớp vì cùng một bộ luật.
   */
  fight: { id: string; match: MatchState; mine: Orders } | null;
  /** Cảnh giao tay lái cho giao diện (null khi gỡ cảnh) */
  onControl?: (c: StageControl | null) => void;
  speed: 1 | 2 | 4;
  paused: boolean;
  /** Ô tháp nhà mình đang chọn (view = "home") */
  selectedSlot: number | null;
  onSelectSlot: (slot: number) => void;
  /** Khoảng trống (px) dành cho thanh trên / dưới / bên của giao diện */
  insetTop: number;
  insetBottom: number;
  /** Nút xoay góc nhìn: mỗi lần bấm giao diện tăng số này lên 1, cảnh quay thêm 45° */
  turn?: number;
  /** Cảnh vẽ được khung đầu tiên */
  onReady: () => void;
  onFightEnd: () => void;
  /** Khoảng 10 lần mỗi giây khi đang giao tranh */
  onTick: (s: StageTick) => void;
  /** Sự kiện để phát âm thanh / rung */
  onEvents?: (ev: DuelEvent[]) => void;
}
