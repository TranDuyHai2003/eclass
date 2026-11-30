"use client";
/**
 * Bảng giáo viên tối thiểu (Giai đoạn 2 · B3 — lib/world/factory/teacher.ts). Không cần DB: trao đổi bằng MÃ CHUỖI.
 *  • "Của em": học sinh nhập tên → mã báo cáo tiến độ (sao, đạt / tối ưu / hiểu / sâu, kỷ lục) để gửi giáo viên.
 *  • "Lớp": giáo viên dán nhiều mã (mỗi dòng một mã) → bảng theo màn: thử / đạt / sao / số lời giải khác nhau / kỷ lục; tải CSV.
 *  • "Giao màn": giáo viên chọn màn GIAO / KHOÁ (+ mở tất cả) → mã kế hoạch; học sinh dán mã → áp dụng (lưu cục bộ), bộ chọn màn tôn trọng.
 */
import { useMemo, useState } from "react";
import { create } from "zustand";
import { ORDER } from "@/lib/world/factory/levels2";
import { classSummary, decodePlan, decodeReport, encodePlan, encodeReport, makeReport, summaryCsv, type StudentReport, type TeacherPlan } from "@/lib/world/factory/teacher";
import { specOf, useFactory } from "./factoryState";

const PLAN_KEY = "world.factory.plan";
const NAME_KEY = "world.factory.name";
function loadPlan(): TeacherPlan | null {
  try {
    return decodePlan(localStorage.getItem(PLAN_KEY) ?? "");
  } catch {
    return null;
  }
}
/** kế hoạch giáo viên đang áp dụng (cục bộ) */
export const usePlan = create<{ plan: TeacherPlan | null }>(() => ({ plan: typeof window === "undefined" ? null : loadPlan() }));
export function applyPlan(p: TeacherPlan | null) {
  try {
    if (p) localStorage.setItem(PLAN_KEY, encodePlan(p));
    else localStorage.removeItem(PLAN_KEY);
  } catch {
    // trình duyệt chặn lưu → vẫn áp dụng trong phiên
  }
  usePlan.setState({ plan: p });
}

type Tab = "me" | "class" | "plan";

export function TeacherPanel({ lang, onClose }: { lang: "vi" | "en"; onClose: () => void }) {
  const T = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const [tab, setTab] = useState<Tab>("me");
  return (
    <div className="w-fc__card w-fc__glass w-fc__teacher" role="dialog" aria-label={T("Bảng giáo viên", "Teacher board")}>
      <h3>
        {T("Bảng giáo viên", "Teacher board")}
        <button type="button" onClick={onClose} aria-label={T("Đóng", "Close")}>
          ✕
        </button>
      </h3>
      <div className="w-fc__cfg" role="tablist">
        {(
          [
            ["me", T("Của em", "Mine")],
            ["class", T("Lớp", "Class")],
            ["plan", T("Giao màn", "Assign")],
          ] as [Tab, string][]
        ).map(([id, t]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`w-fc__chip ${tab === id ? "is-on" : ""}`} onClick={() => setTab(id)}>
            {t}
          </button>
        ))}
      </div>
      {tab === "me" ? <Mine T={T} /> : tab === "class" ? <ClassView T={T} lang={lang} /> : <PlanView T={T} lang={lang} />}
    </div>
  );
}

type Tx = (vi: string, en: string) => string;

function Mine({ T }: { T: Tx }) {
  const stars = useFactory((s) => s.stars);
  const progress = useFactory((s) => s.progress);
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem(NAME_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const code = useMemo(() => (name.trim() ? encodeReport(makeReport(name, stars, progress as never)) : ""), [name, stars, progress]);
  const [planCode, setPlanCode] = useState("");
  const plan = usePlan((s) => s.plan);
  return (
    <div className="w-fc__teacher-body">
      <label>
        {T("Tên em", "Your name")}{" "}
        <input
          value={name}
          maxLength={40}
          onChange={(e) => {
            setName(e.target.value);
            try {
              localStorage.setItem(NAME_KEY, e.target.value);
            } catch {
              // bỏ qua
            }
          }}
        />
      </label>
      <p>{T("Mã tiến độ — sao chép rồi gửi giáo viên:", "Progress code — copy and send to your teacher:")}</p>
      <textarea readOnly value={code} rows={3} onFocus={(e) => e.currentTarget.select()} aria-label={T("Mã tiến độ", "Progress code")} />
      <p>{T("Mã kế hoạch của giáo viên (giao / khoá màn):", "Your teacher's plan code (assign / lock levels):")}</p>
      <textarea value={planCode} rows={2} onChange={(e) => setPlanCode(e.target.value)} aria-label={T("Mã kế hoạch", "Plan code")} />
      <div className="w-fc__cfg">
        <button
          type="button"
          className="w-fc__chip"
          onClick={() => {
            const p = decodePlan(planCode);
            if (p) applyPlan(p);
          }}
        >
          {T("Áp dụng", "Apply")}
        </button>
        {plan && (
          <button type="button" className="w-fc__chip" onClick={() => applyPlan(null)}>
            {T("Bỏ kế hoạch", "Clear plan")} · {plan.title || "—"}
          </button>
        )}
      </div>
    </div>
  );
}

function ClassView({ T, lang }: { T: Tx; lang: "vi" | "en" }) {
  const [raw, setRaw] = useState("");
  const reps = useMemo(() => raw.split(/\s+/).map(decodeReport).filter((r): r is StudentReport => !!r), [raw]);
  const sum = useMemo(() => classSummary(reps, ORDER), [reps]);
  const names = Object.fromEntries(ORDER.map((id) => [id, specOf(id)?.name[lang] ?? id]));
  return (
    <div className="w-fc__teacher-body">
      <p>{T("Dán mã tiến độ của học sinh (mỗi dòng một mã):", "Paste students' progress codes (one per line):")}</p>
      <textarea value={raw} rows={4} onChange={(e) => setRaw(e.target.value)} aria-label={T("Mã tiến độ của lớp", "Class progress codes")} />
      <p>
        {T(`${sum.students} học sinh`, `${sum.students} students`)}
        {sum.students > 0 && (
          <button
            type="button"
            className="w-fc__chip"
            onClick={() => {
              const blob = new Blob([summaryCsv(sum, names)], { type: "text/csv" });
              const a = document.createElement("a");
              a.href = URL.createObjectURL(blob);
              a.download = "factory-class.csv";
              a.click();
              URL.revokeObjectURL(a.href);
            }}
          >
            CSV
          </button>
        )}
      </p>
      {sum.students > 0 && (
        <div className="w-fc__teacher-table" role="table">
          <div role="row">
            <b>{T("Màn", "Level")}</b>
            <b>{T("Thử / đạt", "Tried / passed")}</b>
            <b>★0–3</b>
            <b>{T("Lời giải ≠", "Distinct")}</b>
            <b>{T("C · F tốt nhất", "Best C · F")}</b>
          </div>
          {sum.rows
            .filter((r) => r.tried > 0)
            .map((r) => (
              <div role="row" key={r.id}>
                <span>
                  {specOf(r.id)?.n}. {names[r.id]}
                </span>
                <span>
                  {r.tried} / {r.passed}
                </span>
                <span>{r.starHist.join(" · ")}</span>
                <span>{r.structures}</span>
                <span>
                  {r.bestCost ?? "—"} · {r.bestFoot ?? "—"}
                </span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

function PlanView({ T, lang }: { T: Tx; lang: "vi" | "en" }) {
  const [title, setTitle] = useState("");
  const [assigned, setAssigned] = useState<string[]>([]);
  const [locked, setLocked] = useState<string[]>([]);
  const [openAll, setOpenAll] = useState(false);
  const code = encodePlan({ v: 1, title, assigned, locked, openAll });
  const tog = (l: string[], set: (v: string[]) => void, id: string) => set(l.includes(id) ? l.filter((x) => x !== id) : [...l, id]);
  return (
    <div className="w-fc__teacher-body">
      <label>
        {T("Tên kế hoạch", "Plan title")} <input value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label>
        <input type="checkbox" checked={openAll} onChange={(e) => setOpenAll(e.target.checked)} /> {T("Mở mọi màn (không cần theo thứ tự)", "Open every level (no order required)")}
      </label>
      <div className="w-fc__teacher-table" role="table">
        <div role="row">
          <b>{T("Màn", "Level")}</b>
          <b>{T("Giao", "Assign")}</b>
          <b>{T("Khoá", "Lock")}</b>
        </div>
        {ORDER.map((id) => (
          <div role="row" key={id}>
            <span>
              {specOf(id)?.n}. {specOf(id)?.name[lang]}
            </span>
            <input type="checkbox" checked={assigned.includes(id)} onChange={() => tog(assigned, setAssigned, id)} aria-label={T("Giao", "Assign")} />
            <input type="checkbox" checked={locked.includes(id)} onChange={() => tog(locked, setLocked, id)} aria-label={T("Khoá", "Lock")} />
          </div>
        ))}
      </div>
      <p>{T("Mã kế hoạch — gửi học sinh (họ dán ở thẻ \"Của em\"):", "Plan code — send to students (they paste it under \"Mine\"):")}</p>
      <textarea readOnly value={code} rows={2} onFocus={(e) => e.currentTarget.select()} aria-label={T("Mã kế hoạch", "Plan code")} />
    </div>
  );
}
