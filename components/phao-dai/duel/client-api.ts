"use client";
/** Gọi máy chủ "Đấu Pha Lê" theo hợp đồng lib/phao-dai/duel/api.ts. `mock.ts` có cùng kiểu `DuelApi` để thử giao diện khi chưa có máy chủ. */
import type { AnswerReq, AnswerRes, HomeReq, HomeRes, LobbyRes, OpenRes, QuestionReq, QuestionRes, RoundReq, RoundRes, StartReq, StartRes } from "@/lib/phao-dai/duel/api";

/** `status` = 0: không tới được máy chủ (mất mạng, quá giờ); khác 0: máy chủ trả lời là không được */
export class DuelError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
/** Lỗi nên cho bấm gửi lại, dữ liệu đang cầm vẫn dùng được */
export const isOffline = (e: unknown) => !(e instanceof DuelError) || e.status === 0 || e.status >= 500;

export interface DuelApi {
  lobby(): Promise<LobbyRes>;
  home(r: HomeReq): Promise<HomeRes>;
  start(r: StartReq): Promise<StartRes>;
  question(r: QuestionReq): Promise<QuestionRes>;
  answer(r: AnswerReq): Promise<AnswerRes>;
  /** Ra quân: khoá đội hình, rồi diễn */
  open(r: RoundReq): Promise<OpenRes>;
  /** Diễn xong: gửi lệnh đã bấm, nhận kết quả */
  round(r: RoundReq): Promise<RoundRes>;
  quit(match: string): Promise<void>;
}

async function call<T>(path: string, body?: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/phao-dai/duel${path}`, {
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body && JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout?.(20000),
    });
  } catch {
    throw new DuelError(0, "Mất kết nối. Kiểm tra mạng rồi thử lại nhé.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new DuelError(res.ok ? 500 : res.status, data?.error || "Máy chủ đang bận. Thử lại nhé.");
  return data as T;
}

export const serverApi: DuelApi = {
  lobby: () => call(""),
  home: (r) => call("/home", r),
  start: (r) => call("/start", r),
  question: (r) => call("/question", r),
  answer: (r) => call("/answer", r),
  open: (r) => call("/round", { ...r, open: true }),
  round: (r) => call("/round", r),
  quit: async (match) => void (await call("/quit", { match })),
};

/** Máy chủ thật; riêng bản dev mở bằng ?mock=1 thì dùng máy chủ giả */
export const pickApi = async (): Promise<DuelApi> =>
  process.env.NODE_ENV !== "production" && new URLSearchParams(location.search).get("mock") === "1" ? (await import("./mock")).mockApi : serverApi;
