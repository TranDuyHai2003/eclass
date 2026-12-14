"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { DIFFICULTIES, type Difficulty } from "@/lib/phao-dai/config";
import { MAPS, type MapDef } from "@/lib/phao-dai/map";
import type { Grade, Topic } from "@/lib/phao-dai/questions";
import { SoundIcon } from "./icons";
import { preloadKit } from "./kit";
import { preloadChars } from "./chars";
import { bestKey, loadBest, loadSettings, saveSettings, type Quality, type Settings, type Setup } from "./storage";
import { Tutorial } from "./Tutorial";

const GRADES: Grade[] = [10, 11, 12];
const DIFF_NOTE: Record<Difficulty, string> = {
  easy: "Quái yếu, nhiều mạng — thắng được cả khi chưa trả lời câu nào",
  normal: "Cần Pha Lê từ câu hỏi để nâng tháp mới qua được trùm",
  hard: "Quái trâu, ít mạng, ít giờ — phải trả lời đúng nhiều",
};
const QUALITY_NAME: Record<Quality, string> = { auto: "Tự động", high: "Cao", low: "Thấp" };

/** Hình xem trước bản đồ (SVG theo toạ độ thế giới): cỏ, sông, đường, bệ, cổng quái, lâu đài */
function MapPreview({ map }: { map: MapDef }) {
  const { width: W, depth: D, theme: th } = map;
  const pts = map.path.map((p) => `${p.x},${p.z}`).join(" ");
  const a = map.path[0];
  return (
    <svg viewBox={`${-W / 2} ${-D / 2} ${W} ${D}`} className="block aspect-[3/2] w-full rounded-lg" aria-hidden>
      <rect x={-W / 2} y={-D / 2} width={W} height={D} fill={th.grass} />
      {th.river && <rect x={th.river.x - th.river.width / 2} y={-D / 2} width={th.river.width} height={D} fill={th.river.color} />}
      {th.mist > 0 && <rect x={-W / 2} y={-D / 2} width={W} height={D} fill="#ffffff" opacity={0.18} />}
      <polyline points={pts} fill="none" stroke={th.pathEdge} strokeWidth={1.9} strokeLinejoin="round" strokeLinecap="round" />
      <polyline points={pts} fill="none" stroke={th.path} strokeWidth={1.45} strokeLinejoin="round" strokeLinecap="round" />
      {map.pads.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.z} r={0.62} fill="#a9c1e6" stroke="#f2c14e" strokeWidth={0.16} />
      ))}
      <rect x={a.x - 0.2} y={a.z - 1.1} width={0.9} height={2.2} rx={0.2} fill="#7b3fd4" />
      <circle cx={map.core.x} cy={map.core.z} r={1.5} fill="#6f8fbf" stroke="#f2c14e" strokeWidth={0.15} />
      <path d={`M${map.core.x} ${map.core.z - 1.1}l.75 1.1-.75 1.3-.75-1.3z`} fill="#7fe9ff" />
    </svg>
  );
}

/** Màn chọn bản đồ + chủ đề (theo lớp, ngân hàng câu riêng) + độ khó + cài đặt */
export function Menu({ topics, setup, onStart }: { topics: Topic[]; setup: Setup; onStart: (s: Setup) => void }) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(setup.topics));
  const [difficulty, setDifficulty] = useState<Difficulty>(setup.difficulty);
  const [mapId, setMapId] = useState(setup.map);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [tutorial, setTutorial] = useState(false);
  const best = useMemo(() => loadBest(), []);
  // tải trước mô hình 3D trong lúc chọn (vào trận không phải chờ)
  useEffect(() => {
    preloadKit();
    preloadChars();
  }, []);
  const gen = topics.filter((t) => !t.bank);
  const bank = topics.filter((t) => t.bank);
  const byGrade = (list: Topic[], g: Grade) => list.filter((t) => t.grade === g);
  const change = (patch: Partial<Settings>) => setSettings(saveSettings(patch));

  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const toggleMany = (ids: string[]) =>
    setPicked((s) => {
      const all = ids.every((id) => s.has(id));
      const n = new Set(s);
      for (const id of ids) {
        if (all) n.delete(id);
        else n.add(id);
      }
      return n;
    });

  const chip = (t: Topic) => {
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
        {t.bank && <span className={`ml-1 text-xs ${on ? "text-slate-700" : "text-slate-400"}`}>· {t.bank.count} câu</span>}
      </button>
    );
  };

  const gradeColumns = (list: Topic[]) => (
    <div className="mt-3 grid gap-4 md:grid-cols-3">
      {GRADES.map((g) => {
        const items = byGrade(list, g);
        if (!items.length) return null;
        const all = items.every((t) => picked.has(t.id));
        return (
          <div key={g}>
            <button type="button" onClick={() => toggleMany(items.map((t) => t.id))} className="mb-2 text-sm font-semibold text-sky-200 hover:text-white">
              Lớp {g} · {all ? "bỏ chọn cả lớp" : "chọn cả lớp"}
            </button>
            <div className="flex flex-wrap gap-2">{items.map(chip)}</div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-dvh bg-[radial-gradient(ellipse_at_top,#36508a_0%,#1b2a4a_55%,#111a30_100%)] px-4 pb-10 pt-6 text-slate-100">
      <div className="mx-auto max-w-4xl">
        <div className="flex items-center justify-between gap-2">
          <Link href="/" className="text-sm text-sky-200/80 hover:text-white">
            ← Trang chủ
          </Link>
          <div className="flex items-center gap-2 text-sm">
            <button
              type="button"
              onClick={() => change({ muted: !settings.muted })}
              aria-label={settings.muted ? "Bật tiếng" : "Tắt tiếng"}
              aria-pressed={settings.muted}
              className="grid h-9 w-9 place-items-center rounded-lg bg-slate-800/80 text-slate-100 hover:bg-slate-700"
            >
              <SoundIcon muted={settings.muted} />
            </button>
            <label className="flex items-center gap-1.5 rounded-lg bg-slate-800/80 px-2 py-1.5 text-slate-200">
              Đồ hoạ
              <select value={settings.quality} onChange={(e) => change({ quality: e.target.value as Quality })} className="rounded bg-slate-900 px-1 py-0.5 text-slate-100" data-testid="phao-dai-quality">
                {(Object.keys(QUALITY_NAME) as Quality[]).map((q) => (
                  <option key={q} value={q}>
                    {QUALITY_NAME[q]}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" onClick={() => setTutorial(true)} className="rounded-lg bg-slate-800/80 px-3 py-1.5 font-semibold text-slate-100 hover:bg-slate-700" data-testid="phao-dai-howto">
              Cách chơi
            </button>
          </div>
        </div>
        <header className="mt-3 flex items-center gap-4">
          <div aria-hidden className="h-14 w-10 shrink-0 rotate-0 bg-gradient-to-b from-cyan-200 via-sky-400 to-violet-500 shadow-[0_0_24px_#7dd3fc] [clip-path:polygon(50%_0,100%_35%,50%_100%,0_35%)]" />
          <div>
            <h1 className="font-serif text-3xl font-black tracking-wide text-amber-200 drop-shadow sm:text-4xl">Pháo Đài Pha Lê</h1>
            <p className="text-sm text-slate-300 sm:text-base">Xây tháp chặn quái. Trả lời đúng câu Toán để có Pha Lê nâng cấp tháp và tung kỹ năng.</p>
          </div>
        </header>

        <section className="mt-6 rounded-2xl border border-amber-200/20 bg-slate-900/50 p-4">
          <h2 className="text-lg font-bold text-amber-100">1. Chọn bản đồ</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {MAPS.map((m) => {
              const on = m.id === mapId;
              const b = best[bestKey(m.id, difficulty)];
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={on}
                  data-map={m.id}
                  onClick={() => setMapId(m.id)}
                  className={`rounded-xl border-2 p-2 text-left transition ${on ? "border-amber-300 bg-amber-300/15" : "border-slate-600 bg-slate-800/60 hover:border-slate-400"}`}
                >
                  <MapPreview map={m} />
                  <div className="mt-2 px-1 text-base font-black text-white">{m.name}</div>
                  <div className="px-1 text-xs text-slate-300">{m.blurb}</div>
                  {b && <div className="mt-1 px-1 text-xs font-semibold text-amber-200">Kỷ lục ({DIFFICULTIES[difficulty].name}): {b.won ? `Thắng, còn ${b.lives} mạng` : `tới đợt ${b.wave}`}</div>}
                </button>
              );
            })}
          </div>
        </section>

        <section className="mt-4 rounded-2xl border border-amber-200/20 bg-slate-900/50 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold text-amber-100">2. Chọn chủ đề câu hỏi</h2>
            <span className="text-sm text-slate-400">{picked.size ? `Đã chọn ${picked.size} chủ đề` : "Chưa chọn → hỏi tất cả chủ đề"}</span>
          </div>
          <p className="mt-1 text-xs text-slate-400">Câu sinh tự động — mỗi lần một bộ số mới.</p>
          {gradeColumns(gen)}
          {bank.length > 0 && (
            <div className="mt-5 border-t border-slate-700 pt-4" data-testid="phao-dai-bank">
              <h3 className="font-bold text-sky-100">Ngân hàng câu hỏi (mẫu)</h3>
              <p className="text-xs text-slate-400">Câu trắc nghiệm viết sẵn, đáp án xáo mỗi lần. Ngân hàng thật của thầy sẽ thay phần mẫu này.</p>
              {gradeColumns(bank)}
            </div>
          )}
        </section>

        <section className="mt-4 rounded-2xl border border-amber-200/20 bg-slate-900/50 p-4">
          <h2 className="text-lg font-bold text-amber-100">3. Độ khó</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {(Object.keys(DIFFICULTIES) as Difficulty[]).map((d) => {
              const def = DIFFICULTIES[d];
              const b = best[bestKey(mapId, d)];
              const on = d === difficulty;
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  data-difficulty={d}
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
          onClick={() => onStart({ topics: [...picked], difficulty, map: mapId })}
          className="sticky bottom-3 z-10 mt-6 w-full rounded-2xl bg-gradient-to-b from-amber-300 to-amber-500 py-4 text-xl font-black text-slate-900 shadow-lg shadow-amber-900/40 hover:brightness-110 active:translate-y-px"
        >
          Vào trận
        </button>

        <details className="mt-5 rounded-xl bg-slate-900/40 p-4 text-sm text-slate-300">
          <summary className="cursor-pointer font-semibold text-slate-100">Phím tắt</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>
              <b>Cách</b>: bắt đầu đợt · <b>Q</b>: trả lời lấy Pha Lê · <b>P</b>: tạm dừng
            </li>
            <li>
              <b>1 / 2 / 3</b>: xây Pháo Đá / Tháp Sét / Tháp Băng trên bệ đang chọn
            </li>
            <li>
              <b>W</b>: Mưa Thiên Thạch (rồi bấm chỗ thả) · <b>E</b>: Đóng Băng · <b>Esc</b>: huỷ
            </li>
          </ul>
        </details>
        <p className="mt-4 text-center text-xs text-slate-500">
          Mô hình lâu đài, tháp, tường, cây:{" "}
          <a href="https://kaylousberg.com" target="_blank" rel="noreferrer" className="underline hover:text-slate-300">
            KayKit — Kay Lousberg
          </a>{" "}
          (CC0)
        </p>
      </div>
      {tutorial && (
        <div className="fixed inset-0 z-50">
          <Tutorial
            onDone={() => {
              setTutorial(false);
              change({ tutorialDone: true });
            }}
          />
        </div>
      )}
    </div>
  );
}
