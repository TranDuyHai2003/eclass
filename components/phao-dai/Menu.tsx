"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { DIFFICULTIES, type Difficulty } from "@/lib/phao-dai/config";
import type { Grade, Topic } from "@/lib/phao-dai/questions";
import { loadBest, type Setup } from "./storage";

const GRADES: Grade[] = [10, 11, 12];
const DIFF_NOTE: Record<Difficulty, string> = {
  easy: "Quái yếu, nhiều mạng — thắng được cả khi chưa trả lời câu nào",
  normal: "Cần Pha Lê từ câu hỏi để nâng tháp mới qua được trùm",
  hard: "Quái trâu, ít mạng, ít giờ — phải trả lời đúng nhiều",
};

/** Màn chọn chủ đề (theo lớp) + độ khó */
export function Menu({ topics, setup, onStart }: { topics: Topic[]; setup: Setup; onStart: (s: Setup) => void }) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(setup.topics));
  const [difficulty, setDifficulty] = useState<Difficulty>(setup.difficulty);
  const best = useMemo(() => loadBest(), []);
  const byGrade = (g: Grade) => topics.filter((t) => t.grade === g);

  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const toggleGrade = (g: Grade) =>
    setPicked((s) => {
      const ids = byGrade(g).map((t) => t.id);
      const all = ids.every((id) => s.has(id));
      const n = new Set(s);
      for (const id of ids) {
        if (all) n.delete(id);
        else n.add(id);
      }
      return n;
    });

  return (
    <div className="min-h-dvh bg-[radial-gradient(ellipse_at_top,#36508a_0%,#1b2a4a_55%,#111a30_100%)] px-4 pb-10 pt-6 text-slate-100">
      <div className="mx-auto max-w-4xl">
        <Link href="/" className="text-sm text-sky-200/80 hover:text-white">
          ← Trang chủ
        </Link>
        <header className="mt-3 flex items-center gap-4">
          <div aria-hidden className="h-14 w-10 shrink-0 rotate-0 bg-gradient-to-b from-cyan-200 via-sky-400 to-violet-500 shadow-[0_0_24px_#7dd3fc] [clip-path:polygon(50%_0,100%_35%,50%_100%,0_35%)]" />
          <div>
            <h1 className="font-serif text-3xl font-black tracking-wide text-amber-200 drop-shadow sm:text-4xl">Pháo Đài Pha Lê</h1>
            <p className="text-sm text-slate-300 sm:text-base">Xây tháp chặn quái. Trả lời đúng câu Toán để có Pha Lê nâng cấp tháp.</p>
          </div>
        </header>

        <section className="mt-6 rounded-2xl border border-amber-200/20 bg-slate-900/50 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold text-amber-100">1. Chọn chủ đề câu hỏi</h2>
            <span className="text-sm text-slate-400">{picked.size ? `Đã chọn ${picked.size} chủ đề` : "Chưa chọn → hỏi tất cả chủ đề"}</span>
          </div>
          <div className="mt-3 grid gap-4 md:grid-cols-3">
            {GRADES.map((g) => {
              const list = byGrade(g);
              const all = list.every((t) => picked.has(t.id));
              return (
                <div key={g}>
                  <button type="button" onClick={() => toggleGrade(g)} className="mb-2 text-sm font-semibold text-sky-200 hover:text-white">
                    Lớp {g} · {all ? "bỏ chọn cả lớp" : "chọn cả lớp"}
                  </button>
                  <div className="flex flex-wrap gap-2">
                    {list.map((t) => {
                      const on = picked.has(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          aria-pressed={on}
                          data-topic={t.id}
                          onClick={() => toggle(t.id)}
                          className={`rounded-full border px-3 py-1.5 text-left text-sm transition ${on ? "border-amber-300 bg-amber-300 font-semibold text-slate-900" : "border-slate-500 bg-slate-800/70 text-slate-200 hover:border-amber-200"}`}
                        >
                          {t.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="mt-4 rounded-2xl border border-amber-200/20 bg-slate-900/50 p-4">
          <h2 className="text-lg font-bold text-amber-100">2. Độ khó</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {(Object.keys(DIFFICULTIES) as Difficulty[]).map((d) => {
              const def = DIFFICULTIES[d];
              const b = best[d];
              const on = d === difficulty;
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setDifficulty(d)}
                  className={`rounded-xl border-2 p-3 text-left transition ${on ? "border-amber-300 bg-amber-300/15" : "border-slate-600 bg-slate-800/60 hover:border-slate-400"}`}
                >
                  <div className="text-lg font-black text-white">{def.name}</div>
                  <div className="mt-1 text-xs text-slate-300">
                    {def.lives} mạng · {def.answerTime} giây mỗi câu
                  </div>
                  <div className="mt-1 text-xs text-slate-400">{DIFF_NOTE[d]}</div>
                  {b && <div className="mt-2 text-xs font-semibold text-amber-200">Kỷ lục: {b.won ? `Thắng, còn ${b.lives} mạng` : `tới đợt ${b.wave}`}</div>}
                </button>
              );
            })}
          </div>
        </section>

        <button
          type="button"
          onClick={() => onStart({ topics: [...picked], difficulty })}
          className="sticky bottom-3 z-10 mt-6 w-full rounded-2xl bg-gradient-to-b from-amber-300 to-amber-500 py-4 text-xl font-black text-slate-900 shadow-lg shadow-amber-900/40 hover:brightness-110 active:translate-y-px"
        >
          Vào trận
        </button>

        <details className="mt-5 rounded-xl bg-slate-900/40 p-4 text-sm text-slate-300">
          <summary className="cursor-pointer font-semibold text-slate-100">Cách chơi</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Bấm vào bệ đá cạnh đường để xây tháp bằng Vàng. Hạ quái và qua đợt để có thêm Vàng.</li>
            <li>
              <b>Pháo Đá</b> nổ lan, khắc chế Golem nhưng không bắn được Dơi. <b>Tháp Sét</b> giật lan nhiều quái. <b>Tháp Băng</b> làm chậm.
            </li>
            <li>Bấm “Trả lời lấy Pha Lê”: trận tạm dừng trong lúc trả lời. Đúng +1 Pha Lê, đúng liền 3 câu thưởng thêm 1.</li>
            <li>Pha Lê dùng để nâng tháp lên cấp 2, 3 và bật Khiên (+3 mạng). Trả lời sai phải chờ 5 giây mới hỏi tiếp.</li>
            <li>Đợt 10 có trùm Golem Dung Nham. Giữ Pha Lê qua đủ 10 đợt là thắng.</li>
          </ul>
        </details>
      </div>
    </div>
  );
}
