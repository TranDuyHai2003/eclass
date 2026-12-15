"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { DIFFICULTIES, TOWER_KINDS, TOWERS, type Difficulty } from "@/lib/phao-dai/config";
import { mapById, MAPS } from "@/lib/phao-dai/map";
import type { Grade, Topic } from "@/lib/phao-dai/questions";
import { FullscreenButton } from "./fullscreen";
import { SoundIcon } from "./icons";
import { mapChars, preloadChars, teamChars } from "./chars";
import { preloadFiles, propFiles } from "./props";
import { towerFiles } from "./Towers";
import { Sky } from "./Overlay";
import { bestKey, loadBest, loadSettings, saveSettings, type Best, type Quality, type Settings, type Setup, type Tier, weakDevice } from "./storage";
import { Tutorial } from "./Tutorial";
import { PdStyles } from "./ui";

const GRADES: Grade[] = [10, 11, 12];
const DIFF_NOTE: Record<Difficulty, string> = {
  easy: "Quái yếu, thắng được cả khi chưa trả lời câu nào",
  normal: "Cần Pha Lê từ câu hỏi để nâng tháp mới qua trùm",
  hard: "Quái trâu, phải trả lời đúng nhiều",
};
const QUALITY_NAME: Record<Quality, string> = { auto: "Tự động", high: "Cao", mid: "Vừa", low: "Thấp" };
const DIFF_BTN: Record<Difficulty, string> = { easy: "pd-green pd-ink-sm", normal: "pd-gold", hard: "pd-red pd-ink-sm" };

// cảnh 3D nền tải sau, bảng chọn bấm được ngay
const HeroScene = dynamic(() => import("./HeroScene"), { ssr: false });

/** Số sao kỷ lục, cùng cách tính với màn kết quả */
const starsOf = (b: Best | undefined, maxLives: number) => (!b?.won ? 0 : b.lives >= maxLives * 0.8 ? 3 : b.lives >= maxLives * 0.4 ? 2 : 1);

function MiniStars({ n }: { n: number }) {
  return (
    <span className="flex gap-0.5" aria-label={`${n}/3 sao`}>
      {[0, 1, 2].map((i) => (
        <svg key={i} viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
          <path d="M12 1.8l3 6.4 7 .8-5.2 4.8 1.4 6.9L12 17.2l-6.2 3.5 1.4-6.9L2 9l7-.8z" fill={i < n ? "#ffd34d" : "#39446e"} stroke="#1a1530" strokeWidth="2.4" strokeLinejoin="round" />
        </svg>
      ))}
    </span>
  );
}

/** Tên game: chữ khối hai tầng, viền tối, gờ dưới, viên Pha Lê sau lưng (SVG tự vẽ) */
function Logo() {
  const line = (text: string, y: number, size: number, fill: string) => (
    <g fontSize={size} textAnchor="middle" strokeLinejoin="round" style={{ paintOrder: "stroke" }}>
      <text x="210" y={y + 8} fill="#1a1530" stroke="#1a1530" strokeWidth="20">
        {text}
      </text>
      <text x="210" y={y} fill={`url(#${fill})`} stroke="#1a1530" strokeWidth="13" style={{ paintOrder: "stroke" }}>
        {text}
      </text>
      <text x="210" y={y} fill={`url(#${fill})`}>
        {text}
      </text>
    </g>
  );
  return (
    <h1 className="m-0">
      <span className="sr-only">Pháo Đài Pha Lê</span>
      <svg viewBox="0 0 420 206" className="block h-auto w-full drop-shadow-[0_10px_18px_rgba(10,8,40,0.45)]" fontWeight={900} letterSpacing="1" aria-hidden>
        <defs>
          <linearGradient id="pd-lg-a" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0.1" stopColor="#fffbe2" />
            <stop offset="0.5" stopColor="#ffd750" />
            <stop offset="0.95" stopColor="#f08a1a" />
          </linearGradient>
          <linearGradient id="pd-lg-b" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0.1" stopColor="#ffffff" />
            <stop offset="0.5" stopColor="#8fecff" />
            <stop offset="0.95" stopColor="#3b8df0" />
          </linearGradient>
          <linearGradient id="pd-lg-c" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#c8fbff" />
            <stop offset="0.5" stopColor="#58c8ff" />
            <stop offset="1" stopColor="#7c5cf0" />
          </linearGradient>
        </defs>
        <g stroke="#1a1530" strokeWidth="6" strokeLinejoin="round">
          <path d="M210 2l50 62-50 106-50-106z" fill="url(#pd-lg-c)" />
          <path d="M210 2v160M160 64h100" strokeWidth="3" opacity="0.35" />
        </g>
        {line("PHÁO ĐÀI", 98, 78, "pd-lg-a")}
        {line("PHA LÊ", 182, 78, "pd-lg-b")}
      </svg>
    </h1>
  );
}

/** Màn chọn bản đồ + chủ đề (theo lớp, ngân hàng câu riêng) + độ khó + cài đặt */
export function Menu({ topics, setup, onStart }: { topics: Topic[]; setup: Setup; onStart: (s: Setup) => void }) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(setup.topics));
  const [difficulty, setDifficulty] = useState<Difficulty>(setup.difficulty);
  const [mapId, setMapId] = useState(setup.map);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [tutorial, setTutorial] = useState(false);
  const [picking, setPicking] = useState(false);
  const [options, setOptions] = useState(false);
  const [slow, setSlow] = useState(weakDevice);
  const best = useMemo(() => loadBest(), []);
  // tải trước mô hình 3D trong lúc chọn (vào trận không phải chờ)
  useEffect(() => {
    preloadChars(teamChars());
    preloadFiles(towerFiles());
  }, []);
  useEffect(() => {
    preloadFiles(propFiles(mapId));
    preloadChars(mapChars(mapById(mapId)));
  }, [mapId]);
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

  const map = mapById(mapId);
  const def = DIFFICULTIES[difficulty];
  const record = best[bestKey(mapId, difficulty)];
  const topicLine = picked.size ? (picked.size === 1 ? topics.find((t) => picked.has(t.id))?.name : `${picked.size} chủ đề đã chọn`) : "Tất cả chủ đề";
  const tier: Tier = settings.quality === "auto" ? (slow ? "low" : "mid") : settings.quality;

  return (
    <div className="relative min-h-dvh overflow-hidden bg-[#2f9df0] text-slate-100" data-testid="phao-dai-menu">
      <PdStyles />
      <div className="fixed inset-0">
        <Sky theme={map.theme} seed={map.id.length * 131} />
        <HeroScene mapId={mapId} tier={tier} cheerKey={`${mapId}:${difficulty}`} onSlow={() => setSlow(true)} />
        {/* dịu nền sau bảng chọn cho chữ dễ đọc */}
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#141034]/75 to-transparent lg:inset-y-0 lg:right-auto lg:h-auto lg:w-[46%] lg:bg-gradient-to-r lg:from-[#141034]/55" />
      </div>

      <div className="relative mx-auto flex min-h-dvh max-w-[1500px] flex-col p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <Link href="/" className="pd-btn pd-stone pd-ink-sm flex h-10 items-center px-3 text-sm text-white">
            ← Trang chủ
          </Link>
          <div className="flex items-center gap-2 text-sm">
            <button type="button" onClick={() => change({ muted: !settings.muted })} aria-label={settings.muted ? "Bật tiếng" : "Tắt tiếng"} aria-pressed={settings.muted} className="pd-btn pd-stone grid h-10 w-10 place-items-center">
              <SoundIcon muted={settings.muted} />
            </button>
            <FullscreenButton className="pd-stone grid h-10 w-10" />
            <button type="button" onClick={() => setOptions(true)} aria-label="Cài đặt" className="pd-btn pd-stone grid h-10 w-10 place-items-center" data-testid="phao-dai-options">
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
                <path d="M12 2.5l1.6 2.8 3.1-.8.4 3.2 3 1.1-1.4 2.9 1.9 2.6-2.8 1.5.1 3.2-3.2-.2L12 21.5l-2.7-2.7-3.2.2.1-3.2-2.8-1.5 1.9-2.6-1.4-2.9 3-1.1.4-3.2 3.1.8z" fill="#fff" stroke="#1a1530" strokeWidth="1.6" strokeLinejoin="round" />
                <circle cx="12" cy="12" r="3.2" fill="#5d6a8a" stroke="#1a1530" strokeWidth="1.6" />
              </svg>
            </button>
            <button type="button" onClick={() => setTutorial(true)} className="pd-btn pd-blue pd-ink-sm h-10 whitespace-nowrap px-3" data-testid="phao-dai-howto">
              Cách chơi
            </button>
          </div>
        </div>

        <div className="flex flex-1 flex-col items-center justify-between gap-3 lg:w-[440px] lg:items-stretch lg:justify-center">
          <div className="mt-1 w-[min(74vw,300px)] lg:mx-auto lg:mt-0 lg:w-[340px] [@media(max-height:500px)]:absolute [@media(max-height:500px)]:left-1/2 [@media(max-height:500px)]:top-1 [@media(max-height:500px)]:mt-0 [@media(max-height:500px)]:w-[170px] [@media(max-height:500px)]:-translate-x-1/2">
            <Logo />
          </div>

          {/* điện thoại cầm ngang: thẻ bản đồ bên trái, bảng chọn bên phải, không phải cuộn */}
          <div className="w-full max-w-[460px] space-y-2.5 lg:max-w-none [@media(max-height:500px)]:mt-auto [@media(max-height:500px)]:flex [@media(max-height:500px)]:max-w-none [@media(max-height:500px)]:items-end [@media(max-height:500px)]:gap-3 [@media(max-height:500px)]:space-y-0">
            <div className="grid grid-cols-3 gap-2 [@media(max-height:500px)]:flex-1" role="group" aria-label="Chọn bản đồ">
              {MAPS.map((m) => {
                const on = m.id === mapId;
                const b = best[bestKey(m.id, difficulty)];
                return (
                  <button key={m.id} type="button" aria-pressed={on} data-map={m.id} onClick={() => setMapId(m.id)} className={`pd-card relative flex flex-col bg-[#26335f] text-left ${on ? "outline outline-[3px] outline-offset-2 outline-[#ffd34d]" : ""}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- ảnh tĩnh nhỏ, đã nén sẵn */}
                    <img src={`/games/phao-dai/art/${m.id}.webp`} alt="" width={360} height={240} className="block aspect-[3/2] w-full object-cover" />
                    <span className="flex w-full flex-1 flex-col items-center justify-center gap-1 px-1 py-1.5 text-center">
                      <span className="pd-ink-sm text-[13px] font-black leading-tight text-white">{m.name}</span>
                      <MiniStars n={starsOf(b, def.lives)} />
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="pd-panel space-y-2.5 p-3 [@media(max-height:500px)]:w-[46%] [@media(max-height:500px)]:space-y-1.5 [@media(max-height:500px)]:p-2">
              <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#141034]/55 p-1.5" role="group" aria-label="Chọn độ khó">
                {(Object.keys(DIFFICULTIES) as Difficulty[]).map((d) => {
                  const on = d === difficulty;
                  return (
                    <button key={d} type="button" aria-pressed={on} data-difficulty={d} onClick={() => setDifficulty(d)} className={on ? `pd-btn ${DIFF_BTN[d]} py-1.5 text-base` : "rounded-2xl py-1.5 text-base font-black text-slate-300 hover:text-white"}>
                      {DIFFICULTIES[d].name}
                    </button>
                  );
                })}
              </div>
              <p className="min-h-[2.5rem] px-1 text-balance text-center text-[13px] leading-snug text-slate-200">
                {DIFF_NOTE[difficulty]}. {def.lives} mạng, {def.answerTime} giây mỗi câu.
                {record && <b className="text-amber-200"> Kỷ lục: {record.won ? `thắng, còn ${record.lives} mạng` : `tới đợt ${record.wave}`}.</b>}
              </p>
              <button type="button" onClick={() => setPicking(true)} className="pd-btn pd-night flex w-full items-center justify-between gap-2 px-3 py-2 text-left" data-testid="phao-dai-topics">
                <span className="min-w-0">
                  <span className="block text-[11px] font-bold uppercase tracking-wide text-sky-200">Câu hỏi Toán</span>
                  <span className="block truncate text-[15px] text-white">{topicLine}</span>
                </span>
                <span className="pd-ink-sm shrink-0 text-sm text-amber-200">Đổi</span>
              </button>
              <button type="button" onClick={() => onStart({ topics: [...picked], difficulty, map: mapId })} className="pd-btn pd-green pd-go pd-ink w-full rounded-2xl py-3 text-2xl sm:text-3xl">
                Vào trận
              </button>
            </div>
          </div>
        </div>
      </div>

      {picking && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-[#0d0a24]/70 sm:items-center sm:p-4" onClick={() => setPicking(false)}>
          <div role="dialog" aria-modal="true" aria-label="Chọn chủ đề câu hỏi" className="pd-panel pd-in flex max-h-[92dvh] w-full max-w-4xl flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-3 p-4 pb-2">
              <div>
                <h2 className="pd-ink-sm text-xl font-black text-amber-100">Chọn chủ đề câu hỏi</h2>
                <p className="text-sm text-slate-300">{picked.size ? `Đã chọn ${picked.size} chủ đề` : "Chưa chọn thì hỏi tất cả chủ đề"}</p>
              </div>
              {picked.size > 0 && (
                <button type="button" onClick={() => setPicked(new Set())} className="pd-btn pd-stone pd-ink-sm px-3 py-2 text-sm">
                  Bỏ chọn hết
                </button>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3">
              <p className="text-xs text-slate-300">Câu sinh tự động, mỗi lần một bộ số mới.</p>
              {gradeColumns(gen)}
              {bank.length > 0 && (
                <div className="mt-5 border-t border-slate-600 pt-4" data-testid="phao-dai-bank">
                  <h3 className="font-bold text-sky-100">Ngân hàng câu hỏi (mẫu)</h3>
                  <p className="text-xs text-slate-300">Câu trắc nghiệm viết sẵn, đáp án xáo mỗi lần. Ngân hàng thật của thầy sẽ thay phần mẫu này.</p>
                  {gradeColumns(bank)}
                </div>
              )}
            </div>
            <div className="p-4 pt-2">
              <button type="button" onClick={() => setPicking(false)} className="pd-btn pd-gold w-full py-2.5 text-lg" data-testid="phao-dai-topics-done">
                Xong
              </button>
            </div>
          </div>
        </div>
      )}
      {options && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0d0a24]/70 p-4" onClick={() => setOptions(false)}>
          <div role="dialog" aria-modal="true" aria-label="Cài đặt" className="pd-panel pd-in w-full max-w-md space-y-4 p-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="pd-ink-sm text-xl font-black text-amber-100">Cài đặt</h2>
            <div>
              <p className="mb-2 text-sm font-bold text-slate-200">Đồ hoạ</p>
              <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Đồ hoạ" data-testid="phao-dai-quality">
                {(Object.keys(QUALITY_NAME) as Quality[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    role="radio"
                    aria-checked={settings.quality === q}
                    data-quality={q}
                    onClick={() => {
                      setSlow(false);
                      change({ quality: q });
                    }}
                    className={`pd-btn py-1.5 text-sm ${settings.quality === q ? "pd-gold" : "pd-night pd-ink-sm"}`}
                  >
                    {QUALITY_NAME[q]}
                  </button>
                ))}
              </div>
            </div>
            <div className="text-sm text-slate-200">
              <p className="font-bold">Phím tắt</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                <li>
                  <b>Cách</b>: bắt đầu đợt. <b>Q</b>: trả lời lấy Pha Lê. <b>P</b>: tạm dừng.
                </li>
                <li>
                  <b>1</b> tới <b>6</b>: xây {TOWER_KINDS.map((k) => TOWERS[k].name).join(", ")} trên bệ đang chọn.
                </li>
                <li>
                  <b>W</b>: Mưa Thiên Thạch. <b>E</b>: Đóng Băng. <b>Esc</b>: huỷ.
                </li>
                <li>
                  <b>Mũi tên trái, phải</b>: xoay góc nhìn. <b>Mũi tên lên, xuống</b>: nghiêng. <b>F</b>: toàn màn hình.
                </li>
                <li>Giữ chuột phải rồi kéo, hoặc vặn hai ngón tay: xoay tự do. Bấm đúp: về góc ban đầu.</li>
              </ul>
            </div>
            <button type="button" onClick={() => setOptions(false)} className="pd-btn pd-gold w-full py-2.5 text-lg">
              Đóng
            </button>
          </div>
        </div>
      )}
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
