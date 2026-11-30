"use client";
/**
 * Thẻ "BÀI SÂU" (UI lượt 3 — thay thẻ cũ cuộn được): cùng ngôn ngữ với thẻ dự đoán (QuestCard): KHÔNG BAO GIỜ cuộn, đề co cỡ chữ
 * theo khung + "Xem đề đầy đủ", máy tính = hộp thoại dưới giữa, điện thoại ngang = dải đáy (hotbar / cụm thao tác tạm ẩn —
 * nút thu gọn trả lại chỗ xây, chip "Bài Sâu" trên dòng mục tiêu mở lại), điện thoại dọc = tấm dưới.
 * Câu hỏi đi TỪNG CÂU (◂ ▸ + vạch tiến độ): chọn đáp án → ô loé + vạch câu đó sáng → tự sang câu chưa trả lời; đủ câu → nút
 * "Kiểm chứng bằng mô phỏng" bừng sáng. Bài dạng kỷ lục: kỷ lục từng trục của hợp đồng chính + nút kiểm chứng.
 * Tay cầm: data-padnav (D↓ vào thẻ), tiêu điểm mặc định = đáp án đầu của câu đang xem / nút kiểm chứng khi đủ.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { create } from "zustand";
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, GraduationCap } from "lucide-react";
import { AXES, AXIS_ORDER, type Level2 } from "@/lib/world/factory/levels2";
import { sfx } from "@/lib/world/sfx";
import { runDeep, setMode, useFactory } from "../factoryState";
import { useFitText } from "./fitText";

type Tx = (vi: string, en: string) => string;
type Lang = "vi" | "en";

/** thẻ đang thu gọn (chip trên dòng mục tiêu) — tách khỏi factoryState */
export const useDeepUi = create<{ min: boolean }>(() => ({ min: false }));

const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
/** nhãn song ngữ "vi / en" của lựa chọn → đúng ngôn ngữ */
const optLabel = (label: string, lang: Lang) => (label.includes(" / ") ? (label.split(" / ")[lang === "vi" ? 0 : 1] ?? label) : label);
const fmtV = (v: number, lang: Lang) => (Math.round(v * 100) / 100).toString().replace(".", lang === "vi" ? "," : ".");

export function DeepCard({ spec, T, lang }: { spec: Level2; T: Tx; lang: Lang }) {
  const d = spec.deep;
  const answers = useFactory((s) => s.deepAnswers);
  const best = useFactory((s) => s.progress[spec.id]?.best);
  const quiz = d.kind === "quiz" ? (d.quiz ?? []) : [];
  const firstOpen = Math.max(0, quiz.findIndex((q) => !answers[q.id]));
  const [cur, setCur] = useState(firstOpen);
  const [dirn, setDirn] = useState<1 | -1>(1);
  const [full, setFull] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const txt = useRef<HTMLParagraphElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const clamped = useFitText(txt, `${d.goal[lang]}|${full ? 1 : 0}`, full ? 12 : 12.5, full ? 17 : 16);
  const timer = useRef(0);
  const done = quiz.filter((q) => answers[q.id]).length;
  const ready = d.kind !== "quiz" || done === quiz.length;
  /** tiêu điểm đang trong thẻ (tay cầm / bàn phím) lúc chọn → sau khi sang câu mới đưa tiêu điểm vào đáp án đầu (nút cũ đã bị thay) */
  const keepFocus = useRef(false);
  useEffect(() => {
    if (!keepFocus.current) return;
    keepFocus.current = false;
    const el = root.current?.querySelector<HTMLElement>("[data-padfirst]") ?? root.current?.querySelector<HTMLElement>(".w-qc__opt");
    el?.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
  }, [cur, ready]);
  useEffect(() => {
    sfx.uiOpen();
    return () => window.clearTimeout(timer.current);
  }, []);
  const q = quiz[Math.min(cur, quiz.length - 1)];
  const go = (i: number) => {
    if (i < 0 || i >= quiz.length || i === cur) return;
    setDirn(i > cur ? 1 : -1);
    setCur(i);
    sfx.click();
  };
  const pick = (qid: string, oid: string) => {
    keepFocus.current = !!root.current?.contains(document.activeElement);
    const next = { ...answers, [qid]: oid };
    useFactory.setState({ deepAnswers: next });
    setFlash(`${qid}:${oid}`);
    sfx.press();
    const left = quiz.findIndex((x, i) => i > cur && !next[x.id]);
    const anyLeft = left >= 0 ? left : quiz.findIndex((x) => !next[x.id]);
    if (anyLeft < 0) sfx.chime(2);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => {
        setFlash(null);
        if (anyLeft >= 0) {
          setDirn(anyLeft > cur ? 1 : -1);
          setCur(anyLeft);
        }
      },
      reduced() ? 60 : 420,
    );
  };
  const [out, setOut] = useState(false);
  const minimize = () => {
    if (out) return;
    setOut(true);
    sfx.uiBack();
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => useDeepUi.setState({ min: true }), reduced() ? 0 : 200);
  };
  const axes = d.kind === "bests" ? AXIS_ORDER.filter((k) => typeof best?.[k] === "number").slice(0, 4) : [];
  return (
    <div
      ref={root}
      data-padnav
      data-label-avoid
      className={`w-qc w-dq w-fc__card--q ${full ? "is-full" : ""} ${ready ? "is-ready" : ""} ${out ? "is-out" : ""}`}
      role="dialog"
      data-nonmodal
      aria-label={d.label[lang]}
      style={{ "--n": q?.options.length ?? 0, "--cols": Math.min(4, q?.options.length ?? 1) } as CSSProperties}
    >
      <div className="w-qc__brief">
        <header className="w-qc__head">
          <span className="w-qc__tag w-dq__tag">
            <GraduationCap size={14} aria-hidden />
            {T("Bài Sâu", "Deep task")}
          </span>
          {quiz.length > 0 && (
            <span className="w-dq__pips" aria-label={`${done}/${quiz.length}`}>
              {quiz.map((x, i) => (
                <i key={x.id} className={`${answers[x.id] ? "on" : ""} ${i === cur ? "cur" : ""}`} />
              ))}
            </span>
          )}
        </header>
        <b className="w-dq__ttl">{d.label[lang]}</b>
        <p ref={txt} className="w-qc__q w-dq__goal" id="w-dq-goal">
          {d.goal[lang]}
        </p>
        {(clamped || full) && (
          <button
            type="button"
            className="w-qc__more"
            onClick={() => {
              setFull((f) => !f);
              sfx.click();
            }}
            aria-expanded={full}
            aria-controls="w-dq-goal"
          >
            {full ? T("◂ Về câu hỏi", "◂ Back to the questions") : T("Xem đề đầy đủ ▸", "Full task ▸")}
          </button>
        )}
      </div>
      <div className="w-dq__side">
        {q ? (
          <>
            <div className="w-dq__nav">
              <button type="button" className="w-dq__arr" onClick={() => go(cur - 1)} disabled={cur === 0} aria-label={T("Câu trước", "Previous question")}>
                <ChevronLeft size={18} />
              </button>
              <div key={q.id} className={`w-dq__q ${dirn < 0 ? "is-back" : ""}`} aria-live="polite">
                <small>
                  {T("Câu", "Q")} {cur + 1}/{quiz.length}
                </small>
                <span>{q.q[lang]}</span>
              </div>
              <button type="button" className="w-dq__arr" onClick={() => go(cur + 1)} disabled={cur >= quiz.length - 1} aria-label={T("Câu sau", "Next question")}>
                <ChevronRight size={18} />
              </button>
            </div>
            <div key={`o-${q.id}`} className="w-qc__opts w-dq__opts" role="group" aria-label={q.q[lang]}>
              {q.options.map((o, i) => (
                <button
                  key={o.id}
                  type="button"
                  data-padfirst={(!ready && i === 0) || undefined}
                  className={`w-qc__opt ${answers[q.id] === o.id ? "is-cur" : ""} ${flash === `${q.id}:${o.id}` ? "is-pick" : ""}`}
                  style={{ "--i": i } as CSSProperties}
                  onClick={() => pick(q.id, o.id)}
                  onPointerEnter={() => sfx.hover()}
                  aria-pressed={answers[q.id] === o.id}
                >
                  <i className="w-qc__key" aria-hidden>
                    {"ABCDEF"[i]}
                  </i>
                  <b className="w-qc__val">{optLabel(o.label, lang)}</b>
                  {flash === `${q.id}:${o.id}` && <span className="w-qc__burst" aria-hidden />}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="w-dq__bests">
            <p>{T("Chấm theo kỷ lục từng trục ở hợp đồng chính.", "Graded on your per-axis bests from the main contract.")}</p>
            {axes.length > 0 ? (
              <ul>
                {axes.map((k) => (
                  <li key={k}>
                    <span>{AXES[k].name[lang]}</span>
                    <b>
                      {fmtV(best![k]!, lang)}
                      {AXES[k].unit[lang]}
                    </b>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="w-dq__dim">{T("Chưa có kỷ lục — chấm hợp đồng chính trước.", "No bests yet — grade the main contract first.")}</p>
            )}
          </div>
        )}
        <div className="w-dq__acts">
          <button type="button" className="w-dq__min" onClick={minimize} aria-label={T("Thu gọn — mở lại ở chip Bài Sâu (Esc)", "Collapse — reopen from the Deep chip (Esc)")} title={T("Thu gọn để xây tiếp (Esc)", "Collapse to keep building (Esc)")}>
            <ChevronDown size={20} />
          </button>
          <button type="button" className="w-dq__back" onClick={() => setMode("main")}>
            {T("◂ Hợp đồng chính", "◂ Main contract")}
          </button>
          <button type="button" className="w-dq__go" data-padfirst={ready || undefined} onClick={runDeep} disabled={!ready}>
            <span>{ready ? T("Kiểm chứng", "Verify") : `${done}/${quiz.length} ${T("câu", "answered")}`}</span>
            <ArrowRight size={17} aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}

/** chip trên dòng mục tiêu khi thẻ Sâu thu gọn */
export function DeepChip({ spec, T }: { spec: Level2; T: Tx }) {
  const answers = useFactory((s) => s.deepAnswers);
  const quiz = spec.deep.kind === "quiz" ? (spec.deep.quiz ?? []) : [];
  const done = quiz.filter((q) => answers[q.id]).length;
  return (
    <button
      type="button"
      className="w-fc__predchip is-open w-dq__chip"
      onClick={() => {
        useDeepUi.setState({ min: false });
        sfx.click();
      }}
    >
      <GraduationCap size={13} /> {T("Bài Sâu", "Deep task")}
      {quiz.length > 0 && <b>{` ${done}/${quiz.length}`}</b>} · {T("mở", "open")}
    </button>
  );
}
