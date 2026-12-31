/** Mở ô Hỏi AI từ chỗ khác (nút cạnh câu trong đề / BTVN): phát sự kiện, nút nổi lắng nghe. Không import Prisma ở đây. */
export const ASK_AI_EVENT = "tdk:ask-ai";

export type AskAiOpenDetail = {
  questionId?: string;
  /** Nhãn hiện trên ô, vd "Câu 7 · Đề Tổng ôn chương Hàm số" */
  label?: string;
  prefill?: string;
  /**
   * Ảnh câu hỏi cắt từ đề (màn kết quả có sẵn vùng PDF của câu) — ô hỏi tự đính kèm khi câu chưa nối video,
   * học sinh chỉ việc bấm Gửi (PLAN mục 5.3). Trả null nếu không cắt được.
   */
  getImage?: () => Promise<Blob | null>;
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
  /** Câu nối nhiều đoạn: các đoạn còn lại, chuyển ngay trong Mini-Player */
  more?: VideoCardData[];
};

export const watchHref = (v: Pick<VideoCardData, "lessonId" | "videoSource" | "startSec">) =>
  `/watch/${v.lessonId}?${v.videoSource === "HOMEWORK" ? "v=homework&" : ""}t=${v.startSec}`;

/** Mini-Player (PLAN mục 6.1): phát đoạn video ngay trong trang làm đề / màn kết quả thay vì rời trang */
export const PLAY_VIDEO_EVENT = "tdk:play-video";

export function playInMiniPlayer(v: VideoCardData) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<VideoCardData>(PLAY_VIDEO_EVENT, { detail: v }));
}

/** Trang đang làm đề (chưa nộp): mỗi câu đã có nút riêng → ẩn nút nổi để không che phiếu trả lời */
export const isQuizTakingPage = (pathname: string) => /^\/watch\/[^/]+\/quiz(\/|$)/.test(pathname) || /^\/courses\/[^/]+\/final-test(\/|$)/.test(pathname);

/** Trang đang làm bài / xem kết quả: rời trang là mất mạch làm bài → bấm thẻ video mở Mini-Player ngay trong trang */
export const isMiniPlayerPage = (pathname: string) => /^\/watch\/[^/]+\/(quiz|results)(\/|$)/.test(pathname) || /^\/courses\/[^/]+\/final-test(\/|$)/.test(pathname);
