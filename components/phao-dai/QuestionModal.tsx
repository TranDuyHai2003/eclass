"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { MathText } from "@/components/world/ui/MathText";
import { CrystalIcon } from "./icons";

interface PublicQuestion {
  token: string;
  topic: string;
  topicName: string;
  stem: string;
  options: string[];
}

interface Checked {
  correct: boolean;
  correctIndex: number;
  explain: string;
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
  onAnswered,
  onClose,
}: {
  topics: string[];
  answerTime: number;
  cooldownUntil: number;
  /** Ghi kết quả vào trận; trả về số Pha Lê nhận được */
  onAnswered: (correct: boolean) => number;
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
      const q = await getJson<PublicQuestion>(`/api/phao-dai/question?topics=${encodeURIComponent(topics.join(","))}`);
      setSt({ s: "ask", q, deadline: Date.now() + answerTime * 1000, sending: false });
    } catch (e) {
      setSt({ s: "error", message: e instanceof Error ? e.message : "Không tải được câu hỏi." });
    } finally {
      busy.current = false;
    }
  }, [topics, answerTime]);

  const submit = useCallback(
    async (choice: number) => {
      if (st.s !== "ask" || st.sending || busy.current) return;
      busy.current = true;
      const q = st.q;
      setSt({ ...st, sending: true });
      try {
        const r = await getJson<{ correct: boolean; correctIndex: number; explain: string }>(`/api/phao-dai/answer?token=${encodeURIComponent(q.token)}&choice=${choice}`);
        const gain = onAnswered(r.correct);
        setSt({ s: "result", q, r: { ...r, chosen: choice, gain } });
      } catch (e) {
        setSt({ s: "error", message: e instanceof Error ? e.message : "Không gửi được đáp án." });
      } finally {
        busy.current = false;
      }
    },
    [st, onAnswered],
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
        if (e.key === "Enter" && wait === 0) void load();
        if (e.key === "Escape") onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [st, submit, load, onClose, wait]);

  const left = st.s === "ask" ? Math.max(0, Math.ceil((st.deadline - now) / 1000)) : 0;

  return (
    <div className="absolute inset-0 z-30 flex items-end justify-center bg-slate-950/60 p-2 backdrop-blur-[2px] sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Câu hỏi Pha Lê">
      <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border-2 border-amber-300/70 bg-gradient-to-b from-[#24365f] to-[#18233f] p-4 text-slate-100 shadow-2xl sm:p-6" data-testid="phao-dai-question">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-sky-200">
            <CrystalIcon className="h-5 w-5" />
            {st.s === "ask" || st.s === "result" ? st.q.topicName : "Câu hỏi Pha Lê"}
          </div>
          {st.s === "ask" && (
            <div className={`rounded-full px-3 py-1 text-sm font-black tabular-nums ${left <= 5 ? "bg-rose-500 text-white" : "bg-slate-800 text-amber-200"}`} aria-label="Thời gian còn lại">
              {left}s
            </div>
          )}
        </div>

        {st.s === "loading" && <div className="py-12 text-center text-slate-300">Đang lấy câu hỏi…</div>}

        {st.s === "error" && (
          <div className="py-8 text-center">
            <p className="text-rose-200">{st.message}</p>
            <div className="mt-4 flex justify-center gap-3">
              <button type="button" onClick={() => void load()} className="rounded-xl bg-amber-300 px-4 py-2 font-bold text-slate-900">
                Thử lại
              </button>
              <button type="button" onClick={onClose} className="rounded-xl bg-slate-700 px-4 py-2 font-semibold">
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
            <div className="mt-4 text-lg leading-relaxed sm:text-xl" data-testid="phao-dai-stem">
              <MathText text={st.q.stem} />
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {st.q.options.map((o, i) => {
                let cls = "border-slate-500 bg-slate-800/70 hover:border-amber-200 hover:bg-slate-700/70";
                if (st.s === "result") {
                  if (i === st.r.correctIndex) cls = "border-emerald-400 bg-emerald-500/25";
                  else if (i === st.r.chosen) cls = "border-rose-400 bg-rose-500/25";
                  else cls = "border-slate-700 bg-slate-800/40 opacity-70";
                }
                return (
                  <button
                    key={i}
                    type="button"
                    data-option={i}
                    disabled={st.s !== "ask" || st.sending}
                    onClick={() => void submit(i)}
                    className={`flex min-h-12 items-center gap-3 rounded-xl border-2 px-3 py-2 text-left text-base transition ${cls}`}
                  >
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-900/70 text-sm font-black text-amber-200">{LETTERS[i]}</span>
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
              <div className="mt-4">
                <div className={`rounded-xl p-3 ${st.r.correct ? "bg-emerald-500/15 text-emerald-100" : "bg-rose-500/15 text-rose-100"}`} data-testid="phao-dai-verdict">
                  <div className="flex items-center gap-2 text-lg font-black">
                    {st.r.correct ? (
                      <>
                        Chính xác! +{st.r.gain} <CrystalIcon className="h-5 w-5" /> Pha Lê{st.r.gain > 1 ? " (thưởng đúng liền 3 câu)" : ""}
                      </>
                    ) : st.r.chosen < 0 ? (
                      "Hết giờ / bỏ qua — chưa có Pha Lê"
                    ) : (
                      "Chưa đúng — chưa có Pha Lê"
                    )}
                  </div>
                  <div className="mt-1 text-sm leading-relaxed text-slate-100">
                    <MathText text={st.r.explain} />
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <button type="button" onClick={onClose} className="rounded-xl bg-slate-700 px-4 py-2.5 font-semibold hover:bg-slate-600">
                    Về trận
                  </button>
                  <button
                    type="button"
                    disabled={wait > 0}
                    onClick={() => void load()}
                    className="rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 px-5 py-2.5 font-black text-slate-900 disabled:from-slate-500 disabled:to-slate-600 disabled:text-slate-300"
                  >
                    {wait > 0 ? `Câu tiếp (chờ ${wait}s)` : "Câu tiếp"}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
