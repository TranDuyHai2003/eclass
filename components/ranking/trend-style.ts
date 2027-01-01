import type { Trend } from "@/lib/ranking/offline-trend";

/** Màu luôn đi kèm mũi tên và chữ */
export const TREND_STYLE: Record<Trend, { mark: string; label: string; color: string }> = {
  up: { mark: "▲", label: "Đi lên", color: "#1D6FD1" },
  flat: { mark: "=", label: "Giữ mức", color: "#7A86A8" },
  down: { mark: "▼", label: "Đi xuống", color: "#C2410C" },
  few: { mark: "○", label: "Chưa đủ bài", color: "#7A86A8" },
};

export const PANEL = "rounded-[22px] border-2 border-b-[5px] border-[#DCD5F6] bg-white";
export const diem = (n: number, digits = 1) => n.toLocaleString("vi-VN", { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace("-", "−");
export const thayDoi = (n: number) => `${n > 0 ? "+" : ""}${diem(n)}`;
