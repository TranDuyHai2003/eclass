"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Clapperboard, Flag, Loader2, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { flagAiLogAction } from "@/actions/ai-stats";
import type { AiStats } from "@/lib/ai/stats";
import { fmtSec, watchHref } from "@/components/ai/ask-ui";
import { formatVnDateTime } from "@/shared/vn-date";

const Stat = ({ label, value, hint, tone }: { label: string; value: number | string; hint?: string; tone?: "warn" | "ok" }) => (
  <div className={cn("rounded-2xl border p-4 bg-white", tone === "warn" ? "border-amber-200 bg-amber-50/50" : "border-blue-100")}>
    <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</div>
    <div className={cn("text-2xl font-black mt-1", tone === "warn" ? "text-amber-700" : "text-slate-800")}>{value}</div>
    {hint && <div className="text-[11px] text-slate-500 mt-0.5">{hint}</div>}
  </div>
);

/** Trang /teacher/ai-stats: tổng quan, câu hỏi nhiều, đoạn bấm nhiều, log gần nhất + nút "gợi ý sai" */
export function AiStatsView({ stats, classes, enabled, hasKey, dailyLimit }: { stats: AiStats; classes: { id: string; name: string }[]; enabled: boolean; hasKey: boolean; dailyLimit: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [flags, setFlags] = useState<Record<string, boolean>>(() => Object.fromEntries(stats.recent.map((r) => [r.id, r.flagged])));
  const [busyId, setBusyId] = useState<string | null>(null);
  const t = stats.totals;
  const hrefFor = (days: number, classId: string | null) => `/teacher/ai-stats?days=${days}${classId ? `&classId=${encodeURIComponent(classId)}` : ""}`;

  function toggleFlag(id: string) {
    const next = !flags[id];
    setBusyId(id);
    startTransition(async () => {
      const r = await flagAiLogAction(id, next);
      setBusyId(null);
      if (!r.success) {
        toast.error(r.error);
        return;
      }
      setFlags((f) => ({ ...f, [id]: next }));
      toast.success(next ? "Đã đánh dấu gợi ý sai." : "Đã bỏ đánh dấu.");
    });
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-300" data-testid="ai-stats">
      <div className="bg-white p-6 sm:p-8 rounded-[2.5rem] border border-blue-100 shadow-sm flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-md">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-slate-800">Trợ lý AI — thống kê</h1>
            <p className="text-slate-500 font-bold uppercase tracking-widest text-xs">Học sinh hỏi gì, xem đoạn nào, AI thiếu video dạng nào</p>
          </div>
        </div>
        {!enabled && (
          <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 font-semibold">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>
              {hasKey ? "Trợ lý AI đang tắt trong Cấu hình hệ thống — học sinh chỉ xem được đoạn video thầy đã nối sẵn." : "Chưa có khoá GEMINI_API_KEY trên máy chủ — AI chưa chạy, chỉ còn đường tắt câu ↔ đoạn video."}
            </span>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-bold text-slate-600">Khoảng:</span>
          {[7, 30].map((d) => (
            <Link key={d} href={hrefFor(d, stats.classId)} className={cn("rounded-full px-3 py-1 font-bold border", stats.days === d ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200 hover:border-blue-300")}>
              {d} ngày
            </Link>
          ))}
          <span className="font-bold text-slate-600 sm:ml-3">Lớp:</span>
          <select
            value={stats.classId ?? ""}
            onChange={(e) => router.push(hrefFor(stats.days, e.target.value || null))}
            className="rounded-xl border border-slate-200 px-3 py-1.5 font-bold text-slate-700 bg-white"
            data-testid="ai-stats-class"
          >
            <option value="">Tất cả lớp</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <span className="ml-auto text-xs text-slate-500 font-semibold">Hạn mức {dailyLimit} lượt AI / học sinh / ngày</span>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Lượt hỏi" value={t.asks} hint={`${t.students} học sinh`} />
        <Stat label="Gọi AI" value={t.aiCalls} hint={`${t.mapHits} lượt nối sẵn (0 đ) · ${t.tokens.toLocaleString("vi-VN")} token`} />
        <Stat label="AI không tìm thấy" value={t.notFound} hint="dạng này chưa có đoạn video" tone={t.notFound > 0 ? "warn" : undefined} />
        <Stat label="Bấm xem video" value={t.clicks} hint={`${t.errors} lượt lỗi · ${t.flagged} gợi ý sai`} />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <section className="bg-white rounded-3xl border border-blue-100 p-5 space-y-3">
          <h2 className="font-black text-slate-800 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-500" /> Câu được hỏi nhiều
          </h2>
          {stats.topQuestions.length === 0 ? (
            <p className="text-sm text-slate-500">Chưa có lượt hỏi từ nút cạnh câu.</p>
          ) : (
            <ol className="space-y-1.5 text-sm" data-testid="ai-top-questions">
              {stats.topQuestions.map((q, i) => (
                <li key={q.questionId} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
                  <span className="w-5 text-slate-400 font-black">{i + 1}</span>
                  <span className="flex-1 min-w-0">
                    <span className="font-bold text-slate-800">{q.label}</span>
                    <span className="text-slate-500"> · {q.testTitle}</span>
                  </span>
                  <span className="font-black text-indigo-600 shrink-0">{q.count} lượt</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className="bg-white rounded-3xl border border-blue-100 p-5 space-y-3">
          <h2 className="font-black text-slate-800 flex items-center gap-2">
            <Clapperboard className="w-4 h-4 text-blue-500" /> Đoạn video được bấm nhiều
          </h2>
          {stats.topSegments.length === 0 ? (
            <p className="text-sm text-slate-500">Chưa có lượt bấm thẻ video.</p>
          ) : (
            <ol className="space-y-1.5 text-sm" data-testid="ai-top-segments">
              {stats.topSegments.map((s, i) => (
                <li key={s.segmentId} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
                  <span className="w-5 text-slate-400 font-black">{i + 1}</span>
                  <Link href={watchHref(s)} className="flex-1 min-w-0 hover:text-blue-700">
                    <span className="font-bold text-slate-800">{s.title}</span>
                    <span className="text-slate-500">
                      {" "}
                      · {s.lessonTitle} · phút {fmtSec(s.startSec)}
                    </span>
                  </Link>
                  <span className="font-black text-blue-600 shrink-0">{s.count} lượt</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <section className="bg-white rounded-3xl border border-blue-100 p-5 space-y-3">
        <h2 className="font-black text-slate-800">Lượt hỏi gần nhất</h2>
        {stats.recent.length === 0 ? (
          <p className="text-sm text-slate-500">Chưa có lượt hỏi nào trong khoảng này.</p>
        ) : (
          // Điện thoại: mỗi lượt là một thẻ dọc (bảng 5 cột không đủ chỗ → chữ vỡ từng từ); từ 640 px trở lên mới là bảng
          <div className="sm:overflow-x-auto">
            <table className="block sm:table w-full text-sm" data-testid="ai-recent">
              <thead className="hidden sm:table-header-group">
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500 border-b">
                  <th className="py-2 pr-3">Lúc</th>
                  <th className="py-2 pr-3">Học sinh</th>
                  <th className="py-2 pr-3">Hỏi</th>
                  <th className="py-2 pr-3">AI trả lời / đoạn video</th>
                  <th className="py-2 pr-3 text-right">Đánh dấu</th>
                </tr>
              </thead>
              <tbody className="block sm:table-row-group space-y-2 sm:space-y-0">
                {stats.recent.map((r) => (
                  <tr
                    key={r.id}
                    className={cn(
                      "block sm:table-row rounded-2xl border border-slate-100 p-3 space-y-1.5 sm:space-y-0 sm:p-0 sm:rounded-none sm:border-0 sm:border-b sm:border-slate-100 align-top",
                      flags[r.id] && "bg-rose-50/60 border-rose-100",
                    )}
                    data-testid="ai-log-row"
                  >
                    <td className="block sm:table-cell sm:py-2 sm:pr-3 whitespace-nowrap text-[11px] sm:text-sm text-slate-500">{formatVnDateTime(r.at)}</td>
                    <td className="block sm:table-cell sm:py-2 sm:pr-3">
                      <span className="font-bold text-slate-800 sm:block">{r.student}</span>
                      {r.className && <span className="text-[11px] text-slate-500 sm:block">
                          <span className="sm:hidden"> · </span>
                          {r.className}
                        </span>}
                    </td>
                    <td className="block sm:table-cell sm:py-2 sm:pr-3 sm:max-w-[260px]">
                      {r.question && (
                        <div className="text-[11px] font-bold text-indigo-600">
                          {r.question.label} · {r.question.testTitle}
                        </div>
                      )}
                      {r.inputText && <div className="text-slate-700 line-clamp-3 break-words">{r.inputText}</div>}
                      {!r.question && !r.inputText && <span className="text-slate-400">(ảnh)</span>}
                      {r.question && !r.inputText && r.usedAi && <div className="text-[11px] text-slate-400">xin gợi ý hướng giải</div>}
                    </td>
                    <td className="block sm:table-cell sm:py-2 sm:pr-3 sm:max-w-[360px]">
                      {!r.ok ? (
                        <span className="text-rose-600 font-semibold">Lỗi: {r.error || "?"}</span>
                      ) : (
                        <>
                          {r.videos.length === 0 && r.usedAi && <span className="text-amber-700 font-semibold">Không tìm thấy đoạn phù hợp</span>}
                          {r.videos.map((v) => (
                            <div key={v.segmentId} className={cn("text-[12px]", r.clickedId === v.segmentId ? "font-bold text-blue-700" : "text-slate-600")}>
                              <Clapperboard className="inline w-3 h-3 mr-1" />
                              {v.title} · {v.lessonTitle} · {fmtSec(v.startSec)}
                              {r.clickedId === v.segmentId && " (đã bấm)"}
                            </div>
                          ))}
                          {r.answer && <div className="text-[12px] text-slate-500 line-clamp-2 mt-0.5 break-words">{r.answer}</div>}
                          <div className="text-[10px] text-slate-400 mt-0.5">{r.usedAi ? `AI · ${r.tokens ?? 0} token` : "nối sẵn, 0 đ"}</div>
                        </>
                      )}
                    </td>
                    <td className="block sm:table-cell pt-1 sm:py-2 sm:pr-1 sm:text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleFlag(r.id)}
                        disabled={pending && busyId === r.id}
                        data-testid="ai-flag-btn"
                        className={cn(
                          "inline-flex items-center gap-1 rounded-lg border px-2.5 py-2 sm:px-2 sm:py-1 text-[11px] font-black",
                          flags[r.id] ? "bg-rose-600 text-white border-rose-600" : "bg-white text-slate-600 border-slate-200 hover:border-rose-300",
                        )}
                      >
                        {pending && busyId === r.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Flag className="w-3 h-3" />}
                        {flags[r.id] ? "Gợi ý sai" : "Đánh dấu sai"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
