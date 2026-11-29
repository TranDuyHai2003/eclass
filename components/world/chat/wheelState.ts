/** Bánh xe ping / chat nhanh đang mở (giữ phím / chuột giữa) → máy quay không xoay theo chuột (scene/Hub.tsx đọc). Không import gì. */
export const WHEEL: {
  open: boolean;
  dx: number;
  dy: number;
  /** tay cầm (input/gamepad.ts): SocialLayer đăng ký — mở (giữ), chọn bằng cần phải (độ dời tuyệt đối), thả = gửi ô đang chọn */
  pad: null | { start: (kind: "ping" | "quick") => void; aim: (dx: number, dy: number) => void; end: (kind: "ping" | "quick") => void };
} = { open: false, dx: 0, dy: 0, pad: null };
