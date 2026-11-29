/**
 * Khe nhận xoay máy quay từ tay cầm: Player (scene/Hub.tsx) đăng ký hàm xoay của nó (cùng đường với chuột: độ nhạy,
 * đảo trục, ống nhòm, kẹp góc ngước); input/gamepad.ts gọi mỗi khung với độ dời "chuột" tương đương.
 */
type Rotate = (dx: number, dy: number, k: number) => void;
let fn: Rotate | null = null;

/** hệ số chuột (rad / px) dùng chung với chuột khoá con trỏ */
export const MOUSE_K = 0.0028;

export function setPadLook(f: Rotate | null): () => void {
  fn = f;
  return () => {
    if (fn === f) fn = null;
  };
}
export function padLook(dx: number, dy: number) {
  if (dx || dy) fn?.(dx, dy, MOUSE_K);
}
