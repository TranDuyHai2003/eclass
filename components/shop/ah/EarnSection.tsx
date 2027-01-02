"use client";

import Link from "next/link";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { POINTS, homeworkXuOpen } from "@/lib/points/config";
import { levelsFor } from "@/lib/points/levels";
import type { HomeTodoItem } from "@/lib/home/student-home";
import type { RecentDone } from "../TasksModal";
import { fmt } from "./parts";
import { dueLabel } from "@/lib/due-label";

const fmtDue = (d: Date | string, now: number) => {
  const l = dueLabel(d, now);
  return l.overdue ? l.text : `Hạn nộp: ${l.text}`;
};

/** Mục "Nộp bài tập nhận xu" (canvas v2): danh sách bài chưa nộp / đã nộp + thang Cấp độ & danh hiệu */
export function EarnSection({ todo, todoTotal, recent, lifetimeEarned, level, gender }: { todo: HomeTodoItem[]; todoTotal: number; recent: RecentDone[]; lifetimeEarned: number; level: number; gender?: string | null }) {
  const [now] = useState(() => Date.now());
  const isLate = (t: HomeTodoItem) => !!t.dueDate && new Date(t.dueDate).getTime() < now;
  const more = todoTotal - todo.filter((t) => !isLate(t)).length;
  const row = "flex flex-wrap items-center gap-3 rounded-[18px] border-[2.5px] border-[#241e1a] bg-[#fffaf0] px-4 py-3.5 shadow-[0_3px_0_#241e1a]";
  return (
    <div className="flex flex-col gap-[18px]" data-testid="tasks-modal">
      <section className="ah-panel flex flex-col gap-3 p-5">
        {todo.length > 0 && <p className="font-bold text-[#6e4722]">Nộp trước hạn để nhận xu.</p>}
        {todo.length === 0 && (
          <div className={row}>
            <div className="flex-[1_1_220px]"><div className="ah-hand text-base font-bold">Không còn bài nào cần nộp!</div><div className="text-xs font-bold text-[#6e4722]">Vào khoá học để học bài mới nhé.</div></div>
            <Link href="/courses" className="ah-btn ah-cream h-[42px] px-[18px]">Mở khoá học</Link>
          </div>
        )}
        {todo.map((t, i) => {
          const overdue = isLate(t);
          return (
            <div key={`${t.lessonId}-${i}`} className={row}>
              <div className="min-w-0 flex-[1_1_220px]">
                <div className="ah-hand line-clamp-2 text-base font-bold">{t.title}</div>
                <div className="text-xs font-bold text-[#6e4722]">{t.dueDate ? fmtDue(t.dueDate, now) : "Không hạn nộp"}</div>
              </div>
              {t.xu && POINTS.homeworkSubmit > 0 && homeworkXuOpen() ? (
                <span className="font-black text-[#9e6b3f]">+{fmt(POINTS.homeworkSubmit)} xu</span>
              ) : (
                !overdue && POINTS.testSubmit > 0 && <span className="font-black text-[#9e6b3f]">+{fmt(POINTS.testSubmit)} xu{t.dueDate && POINTS.onTimeBonus > 0 ? ` · +${POINTS.onTimeBonus} đúng hạn` : ""}</span>
              )}
              <Link href={`/watch/${t.lessonId}`} className={cn("ah-btn h-[42px] px-[18px]", overdue ? "ah-cream" : "ah-gold")}>{overdue ? "Nộp muộn" : "Nộp ngay"}</Link>
            </div>
          );
        })}
        {more > 0 && <Link href="/courses" className="self-center py-2 text-sm font-bold text-[#6e4722] underline">Còn {more} bài nữa trong khoá học</Link>}
        {recent.length > 0 && (
          <div className="flex flex-col gap-3" data-testid="tasks-done">
            {recent.slice(0, 3).map((r) => (
              <div key={r.attemptId} className={row}>
                <div className="min-w-0 flex-[1_1_220px]">
                  <div className="ah-hand line-clamp-2 text-base font-bold">{r.title}</div>
                  <div className="text-xs font-bold text-[#6e4722]">{r.score !== null ? `Đã nộp · ${r.score.toFixed(r.score % 1 === 0 ? 0 : 1)} điểm` : "Đã nộp · chờ chấm"}</div>
                </div>
                <Link href={`/watch/${r.lessonId}`} className="ah-btn ah-mint h-[42px] px-[18px]">{r.score !== null ? "Đã duyệt" : "Đã nộp"}</Link>
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="ah-panel flex flex-col gap-3 p-5">
        <h2 className="ah-hand text-xl font-bold">Cấp độ &amp; danh hiệu</h2>
        <div className="text-[13px] font-bold text-[#6e4722]">Tổng xu tích lũy không bị giảm khi tiêu xu. Lên cấp càng cao càng mở khóa nhiều viền avatar và bảng tên.</div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
          {levelsFor(gender).map((l, i) => {
            const lv = i + 1;
            return (
              <div key={l.name} className={cn("flex flex-col gap-1.5 rounded-2xl border-[2.5px] border-[#241e1a] p-3.5", lv === level ? "bg-[#fff1c9] shadow-[0_4px_0_#241e1a]" : lv < level ? "bg-[#fffdf8]" : "bg-[#f2e8dc] opacity-80")}>
                <div className="flex justify-between text-xs font-black"><span>Lv.{lv}</span><span>{fmt(l.min)} xu</span></div>
                <div className="ah-hand text-[15px] font-bold">{l.name}</div>
                <div className="text-xs font-semibold leading-snug">{lv === level ? "Cấp hiện tại của bạn" : lv < level ? "Đã đạt" : `Còn ${fmt(l.min - lifetimeEarned)} xu tích lũy`}</div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
