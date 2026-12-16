"use client";
/** Sảnh "Đấu Pha Lê": nhà của em, nhà để công, nhật ký lúc vắng. Không có bảng xếp hạng (PLAN mục 5). */
import { useEffect, useState, type ReactNode } from "react";
import type { FoeCard, LobbyRes, LogItem } from "@/lib/phao-dai/duel/api";
import { BOTS, homePower, HOME_RULES, safeStone, storageCap } from "@/lib/phao-dai/duel/home";
import { BEATS, TROOP_KINDS } from "@/lib/phao-dai/duel/rules";
import { FullscreenButton } from "../fullscreen";
import { FlagIcon, CrystalIcon, LockIcon, ShieldIcon, SoundIcon, StoneIcon, SwordsIcon } from "../icons";
import { ago, Art, Dialog, left, SHORT, Stone, TroopBadge } from "./bits";

/** Sức của nhà kia so với mình, bằng chữ */
function strength(power: number, mine: number) {
  const r = power / mine;
  return r > 1.12 ? { text: "mạnh hơn", cls: "from-orange-400 to-rose-600" } : r < 0.88 ? { text: "yếu hơn", cls: "from-sky-400 to-sky-700" } : { text: "vừa sức", cls: "from-lime-400 to-green-700" };
}

/** Một dòng nhật ký: kể chuyện nhẹ nhàng, nói cả phần còn nguyên */
function logLine(l: LogItem): ReactNode {
  const foe = <b className="text-amber-100">{l.foe}</b>;
  if (l.attack)
    return l.stars ? <>Em công {foe}, được {l.stars} sao.</> : <>Em tập công {foe}. Lần sau sẽ tiến xa hơn.</>;
  if (!l.stars) return <>{foe} ghé công nhà em. Nhà giữ vững!</>;
  return l.stone < 0 ? <>{foe} tới công, mang về một ít Tinh Thạch. Nhà và phần kho được bảo vệ vẫn nguyên.</> : <>{foe} tới công. Kho của em vẫn nguyên.</>;
}

const gain = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

function LogList({ log }: { log: LogItem[] }) {
  if (!log.length) return <p className="py-4 text-center text-sm text-slate-300">Chưa có trận nào. Chọn một nhà rồi bấm Công để bắt đầu nhé.</p>;
  return (
    <ul className="space-y-1.5">
      {log.map((l) => (
        <li key={l.id} className="flex items-center gap-2 rounded-xl bg-[#141034]/55 px-2.5 py-2 text-[13px] leading-snug text-slate-100">
          {l.attack ? <SwordsIcon className="h-6 w-6 shrink-0" /> : <ShieldIcon className="h-6 w-6 shrink-0" />}
          <span className="min-w-0 flex-1">
            {logLine(l)} <span className="whitespace-nowrap text-slate-400">{ago(l.at)}</span>
          </span>
          <Stone n={gain(l.stone)} icon="h-4 w-4" className={`shrink-0 text-sm font-black ${l.stone > 0 ? "text-lime-300" : "text-slate-300"}`} />
        </li>
      ))}
    </ul>
  );
}

export function Lobby({ measure, ...p }: {
  lobby: LobbyRes;
  topicText: string;
  onTopics: () => void;
  onExit: () => void;
  onEdit: () => void;
  onAttack: (f: FoeCard) => void;
  /** Mã nhà đang vào trận */
  starting: string | null;
  onShowName: (on: boolean) => void;
  onSeen: () => void;
  onHelp: () => void;
  onReload: () => void;
  muted: boolean;
  onMute: () => void;
  /** Màn dọc: bảng che từ nhà của em trở xuống */
  measure: (el: HTMLElement | null) => void | (() => void);
}) {
  const { lobby } = p;
  const [diary, setDiary] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const mine = homePower(lobby.home);
  const shield = left(lobby.shieldUntil, now);
  const bots = lobby.foes.filter((f) => f.bot);
  const friends = lobby.foes.filter((f) => !f.bot);
  const groups = [
    { name: "Nhà bạn cùng lớp", list: friends },
    { name: "Đấu với máy", list: bots },
  ];
  // chưa có bạn nào thì nhà máy lên trước
  if (!friends.length) groups.reverse();
  const away = lobby.unseen ? lobby.log.filter((l) => !l.attack).slice(0, lobby.unseen) : [];
  const cap = storageCap(lobby.home.castle);
  const safe = safeStone(lobby.home.castle);

  const foe = (f: FoeCard) => {
    const s = strength(f.power, mine);
    return (
      <li key={f.id} className="flex min-w-0 items-center gap-2.5 rounded-[18px] border-[2.5px] border-[#1a1530] bg-gradient-to-b from-[#3d5590] to-[#27376a] p-2 shadow-[inset_0_2px_0_rgba(255,255,255,.18),0_3px_0_#1a1530]" data-foe={f.id} data-blocked={!!f.blocked}>
        <div className="relative h-[68px] w-[68px] shrink-0 rounded-2xl border-2 border-[#1a1530] bg-[radial-gradient(circle_at_50%_40%,#e9e4ff,#a9b4ec_60%,#7486cc)] p-0.5">
          <Art name={`nha-${f.bot ?? "ban"}`} className="h-full w-full object-contain drop-shadow-[0_3px_3px_rgba(10,8,30,.5)]">
            <Castle color={f.bot === "hard" ? "#7b4bc0" : f.bot === "normal" ? "#7f8aa3" : f.bot ? "#58b04a" : "#e0604a"} />
          </Art>
          <span className="pd-ink-sm absolute -bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-[#1a1530] bg-[#2b2550] px-1.5 text-[11px] font-black leading-4 text-amber-200">cấp {f.castle}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="pd-ink-sm truncate text-[15px] font-black text-white">{f.name}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] font-bold">
            <span className={`pd-ink-sm rounded-full border-2 border-[#1a1530] bg-gradient-to-b px-1.5 leading-4 text-white ${s.cls}`}>{s.text}</span>
            {f.prize > 0 ? (
              <span className="inline-flex items-center gap-1 text-emerald-100">
                lấy tới <Stone n={f.prize} icon="h-4 w-4" className="font-black text-white" />
              </span>
            ) : (
              <span className="text-slate-300">hôm nay đã nhận đủ thưởng</span>
            )}
          </div>
          <div className="mt-0.5 text-[12px] leading-tight text-slate-300">{f.blocked ?? (f.bot ? BOTS[f.bot].blurb : f.revenge ? "Vừa tới công nhà em." : "Bạn cùng lớp.")}</div>
        </div>
        {f.blocked ? (
          <span className="grid w-[4.9rem] shrink-0 place-items-center" aria-label={`Chưa công được: ${f.blocked}`}>
            <LockIcon className="h-7 w-7" />
          </span>
        ) : (
          <button type="button" disabled={!!p.starting} onClick={() => p.onAttack(f)} data-attack={f.id} aria-label={`${f.revenge ? "Phục thù" : "Công"} ${f.name}`} className={`pd-btn pd-ink-sm h-12 w-[5.75rem] shrink-0 whitespace-nowrap px-1 text-[15px] leading-tight ${f.revenge ? "pd-violet" : "pd-red"}`}>
            {p.starting === f.id ? "Đang tới…" : f.revenge ? "Phục thù" : "Công"}
          </button>
        )}
      </li>
    );
  };

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col" data-testid="duel-lobby">
      <div className="flex items-center gap-2 bg-gradient-to-b from-[#141034]/65 to-transparent p-2 pb-3 sm:px-3 *:pointer-events-auto">
        <button type="button" onClick={p.onExit} className="pd-btn pd-stone pd-ink-sm h-10 shrink-0 px-3 text-sm" data-testid="duel-exit">
          ← Màn chọn
        </button>
        <h1 className="pd-ink min-w-0 flex-1 truncate text-center text-xl font-black text-amber-200 sm:text-3xl">Đấu Pha Lê</h1>
        <button type="button" onClick={p.onMute} aria-label={p.muted ? "Bật tiếng" : "Tắt tiếng"} aria-pressed={p.muted} className="pd-btn pd-stone grid h-10 w-10 shrink-0 place-items-center">
          <SoundIcon muted={p.muted} />
        </button>
        <FullscreenButton className="pd-stone hidden h-10 w-10 shrink-0 sm:grid" />
        <button type="button" onClick={p.onHelp} aria-label="Cách chơi" className="pd-btn pd-blue pd-ink-sm h-10 w-10 shrink-0 text-lg" data-testid="duel-help">
          ?
        </button>
      </div>

      {/* dọc: cảnh ngôi nhà ở trên, bảng ở dưới. ngang: hai cột, cuộn riêng */}
      <div className="flex min-h-0 flex-1 flex-col gap-2 px-2 pt-[min(24dvh,210px)] sm:flex-row sm:items-stretch sm:justify-between sm:gap-3 sm:px-3 sm:pb-3 sm:pt-0">
        <section ref={measure} data-inset="portrait" aria-label="Nhà của em" className="flex shrink-0 flex-col gap-2 *:pointer-events-auto sm:w-[270px] lg:w-[340px]">
          <div className="pd-panel p-2.5 lg:p-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="pd-ink-sm whitespace-nowrap text-lg font-black leading-tight text-white">
                Nhà của em <span className="text-sm text-amber-200">cấp {lobby.home.castle}</span>
              </h2>
              <span className="pd-ink-sm flex items-center gap-1 whitespace-nowrap text-[13px] font-bold text-sky-100" title={shield ? `Khiên còn ${shield}. Khi có khiên, không ai tới công được` : "Đang mở cửa: bạn khác có thể tới công"}>
                <ShieldIcon className={`h-5 w-5 ${shield ? "" : "opacity-40 grayscale"}`} />
                {shield ? `còn ${left(lobby.shieldUntil, now, true)}` : "chưa có khiên"}
              </span>
            </div>
            <div className="mt-2 flex items-center gap-2" title={`Kho chứa tối đa ${cap}. ${safe} Tinh Thạch đầu tiên không ai lấy được.`}>
              <Art name="tinh-thach" className="h-11 w-11 shrink-0 object-contain">
                <StoneIcon className="h-9 w-9 shrink-0" />
              </Art>
              <div className="min-w-0 flex-1">
                <div className="pd-ink-sm flex items-baseline justify-between text-[13px] font-bold text-slate-200">
                  <span>Tinh Thạch</span>
                  <span>
                    <b className="text-xl leading-none text-white" data-testid="duel-stone">
                      {lobby.stone}
                    </b>{" "}
                    / {cap}
                  </span>
                </div>
                <div className="relative mt-0.5 h-3.5 overflow-hidden rounded-full border-2 border-[#1a1530] bg-[#141034]/80">
                  <div className="h-full bg-gradient-to-b from-[#a5f7c9] to-[#1f9d6b]" style={{ width: `${Math.min(100, (100 * lobby.stone) / cap)}%` }} />
                  {/* vạch phần kho được bảo vệ */}
                  <span className="absolute inset-y-0 w-0.5 bg-white/90" style={{ left: `${(100 * safe) / cap}%` }} />
                </div>
                <div className="mt-0.5 text-[11px] leading-tight text-slate-300">{safe} đầu tiên luôn được bảo vệ</div>
              </div>
            </div>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={p.onEdit} data-testid="duel-edit" className="pd-btn pd-green pd-ink-sm h-11 flex-1 text-base">
                Sửa nhà
              </button>
              <button type="button" onClick={() => setDiary(true)} data-testid="duel-diary" className="pd-btn pd-night pd-ink-sm h-11 flex-1 text-base lg:hidden">
                Nhật ký
              </button>
            </div>
          </div>
          <div className="pd-panel hidden min-h-0 flex-col p-3 lg:flex">
            <h2 className="pd-ink-sm mb-2 text-base font-black text-amber-100">Nhật ký</h2>
            <div className="pd-scroll min-h-0">
              <LogList log={lobby.log.slice(0, 12)} />
            </div>
            <NameSwitch on={lobby.showName} onChange={p.onShowName} />
          </div>
        </section>

        <section aria-label="Chọn nhà để công" className="pd-panel pointer-events-auto flex min-h-0 flex-1 flex-col pd-sheet sm:max-w-[520px] lg:max-w-[460px]">
          <button type="button" onClick={p.onTopics} data-testid="duel-topics" className="pd-btn pd-night m-2.5 mb-1 flex items-center justify-between gap-2 px-3 py-1.5 text-left">
            <span className="min-w-0 truncate text-sm text-white">
              <span className="text-sky-200">Câu hỏi Toán: </span>
              {p.topicText}
            </span>
            <span className="pd-ink-sm shrink-0 text-sm text-amber-200">Đổi</span>
          </button>
          <div className="pd-scroll min-h-0 flex-1 px-2.5 pb-3 pt-1" data-testid="duel-foes">
            {groups.map((g) => (
              <div key={g.name} className="mb-3">
                <h2 className="pd-ink-sm mb-1.5 mt-1 text-[15px] font-black text-amber-100">{g.name}</h2>
                {g.list.length ? (
                  <ul className="space-y-2">{g.list.map(foe)}</ul>
                ) : (
                  <p className="rounded-2xl bg-[#141034]/45 px-3 py-3 text-sm leading-snug text-slate-200">Chưa có bạn nào trong lớp xây nhà. Rủ bạn vào chơi nhé, bạn không cần online cùng lúc.</p>
                )}
              </div>
            ))}
            <button type="button" onClick={p.onReload} className="pd-focus mx-auto block rounded-full px-4 py-1.5 text-sm font-bold text-sky-200 underline-offset-2 hover:underline">
              Tìm lại danh sách
            </button>
          </div>
        </section>
      </div>

      {diary && (
        <Dialog title="Nhật ký" onClose={() => setDiary(false)}>
          <div className="pd-scroll min-h-0 px-4">
            <LogList log={lobby.log} />
          </div>
          <div className="p-4 pt-1">
            <NameSwitch on={lobby.showName} onChange={p.onShowName} />
            <button type="button" onClick={() => setDiary(false)} className="pd-btn pd-gold mt-3 w-full py-2 text-lg">
              Đóng
            </button>
          </div>
        </Dialog>
      )}

      {away.length > 0 && (
        <Dialog title="Lúc em vắng nhà…" onClose={p.onSeen} testId="duel-away">
          <div className="pd-scroll min-h-0 px-4">
            <LogList log={away} />
            <p className="mt-2.5 text-sm leading-snug text-slate-200">Nâng tháp hoặc đổi quân giữ nhà để lần sau vững hơn. Bạn vừa tới công thì em công lại được ngay.</p>
          </div>
          <div className="flex gap-2 p-4 pt-3">
            <button
              type="button"
              onClick={() => {
                p.onSeen();
                p.onEdit();
              }}
              className="pd-btn pd-night pd-ink-sm flex-1 py-2.5"
            >
              Sửa nhà
            </button>
            <button type="button" onClick={p.onSeen} data-testid="duel-away-ok" className="pd-btn pd-gold flex-1 py-2.5 text-lg">
              Em biết rồi
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function NameSwitch({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} data-testid="duel-show-name" className="pd-focus mt-2.5 flex w-full items-center justify-between gap-3 rounded-xl bg-[#141034]/45 px-3 py-2 text-left text-[13px] font-semibold text-slate-100">
      <span>
        Cho bạn cùng lớp thấy tên em
        <span className="block text-[12px] font-normal text-slate-300">{on ? "Tắt đi thì bạn thấy “Lâu đài giấu tên”." : "Bạn đang thấy “Lâu đài giấu tên”."}</span>
      </span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full border-[2.5px] border-[#1a1530] transition ${on ? "bg-lime-500" : "bg-slate-600"}`}>
        <span className={`absolute top-0.5 h-[18px] w-[18px] rounded-full bg-white shadow transition-[left] ${on ? "left-[23px]" : "left-0.5"}`} />
      </span>
    </button>
  );
}

/** Lâu đài vẽ bằng SVG, dùng khi ảnh chưa có */
const Castle = ({ color }: { color: string }) => (
  <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden stroke="#1a1530" strokeWidth="2.5" strokeLinejoin="round">
    <path d="M14 56V30h36v26z" fill="#d9d4c4" />
    <path d="M8 56V24h14v32zM42 56V24h14v32z" fill="#efe9d8" />
    <path d="m5 25 10-16 10 16zM39 25 49 9l10 16zM22 30 32 12l10 18z" fill={color} />
    <path d="M26 56V45a6 6 0 0 1 12 0v11z" fill="#6b4a2f" />
  </svg>
);

/** Lần đầu: ba bước, và điều quan trọng nhất là không mất gì khi nhà bị công */
export function Intro({ onClose }: { onClose: () => void }) {
  const steps: [ReactNode, string, string][] = [
    [<CrystalIcon key="1" className="h-9 w-9" />, "Trả lời câu Toán", "Mỗi câu đúng được một Pha Lê để rèn khí giới, mua phép, và thêm một lượt Hiệu Lệnh."],
    [<SwordsIcon key="2" className="h-9 w-9" />, "Chọn quân khắc chế", "Trinh sát báo trước đối phương ra quân gì. Ra đúng quân khắc chế thì đánh đau gần gấp đôi."],
    [<FlagIcon key="3" className="h-9 w-9" />, "Hô Hiệu Lệnh giữa trận", "Xung Phong để đánh đau, Thủ Thế để đỡ đòn. Thấy địch giơ cờ thì đỡ ngay. Thắng thì có Tinh Thạch xây nhà."],
  ];
  return (
    <Dialog title="Công nhà bạn, giữ nhà mình" onClose={onClose} className="max-w-2xl" testId="duel-intro">
      <div className="pd-scroll min-h-0 space-y-3 px-4 pb-1 [@media(max-height:500px)]:space-y-2">
        <ol className="grid gap-2 sm:grid-cols-3">
          {steps.map(([icon, title, text], i) => (
            <li key={title} className="flex items-center gap-3 rounded-2xl bg-[#141034]/50 p-2.5 [@media(min-height:501px)]:sm:flex-col [@media(min-height:501px)]:sm:text-center [@media(max-height:500px)]:gap-2 [@media(max-height:500px)]:p-2">
              <span className="pd-card grid h-14 w-14 [@media(max-height:500px)]:h-11 [@media(max-height:500px)]:w-11 shrink-0 place-items-center bg-gradient-to-b from-[#5674b8] to-[#33467f]">{icon}</span>
              <span>
                <b className="pd-ink-sm block text-[15px] font-black leading-tight text-amber-200">
                  {i + 1}. {title}
                </b>
                <span className="mt-0.5 block text-[13px] leading-snug text-slate-100 [@media(max-height:500px)]:text-[12px]">{text}</span>
              </span>
            </li>
          ))}
        </ol>
        <div className="rounded-2xl bg-[#141034]/50 p-2.5 [@media(max-height:500px)]:flex [@media(max-height:500px)]:items-center [@media(max-height:500px)]:gap-3 [@media(max-height:500px)]:p-1.5">
          <p className="mb-1.5 text-balance [@media(max-height:500px)]:mb-0 [@media(max-height:500px)]:flex-1 text-center text-[13px] font-semibold leading-snug text-slate-100">Vòng khắc chế: quân đứng trước thắng quân đứng sau</p>
          <div className="flex items-center justify-center gap-0.5 sm:gap-1.5">
            {[...TROOP_KINDS.slice(0, 1), BEATS.guard, BEATS.wolf, BEATS.archer, BEATS.bat, BEATS.golem].map((k, i) => (
              <span key={i} className="flex items-center gap-0.5 sm:gap-1.5">
                {i > 0 && (
                  <span aria-hidden className="pd-ink-sm text-sm font-black text-lime-300">
                    ▸
                  </span>
                )}
                <span className="text-center text-[10px] font-bold text-slate-200 sm:text-[11px]">
                  <TroopBadge kind={k} className="mx-auto h-10 w-10 [@media(min-height:501px)]:sm:h-12 [@media(min-height:501px)]:sm:w-12" />
                  <span className="max-[420px]:hidden [@media(max-height:500px)]:hidden">{SHORT[k]}</span>
                </span>
              </span>
            ))}
          </div>
        </div>
        <p className="text-[13px] leading-snug text-slate-100">
          Khi em vắng, bạn khác có thể tới công. Em <b className="text-lime-300">không bao giờ mất nhà, mất cấp</b> hay phần kho được bảo vệ. Bị lấy nhiều thì nhà tự có khiên {HOME_RULES.shieldHours} giờ.
        </p>
      </div>
      <div className="p-4 pt-3">
        <button type="button" onClick={onClose} data-testid="duel-intro-ok" className="pd-btn pd-green pd-ink w-full py-2.5 text-xl">
          Bắt đầu thôi
        </button>
      </div>
    </Dialog>
  );
}
