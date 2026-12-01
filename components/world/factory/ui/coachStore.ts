"use client";
/** trạng thái hướng dẫn trong cảnh dùng chung: dấu đang chỉ (WorldMarks vẽ), bản lưu đã xem, yêu cầu xem lại */
import { create } from "zustand";
import { NO_PACE, TUT_KEY, parseTutSave, type TutPace, type TutSave, type TutTarget } from "@/lib/world/factory/tutorial";

/** `pace`: nhịp nghỉ giữa các bài (không lưu — mỗi lần vào nhà máy bắt đầu lại; tutorial.ts tutRest / pickTutorial) */
export const useCoach = create<{ target: TutTarget | null; save: TutSave; loaded: boolean; force: string | null; active: string | null; pace: TutPace }>(() => ({
  target: null,
  save: { seen: [], off: false },
  loaded: false,
  force: null,
  active: null,
  pace: NO_PACE,
}));

export function loadCoach() {
  if (useCoach.getState().loaded) return;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(TUT_KEY);
  } catch {}
  useCoach.setState({ save: parseTutSave(raw), loaded: true });
}
function persist(save: TutSave) {
  useCoach.setState({ save });
  try {
    localStorage.setItem(TUT_KEY, JSON.stringify(save));
  } catch {}
}
export function markSeen(id: string) {
  const s = useCoach.getState().save;
  if (!s.seen.includes(id)) persist({ ...s, seen: [...s.seen, id] });
}
/** xem lại: bỏ khỏi "đã xem" và chạy ngay khi đủ điều kiện */
export function replayTut(id: string) {
  const s = useCoach.getState().save;
  persist({ off: false, seen: s.seen.filter((x) => x !== id) });
  useCoach.setState({ force: id });
}
export function setTutOff(off: boolean) {
  persist({ ...useCoach.getState().save, off });
}
export function resetTuts() {
  persist({ seen: [], off: false });
}
