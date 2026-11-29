/**
 * Trạng thái chuyển cảnh dùng chung giữa các màn trung gian — để lỗ sâu → màn chờ → thẻ chương nối liền thành MỘT chuyển cảnh.
 *  travelTo / travelEnd: đang bay trong lỗ sâu (WormholeTravel tự đặt / xoá)
 *  load: màn chờ đang "lên dây" (armed: chưa quyết hiện hay không) / đang hiện (shown) / rảnh (idle)
 *  started / chap: đã vào game; thẻ chương đang hiện (thông báo / hướng dẫn đợi thế giới hiện rõ rồi mới ra)
 */
import { create } from "zustand";

export type LoadPhase = "idle" | "armed" | "shown";
export const useTransit = create<{ travelTo: string | null; travelEnd: number; load: LoadPhase; started: boolean; chap: boolean }>(() => ({
  travelTo: null,
  travelEnd: 0,
  load: "idle",
  /** đã bấm "Vào thế giới" (màn bắt đầu đã tắt) */
  started: false,
  /** thẻ chương (tên thế giới lớn) đang hiện giữa màn — thẻ hướng dẫn nhường chỗ */
  chap: false,
}));

/** thế giới đang hiện rõ cho người chơi: đã vào game, không bay lỗ sâu, không màn chờ */
export const worldVisible = (s: { started: boolean; travelTo: string | null; load: LoadPhase }) => s.started && !s.travelTo && s.load === "idle";
/** đang chuyển cảnh: khoá thao tác (lỗ sâu đang bay hoặc màn chờ đang hiện) */
export const transitBusy = () => {
  const s = useTransit.getState();
  return !!s.travelTo || s.load === "shown";
};
