"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { MathText } from "@/components/world/ui/MathText";
import { CrystalIcon } from "./icons";

export interface PublicQuestion {
  token: string;
  topic: string;
  topicName: string;
  stem: string;
  options: string[];
}

export interface Verdict {
  correct: boolean;
  correctIndex: number;
  explain: string;
}

/** Nơi lấy câu và chấm: chế độ thủ thành dùng mặc định bên dưới, "Đấu Pha Lê" hỏi theo trận ở máy chủ */
export interface QuestionSource {
  /** `left`: số giây còn lại nếu là câu đang làm dở */
  load: () => Promise<PublicQuestion & { left?: number }>;
  check: (q: PublicQuestion, choice: number) => Promise<Verdict>;
}

interface Checked extends Verdict {
  chosen: number;
  gain: number;
}

type State =
  | { s: "loading" }
  | { s: "error"; message: string }
  | { s: "ask"; q: PublicQuestion; deadline: number; sending: boolean }
  | { s: "result"; q: PublicQuestion; r: Checked };

const LETTERS = ["A", "B", "C", "D"];

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Lỗi ${res.status}`);
  return data as T;
}

/**
 * Hộp câu hỏi: trận tạm dừng trong lúc mở. Đáp án chấm ở máy chủ (vé HMAC); hết giờ / bỏ qua = sai.
 * Sai → hiện đáp án đúng + lời giải, phải chờ `cooldownUntil` mới hỏi câu tiếp.
 */
export function QuestionModal({
  topics,
  answerTime,
  cooldownUntil,
  source,
  canAskMore = true,
  onAnswered,
  onClose,
}: {
  topics: string[];
  answerTime: number;
  cooldownUntil: number;
  source?: QuestionSource;
  /** false = hết lượt hỏi: xem kết quả xong chỉ còn nút Về trận */
  canAskMore?: boolean;
  /** Ghi kết quả vào trận; trả về số Pha Lê nhận được */
  onAnswered: (correct: boolean, topicName: string) => number;
  onClose: () => void;
}) {
  const [st, setSt] = useState<State>({ s: "loading" });
  const [now, setNow] = useState(() => Date.now());
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setSt({ s: "loading" });
    try {
      const q: PublicQuestion & { left?: number } = await (source ? source.load() : getJson<PublicQuestion>(`/api/phao-dai/question?topics=${encodeURIComponent(topics.join(","))}`));
      setSt({ s: "ask", q, deadline: Date.now() + (q.left ?? answerTime) * 1000, sending: false });
    } catch (e) {
      setSt({ s: "error", message: e instanceof Error ? e.message : "Không tải được câu hỏi." });
    } finally {
      busy.current = false;
    }
  }, [topics, answerTime, source]);

  const submit = useCallback(
    async (choice: number) => {
      if (st.s !== "ask" || st.sending || busy.current) return;
      busy.current = true;
      const q = st.q;
      setSt({ ...st, sending: true });
      try {
        const r = await (source ? source.check(q, choice) : getJson<Verdict>(`/api/phao-dai/answer?token=${encodeURIComponent(q.token)}&choice=${choice}`));
        const gain = onAnswered(r.correct, q.topicName);
        setSt({ s: "result", q, r: { ...r, chosen: choice, gain } });
      } catch (e) {
        setSt({ s: "error", message: e instanceof Error ? e.message : "Không gửi được đáp án." });
      } finally {
        busy.current = false;
      }
    },
    [st, onAnswered, source],
  );

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ tải câu đầu khi mở
  }, []);

  // đồng hồ: đếm ngược khi đang hỏi, đếm thời gian chờ sau câu sai
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (st.s === "ask" && !st.sending && now >= st.deadline) void submit(-1);
  }, [now, st, submit]);

  const wait = Math.max(0, Math.ceil((cooldownUntil - now) / 1000));

  // phím tắt: 1–4 / A–D chọn đáp án; Enter = câu tiếp; Esc = về trận (khi đã có kết quả)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (st.s === "ask") {
        const k = e.key.toUpperCase();
        const i = "1234".includes(k) ? Number(k) - 1 : LETTERS.indexOf(k);
        if (i >= 0 && i < st.q.options.length) {
          e.preventDefault();
          void submit(i);
        }
      } else if (st.s === "result") {
        if (e.key === "Enter" && wait === 0 && canAskMore) void load();
        if (e.key === "Escape") onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [st, submit, load, onClose, wait, canAskMore]);

  const left = st.s === "ask" ? Math.max(0, Math.ceil((st.deadline - now) / 1000)) : 0;

  return (
    <div className="absolute inset-0 z-30 flex items-end justify-center bg-slate-950/60 p-2 backdrop-blur-[2px] sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Câu hỏi Pha Lê">
      <div className="pd-panel pd-in max-h-[92dvh] w-full max-w-2xl overflow-y-auto p-4 text-slate-100 [scrollbar-color:#6f86c4_transparent] [scrollbar-width:thin] sm:p-6 [@media(max-height:500px)]:px-4 [@media(max-height:500px)]:py-3" data-testid="phao-dai-question">
        <div className="flex items-center justify-between gap-3">
          <div className="pd-ink-sm flex items-center gap-2 text-sm font-black text-sky-100">
            <CrystalIcon className="h-6 w-6" />
            {st.s === "ask" || st.s === "result" ? st.q.topicName : "Câu hỏi Pha Lê"}
          </div>
          {st.s === "ask" && (
            <div className={`pd-pill pd-ink-sm px-3 py-1 text-sm font-black tabular-nums ${left <= 5 ? "!bg-rose-500 text-white" : "text-amber-200"}`} aria-label="Thời gian còn lại">
              {left}s
            </div>
          )}
        </div>

        {st.s === "loading" && <div className="py-12 text-center text-slate-300">Đang lấy câu hỏi…</div>}

        {st.s === "error" && (
          <div className="py-8 text-center">
            <p className="text-rose-200">{st.message}</p>
            <div className="mt-4 flex justify-center gap-3">
              <button type="button" onClick={() => void load()} className="pd-btn pd-gold rounded-xl px-4 py-2">
                Thử lại
              </button>
              <button type="button" onClick={onClose} className="pd-btn pd-night pd-ink-sm rounded-xl px-4 py-2">
                Về trận
              </button>
            </div>
          </div>
        )}

        {(st.s === "ask" || st.s === "result") && (
          <>
            {st.s === "ask" && (
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-800">
                <div className="h-full bg-amber-300 transition-[width] duration-200" style={{ width: `${(100 * Math.max(0, st.deadline - now)) / (answerTime * 1000)}%` }} />
              </div>
            )}
            <div className="mt-4 text-lg leading-relaxed sm:text-xl [@media(max-height:500px)]:mt-2" data-testid="phao-dai-stem">
              <MathText text={st.q.stem} />
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2 [@media(max-height:500px)]:mt-2">
              {st.q.options.map((o, i) => {
                let cls = "bg-[#2b3f6e] hover:bg-[#35508a] active:translate-y-[2px] active:shadow-[0_1px_0_#1a1530]";
                if (st.s === "result") {
                  if (i === st.r.correctIndex) cls = "bg-emerald-600/80 ring-2 ring-emerald-300";
                  else if (i === st.r.chosen) cls = "bg-rose-600/75 ring-2 ring-rose-300";
                  else cls = "bg-[#22325a] opacity-60";
                }
                return (
                  <button
                    key={i}
                    type="button"
                    data-option={i}
                    disabled={st.s !== "ask" || st.sending}
                    onClick={() => void submit(i)}
                    className={`flex min-h-12 items-center gap-3 rounded-2xl border-[2.5px] border-[#1a1530] px-3 py-2 text-left text-base shadow-[inset_0_2px_0_rgba(255,255,255,.12),0_3px_0_#1a1530] transition ${cls}`}
                  >
                    <span className="pd-ink-sm grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-[#1a1530] bg-gradient-to-b from-amber-300 to-amber-500 text-sm font-black text-white">{LETTERS[i]}</span>
                    <MathText text={o} />
                  </button>
                );
              })}
            </div>

            {st.s === "ask" && (
              <div className="mt-4 flex justify-end">
                <button type="button" disabled={st.sending} onClick={() => void submit(-1)} className="text-sm text-slate-400 underline-offset-2 hover:text-slate-200 hover:underline">
                  Bỏ qua câu này (tính sai)
                </button>
              </div>
            )}

            {st.s === "result" && (
              <div className="mt-4 [@media(max-height:500px)]:mt-2">
                <div className={`rounded-2xl border-[2.5px] border-[#1a1530] p-3 [@media(max-height:500px)]:py-1.5 ${st.r.correct ? "bg-emerald-600/35 text-emerald-50" : "bg-rose-600/30 text-rose-50"}`} data-testid="phao-dai-verdict">
                  <div className="pd-ink-sm flex items-center gap-2 text-lg font-black">
                    {st.r.correct ? (
                      <>
                        Chính xác! +{st.r.gain} <CrystalIcon className="h-5 w-5" /> Pha Lê{st.r.gain > 1 ? " (thưởng đúng liền 3 câu)" : ""}
                      </>
                    ) : st.r.chosen < 0 ? (
                      "Hết giờ hoặc bỏ qua, chưa có Pha Lê"
                    ) : (
                      "Chưa đúng, chưa có Pha Lê"
                    )}
                  </div>
                  <div className="mt-1 text-sm leading-relaxed text-slate-100">
                    <MathText text={st.r.explain} />
                  </div>
                </div>
                {/* lời giải dài thì cuộn, hai nút luôn nằm ở đáy bảng (chừa viền vàng của bảng) */}
                <div className="sticky -bottom-3 -mx-3 -mb-3 mt-1 flex flex-wrap justify-end gap-2 bg-linear-to-b from-transparent to-[#1d2b50] to-35% px-3 pb-3 pt-3 sm:-bottom-5 sm:-mx-5 sm:-mb-5 sm:px-5 sm:pb-5 [@media(max-height:500px)]:-bottom-2 [@media(max-height:500px)]:-mx-3 [@media(max-height:500px)]:-mb-2 [@media(max-height:500px)]:mt-0 [@media(max-height:500px)]:px-3 [@media(max-height:500px)]:pb-2 [@media(max-height:500px)]:pt-2">
                  <button type="button" onClick={onClose} className={`pd-btn rounded-xl px-4 py-2.5 ${canAskMore ? "pd-night pd-ink-sm" : "pd-gold"}`}>
                    Về trận
                  </button>
                  {canAskMore && (
                    <button
                      type="button"
                      disabled={wait > 0}
                      onClick={() => void load()}
                      className="pd-btn pd-gold rounded-xl px-5 py-2.5"
                    >
                      {wait > 0 ? `Câu tiếp (chờ ${wait}s)` : "Câu tiếp"}
                    </button>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
