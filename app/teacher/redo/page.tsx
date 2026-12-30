import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronDown, RotateCcw } from "lucide-react";
import { auth } from "@/auth";
import { cn } from "@/lib/utils";
import { LevelChip } from "@/components/redo/LevelChip";
import { ReasonMap } from "@/components/redo/ReasonMap";
import { LATEST, getRedoReport, redoClasses, type RedoQuestionRow, type RedoStudentRow, type Turnout } from "@/lib/redo/report";
import { vnDay } from "@/shared/vn-date";

export const dynamic = "force-dynamic";

const SHOW_QUESTIONS = 30;
/** Không ghi gì trên đường dẫn = bài mới nhất */
const ALL = "tat-ca";
const card = "min-w-0 rounded-3xl border-2 border-blue-100/80 bg-white p-4 shadow-[0_4px_0_0_#e3ecff] sm:p-5";
const th = "px-2 py-2 text-right text-xs font-bold text-slate-500 first:pl-0 first:text-left last:pr-0";
const td = "px-2 py-2.5 text-right text-base font-bold tabular-nums text-slate-700 first:pl-0 first:text-left last:pr-0";
const dm = (d: Date) => { const [, m, day] = vnDay(d).split("-"); return `${day}/${m}`; };
/** Số 0 để nhạt cho mắt dừng ở số cần xem */
const Num = ({ n, tone }: { n: number; tone?: string }) => <span className={n === 0 ? "text-slate-300" : tone}>{n}</span>;

/** Theo dõi học sinh làm lại câu sai (docs/ai-reviews/lam-lai-cau-sai/PLAN.md) */
export default async function TeacherRedoPage({ searchParams }: { searchParams: Promise<{ class?: string; test?: string }> }) {
  const session = await auth();
  if (!session || (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")) redirect("/login");
  const sp = await searchParams;
  const classes = await redoClasses();
  const classId = classes.find((c) => c.id === sp.class)?.id ?? null;
  const { testId, students, questions, first, errors, noted, unnoted, hit, tests, week, before } = await getRedoReport(classId, new Date(), sp.test === ALL ? null : typeof sp.test === "string" && sp.test ? sp.test : LATEST);
  const link = (c: string | null, t: string | null) => { const q = new URLSearchParams({ ...(c ? { class: c } : {}), ...(t ? { test: t } : {}) }).toString(); return `/teacher/redo${q ? `?${q}` : ""}`; };
  const hard = questions.filter((q) => q.stillWrong > 0);

  return (
    <div className="space-y-5">
      <header className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-400 text-amber-950"><RotateCcw className="h-5 w-5" /></span>
        <div className="min-w-0">
          <h1 className="text-xl font-black text-slate-900">Sổ lỗi học sinh</h1>
          <p className="text-sm font-semibold text-slate-500">Mở ra là bài mới nhất. Câu sai quay lại với em sau ba ngày.</p>
        </div>
      </header>

      <nav className="flex flex-wrap gap-2" aria-label="Chọn lớp">
        {[{ id: null, name: "Tất cả" }, ...classes].map((c) => (
          <Link key={c.id ?? "all"} href={link(c.id, null)} aria-current={c.id === classId ? "page" : undefined}
            className={cn("rounded-xl border-2 px-3 py-2 text-sm font-bold", c.id === classId ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-blue-300")}>{c.name}</Link>
        ))}
      </nav>

      {tests.length > 1 && (
        <nav className="flex flex-wrap items-center gap-2" aria-label="Chọn bài" data-testid="redo-tests">
          {[...tests, { id: null, title: "Mọi bài" }].map((t) => (
            <Link key={t.id ?? "all"} href={link(classId, t.id ?? ALL)} aria-current={t.id === testId ? "page" : undefined} title={t.title}
              className={cn("max-w-64 truncate rounded-lg border px-3 py-1.5 text-sm font-bold", t.id === testId ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600 hover:border-blue-300")}>{t.title}</Link>
          ))}
        </nav>
      )}

      {students.length === 0 ? (
        <p className={cn(card, "text-base font-semibold text-slate-600")}>Chưa có câu nào. Từ lúc bật tính năng, em nào nộp bài có câu sai sẽ hiện ở đây.</p>
      ) : (
        <>
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <div className="space-y-5">
          {first.length > 0 && (
            <section className={card} data-testid="redo-first">
              <h2 className="text-base font-black text-slate-900">Nên chữa trước</h2>
              <p className="text-sm font-semibold text-slate-500">Câu dễ, trung bình từ hai em sai trở lên. Bấm vào câu để xem các em chọn gì.</p>
              <ul className="mt-1 divide-y divide-slate-100">{first.slice(0, 5).map((q) => <FirstRow key={q.questionId} q={q} />)}</ul>
            </section>
          )}
          <section className={card} data-testid="redo-hard">
            <h2 className="text-base font-black text-slate-900">Câu nhiều em làm lại vẫn sai</h2>
            {hard.length === 0 ? <p className="mt-2 text-sm font-semibold text-slate-500">Chưa có câu nào làm lại mà vẫn sai.</p> : (
              <>
                <ul className="mt-2 divide-y divide-slate-100">{hard.slice(0, SHOW_QUESTIONS).map((q) => <QuestionRow key={q.questionId} q={q} />)}</ul>
                {hard.length > SHOW_QUESTIONS && <p className="pt-2 text-sm font-semibold text-slate-500">Còn {hard.length - SHOW_QUESTIONS} câu nữa.</p>}
              </>
            )}
          </section>
          </div>
          <section className={card} data-testid="redo-reasons">
            {errors.length === 0 ? <><h2 className="text-base font-black text-slate-900">Vì sao các em sai</h2><p className="mt-2 text-sm font-semibold text-slate-500">Chưa em nào ghi lý do.</p></> : (
              <ReasonMap key={`${classId} ${testId}`} who="Cả lớp" errors={errors.map(({ people, ...e }) => ({ ...e, hint: `${people.length} em`, rows: people.map((p) => ({ key: p.id, title: p.name, sub: p.count > 1 ? `${p.count} lần` : undefined, href: `/teacher/redo/${p.id}`, action: "Xem sổ" })) }))} />
            )}
            {(noted > 0 || unnoted > 0) && <p className="mt-3 text-sm font-semibold text-slate-500">Chỉ tính {noted} câu các em đã ghi lý do. {unnoted > 0 && `Còn ${unnoted} câu chưa ghi.`}</p>}
            {hit.asked > 0 && <p className="text-sm font-semibold text-slate-500" data-testid="redo-hit">Có {hit.asked} câu sai trùng đáp án bẫy. {hit.all ? `Các em đã trả lời gợi ý ở ${hit.all} câu, nhận đúng ${hit.yes} câu.` : "Chưa em nào trả lời gợi ý."}</p>}
          </section>
        </div>
        {(week.had > 0 || before.had > 0) && (
          <section className={cn(card, "grid gap-x-6 gap-y-3 sm:grid-cols-2")} data-testid="redo-turnout"><TurnoutLine label="7 ngày qua, tính mọi bài" t={week} /><TurnoutLine label="7 ngày trước đó, tính mọi bài" t={before} /></section>
        )}
          <section className={card} data-testid="redo-students">
            <h2 className="text-base font-black text-slate-900">Từng em</h2>
            <p className="text-sm font-semibold text-slate-500">Bấm vào tên để xem sổ lỗi của em. {testId ? "Chỉ tính bài đang chọn. " : ""}Một câu đã thử mà vẫn sai thì tới ngày lại được tính ở cả hai cột.</p>
            <div className="mt-1 overflow-x-auto">
              <table className="w-full min-w-[760px]">
                <thead><tr className="border-b border-slate-200"><th className={th}>Học sinh</th><th className={th}>Tới ngày</th><th className={th}>Chưa tới ngày</th><th className={th}>Đã thử, vẫn sai</th><th className={th}>Làm lại đúng</th><th className={th}>Nhầm lẫn</th><th className={th}>Lỗi nhiều nhất</th><th className={th}>Lần cuối</th></tr></thead>
                <tbody className="divide-y divide-slate-100">{students.map((s) => <StudentRow key={s.id} s={s} />)}</tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

/** Các em có thật sự làm lại không: để thầy quyết giữ hay bỏ tính năng */
function TurnoutLine({ label, t }: { label: string; t: Turnout }) {
  return (
    <p className="text-sm font-semibold text-slate-600">
      {label}
      <span className="block text-base font-black text-slate-900">{t.had === 0 ? "Chưa em nào có câu tới ngày" : `${t.tried} trên ${t.had} em có câu tới ngày đã làm lại`}</span>
      {t.tried > 0 && <span className="block">{t.right} em làm đúng ít nhất một câu</span>}
    </p>
  );
}

/** Câu dễ mà nhiều em sai; mở ra thấy các em sập bẫy nào */
function FirstRow({ q }: { q: RedoQuestionRow }) {
  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 py-2.5 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-x-2 text-base font-bold text-slate-900">{q.label} <LevelChip level={q.level} /></span><span className="block truncate text-sm font-semibold text-slate-500">{q.testTitle}</span></span>
          <span className="shrink-0 text-base font-black text-rose-600">{q.wrong} trên {Math.max(q.took, q.wrong)} em sai</span>
          <ChevronDown className="h-5 w-5 shrink-0 text-slate-500 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="mb-3 rounded-2xl bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700">
          <ul className="space-y-1.5">
            {q.picks.slice(0, 5).map((p) => <li key={p.text}><b className="font-black text-slate-900">{p.count} em {p.text}.</b>{p.why && <> Có thể do {p.why}{p.yes > 0 && ` (${p.yes} em nhận đúng)`}.</>}</li>)}
            {q.picks.length > 5 && <li>Còn {q.picks.length - 5} kiểu trả lời khác, tổng {q.picks.slice(5).reduce((n, p) => n + p.count, 0)} lượt.</li>}
          </ul>
          {q.href && <Link href={q.href} className="inline-block py-1.5 font-bold text-blue-700 hover:underline">Xem bài các em</Link>}
        </div>
      </details>
    </li>
  );
}

function QuestionRow({ q }: { q: RedoQuestionRow }) {
  const body = (
    <>
      <span className="min-w-0 basis-full sm:flex-1 sm:basis-0">
        <span className="flex flex-wrap items-center gap-x-2 text-base font-bold text-slate-900">{q.label} <LevelChip level={q.level} /></span>
        <span className="block truncate text-sm font-semibold text-slate-500">{q.testTitle}</span>
      </span>
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 sm:block sm:shrink-0 sm:text-right">
        <span className="block text-base font-black text-rose-600">{q.stillWrong} em thử lại vẫn sai</span>
        <span className="block text-sm font-semibold text-slate-500">{q.done} em thử lại đúng{q.untried > 0 && `, ${q.untried} em chưa thử`}</span>
      </span>
    </>
  );
  return <li>{q.href ? <Link href={q.href} className="flex flex-wrap items-center gap-x-3 py-2.5 hover:bg-blue-50/60 sm:flex-nowrap">{body}</Link> : <div className="flex flex-wrap items-center gap-x-3 py-2.5 sm:flex-nowrap">{body}</div>}</li>;
}

function StudentRow({ s }: { s: RedoStudentRow }) {
  return (
    <tr>
      <td className={cn(td, "whitespace-nowrap text-slate-900")}><Link href={`/teacher/redo/${s.id}`} className="text-blue-700 hover:underline">{s.name}</Link></td>
      <td className={td}><Num n={s.due} tone="text-amber-700" /></td>
      <td className={td}><Num n={s.waiting} /></td>
      <td className={td}><Num n={s.stillWrong} tone="text-rose-600" /></td>
      <td className={td}><Num n={s.done} tone="text-emerald-700" /></td>
      <td className={td}><Num n={s.selfClosed} /></td>
      <td className={cn(td, "min-w-44 text-sm")}>{s.topReason ? `${s.topReason.label} (${s.topReason.count})` : <span className="font-semibold text-slate-400">Chưa ghi lỗi nào lặp lại</span>}</td>
      <td className={cn(td, "whitespace-nowrap text-sm")}>{s.lastAt ? dm(s.lastAt) : <span className="font-semibold text-slate-400">Chưa làm</span>}</td>
    </tr>
  );
}
