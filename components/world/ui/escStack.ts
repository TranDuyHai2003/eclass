"use client";
/**
 * Esc đóng đúng MỘT lớp — lớp mở sau cùng (bảng trên cùng), như game: trước đây mỗi bảng tự nghe Esc nên một lần Esc
 * đóng hết (Túi + Menu + Thư khố…). Bảng đăng ký bằng useEscLayer(mở?, đóng); một trình nghe pha "capture" trên window
 * gọi lớp trên cùng rồi chặn Esc lại (các trình nghe cũ không chạy nữa). Không có lớp nào → Esc đi tiếp như cũ
 * (thoát ống nhòm, chế độ chụp ảnh, bảng riêng của khu…).
 * Đang gõ chữ trong ô nhập: Esc để ô nhập tự xử lý (bỏ focus), không đóng bảng.
 * Phần tử muốn tự nhận Esc (vd. ô gán lại phím đang chờ bấm): đặt data-esc-own trên nó / tổ tiên của nó,
 * hoặc data-esc-own="capture" ở bất kỳ đâu trong lúc đang bắt phím.
 */
import { useEffect, useRef } from "react";

type Layer = { id: number; close: () => void };
const stack: Layer[] = [];
let seq = 0;
let installed = false;

const typing = (e: KeyboardEvent) => {
  const el = e.target as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
};

function install() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape" || !stack.length || typing(e)) return;
      // phần tử tự xử lý Esc (vd. ô đang chờ bấm phím để gán lại) đánh dấu data-esc-own → để nó tự lo
      const own = (e.target as Element | null)?.closest?.("[data-esc-own]") ?? document.activeElement?.closest?.("[data-esc-own]");
      if (own || document.querySelector("[data-esc-own='capture']")) return;
      const top = stack[stack.length - 1];
      e.preventDefault();
      e.stopImmediatePropagation();
      top.close();
    },
    { capture: true },
  );
}

/** số lớp đang mở (để thử / gỡ lỗi) */
export const escDepth = () => stack.length;

/** đăng ký một lớp đóng được bằng Esc khi `open` = true; lớp mở sau nằm trên */
export function useEscLayer(open: boolean, close: () => void) {
  const fn = useRef(close);
  useEffect(() => {
    fn.current = close;
  });
  useEffect(() => {
    if (!open) return;
    install();
    const layer: Layer = { id: ++seq, close: () => fn.current() };
    stack.push(layer);
    return () => {
      const i = stack.indexOf(layer);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [open]);
}
