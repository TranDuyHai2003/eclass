"use client";
/**
 * Thẻ DỰ ĐOÁN kiểu game (UI lượt 2 — thay thẻ cũ phải cuộn mới thấy 4 đáp án trên điện thoại ngang).
 * Không bao giờ cuộn: đề co cỡ chữ theo khung (useFitText); nhỏ nhất vẫn dài → rút gọn + nút "Xem đề đầy đủ" (đề chiếm cả thẻ,
 * nút "Chọn đáp án" quay lại). Bố cục: máy tính — hộp thoại dưới giữa trên hotbar (đề trái, ô đáp án phải);
 * điện thoại ngang — dải ngang sát đáy (hotbar / cụm thao tác ẩn tạm), cảnh 3D phía trên vẫn thấy; điện thoại dọc — tấm dưới.
 * Phản hồi: vào trượt lên + ô đáp án bật lần lượt, rê sáng viền, nhấn lún, chốt = ô loé vàng + vòng toả + âm, rồi thẻ trượt xuống.
 * Đúng / sai của dự đoán chỉ lộ ra ở bàn thử / lượt chấm (thẻ này chỉ chốt lựa chọn).
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Lightbulb, X } from "lucide-react";
import type { Question } from "@/lib/world/factory/levels";
import { sfx } from "@/lib/world/sfx";
import { useFitText } from "./fitText";

type Tx = (vi: string, en: string) => string;
type Lang = "vi" | "en";

const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * nhãn đáp án số thập phân viết theo tiếng Việt ("1,5") → bản tiếng Anh dùng dấu chấm ("1.5") — chơi thử mù đợt 5, màn 25 bản en hiện
 * "1,5 / 2,5". Chỉ đổi nhãn CẢ chuỗi là một số có 1–2 chữ số thập phân (không đụng "3,600" kiểu nghìn của tiếng Anh); id giữ nguyên.
 */
export function optNum(label: string, lang: Lang): string {
  return lang === "en" ? label.replace(/^(\d+),(\d{1,2})$/, "$1.$2") : label;
}

export function QuestCard({ title, q, lang, cur, levelNo, onPick, onLater, T }: { title: string; q: Question; lang: Lang; cur?: string | null; levelNo?: number; onPick: (id: string) => void; onLater?: () => void; T: Tx }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const [out, setOut] = useState(false);
  const txt = useRef<HTMLParagraphElement>(null);
  const text = q.q[lang];
  const clamped = useFitText(txt, `${text}|${full ? 1 : 0}`, full ? 12 : 12.5, full ? 17 : 18);
  const timer = useRef(0);
  useEffect(() => {
    sfx.uiOpen();
    return () => window.clearTimeout(timer.current);
  }, []);
  const n = q.options.length;
  const choose = (id: string) => {
    if (picked) return;
    setPicked(id);
    sfx.press();
    sfx.chime(1);
    const r = reduced();
    timer.current = window.setTimeout(() => setOut(true), r ? 60 : 420);
    window.setTimeout(() => onPick(id), r ? 120 : 640);
  };
  const later = () => {
    if (!onLater || out) return;
    setOut(true);
    sfx.uiBack();
    timer.current = window.setTimeout(onLater, reduced() ? 0 : 200);
  };
  return (
    <div
      data-padnav
      data-label-avoid
      data-tut="predict"
      className={`w-qc w-fc__card--q ${full ? "is-full" : ""} ${picked ? "is-picked" : ""} ${out ? "is-out" : ""}`}
      role="dialog"
      data-nonmodal
      aria-label={title}
      style={{ "--n": n, "--cols": n === 4 ? 2 : Math.min(3, n) } as CSSProperties}
    >
      <div className="w-qc__brief">
        <header className="w-qc__head">
          <span className="w-qc__tag">
            <Lightbulb size={14} aria-hidden />
            {T("Dự đoán", "Predict")}
          </span>
          <span className="w-qc__sub">
            {levelNo ? `${T("Màn", "Level")} ${String(levelNo).padStart(2, "0")}` : ""}
            {/* điện thoại ngang: bỏ vế sau (trước: "MÀN 08 · TRƯỚC …" rút gọn ở 667 px) */}
            <span className="w-qc__subx">
              {levelNo ? " · " : ""}
              {T("trước khi chấm", "before grading")}
            </span>
          </span>
        </header>
        <p ref={txt} className="w-qc__q" id="w-qc-q">
          {text}
        </p>
        {(clamped || full) && (
          <button type="button" className="w-qc__more" onClick={() => {
              setFull((f) => !f);
              sfx.click();
            }} aria-expanded={full} aria-controls="w-qc-q">
            {full ? T("◂ Chọn đáp án", "◂ Back to answers") : T("Xem đề đầy đủ ▸", "Full question ▸")}
          </button>
        )}
      </div>
      <div className="w-qc__opts" role="group" aria-label={T("Các đáp án", "Answers")} aria-describedby="w-qc-q">
        {q.options.map((o, i) => (
          <button
            key={o.id}
            type="button"
            data-padfirst={i === 0 ? "" : undefined}
            className={`w-qc__opt ${cur === o.id ? "is-cur" : ""} ${picked === o.id ? "is-pick" : ""}`}
            style={{ "--i": i } as CSSProperties}
            onClick={() => choose(o.id)}
            onPointerEnter={() => !picked && sfx.hover()}
            disabled={!!picked && picked !== o.id}
            aria-pressed={cur === o.id || picked === o.id}
          >
            <i className="w-qc__key" aria-hidden>
              {"ABCDEF"[i]}
            </i>
            <b className="w-qc__val">{optNum(o.label, lang)}</b>
            {cur === o.id && !picked && <em className="w-qc__curmark">{T("đang chọn", "current")}</em>}
            {picked === o.id && <span className="w-qc__burst" aria-hidden />}
          </button>
        ))}
        <p className="w-qc__foot">{T("Chốt một con số. Bàn thử / lượt chấm sẽ cho biết đúng sai.", "Lock in a number. The bench / grading shows if you're right.")}</p>
      </div>
      {onLater && (
        <button type="button" className="w-qc__x" onClick={later} aria-label={T("Để sau (Esc)", "Later (Esc)")} title={T("Để sau — mở lại ở chip Dự đoán", "Later — reopen from the Predict chip")}>
          <X size={18} />
        </button>
      )}
    </div>
  );
}
