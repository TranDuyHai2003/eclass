"use client";
/**
 * "Đấu Pha Lê": sảnh → nhà của em → chuẩn bị → giao tranh → kết quả hiệp → … → tổng kết.
 * Cảnh 3D (DuelStage) nằm dưới suốt các màn, giao diện phủ lên. Máy chủ giữ trận: tải lại trang thì `lobby.match` đưa vào đánh tiếp.
 */
import dynamic from "next/dynamic";
import { Component, memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ActiveMatch, FoeCard, HomeReq, LobbyRes, RoundRes } from "@/lib/phao-dai/duel/api";
import { applyHome, homePower, type HomeAction } from "@/lib/phao-dai/duel/home";
import type { DuelEvent } from "@/lib/phao-dai/duel/fight";
import { advise, autoOrders, checkOrders, scout } from "@/lib/phao-dai/duel/match";
import { BEATS, RULES, TROOP_KINDS, TROOPS } from "@/lib/phao-dai/duel/rules";
import type { Command, MatchState, Orders, TroopKind } from "@/lib/phao-dai/duel/types";
import type { Topic } from "@/lib/phao-dai/questions";
import { sound } from "../audio";
import { TurnIcon } from "../icons";
import { QuestionModal, type QuestionSource } from "../QuestionModal";
import { loadSettings, saveSettings } from "../storage";
import { TopicPicker, topicLine } from "../TopicPicker";
import { PdStyles } from "../ui";
import { createTicks, Dialog, DuelStyles, left, MatchTop, percent } from "./bits";
import { DuelError, isOffline, pickApi, type DuelApi } from "./client-api";
import { FightHud, type Speed } from "./FightHud";
import { HomeEditor } from "./HomeEditor";
import { Intro, Lobby } from "./Lobby";
import { introSeen, loadNotes, markIntroSeen, noteAnswer, noteCommands, notePending, noteRound } from "./notes";
import { EMPTY, Prepare } from "./Prepare";
import { MatchResult, RoundEnd } from "./Results";
import type { DuelStageProps, StageControl, StageTick } from "./stage-types";

const DuelStage = memo(dynamic(() => import("./DuelStage"), { ssr: false }) as React.ComponentType<DuelStageProps>);

type Phase = "lobby" | "home" | "prep" | "fight" | "round" | "end";
const TOP = 58;
/** Mấy trận đầu thì nói thẳng nên ra quân nào; sau đó em tự đọc trinh sát mà chọn */
const GUIDED = 3;
const TOWER_SFX = { cannon: "cannon", tesla: "zap", frost: "frost", archer: "arrow", alchemy: "toss" } as const;

/** Máy không vẽ được 3D (WebGL tắt, hết bộ nhớ): vẫn chơi được, chỉ không có cảnh */
class StageGuard extends Component<{ onFail: () => void; children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError = () => ({ bad: true });
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.bad ? null : this.props.children;
  }
}

/** Loại quân tốn nhiều vàng nhất trong lệnh */
function mainTroop(o: Orders): TroopKind | null {
  let best: TroopKind | null = null;
  for (const k of TROOP_KINDS) if ((o.squads[k] ?? 0) * TROOPS[k].gold > (best ? (o.squads[best] ?? 0) * TROOPS[best].gold : 0)) best = k;
  return best;
}

export function DuelClient({ topics, picked, onPick, onExit }: { topics: Topic[]; picked: string[]; onPick: (ids: string[]) => void; onExit: () => void }) {
  const [api, setApi] = useState<DuelApi | null>(null);
  const [lobby, setLobby] = useState<LobbyRes | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("lobby");
  const [match, setMatch] = useState<ActiveMatch | null>(null);
  const [orders, setOrders] = useState<Orders>(EMPTY);
  const [fight, setFight] = useState<DuelStageProps["fight"]>(null);
  const [res, setRes] = useState<RoundRes | null>(null);
  const [sending, setSending] = useState(false);
  /** Hiệp đã diễn xong, đang gửi lệnh để chốt */
  const [settling, setSettling] = useState(false);
  /** Phó tướng hô thay mọi lệnh */
  const [deputy, setDeputy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [starting, setStarting] = useState<string | null>(null);
  const [homeBusy, setHomeBusy] = useState(false);
  const [slot, setSlot] = useState<number | null>(null);
  const [speed, setSpeed] = useState<Speed>(1);
  const [paused, setPaused] = useState(false);
  /** Mỗi lần tăng thì cảnh quay 45° */
  const [turn, setTurn] = useState(0);
  const [asking, setAsking] = useState(false);
  const [quitting, setQuitting] = useState(false);
  const [picking, setPicking] = useState(false);
  const [intro, setIntro] = useState(() => !introSeen());
  const [muted, setMuted] = useState(() => loadSettings().muted);
  const [toast, setToast] = useState<{ text: string; key: number; good: boolean } | null>(null);
  const [ready, setReady] = useState(false);
  const [noStage, setNoStage] = useState(false);
  const [bottom, setBottom] = useState(0);
  const [ticks] = useState(createTicks);
  /** Đã mở câu hỏi mà chưa trả lời */
  const [pending, setPending] = useState(false);
  /** Hỏi lại trước khi làm việc có mất mát */
  const [ask, setAsk] = useState<{ title: string; text: string; yes: string; go: () => void } | null>(null);
  /** Hiệp kết thúc vì bấm Bỏ qua: dọn quân đang đánh dở khỏi cảnh */
  const [skipped, setSkipped] = useState(false);
  const hints = useRef(0);
  /** Máy chủ có thể đã ghi câu trả lời mà máy này chưa biết */
  const stale = useRef(false);
  const live = useRef(false);
  const control = useRef<StageControl | null>(null);
  /** Hiệp đang diễn: cần đủ để chốt với máy chủ */
  const current = useRef<{ m: ActiveMatch; o: Orders; closing: boolean } | null>(null);

  const say = useCallback((text: string, good = false) => setToast({ text, key: Date.now(), good }), []);
  const fail = useCallback((e: unknown) => say(e instanceof Error ? e.message : "Có lỗi, thử lại nhé."), [say]);

  const enter = useCallback((m: ActiveMatch) => {
    setMatch(m);
    setOrders(EMPTY);
    setFight(null);
    setRes(null);
    setFailed(null);
    setSettling(false);
    setPending(!!loadNotes(m.id).pending);
    setPhase("prep");
  }, []);

  const refresh = useCallback(
    async (a: DuelApi, resume: boolean) => {
      setLoadError(null);
      try {
        const l = await a.lobby();
        setLobby(l);
        if (resume && l.match) enter(l.match);
        return l;
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : "Không vào được sảnh.");
        return null;
      }
    },
    [enter],
  );

  useEffect(() => {
    let off = false;
    void pickApi().then((a) => {
      if (off) return;
      setApi(a);
      void refresh(a, true);
    });
    return () => {
      off = true;
    };
  }, [refresh]);

  useEffect(() => {
    sound.setMuted(loadSettings().muted);
    const unlock = () => sound.unlock();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);
  const mute = () => {
    const s = saveSettings({ muted: !muted });
    setMuted(s.muted);
    sound.setMuted(s.muted);
  };

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(id);
  }, [toast]);

  /** Bảng dưới cao bao nhiêu thì cảnh 3D chừa bấy nhiêu */
  const measure = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const side = el.dataset.inset === "portrait" && window.innerWidth >= 640;
      setBottom(side ? 0 : Math.round(Math.min(window.innerHeight * 0.74, window.innerHeight - el.offsetTop - (el.offsetParent as HTMLElement).getBoundingClientRect().top)));
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      setBottom(0);
    };
  }, []);

  /* ---- nhà của em ---- */
  const askHome = async (r: HomeReq, done = "") => {
    if (!api || !lobby) return;
    const quiet = r.type === "defense" || r.type === "showName" || r.type === "seen";
    // việc không tốn gì: đổi trên màn ngay, máy chủ báo lỗi thì tải lại
    if (r.type === "defense") setLobby({ ...lobby, home: { ...lobby.home, defense: r.defense } });
    else if (r.type === "showName") setLobby({ ...lobby, showName: r.on });
    else if (r.type === "seen") setLobby({ ...lobby, unseen: 0 });
    else {
      const t = applyHome(lobby.home, lobby.stone, r);
      if (!t.ok) return say(t.error);
      setHomeBusy(true);
    }
    try {
      const h = await api.home(r);
      if (!quiet) setLobby((l) => l && { ...l, home: h.home, stone: h.stone });
      if (done) say(done, true);
      if (!quiet) sound.play(r.type === "build" || r.type === "remove" ? "build" : "upgrade");
    } catch (e) {
      fail(e);
      if (!isOffline(e) || quiet) void refresh(api, false);
    } finally {
      setHomeBusy(false);
    }
  };

  /* ---- vào trận ---- */
  const attack = async (f: FoeCard, sure = false) => {
    if (!api || starting) return;
    // đi công bạn thì máy chủ bỏ khiên của mình (công nhà máy thì không)
    if (!sure && !f.bot && lobby && left(lobby.shieldUntil))
      return setAsk({ title: "Em đang có khiên", text: `Khiên còn ${left(lobby.shieldUntil)}. Đi công nhà bạn thì khiên tắt ngay, bạn khác có thể tới công em.`, yes: "Vẫn đi công", go: () => void attack(f, true) });
    setStarting(f.id);
    try {
      const m = await api.start({ foe: f.id });
      sound.play("wave");
      hints.current = 0;
      enter(m);
    } catch (e) {
      fail(e);
      if (!isOffline(e)) {
        setPhase("lobby");
        void refresh(api, true);
      }
    } finally {
      setStarting(null);
    }
  };
  const quit = async () => {
    if (!api || !match) return;
    setQuitting(false);
    try {
      await api.quit(match.id);
      toLobby();
    } catch (e) {
      fail(e);
    }
  };
  const toLobby = () => {
    setPhase("lobby");
    setMatch(null);
    setFight(null);
    setRes(null);
    if (api) void refresh(api, false);
  };

  /* ---- một hiệp ---- */
  const hint = () => {
    if (!match) return;
    const s = match.state;
    // thử vài đội hình, lấy đội ít quân bị đối phương khắc chế nhất: gợi ý cho người mới không được tự bắn vào chân
    const weak = BEATS[scout(s)];
    const risk = (o: Orders) => (o.squads[weak] ?? 0) * TROOPS[weak].gold;
    const list = Array.from({ length: 6 }, () => autoOrders(s.sides[0], advise(s), s.seed + s.round * 101 + hints.current++ * 13));
    setOrders(list.reduce((a, b) => (risk(b) < risk(a) ? b : a)));
    sound.play("click");
  };
  /** Máy chủ đã khoá đội hình: diễn hiệp, người chơi hô lệnh ngay trong lúc diễn */
  const play = useCallback(
    (m: ActiveMatch, o: Orders) => {
      current.current = { m, o, closing: false };
      ticks.set(null);
      setPending(false);
      setSkipped(false);
      setSettling(false);
      live.current = true;
      setPaused(false);
      setFight({ id: `${m.id}:${m.state.round}`, match: m.state, mine: o });
      setPhase("fight");
      sound.play("wave");
    },
    [ticks],
  );
  const send = async (sure = false) => {
    if (!api || !match || sending) return;
    if (pending && !sure) return setAsk({ title: "Còn một câu chưa trả lời", text: "Em đã mở câu hỏi mà chưa trả lời. Ra quân bây giờ thì câu đó tính là sai.", yes: "Cứ ra quân", go: () => void send(true) });
    const bad = checkOrders(match.state.sides[0], orders);
    if (bad) return say(bad);
    setSending(true);
    try {
      const { state } = await api.open({ match: match.id, round: match.state.round, orders });
      setFailed(null);
      const m = { ...match, state };
      setMatch(m);
      play(m, { ...orders, auto: deputy || noStage });
    } catch (e) {
      if (isOffline(e)) setFailed(e instanceof DuelError ? e.message : "Mất kết nối.");
      else await sync(api, match, e);
    } finally {
      setSending(false);
    }
  };
  /** Diễn xong (hoặc bỏ qua, hoặc tải lại trang giữa hiệp): gửi các lệnh đã bấm, máy chủ đánh đúng hiệp ấy và trả kết quả */
  const settle = async (a: DuelApi, m: ActiveMatch, o: Orders, cmds: Command[]) => {
    const { auto = true, ...plain } = o;
    setSettling(true);
    setFailed(null);
    try {
      const r = await a.round({ match: m.id, round: m.state.round, orders: plain, cmds, auto });
      const s = m.state;
      const main = mainTroop(o);
      noteRound(m.id, { round: s.round, hit: percent(r.coreBefore[1], s.sides[1].coreMax) - percent(r.coreAfter[1], s.sides[1].coreMax), smart: main === advise(s), main });
      setFight({ id: `${m.id}:${s.round}`, match: s, mine: { ...o, cmds } });
      setRes(r);
      setSettling(false);
      setPhase("round");
    } catch (e) {
      if (isOffline(e)) return setFailed(e instanceof DuelError ? e.message : "Mất kết nối.");
      setSettling(false);
      await sync(a, m, e);
    }
  };
  /** Chốt hiệp đang diễn, đúng một lần; `rest` = phần còn lại giao phó tướng */
  const close = (rest: boolean) => {
    const c = current.current;
    if (!c || c.closing || !api) return;
    c.closing = true;
    live.current = false;
    if (rest) control.current?.command("auto");
    c.o = { ...c.o, cmds: [...(control.current?.commands() ?? [])] };
    void settle(api, c.m, c.o, c.o.cmds!);
  };
  const command = (kind: Command["kind"]) => {
    const c = current.current;
    if (!c || !control.current?.command(kind)) return;
    if (kind === "charge" || kind === "guard") sound.play(kind === "charge" ? "roar" : "build");
    noteCommands(c.m.id, { round: c.m.state.round, list: control.current.commands(), auto: c.o.auto ?? true });
  };
  /** Máy chủ không nhận hiệp này (mở hai thẻ, trận để quá lâu): lấy trạng thái thật rồi đi tiếp từ đó */
  const sync = async (a: DuelApi, m: ActiveMatch, e: unknown) => {
    const l = await refresh(a, false);
    if (!l) return setFailed("Mất kết nối.");
    setFailed(null);
    fail(e);
    setFight(null);
    if (l.match?.id === m.id && !l.match.open) {
      setMatch(l.match);
      setPhase("prep");
      if (l.match.state.round !== m.state.round) setOrders(EMPTY);
    } else {
      setMatch(null);
      setPhase("lobby");
    }
  };
  // vào lại trang giữa lúc diễn: đội hình đã khoá ở máy chủ, chốt luôn với các lệnh đã kịp bấm, phần còn lại phó tướng lo
  const reopened = match?.open && phase === "prep" ? match : null;
  useEffect(() => {
    if (!reopened || !api) return;
    const saved = loadNotes(reopened.id).cmds;
    const mine = saved?.round === reopened.state.round ? saved : null;
    const last = mine?.list.at(-1)?.at ?? 0;
    const o: Orders = { ...reopened.open!, auto: mine?.auto ?? true, cmds: mine ? [...mine.list, { at: last + 1, kind: "auto" }] : [] };
    current.current = { m: reopened, o, closing: true };
    setSkipped(true);
    setFight({ id: `${reopened.id}:${reopened.state.round}`, match: reopened.state, mine: o });
    setPhase("fight");
    void settle(api, reopened, o, o.cmds!);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy khi vừa vào lại trận
  }, [reopened, api]);

  const closer = useRef(close);
  useEffect(() => {
    closer.current = close;
  });
  const onFightEnd = useCallback(() => closer.current(false), []);
  const skip = useCallback(() => {
    closer.current(true);
    setSkipped(true);
  }, []);
  // diễn xong: cập nhật trạng thái trận; hiệp cuối thì ngắm cảnh một chút rồi sang tổng kết
  const over = phase === "round" && !!res?.end;
  useEffect(() => {
    if (phase !== "round" || !res) return;
    ticks.set(null);
    setMatch((m) => m && { ...m, state: res.state, open: null });
    if (res.end) sound.play(res.end.won ? "win" : "lose");
  }, [phase, res, ticks]);
  useEffect(() => {
    if (!over || !api) return;
    const id = setTimeout(() => setPhase("end"), noStage ? 0 : 1300);
    void refresh(api, false);
    return () => clearTimeout(id);
  }, [over, api, noStage, refresh]);

  const next = () => {
    setSkipped(false);
    setFight(null);
    setRes(null);
    setOrders(EMPTY);
    setPhase("prep");
  };

  // cảnh 3D hỏng hoặc đứng hình thì không bắt em chờ mãi
  useEffect(() => {
    if (phase !== "fight" || paused || settling) return;
    if (noStage) {
      const id = setTimeout(onFightEnd, 600);
      return () => clearTimeout(id);
    }
    let last = ticks.get()?.t ?? -1;
    let still = 0;
    const id = setInterval(() => {
      if (document.hidden) return;
      const t = ticks.get()?.t ?? -1;
      still = t === last ? still + 1 : 0;
      last = t;
      if (still >= 8) skip();
    }, 1500);
    return () => clearInterval(id);
  }, [phase, paused, settling, noStage, ticks, onFightEnd, skip]);

  const onTick = useCallback((t: StageTick) => void (live.current && ticks.set(t)), [ticks]);
  const onEvents = useCallback((ev: DuelEvent[]) => {
    if (!live.current) return;
    for (const e of ev) {
      if (e.type === "shoot") sound.play("arrow");
      else if (e.type === "strike") sound.play("clash");
      else if (e.type === "siege") sound.play("leak");
      else if (e.type === "tower") sound.play(TOWER_SFX[e.kind]);
      else if (e.type === "meteor") sound.play("meteor");
      else if (e.type === "spell" && e.kind === "freeze") sound.play("freeze");
      else if (e.type === "warn" && e.side) sound.play("wave");
      else if (e.type === "call" && e.side) sound.play(e.kind === "charge" ? "roar" : "build");
      else if (e.type === "fall" && e.kind === "golem") sound.play("boom");
    }
  }, []);
  const onControl = useCallback((c: StageControl | null) => void (control.current = c), []);
  const onReady = useCallback(() => setReady(true), []);
  const onSelectSlot = useCallback((s: number) => setSlot(s), []);

  /* ---- câu hỏi ---- */
  const matchId = match?.id ?? null;
  const source = useMemo<QuestionSource | undefined>(
    () =>
      api && matchId
        ? {
            load: async () => {
              try {
                const q = await api.question({ match: matchId, topics: picked });
                notePending(matchId, true);
                setPending(true);
                return q;
              } catch (e) {
                stale.current = true;
                throw e;
              }
            },
            check: async (q, choice) => {
              const send = () => api.answer({ match: matchId, token: q.token, choice });
              try {
                // gửi lại cùng một câu thì máy chủ trả kết quả đã chấm: mạng chập chờn cứ thử thêm một lần
                const r = await send().catch((e) => (isOffline(e) ? send() : Promise.reject(e)));
                setMatch((m) => m && { ...m, state: r.state });
                notePending(matchId, false);
                setPending(false);
                return r;
              } catch (e) {
                stale.current = true;
                throw e;
              }
            },
          }
        : undefined,
    [api, matchId, picked],
  );
  const onAnswered = useCallback(
    (correct: boolean, topic: string) => {
      sound.play(correct ? "correct" : "wrong");
      if (matchId) noteAnswer(matchId, topic, correct);
      return correct ? 1 : 0;
    },
    [matchId],
  );

  const closeAsk = async () => {
    setAsking(false);
    if (!stale.current || !api || !matchId) return;
    stale.current = false;
    const l = await refresh(api, false);
    if (l?.match?.id === matchId) {
      setMatch(l.match);
      if (l.match.state.asked >= RULES.questions) {
        notePending(matchId, false);
        setPending(false);
      }
    } else if (l) toLobby();
  };

  /* ---- móc cho test e2e, không có ở bản production ---- */
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const w = window as unknown as { __duel?: unknown };
    w.__duel = { phase, state: match?.state ?? null, match: matchId, orders, home: lobby?.home ?? null, stone: lobby?.stone ?? null, ready, noStage, tick: () => ticks.get() };
    return () => {
      delete w.__duel;
    };
  }, [phase, match, matchId, orders, lobby, ready, noStage, ticks]);

  // đối thủ cho nút Đánh tiếp: nhà máy vừa đánh, không thì nhà công được có sức gần nhất
  const again = useMemo(() => {
    if (!lobby) return null;
    const free = lobby.foes.filter((f) => !f.blocked);
    const mine = homePower(lobby.home);
    return free.find((f) => f.bot && f.bot === match?.bot) ?? free.sort((a, b) => Math.abs(a.power - mine) - Math.abs(b.power - mine))[0] ?? null;
  }, [lobby, match?.bot]);

  const inMatch = phase !== "lobby" && phase !== "home" && !!match;
  const st: MatchState | null = match?.state ?? null;
  const shown = phase === "fight" && fight ? fight.match : st;
  const coreLeft = useMemo<[number, number]>(() => (shown && inMatch ? [shown.sides[0].core / shown.sides[0].coreMax, shown.sides[1].core / shown.sides[1].coreMax] : [1, 1]), [shown, inMatch]);

  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-gradient-to-b from-[#4fb0f5] via-[#bfe8ff] to-[#7fc36a] text-slate-100" data-testid="duel" data-phase={phase}>
      <PdStyles />
      <DuelStyles />
      {lobby && !noStage && (
        <StageGuard onFail={() => setNoStage(true)}>
          <div className="absolute inset-0 touch-none">
            <DuelStage
              view={inMatch ? "match" : "home"}
              mine={inMatch ? shown!.sides[0].home : lobby.home}
              theirs={inMatch ? shown!.sides[1].home : null}
              coreLeft={coreLeft}
              fight={skipped ? null : fight}
              onControl={onControl}
              speed={speed}
              paused={paused}
              turn={turn}
              selectedSlot={phase === "home" ? slot : null}
              onSelectSlot={onSelectSlot}
              insetTop={TOP}
              insetBottom={inMatch && phase !== "prep" ? 66 : bottom}
              onReady={onReady}
              onFightEnd={onFightEnd}
              onTick={onTick}
              onEvents={onEvents}
            />
          </div>
        </StageGuard>
      )}

      {!lobby && (
        <div className="absolute inset-0 grid place-items-center p-4">
          <div className="pd-panel w-full max-w-sm p-5 text-center" role="status">
            <p className="pd-ink-sm text-lg font-black text-amber-200">{loadError ? "Chưa vào được sảnh" : "Đang mở cổng thành…"}</p>
            {loadError && (
              <>
                <p className="mt-1 text-sm text-slate-100">{loadError}</p>
                <div className="mt-4 flex gap-2">
                  <button type="button" onClick={onExit} className="pd-btn pd-night pd-ink-sm flex-1 py-2.5" data-testid="duel-exit">
                    Về màn chọn
                  </button>
                  <button type="button" onClick={() => api && void refresh(api, true)} className="pd-btn pd-gold flex-1 py-2.5">
                    Thử lại
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {lobby && phase === "lobby" && (
        <Lobby
          lobby={intro ? { ...lobby, unseen: 0 } : lobby}
          topicText={topicLine(topics, new Set(picked)) ?? ""}
          onTopics={() => setPicking(true)}
          onExit={onExit}
          onEdit={() => {
            setSlot(0);
            setPhase("home");
          }}
          onAttack={(f) => void attack(f)}
          starting={starting}
          onShowName={(on) => void askHome({ type: "showName", on })}
          onSeen={() => void askHome({ type: "seen" })}
          onHelp={() => setIntro(true)}
          onReload={() => api && void refresh(api, false)}
          muted={muted}
          onMute={mute}
          measure={measure}
        />
      )}
      {lobby && phase === "home" && <HomeEditor home={lobby.home} stone={lobby.stone} slot={slot} onSlot={setSlot} onAction={(a: HomeAction, done) => void askHome(a, done)} busy={homeBusy} onBack={() => setPhase("lobby")} measure={measure} />}

      {inMatch && shown && (
        <MatchTop
          foe={match!.foe}
          state={shown}
          round={phase === "round" && res ? res.state.round - 1 : shown.round}
          rounds={RULES.rounds}
          ticks={ticks}
          onQuit={phase === "prep" && !sending ? () => setQuitting(true) : null}
          muted={muted}
          onMute={mute}
        />
      )}
      {(phase === "prep" || phase === "fight") && !noStage && (
        <button type="button" onClick={() => setTurn((n) => n + 1)} aria-label="Xoay góc nhìn" title="Xoay góc nhìn. Kéo để dời, chụm hoặc lăn chuột để phóng to" data-testid="duel-turn" className="pd-btn pd-night pd-in absolute right-2 top-[60px] grid h-10 w-10 place-items-center sm:right-3">
          <TurnIcon right className="h-6 w-6" />
        </button>
      )}
      {phase === "prep" && st && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 *:pointer-events-auto">
          <Prepare
            state={st}
            orders={orders}
            onOrders={(o) => {
              setOrders(o);
              setFailed(null);
              sound.play("click");
            }}
            pending={pending && st.asked < RULES.questions}
            onAsk={() => st.asked < RULES.questions && setAsking(true)}
            onHint={hint}
            onSend={() => void send()}
            sending={sending}
            failed={failed}
            fresh={lobby?.log.length === 0 || st.round === 1}
            guide={(lobby?.log.filter((x) => x.attack).length ?? 0) < GUIDED}
            busy={asking || quitting || !!ask}
            measure={measure}
          />
        </div>
      )}
      {phase === "fight" && fight && <FightHud key={fight.id} round={fight.match.round} ticks={ticks} speed={speed} onSpeed={setSpeed} paused={paused} onPause={setPaused} onSkip={skip} onCommand={command} deputy={deputy} onDeputy={(on) => {
        setDeputy(on);
        command(on ? "auto" : "manual");
      }} sending={settling} failed={failed} onRetry={() => current.current && api && void settle(api, current.current.m, current.current.o, current.current.o.cmds ?? [])} />}
      {phase === "round" && res && !res.end && fight && <RoundEnd res={res} before={fight.match} mine={fight.mine} onNext={next} />}
      {phase === "end" && res?.end && match && <MatchResult res={res} foe={match.foe} notes={loadNotes(match.id)} onLobby={toLobby} onAgain={() => again && void attack(again)} again={starting ? "Đang tới…" : (again?.name ?? null)} />}

      {asking && source && st && (
        <QuestionModal
          topics={picked}
          answerTime={RULES.answerTime}
          cooldownUntil={0}
          source={source}
          canAskMore={st.asked < RULES.questions}
          onAnswered={onAnswered}
          onClose={() => void closeAsk()}
        />
      )}
      {quitting && (
        <Dialog title="Rời trận này?" onClose={() => setQuitting(false)} className="max-w-sm" testId="duel-quit-ask">
          <p className="px-4 text-sm leading-snug text-slate-100">Trận sẽ huỷ, không ai mất gì. Nếu chỉ muốn nghỉ một lát, em cứ đóng trang: trận còn giữ trong 2 giờ.</p>
          <div className="flex gap-2 p-4">
            <button type="button" onClick={() => void quit()} data-testid="duel-quit-yes" className="pd-btn pd-night pd-ink-sm flex-1 py-2.5">
              Rời trận
            </button>
            <button type="button" onClick={() => setQuitting(false)} className="pd-btn pd-green pd-ink-sm flex-1 py-2.5 text-lg">
              Đánh tiếp
            </button>
          </div>
        </Dialog>
      )}
      {ask && (
        <Dialog title={ask.title} onClose={() => setAsk(null)} className="max-w-sm" testId="duel-ask-sure">
          <p className="px-4 text-sm leading-snug text-slate-100">{ask.text}</p>
          <div className="flex gap-2 p-4">
            <button
              type="button"
              onClick={() => {
                setAsk(null);
                ask.go();
              }}
              data-testid="duel-sure-yes"
              className="pd-btn pd-night pd-ink-sm flex-1 py-2.5"
            >
              {ask.yes}
            </button>
            <button type="button" onClick={() => setAsk(null)} className="pd-btn pd-green pd-ink-sm flex-1 py-2.5 text-lg">
              Khoan đã
            </button>
          </div>
        </Dialog>
      )}
      {picking && <TopicPicker topics={topics} picked={new Set(picked)} onPick={(s) => onPick([...s])} onClose={() => setPicking(false)} />}
      {lobby && intro && phase === "lobby" && (
        <Intro
          onClose={() => {
            markIntroSeen();
            setIntro(false);
          }}
        />
      )}

      {toast && (
        <div key={toast.key} className="pointer-events-none absolute inset-x-0 top-16 z-50 flex justify-center px-3">
          <div role="status" className={`pd-in pd-ink-sm rounded-2xl border-[2.5px] border-[#1a1530] bg-gradient-to-b px-4 py-2 text-center text-sm font-black text-white shadow-lg ${toast.good ? "from-lime-500 to-green-700" : "from-rose-500 to-rose-700"}`}>
            {toast.text}
          </div>
        </div>
      )}
    </div>
  );
}
