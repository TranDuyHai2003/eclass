import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ClassDetail } from "@/actions/ranking-offline";
import { TREND } from "@/lib/ranking/offline-trend";
import { ExportClassButton } from "./ExportClassButton";
import { ScoreLine } from "./ScoreLine";
import { diem, PANEL, thayDoi, TREND_STYLE } from "./trend-style";

/** Một lớp: đường trung bình 8 đề, thẻ từng em, bảng 8 bài */
export function OfflineClassView({ data }: { data: ClassDetail }) {
  const { tests, students } = data;
  // Các thẻ dùng chung một trục để so được với nhau
  const min = Math.max(0, Math.floor(Math.min(8, ...students.flatMap((s) => s.points.map((p) => p.adjusted)))) - 1);
  const rows = [
    ["Học sinh", "Xu hướng", "Thay đổi", "Mức quen", ...tests.map((t, i) => `Bài ${i + 1}: ${t.title}`), "Đã nộp"],
    ...students.map((s) => [
      s.name,
      TREND_STYLE[s.trend].label,
      s.change === null ? null : Number(s.change.toFixed(1)) + 0,
      s.usual === null ? null : Number(s.usual.toFixed(1)),
      ...s.scores.map((x) => (x === "done" ? "Chờ chấm" : x)),
      `${s.scores.filter((x) => x !== null).length}/${tests.length}`,
    ]),
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <Link href="/ranking" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-[#324FD6] hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden /> Các lớp</Link>
        <ExportClassButton className={data.name} rows={rows} />
      </div>

      <section className={`${PANEL} p-4 sm:p-6`}>
        <h2 className="mb-4 text-base font-extrabold sm:text-lg">{data.name}: điểm trung bình {tests.length} đề</h2>
        {tests.some((t) => t.average !== null) ? (
          <ScoreLine
            axis
            min={0}
            height={180}
            color="#324FD6"
            label={`Điểm trung bình lớp: ${tests.map((t, i) => `bài ${i + 1} ${t.average === null ? "chưa có điểm" : diem(t.average)}`).join(", ")}`}
            points={tests.map((t, i) => ({ value: t.average, note: t.average === null ? `Bài ${i + 1}: chưa có điểm` : `${diem(t.average)} điểm, ${t.graded} em. Bài ${i + 1}: ${t.title}` }))}
          />
        ) : (
          <p className="text-sm text-[#5B678F]">Lớp chưa có điểm.</p>
        )}
      </section>

      <section aria-label="Từng em">
        <p className="mb-2 flex flex-wrap gap-x-4 text-sm text-[#5B678F]"><span>┄ mức quen</span><span>● {TREND.recent} bài mới</span><span>điểm đã trừ độ khó của đề</span></p>
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 xl:grid-cols-4">
          {students.map((s) => {
            const style = TREND_STYLE[s.trend];
            return (
              <li key={s.id} data-trend={s.trend} className={`${PANEL} min-w-0 p-3`}>
                <p className="line-clamp-2 min-h-10 text-sm font-bold leading-5 sm:min-h-5">{s.name}</p>
                <p className="mb-2 mt-1 flex items-baseline gap-1.5 text-xl font-extrabold tabular-nums">
                  <span style={{ color: style.color }} aria-hidden>{style.mark}</span>
                  {s.change !== null && (s.trend === "up" || s.trend === "down") ? <><span>{thayDoi(s.change)}</span><span className="sr-only">{style.label}</span></> : <span className="text-sm font-medium leading-7 text-[#5B678F]">{style.label}</span>}
                </p>
                {s.points.length > 0 ? (
                  <ScoreLine
                    min={min}
                    height={64}
                    usual={s.usual}
                    recent={s.trend === "few" ? 0 : TREND.recent}
                    color={style.color}
                    label={`Điểm của ${s.name}: ${s.points.map((p) => diem(p.adjusted)).join(", ")}`}
                    points={s.points.map((p) => ({ value: p.adjusted, note: `Điểm ${p.raw.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} · ${p.title}` }))}
                  />
                ) : (
                  <div style={{ height: 86 }} />
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className={`${PANEL} overflow-hidden p-3 sm:p-5`}>
        <h2 className="mb-3 text-base font-extrabold sm:text-lg">Bảng {tests.length} bài</h2>
        <table className="block w-full text-sm tabular-nums sm:table">
          <thead className="hidden sm:table-header-group">
            <tr className="text-[#5B678F]">
              <th scope="col" className="p-2 text-left font-bold">Học sinh</th>
              {tests.map((t, i) => (
                <th key={t.id} scope="col" className="p-2 text-center font-bold"><Link href={t.lessonId ? `/watch/${t.lessonId}/quiz` : `/tests/${t.id}`} title={t.title} className="hover:underline">Bài {i + 1}</Link></th>
              ))}
              <th scope="col" className="p-2 text-right font-bold">Đã nộp</th>
            </tr>
          </thead>
          {/* Điện thoại: tên một dòng, các bài một dòng bên dưới */}
          <tbody className="block sm:table-row-group">
            {students.map((s) => (
              <tr key={s.id} className="flex flex-wrap border-t border-[#E6E9F5] py-2 sm:table-row sm:py-0">
                <th scope="row" className="pb-1.5 text-left font-bold max-sm:basis-[calc(100%-3rem)] sm:p-2">{s.name}</th>
                <td className="w-12 text-right text-[#5B678F] sm:hidden">{s.scores.filter((x) => x !== null).length}/{tests.length}</td>
                {s.scores.map((x, i) => (
                  <td key={tests[i].id} className="p-0.5 text-center max-sm:basis-[12.5%] sm:p-1">
                    <span title={`Bài ${i + 1}: ${tests[i].title}`} className={`block rounded-lg py-1.5 text-xs font-bold sm:text-sm ${x === null ? "border border-dashed border-[#9AA5C4] text-[#5B678F]" : "bg-[#EEF1FC]"}`}>
                      {x === null ? <><span aria-hidden>–</span><span className="sr-only">Chưa làm</span></> : x === "done" ? <><span aria-hidden>✓</span><span className="sr-only">Chờ chấm</span></> : x.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}
                    </span>
                  </td>
                ))}
                <td className="hidden p-2 text-right text-[#5B678F] sm:table-cell">{s.scores.filter((x) => x !== null).length}/{tests.length}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-[#5B678F]">– chưa làm · ✓ chờ chấm</p>
      </section>
    </div>
  );
}
