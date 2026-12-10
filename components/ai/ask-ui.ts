/** Mở ô Hỏi AI từ chỗ khác (nút cạnh câu trong đề / BTVN): phát sự kiện, nút nổi lắng nghe. Không import Prisma ở đây. */
export const ASK_AI_EVENT = "tdk:ask-ai";

export type AskAiOpenDetail = {
  questionId?: string;
  /** Nhãn hiện trên ô, vd "Câu 7 · Đề Tổng ôn chương Hàm số" */
  label?: string;
  prefill?: string;
};

export function openAskAi(detail: AskAiOpenDetail = {}) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<AskAiOpenDetail>(ASK_AI_EVENT, { detail }));
}

export const fmtSec = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};

export type VideoCardData = {
  segmentId: string;
  lessonId: string;
  lessonTitle: string;
  videoSource: "LECTURE" | "HOMEWORK";
  startSec: number;
  endSec: number;
  title: string;
  why?: string;
};

export const watchHref = (v: Pick<VideoCardData, "lessonId" | "videoSource" | "startSec">) =>
  `/watch/${v.lessonId}?${v.videoSource === "HOMEWORK" ? "v=homework&" : ""}t=${v.startSec}`;
