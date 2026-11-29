"use client";
/**
 * Hàng rào lỗi cho phần giao diện KHÔNG thiết yếu (lớp nhãn, chat, tổ đội, bảng riêng của khu, bảng phủ…):
 * một lỗi trong đó chỉ làm ẩn phần ấy, không làm sập cả màn chơi (trước đây cả cây React gỡ xuống → màn trắng).
 *  • `resetKey` đổi (vd. đổi khu / đóng bảng) → thử vẽ lại;
 *  • `onError` (vd. đóng bảng đang mở) + thông báo ngắn một lần cho người chơi.
 */
import { Component, type ReactNode } from "react";
import { useWorld } from "../store";
import { qolToast } from "./Qol";

type Props = { name: string; children: ReactNode; resetKey?: unknown; onError?: () => void; fallback?: ReactNode };

export class UiGuard extends Component<Props, { bad: boolean; key: unknown }> {
  state = { bad: false, key: this.props.resetKey };
  static getDerivedStateFromError() {
    return { bad: true };
  }
  static getDerivedStateFromProps(p: Props, s: { bad: boolean; key: unknown }) {
    // đổi khu / đóng bảng → cho phần này một cơ hội vẽ lại
    return p.resetKey !== s.key ? { bad: false, key: p.resetKey } : null;
  }
  componentDidCatch(e: unknown) {
    console.error(`[ui:${this.props.name}]`, e);
    this.props.onError?.();
    const vi = useWorld.getState().lang === "vi";
    qolToast(vi ? "Một phần giao diện gặp lỗi — đã tạm ẩn" : "Part of the UI hit an error — hidden for now", { key: "ui-error", kind: "warn" });
  }
  render() {
    return this.state.bad ? (this.props.fallback ?? null) : this.props.children;
  }
}
