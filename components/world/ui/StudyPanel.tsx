"use client";
/**
 * Bảng điều khiển phòng Học cùng nhau (DOM phủ trên cảnh 3D, chỉ hiện ở cảnh "study").
 * Dựa trên nghiên cứu (xem docs/ai-reviews/study-room/PLAN.md):
 *  - MỘT mục tiêu cụ thể trước phiên + tự kiểm cuối khối học (theo dõi tiến độ — bằng chứng tốt nhất);
 *  - đồng hồ chung của phòng (25/5 theo giờ thực) hoặc đồng hồ riêng 25/5 · 15/3 · 50/10;
 *  - đếm người đang ngồi học (hiện diện thật, không chat);
 *  - mặc định chỉ một chip đồng hồ (vòng tiến độ + giờ + số người); chạm để mở bảng mục tiêu / âm nền / thống kê (nhớ lựa chọn);
 *  - chế độ Tập trung: ẩn mọi UI khác, máy quay sát vai, cảnh bớt chuyển động; chỉ còn chip đồng hồ + nút Thoát;
 *  - giải lao chủ động: đứng dậy, vươn vai, nhìn xa ~6 m trong 20 giây;
 *  - âm nền mưa / lửa tự tạo, MẶC ĐỊNH TẮT, mức nhỏ;
 *  - thống kê riêng lưu trên máy (không cần tài khoản), gợi ý ôn lại sau 1 · 3 · 7 ngày.
 */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BarChart3, BookOpen, ChevronDown, CloudRain, Eye, EyeOff, Flame, Pause, Play, RotateCcw, Target, Users, VolumeX, X } from "lucide-react";
import { Hint } from "./Paged";
import { useWorld } from "../store";
import { PLANS, fmtClock, pause, reset, roomPhase, setPlan, soloView, start, tick, type PhaseView } from "@/lib/world/studyTimer";
import { addBlock, addFocus, blockCounts, dayKey, dueReviews, goalRate, lastDays, logGoal, minutesOn, streak, totalMinutes, type GoalResult } from "@/lib/world/studyStats";
import { suggestSeat } from "@/lib/world/studyRoom";
import { occupiedSeats, presence, saveStats, savePrefs, setFocus, stand, useStudy, type Ambient } from "../scene/study/studyState";
import { setAmbient } from "../scene/study/studyAudio";
import { sfx } from "@/lib/world/sfx";
import { keyOf } from "@/lib/world/prefs";
import { useEscLayer } from "./escStack";

const CSS = `
.w-study{position:absolute;right:max(12px,env(safe-area-inset-right));top:calc(max(10px,env(safe-area-inset-top)) + var(--u,1)*58px);z-index:25;display:flex;flex-direction:column;align-items:flex-end;gap:6px;color:#f6ead0;font-family:var(--font-bvp),system-ui,sans-serif;pointer-events:none}
.w-study>*{pointer-events:auto}
.w-study__top{display:flex;align-items:center;gap:6px}
.w-study__chip{display:inline-flex;align-items:center;gap:7px;height:40px;padding:0 12px 0 5px!important;border-radius:999px!important;background:rgba(30,21,14,.72)!important;border:1px solid rgba(233,173,98,.4)!important;box-shadow:0 4px 14px rgba(0,0,0,.28);backdrop-filter:blur(6px);color:#f6ead0!important}
.w-study__chip:hover{background:rgba(48,33,20,.85)!important}
.w-study__ring{flex:none;width:30px;height:30px;transform:rotate(-90deg)}
.w-study__ring circle{fill:none;stroke-width:3.2}
.w-study__ring .bg{stroke:rgba(255,255,255,.14)}
.w-study__ring .fg{stroke:#f4cf7a;stroke-linecap:round;transition:stroke-dasharray .8s linear}
.w-study__ring.is-break .fg{stroke:#b5d1a8}
.w-study__ctime{font-family:var(--font-chakra),var(--font-bvp),monospace;font-weight:700;font-size:calc(var(--u,1)*17px);font-variant-numeric:tabular-nums;line-height:1}
.w-study__ppl{display:inline-flex;align-items:center;gap:3px;font-size:calc(var(--u,1)*12px);font-weight:700;color:#d8c7a6}
.w-study__ppl svg{width:13px;height:13px}
.w-study__chev{width:14px;height:14px;opacity:.65;transition:transform .2s}
.w-study__chip[aria-expanded=true] .w-study__chev{transform:rotate(180deg)}
.w-study__pill{display:inline-flex;align-items:center;gap:5px;height:40px;padding:0 13px!important;border-radius:999px!important;font-size:calc(var(--u,1)*12.5px);font-weight:800;white-space:nowrap;background:linear-gradient(180deg,#f4cf7a,#d9a04e)!important;color:#2a1a0c!important;box-shadow:0 4px 14px rgba(0,0,0,.25)}
.w-study__pill--ghost{background:rgba(30,21,14,.72)!important;color:#f6ead0!important;border:1px solid rgba(233,173,98,.4)!important;backdrop-filter:blur(6px)}
.w-study__card{width:min(calc(100vw - 24px),calc(var(--u,1)*340px));max-height:calc(100dvh - var(--u,1)*58px - 220px);overflow:auto;overscroll-behavior:contain;background:linear-gradient(180deg,rgba(38,26,18,.88),rgba(24,17,12,.92));border:1px solid rgba(233,173,98,.45);border-radius:16px;box-shadow:0 8px 28px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,230,180,.12);backdrop-filter:blur(6px);padding:calc(var(--u,1)*10px) calc(var(--u,1)*12px)}
.w-study__row{display:flex;align-items:center;gap:8px}
.w-study__phase{font-size:calc(var(--u,1)*11px);font-weight:800;letter-spacing:.12em;text-transform:uppercase}
.w-study__btn{display:inline-flex;align-items:center;gap:5px;border-radius:999px!important;padding:5px 11px!important;font-size:calc(var(--u,1)*12px);font-weight:700;background:rgba(255,255,255,.08)!important;border:1px solid rgba(233,173,98,.35)!important;color:#f6ead0!important;white-space:nowrap}
.w-study__btn:hover{background:rgba(233,173,98,.18)!important}
.w-study__btn--on{background:linear-gradient(180deg,#f4cf7a,#d9a04e)!important;color:#2a1a0c!important;border-color:transparent!important}
.w-study__seg{display:inline-flex;border-radius:999px;background:rgba(0,0,0,.25);padding:2px;border:1px solid rgba(233,173,98,.25)}
.w-study__seg button{border-radius:999px!important;padding:3px 10px!important;font-size:calc(var(--u,1)*11px);font-weight:700;color:#cdbfa3!important;gap:4px}
.w-study__seg button[aria-pressed=true]{background:#e9ad62!important;color:#2a1a0c!important}
.w-study__goal{width:100%;background:rgba(0,0,0,.28)!important;border:1px solid rgba(233,173,98,.3)!important;border-radius:10px!important;padding:6px 10px!important;font-size:calc(var(--u,1)*13px);color:#f6ead0;outline:none}
.w-study__goal:focus{border-color:#e9ad62}
.w-study__muted{color:#bfae8e;font-size:calc(var(--u,1)*11.5px)}
.w-study__pop{margin-top:8px}
.w-study__bars{display:flex;align-items:flex-end;gap:6px;height:56px}
.w-study__bars div{flex:1;display:flex;flex-direction:column;align-items:center;gap:2px}
.w-study__bars b{width:100%;border-radius:4px 4px 1px 1px;background:linear-gradient(180deg,#f4cf7a,#b87a3a);min-height:2px}
.w-study__bars span{font-size:9px;color:#bfae8e}
.w-study__ask{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:40;width:min(90vw,360px);pointer-events:auto}
.w-study__ask .w-study__card{width:auto;max-height:none}
@media (pointer:coarse){
  .w-study__btn,.w-study__seg button{min-height:40px}
  .w-study__seg button{padding:3px 12px!important}
  .w-study__goal{min-height:40px;font-size:16px}
}
/* chế độ tập trung: chỉ còn chip đồng hồ + nút thoát (ẩn HUD, cần điều khiển, chat, tổ đội, thông báo, hướng dẫn, chữ trên đầu) */
.w-study-focus :is(.w-hud,.w-joy,.w-social-ui,.w-party-ui,.w-qtoasts,.w-tut,.w-labels){opacity:0!important;pointer-events:none!important;transition:opacity .5s}
/* điện thoại: cột nút "⋯" xổ xuống đè đúng chỗ chip → nhường chỗ */
.w-root:has(.w-topbar__more) .w-study{visibility:hidden}
`;

/** Pha hiện tại: đồng hồ riêng (khi chọn) hoặc nhịp chung của phòng */
function currentView(now: number): PhaseView {
  const s = useStudy.getState();
  return s.mode === "solo" ? soloView(s.solo, now) : roomPhase(now);
}

export function StudyPanel() {
  const vi = useWorld((s) => s.lang === "vi");
  const seat = useStudy((s) => s.seat);
  const focus = useStudy((s) => s.focus);
  const mode = useStudy((s) => s.mode);
  const solo = useStudy((s) => s.solo);
  const goal = useStudy((s) => s.goal);
  const askGoal = useStudy((s) => s.askGoal);
  const ambient = useStudy((s) => s.ambient);
  const vol = useStudy((s) => s.vol);
  const stats = useStudy((s) => s.stats);
  const statsOpen = useStudy((s) => s.statsOpen);
  const [view, setView] = useState<PhaseView>(() => roomPhase(Date.now()));
  const [pres, setPres] = useState({ studying: 0, inRoom: 1 });
  // mặc định chỉ chip đồng hồ (game, không phải trang web); chạm chip để mở bảng chi tiết — nhớ trong world.study.prefs
  const open = useStudy((s) => s.panel);
  const setOpen = (v: boolean) => {
    useStudy.setState({ panel: v });
    savePrefs();
  };
  const [hint, setHint] = useState<number | null>(null);
  const acc = useRef({ pending: 0, block: 0, cycle: -1, phase: "focus" as string, savedAt: 0 });
  const goalRef = useRef<HTMLInputElement>(null);

  // vừa ngồi xuống: thu bảng về chip để nhìn thấy bàn + cửa sổ
  useEffect(() => {
    if (seat !== null) useStudy.setState({ panel: false });
  }, [seat]);

  // Nhịp 1 giây: cập nhật đồng hồ, tiến đồng hồ riêng, cộng thời gian tập trung khi đang NGỒI trong pha học
  useEffect(() => {
    const flush = () => {
      const a = acc.current;
      if (a.pending > 0) {
        saveStats(addFocus(useStudy.getState().stats, dayKey(new Date()), a.pending));
        a.pending = 0;
      }
    };
    let last = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      const dt = Math.min(5000, Math.max(0, now - last));
      last = now;
      const s = useStudy.getState();
      if (s.mode === "solo") {
        const r = tick(s.solo, now);
        if (r.ended) {
          useStudy.setState({ solo: r.s });
          sfx.chime(r.ended === "focus" ? 2 : 1);
        }
      }
      const v = currentView(now);
      const a = acc.current;
      // sang chu kỳ mới: chốt khối học vừa qua (đủ ≥ 60% thời gian ngồi → tính một khối trọn vẹn)
      if (a.cycle !== v.cycle || a.phase !== v.phase) {
        if (a.cycle !== -1 && a.phase === "focus") {
          const blockMs = s.mode === "solo" ? soloView({ ...s.solo, phase: "focus" }, now).dur : 25 * 60_000;
          if (blockCounts(a.block, blockMs)) {
            flush();
            saveStats(addBlock(useStudy.getState().stats));
            if (s.mode === "room") sfx.chime(2);
            if (useStudy.getState().goal.trim()) useStudy.setState({ askGoal: true, focus: false });
          }
        }
        a.cycle = v.cycle;
        a.phase = v.phase;
        a.block = 0;
      }
      const running = s.mode === "room" || s.solo.since !== null;
      if (s.seat !== null && v.phase === "focus" && running) {
        a.pending += dt;
        a.block += dt;
      }
      if (now - a.savedAt > 15000) {
        a.savedAt = now;
        flush();
      }
      setView(v);
      setPres(presence());
      if (s.seat === null) {
        const sg = suggestSeat(occupiedSeats());
        setHint(sg ? sg.id : null);
      }
    }, 1000);
    return () => {
      window.clearInterval(id);
      flush();
    };
  }, []);

  // Chế độ tập trung: ẩn HUD của game (lớp CSS trên gốc), Esc để thoát
  useEffect(() => {
    const root = document.querySelector(".w-root");
    root?.classList.toggle("w-study-focus", focus);
    return () => {
      root?.classList.remove("w-study-focus");
    };
  }, [focus]);
  useEscLayer(focus, () => setFocus(false));

  // ô nhập: chặn phím lọt ra trò chơi (WASD, F, B, J…)
  useEffect(() => {
    const el = goalRef.current;
    if (!el) return;
    const stop = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Enter" || e.key === "Escape") el.blur();
    };
    el.addEventListener("keydown", stop);
    el.addEventListener("keyup", stop);
    return () => {
      el.removeEventListener("keydown", stop);
      el.removeEventListener("keyup", stop);
    };
  });

  const T = (v: string, e: string) => (vi ? v : e);
  const isFocus = view.phase === "focus";
  const k = 1 - view.remain / Math.max(1, view.dur);
  const phaseLabel = isFocus ? T("Đang tập trung", "Focus") : view.phase === "long" ? T("Nghỉ dài", "Long break") : T("Giải lao", "Break");
  const soloPaused = mode === "solo" && solo.since === null;

  const setAmb = (a: Ambient, v = vol) => {
    useStudy.setState({ ambient: a, vol: v });
    setAmbient(a, v);
    savePrefs();
  };
  const answer = (r: GoalResult) => {
    const s = useStudy.getState();
    saveStats(logGoal(s.stats, { day: dayKey(new Date()), text: s.goal, result: r }));
    useStudy.setState({ askGoal: false, goal: r === "done" ? "" : s.goal });
    savePrefs();
  };

  const today = dayKey(new Date());
  const reviews = dueReviews(stats, today);

  return (
    <>
      <style>{CSS}</style>
      <div className="w-study" onPointerDown={(e) => e.stopPropagation()}>
        <div className="w-study__top">
          {/* chip: vòng tiến độ + thời gian còn lại + số người đang học; chạm để mở / thu bảng chi tiết */}
          <button
            type="button"
            className="w-study__chip"
            aria-expanded={!focus && open}
            aria-label={`${phaseLabel}${soloPaused ? ` · ${T("tạm dừng", "paused")}` : ""} ${fmtClock(view.remain)} · ${T(`${pres.studying} đang học · ${pres.inRoom} trong phòng`, `${pres.studying} studying · ${pres.inRoom} here`)}`}
            title={focus ? goal || T("Tập trung vào một việc", "One thing at a time") : open ? T("Thu gọn", "Collapse") : T("Mục tiêu · âm nền · thống kê", "Goal · ambience · stats")}
            onClick={() => !focus && setOpen(!open)}
          >
            <svg className={`w-study__ring ${isFocus ? "" : "is-break"}`} viewBox="0 0 30 30" aria-hidden>
              <circle className="bg" cx="15" cy="15" r="12" />
              <circle className="fg" cx="15" cy="15" r="12" pathLength={100} style={{ strokeDasharray: `${Math.max(0.5, k * 100)} 100` }} />
            </svg>
            <span className="w-study__ctime" style={{ opacity: soloPaused ? 0.6 : 1 }}>
              {fmtClock(view.remain)}
            </span>
            <span className="w-study__ppl">
              <Users aria-hidden />
              {pres.studying}
            </span>
            {!focus && <ChevronDown className="w-study__chev" aria-hidden />}
          </button>
          {focus ? (
            <button type="button" className="w-study__pill w-study__pill--ghost" onClick={() => setFocus(false)} title="Esc">
              <Eye size={15} />
              {T("Thoát", "Exit")}
            </button>
          ) : (
            seat !== null && (
              <button type="button" className="w-study__pill" onClick={() => setFocus(true)} title={T("Ẩn mọi thứ, chỉ còn đồng hồ", "Hide everything but the timer")}>
                <EyeOff size={15} />
                {T("Tập trung", "Focus")}
              </button>
            )
          )}
        </div>

        <AnimatePresence initial={false}>
          {open && !focus && (
            <motion.div className="w-study__card" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }}>
              <div className="w-study__row" style={{ justifyContent: "space-between" }}>
                <div className="w-study__phase" style={{ color: isFocus ? "#f4cf7a" : "#a8c3a0" }}>
                  {phaseLabel}
                  {soloPaused ? ` · ${T("tạm dừng", "paused")}` : ""}
                </div>
                <div className="w-study__seg" role="group" aria-label={T("Đồng hồ", "Timer")}>
                  <button type="button" aria-pressed={mode === "room"} onClick={() => (useStudy.setState({ mode: "room" }), savePrefs())}>
                    {T("Chung", "Room")}
                  </button>
                  <button type="button" aria-pressed={mode === "solo"} onClick={() => (useStudy.setState({ mode: "solo" }), savePrefs())}>
                    {T("Riêng", "Solo")}
                  </button>
                </div>
              </div>
              <p className="w-study__muted mt-1 inline-flex items-center gap-1">
                <Users size={12} />
                {T(`${pres.studying} đang học · ${pres.inRoom} trong phòng`, `${pres.studying} studying · ${pres.inRoom} here`)}
              </p>
              {!isFocus && (
                <p className="w-study__muted mt-1">{T("Giải lao chủ động: đứng dậy vươn vai, uống nước, nhìn xa ~6 m trong 20 giây.", "Active break: stand, stretch, drink water, look ~6 m away for 20 s.")}</p>
              )}
              {mode === "solo" && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <div className="w-study__seg">
                    {PLANS.map((p) => (
                      <button key={p.id} type="button" aria-pressed={solo.plan === p.id} onClick={() => (useStudy.setState({ solo: setPlan(useStudy.getState().solo, p.id) }), savePrefs())}>
                        {p.id}
                      </button>
                    ))}
                  </div>
                  <button type="button" className="w-study__btn" onClick={() => useStudy.setState({ solo: solo.since === null ? start(solo, Date.now()) : pause(solo, Date.now()) })}>
                    {solo.since === null ? <Play size={13} /> : <Pause size={13} />}
                    {solo.since === null ? T("Bắt đầu", "Start") : T("Dừng", "Pause")}
                  </button>
                  <button type="button" className="w-study__btn" aria-label={T("Đặt lại", "Reset")} onClick={() => useStudy.setState({ solo: reset(solo) })}>
                    <RotateCcw size={13} />
                  </button>
                </div>
              )}
              <label className="mt-2 block">
                <span className="w-study__muted mb-1 inline-flex items-center gap-1">
                  <Target size={12} />
                  {T("Mục tiêu phiên này (một việc cụ thể)", "This session's goal (one concrete thing)")}
                </span>
                <input
                  ref={goalRef}
                  className="w-study__goal"
                  maxLength={120}
                  value={goal}
                  placeholder={T("VD: Giải 4 phương trình bậc nhất và thử lại", "e.g. Solve 4 linear equations and check them")}
                  onChange={(e) => useStudy.setState({ goal: e.target.value })}
                  onBlur={savePrefs}
                />
              </label>
              {seat === null ? (
                <Hint id="study-sit" icon={BookOpen} className="mt-2">
                  {T(`Đi tới một ghế trống, bấm ${keyOf("interact")} để ngồi học.`, `Walk to a free chair and press ${keyOf("interact")} to sit.`)}
                  {hint !== null ? T(` Gợi ý: chỗ ${hint + 1}.`, ` Suggested: seat ${hint + 1}.`) : ""}
                </Hint>
              ) : (
                <p className="w-study__muted mt-2">
                  {T(`Cất điện thoại ra xa, bật Không làm phiền. Bước đi hoặc bấm ${keyOf("interact")} để đứng dậy.`, `Put your phone away, turn on Do Not Disturb. Move or press ${keyOf("interact")} to stand up.`)}{" "}
                  <button type="button" className="underline" onClick={() => stand()}>
                    {T("Đứng dậy", "Stand up")}
                  </button>
                </p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="w-study__muted">{T("Âm nền", "Ambience")}</span>
                <div className="w-study__seg">
                  {(
                    [
                      ["off", <VolumeX key="o" size={12} />, T("Tắt", "Off")],
                      ["rain", <CloudRain key="r" size={12} />, T("Mưa", "Rain")],
                      ["fire", <Flame key="f" size={12} />, T("Lửa", "Fire")],
                      ["both", null, T("Cả hai", "Both")],
                    ] as [Ambient, React.ReactNode, string][]
                  ).map(([a, icon, label]) => (
                    <button key={a} type="button" aria-pressed={ambient === a} onClick={() => setAmb(a)} className="inline-flex items-center gap-1">
                      {icon}
                      {label}
                    </button>
                  ))}
                </div>
                {ambient !== "off" && (
                  <input type="range" min={0} max={1} step={0.05} value={vol} aria-label={T("Âm lượng", "Volume")} onChange={(e) => setAmb(ambient, Number(e.target.value))} className="w-24 accent-[#e9ad62]" />
                )}
                <button type="button" className={`w-study__btn ${statsOpen ? "w-study__btn--on" : ""}`} onClick={() => useStudy.setState({ statsOpen: !statsOpen })}>
                  <BarChart3 size={13} />
                  {T("Thống kê", "Stats")}
                </button>
              </div>
              {statsOpen && (
                <div className="w-study__pop">
                  <div className="w-study__bars" aria-label={T("Phút tập trung 7 ngày qua", "Focus minutes, last 7 days")}>
                    {(() => {
                      const days = lastDays(stats, today);
                      const max = Math.max(25, ...days.map((d) => d.min));
                      return days.map((d) => (
                        <div key={d.day} title={`${d.day}: ${d.min}′`}>
                          <b style={{ height: `${(d.min / max) * 44}px` }} />
                          <span>{d.day.slice(8)}</span>
                        </div>
                      ));
                    })()}
                  </div>
                  <p className="w-study__muted mt-1">
                    {T(
                      `Hôm nay ${minutesOn(stats, today)} phút · chuỗi ${streak(stats, today)} ngày · tổng ${totalMinutes(stats)} phút · ${stats.blocks} khối học · mục tiêu đạt ${Math.round(goalRate(stats) * 100)}%`,
                      `Today ${minutesOn(stats, today)} min · ${streak(stats, today)}-day streak · ${totalMinutes(stats)} min total · ${stats.blocks} blocks · goals ${Math.round(goalRate(stats) * 100)}%`,
                    )}
                  </p>
                  {reviews.length > 0 && (
                    <div className="mt-1">
                      <p className="w-study__muted">{T("Ôn lại cách quãng — thử một bài tương tự:", "Spaced review — try a similar problem:")}</p>
                      <ul className="ml-4 list-disc text-xs">
                        {reviews.map((r) => (
                          <li key={r.day + r.text}>
                            {r.text} <span className="w-study__muted">({T(`${r.gap} ngày trước`, `${r.gap}d ago`)})</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <p className="w-study__muted mt-1 opacity-70">{T("Lưu trên máy này, không gửi đi đâu.", "Saved on this device only.")}</p>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {askGoal && (
          <motion.div className="w-study__ask" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} onPointerDown={(e) => e.stopPropagation()}>
            <div className="w-study__card text-center">
              <div className="flex justify-end">
                <button type="button" aria-label={T("Đóng", "Close")} onClick={() => useStudy.setState({ askGoal: false })}>
                  <X size={16} />
                </button>
              </div>
              <p className="w-study__phase text-[#f4cf7a]">{T("Hết khối học", "Block complete")}</p>
              <p className="mt-1 text-sm">{T("Bạn đã đạt mục tiêu chưa?", "Did you reach your goal?")}</p>
              <p className="mt-1 text-sm italic text-[#e9d9b8]">“{goal}”</p>
              <div className="mt-3 flex justify-center gap-2">
                <button type="button" className="w-study__btn w-study__btn--on" onClick={() => answer("done")}>
                  {T("Xong rồi", "Done")}
                </button>
                <button type="button" className="w-study__btn" onClick={() => answer("part")}>
                  {T("Một phần", "Partly")}
                </button>
                <button type="button" className="w-study__btn" onClick={() => answer("no")}>
                  {T("Chưa", "Not yet")}
                </button>
              </div>
              <p className="w-study__muted mt-2">{T("Mẹo nhớ lâu: cuối phiên tự giải lại một bài mà không nhìn lời giải.", "Tip: end by solving one problem from memory, then check.")}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
