"use client";
import { Canvas } from "@react-three/fiber";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { bossSkill, DIFFICULTIES, ECONOMY, ENEMIES, PERKS, SKILLS, TOWER_KINDS, WAVES, type PerkId, type SkillKind, type TowerKind } from "@/lib/phao-dai/config";
import type { Topic } from "@/lib/phao-dai/questions";
import {
  applyAnswer, build, callEarly, castFreeze, castMeteor, choosePerk, goEndless, isStunned, raiseShield, rescue, sell, setFocus, skillCooldown, skillCost, specialize, startWave, upgrade,
  type ActionResult, type GameEvent,
} from "@/lib/phao-dai/sim";
import { sound } from "./audio";
import { Controller, hudEqual, type Hud } from "./controller";
import { CoinIcon, CrystalIcon, HeartIcon, MeteorIcon, ShieldIcon, SnowIcon, SoundIcon, TurnIcon } from "./icons";
import { FullscreenButton } from "./fullscreen";
import { FloatText } from "./Overlay";
import { PerkIcon, PerkModal } from "./PerkModal";
import { QuestionModal } from "./QuestionModal";
import { Scene, type SceneProps, type TowerView } from "./Scene";
import { ResGovernor } from "./resolution";
import { loadSettings, recordBest, recordEndless, saveSettings, type Quality, type Settings, type Setup, type Tier, rememberSlow, weakDevice } from "./storage";
import { Tutorial } from "./Tutorial";
import { TowerPanel } from "./TowerPanel";
import { Counter, PdStyles, Stars } from "./ui";
import { WavePreview } from "./WavePreview";

const FIRE_SFX = { cannon: "cannon", tesla: "zap", frost: "frost", archer: "arrow", alchemy: "toss", barracks: "clash" } as const;
const INSET_TOP = 60;
const INSET_BOTTOM = 76;
const QUALITY_NAME: Record<Quality, string> = { auto: "Tự động", high: "Cao", mid: "Vừa", low: "Thấp" };
/** Số điểm ảnh vẽ trên mỗi điểm màn hình: giữ hình nét ở điện thoại mà không quá nặng */
/** Độ nét [tối đa, tối thiểu] theo mức vẽ; trong khoảng này máy tự chỉnh cho mượt (resolution.ts) */
const DPR: Record<Tier, [number, number]> = { high: [1.5, 1], mid: [1.5, 0.85], low: [1.25, 0.72] };
/** Đã giảm hết độ nét mà FPS vẫn dưới mức này 2 lần đo liền (mỗi lần 2,5 giây) thì xuống mức Thấp */
const LOW_FPS = 45;

interface Result {
  won: boolean;
  newBest: boolean;
  /** Ngã ở Vô Tận: đã trụ tới đợt này */
  endless?: number;
}
type Speed = 1 | 2 | 3;

/** Phần 3D tách riêng: số vàng, đồng hồ trên giao diện đổi liên tục nhưng cảnh không phải dựng lại theo */
const Battlefield = memo(function Battlefield({ res, onMiss, ...scene }: SceneProps & { res: number; onMiss: () => void }) {
  return (
    <Canvas flat shadows={scene.tier === "high" ? "soft" : "percentage"} dpr={res} gl={GL} onPointerMissed={onMiss}>
      <Scene {...scene} />
    </Canvas>
  );
});
const GL = { antialias: true, alpha: false, powerPreference: "high-performance" } as const;

/** Một trận: cảnh 3D + giao diện. Engine nằm trong Controller (mutable), giao diện đọc ảnh chụp `Hud`. */
export function GameView({ setup, topics, onExit, onRestart }: { setup: Setup; topics: Topic[]; onExit: () => void; onRestart: () => void }) {
  const [ctrl] = useState(() => {
    const c = new Controller(setup.difficulty, setup.map, Math.floor(Math.random() * 1e9));
    c.cinematic = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    c.playCine("intro");
    return c;
  });
  /** Đang lia máy quay tới trùm */
  const [bossIntro, setBossIntro] = useState(false);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  /** Chế độ Tự động đang ở mức Thấp */
  const [autoLow, setAutoLow] = useState(weakDevice);
  const [targeting, setTargeting] = useState(false);
  const [tutorial, setTutorial] = useState(() => !settings.tutorialDone);
  const [hud, setHud] = useState<Hud>(() => ctrl.hud());
  const hudRef = useRef(hud);
  const bossRef = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [towers, setTowers] = useState<TowerView[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [paused, setPausedState] = useState(false);
  const [speed, setSpeedState] = useState<Speed>(1);
  const [asking, setAskingState] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  /** Vàng thưởng của đợt vừa qua (hiện cạnh bảng "Đợt tới") */
  const [bonus, setBonus] = useState<number | null>(null);
  /** Bảng Phước Lành mở sau một nhịp để kịp thấy con quái cuối gục */
  const [perkOpen, setPerkOpen] = useState(false);
  /** Trùm đang gồng: tên chiêu và cách chặn */
  const [warn, setWarn] = useState<{ name: string; tip: string; key: number } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [hurt, setHurt] = useState(0);
  const diff = DIFFICULTIES[setup.difficulty];
  const map = ctrl.game.map;
  const tier: Tier = settings.quality === "auto" ? (autoLow ? "low" : "mid") : settings.quality;
  const governor = useMemo(() => new ResGovernor(window.devicePixelRatio || 1, ...DPR[tier]), [tier]);
  const [res, setRes] = useState({ governor, value: governor.value });
  const lastFrame = useRef(0);
  const topicNames = topics.filter((t) => setup.topics.includes(t.id)).map((t) => t.name);

  const syncTowers = useCallback(() => setTowers(ctrl.game.towers.map((t) => ({ id: t.id, pad: t.pad, kind: t.kind, level: t.level, branch: t.branch }))), [ctrl]);
  const say = useCallback((text: string) => setToast({ text, key: Date.now() }), []);
  const act = useCallback(
    (r: ActionResult, ok?: () => void) => {
      if (!r.ok) say(r.error);
      else {
        syncTowers();
        ok?.();
      }
    },
    [say, syncTowers],
  );

  const setPaused = (v: boolean) => {
    ctrl.setPaused(v);
    setPausedState(v);
  };
  const setAsking = useCallback(
    (v: boolean) => {
      ctrl.setAsking(v);
      setAskingState(v);
    },
    [ctrl],
  );

  // ảnh chụp HUD: chỉ setState khi có thay đổi
  const onFrame = useCallback(() => {
    const t = performance.now();
    const next = governor.frame(t - lastFrame.current);
    lastFrame.current = t;
    if (next) setRes({ governor, value: next });
    const h = ctrl.hud();
    if (!hudEqual(h, hudRef.current)) {
      hudRef.current = h;
      setHud(h);
    }
    const b = ctrl.cine?.kind === "boss";
    if (b !== bossRef.current) {
      bossRef.current = b;
      setBossIntro(b);
      if (b) sound.play("roar");
    }
  }, [ctrl, governor]);

  const onEvents = useCallback(
    (ev: GameEvent[]) => {
      for (const e of ev) {
        switch (e.type) {
          case "fire":
            sound.play(FIRE_SFX[e.kind]);
            break;
          case "boom":
            sound.play("boom");
            break;
          case "splat":
            sound.play("splat");
            break;
          case "slash":
            sound.play(e.by === "enemy" && e.boss ? "boom" : "clash");
            break;
          case "bossCast": {
            const boss = ctrl.game.enemies.find((x) => x.id === e.id);
            const sk = boss && bossSkill(boss.kind);
            sound.play("roar");
            if (sk) setWarn({ name: sk.name, tip: sk.tip, key: e.id + ctrl.clock });
            break;
          }
          case "bossBreak":
          case "rescue":
            sound.play("freeze");
            setWarn(null);
            break;
          case "towerStun":
            sound.play("meteor");
            break;
          case "block":
            sound.play("clash");
            break;
          case "perk":
            sound.play("upgrade");
            break;
          case "kill":
            sound.play("coin");
            break;
          case "meteor":
            sound.play("meteor");
            break;
          case "freeze":
            sound.play("freeze");
            break;
          case "waveStart":
            sound.play("wave");
            break;
          case "leak":
            sound.play("leak");
            setHurt((x) => x + 1);
            break;
          case "waveClear":
            setTargeting(false);
            setBonus(e.bonus);
            if (ctrl.game.offer) timers.current.push(setTimeout(() => setPerkOpen(true), 900));
            break;
          case "won":
          case "lost": {
            const g = ctrl.game;
            const newBest = g.endless
              ? recordEndless(g.map.id, g.difficulty, g.wave)
              : recordBest(g.map.id, g.difficulty, { won: e.type === "won", wave: g.wave, correct: g.stats.correct, lives: g.lives });
            sound.play(e.type === "won" ? "win" : "lose");
            setSelected(null);
            setTargeting(false);
            // ngắm pháo hoa (thắng) / Pha Lê vỡ (thua) một lát rồi mới hiện bảng kết quả
            const won = e.type === "won";
            if (won) {
              ctrl.playCine("win", g.map.core.x - 1, g.map.core.z - 1);
              [200, 700, 1250, 1900, 2500].forEach((ms) => timers.current.push(setTimeout(() => sound.play("firework"), ms)));
            }
            timers.current.push(setTimeout(() => setResult({ won, newBest, endless: g.endless ? g.wave : undefined }), won ? 2800 : 1500));
            break;
          }
        }
      }
    },
    [ctrl],
  );

  const over = hud.phase === "won" || hud.phase === "lost";
  const canStart = hud.phase === "build" && !over;
  const cooling = cooldownUntil > now;

  /** Vào đợt kế; đang đánh thì gọi sớm nếu được */
  const startNext = useCallback(() => {
    const g = ctrl.game;
    if (g.offer) return setPerkOpen(true);
    setBonus(null);
    act(g.phase === "build" ? startWave(g) : callEarly(g));
  }, [act, ctrl]);
  const pickPerk = useCallback(
    (id: PerkId) =>
      act(choosePerk(ctrl.game, id), () => {
        setPerkOpen(false);
        // Phước Lành đổi số liệu tháp: cột sáng trên mọi tháp cho thấy đã có tác dụng
        for (const t of ctrl.game.towers) ctrl.shine(ctrl.game.map.pads[t.pad].x, ctrl.game.map.pads[t.pad].z);
      }),
    [act, ctrl],
  );
  const continueEndless = () => {
    if (!goEndless(ctrl.game).ok) return;
    ctrl.resume();
    setResult(null);
    setBonus(null);
    sound.play("wave");
  };
  const openQuestion = useCallback(() => {
    if (over || asking) return;
    if (cooldownUntil > Date.now()) return say(`Trả lời sai: chờ ${Math.ceil((cooldownUntil - Date.now()) / 1000)} giây nữa mới hỏi tiếp.`);
    setAsking(true);
  }, [over, asking, cooldownUntil, say, setAsking]);
  const onAnswered = useCallback(
    (correct: boolean) => {
      sound.play(correct ? "correct" : "wrong");
      const gain = applyAnswer(ctrl.game, correct);
      if (!correct) setCooldownUntil(Date.now() + ECONOMY.wrongCooldown * 1000);
      return gain;
    },
    [ctrl],
  );

  const buildAt = useCallback(
    (pad: number, kind: TowerKind) =>
      act(build(ctrl.game, pad, kind), () => {
        const p = ctrl.game.map.pads[pad];
        ctrl.puff(p.x, p.z);
        sound.play("build");
        setSelected(null);
      }),
    [act, ctrl],
  );

  /** Nâng tháp đang chọn: lên cấp, hoặc chọn hướng cấp 4 */
  const upgradeAt = useCallback(
    (pad: number, branch?: 0 | 1) => {
      const t = ctrl.game.towers.find((x) => x.pad === pad);
      if (!t) return;
      act(branch == null ? upgrade(ctrl.game, t.id) : specialize(ctrl.game, t.id, branch), () => {
        const p = ctrl.game.map.pads[pad];
        ctrl.shine(p.x, p.z);
        sound.play("upgrade");
      });
    },
    [act, ctrl],
  );

  /** Bấm nút kỹ năng: Đóng Băng dùng ngay; Thiên Thạch vào chế độ ngắm (bấm lần nữa để huỷ) */
  const triggerSkill = useCallback(
    (k: SkillKind) => {
      if (k === "freeze") return act(castFreeze(ctrl.game));
      if (targeting) return setTargeting(false);
      // kiểm điều kiện trước khi cho ngắm (bấm vào giữa bản đồ chỉ để thử, không tốn Pha Lê)
      const g = ctrl.game;
      if (g.phase !== "wave") return say("Chỉ dùng kỹ năng khi đợt quái đang diễn ra.");
      if (g.crystals < skillCost(g, "meteor")) return say(`Cần ${skillCost(g, "meteor")} Pha Lê — trả lời đúng câu hỏi để có.`);
      if (g.skillReady.meteor > g.t) return say(`${SKILLS.meteor.name} hồi chiêu, còn ${Math.ceil(g.skillReady.meteor - g.t)} giây.`);
      setSelected(null);
      setTargeting(true);
    },
    [act, ctrl, say, targeting],
  );
  const blocked = over || targeting;
  const onSelectPad = useCallback(
    (i: number) => {
      if (blocked || ctrl.gestureMoved) return;
      // tháp đang cháy: chạm là dập lửa, không mở bảng
      const t = ctrl.game.towers.find((x) => x.pad === i);
      if (t && isStunned(ctrl.game, t)) rescue(ctrl.game, t.id);
      else setSelected(i);
    },
    [blocked, ctrl],
  );
  const onMiss = useCallback(() => {
    if (ctrl.gestureMoved) return;
    setSelected(null);
    setTargeting(false);
  }, [ctrl]);
  const onTarget = useCallback(
    (x: number, z: number) => {
      if (ctrl.gestureMoved) return;
      setTargeting(false);
      act(castMeteor(ctrl.game, x, z));
    },
    [act, ctrl],
  );

  const changeSettings = useCallback((patch: Partial<Settings>) => {
    const s = saveSettings(patch);
    setSettings(s);
    sound.setMuted(s.muted);
    if (patch.quality) setAutoLow(weakDevice());
  }, []);

  // âm thanh: mở khoá ở lần chạm đầu tiên (trình duyệt chặn phát tự động), đóng khi rời trận
  useEffect(() => {
    sound.setMuted(settings.muted);
    const unlock = () => sound.unlock();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    unlock();
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
    // chỉ lúc vào trận; đổi tắt/bật tiếng đi qua changeSettings
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // máy yếu: chế độ Tự động hạ đồ hoạ khi FPS thấp kéo dài
  useEffect(() => {
    if (settings.quality !== "auto" || autoLow) return;
    let low = 0;
    const id = setInterval(() => {
      if (document.hidden || ctrl.clock < 5) return;
      low = governor.stuck && ctrl.fps < LOW_FPS ? low + 1 : 0;
      if (low >= 2) {
        setAutoLow(true);
        rememberSlow();
        say("Máy hơi chậm: đã chuyển đồ hoạ sang Thấp (đổi trong menu Tạm dừng).");
      }
    }, 2500);
    return () => clearInterval(id);
  }, [settings.quality, autoLow, governor, ctrl, say]);

  // đồng hồ chờ sau câu sai (hiện trên nút)
  useEffect(() => {
    if (!cooling) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [cooling]);
  useEffect(() => {
    if (cooldownUntil) setNow(Date.now());
  }, [cooldownUntil]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    if (!warn) return;
    const id = setTimeout(() => setWarn(null), 2200);
    return () => clearTimeout(id);
  }, [warn]);

  // phím tắt
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (asking || result || tutorial || perkOpen || (e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.code === "Space") {
        e.preventDefault();
        if (canStart || hud.early != null) startNext();
      } else if (e.key === "p" || e.key === "P") {
        ctrl.setPaused(!ctrl.userPaused);
        setPausedState(ctrl.userPaused);
      } else if (e.key === "q" || e.key === "Q") openQuestion();
      else if (e.key === "w" || e.key === "W") triggerSkill("meteor");
      else if (e.key === "e" || e.key === "E") triggerSkill("freeze");
      else if ((e.key === "u" || e.key === "U") && selected != null) upgradeAt(selected);
      else if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        if (e.key === "ArrowLeft") ctrl.turnView?.(-1);
        else if (e.key === "ArrowRight") ctrl.turnView?.(1);
        else ctrl.turnView?.(0, e.key === "ArrowUp" ? 0.12 : -0.12);
      } else if (e.key === "Escape") {
        setSelected(null);
        setTargeting(false);
      } else if (selected != null && "123456".includes(e.key) && !ctrl.game.towers.some((t) => t.pad === selected)) {
        buildAt(selected, TOWER_KINDS[Number(e.key) - 1]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [asking, result, tutorial, perkOpen, canStart, hud.early, startNext, openQuestion, selected, buildAt, upgradeAt, triggerSkill, ctrl]);

  // móc cho test e2e (không có ở bản production)
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_PD_HOOKS !== "1") return;
    const w = window as unknown as { __phaoDai?: unknown };
    w.__phaoDai = {
      hud: () => ctrl.hud(),
      towers: () => ctrl.game.towers.map((t) => ({ pad: t.pad, kind: t.kind, level: t.level, branch: t.branch, stunned: isStunned(ctrl.game, t) })),
      stats: () => ({ ...ctrl.game.stats }),
      padScreen: (i: number) => {
        const p = ctrl.flying ? null : ctrl.game.map.pads[i];
        return p ? ctrl.project(p.x, 0.2, p.z) : null;
      },
      setGold: (n: number) => ctrl.debugGold(n),
      setCrystals: (n: number) => ctrl.debugCrystals(n),
      runToEnd: () => ctrl.debugRunToEnd(),
      mapId: () => ctrl.game.map.id,
      pads: () => ctrl.game.map.pads.length,
      enemies: () => ctrl.game.enemies.map((e) => ({ id: e.id, kind: e.kind, hp: e.hp, x: e.x, z: e.z, frozen: e.frozenUntil > ctrl.game.t })),
      soldiers: () => ctrl.game.soldiers.map((s) => ({ x: s.x, z: s.z, hp: s.hp, down: s.respawnAt > 0 })),
      /** Engine thật, để test dựng tình huống hiếm (trùm ném đá, Tinh Anh) */
      game: () => ctrl.game,
      sync: () => syncTowers(),
      meteors: () => ctrl.game.meteors.length,
      /** Điểm ảnh trên màn hình của toạ độ (x, z) mặt đất — để test bấm chọn chỗ thả thiên thạch */
      groundScreen: (x: number, z: number) => ctrl.project(x, 0.6, z),
      fps: () => ctrl.fps,
      render: () => ctrl.renderInfo?.() ?? null,
      cine: () => ctrl.cine?.kind ?? null,
      /** Nhảy tới đợt `wave` (từ 0; bỏ trống = đợt trùm) */
      toBoss: (wave = WAVES.length - 1) => void (ctrl.game.wave = wave),
      resetView: () => ctrl.resetView?.(),
      turnView: (n: number, tilt?: number) => ctrl.turnView?.(n, tilt),
      viewAngle: () => ctrl.viewAngle?.() ?? null,
    };
    return () => {
      delete w.__phaoDai;
    };
  }, [ctrl, syncTowers]);

  useEffect(() => () => void (document.body.style.cursor = ""), []);
  useEffect(() => {
    const list = timers.current;
    return () => list.forEach(clearTimeout);
  }, []);

  const exit = () => {
    if (!over && hud.wave > 0 && !window.confirm("Thoát trận? Tiến độ trận này sẽ mất.")) return;
    onExit();
  };

  const sel = selected == null ? null : ctrl.game.towers.find((t) => t.pad === selected) ?? null;
  const shieldOk = !over && !hud.shieldUsed && hud.crystals >= ECONOMY.shieldCost && hud.lives < hud.maxLives;
  // đang chạy / đã hết trận → đợt hiện tại; lúc xây → đợt sắp tới
  const waveShown = hud.phase === "build" ? (hud.endless ? hud.wave + 1 : Math.min(hud.wave + 1, WAVES.length)) : hud.wave;
  const building = hud.phase === "build" && !asking && !perkOpen && !result;
  /** Đúng liền bao nhiêu câu thì được thưởng thêm Pha Lê */
  const streakNeed = ctrl.game.perks.includes("streak") ? PERKS.streak.v : ECONOMY.streakEvery;

  const bossName = ENEMIES[map.roster.boss].name;
  return (
    <div className="relative h-dvh w-full touch-none select-none overflow-hidden bg-[#9fd8f5]" data-testid="phao-dai-game" data-map={map.id}>
      <Battlefield
        res={res.governor === governor ? res.value : governor.value}
        onMiss={onMiss}
        ctrl={ctrl}
        towers={towers}
        selectedPad={selected}
        onSelectPad={onSelectPad}
        onEvents={onEvents}
        onFrame={onFrame}
        insetTop={INSET_TOP}
        insetBottom={INSET_BOTTOM}
        tier={tier}
        targeting={targeting}
        onTarget={onTarget}
      />
      <FloatText ctrl={ctrl} high={tier !== "low"} />
      {hud.frozen && <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_120px_40px_rgba(143,212,255,0.55)]" data-testid="phao-dai-frozen" />}
      {hud.boss != null && !bossIntro && !result && (
        <div className="pointer-events-none absolute inset-x-0 top-[4.2rem] flex justify-center px-16 sm:top-[4.6rem]" data-testid="phao-dai-boss">
          <div className="pd-in w-full max-w-sm">
            <div className="pd-ink-sm text-center text-xs font-black uppercase tracking-wide text-orange-200">{bossName}</div>
            <div className="mt-0.5 h-4 overflow-hidden rounded-full border-[2.5px] border-[#1a1530] bg-[#1a1530]/80 shadow-[0_3px_0_rgba(26,21,48,.55)]" role="progressbar" aria-label="Máu trùm" aria-valuenow={hud.boss} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-gradient-to-b from-[#ffb36b] via-[#ff5a2a] to-[#b81f1f] transition-[width] duration-200" style={{ width: `${hud.boss}%` }} />
            </div>
          </div>
        </div>
      )}
      {bossIntro && (
        <div className="pointer-events-none absolute inset-0 z-30" data-testid="phao-dai-boss-intro" role="status">
          <div className="pd-bar-t absolute inset-x-0 top-0 h-[13%] bg-[#0d0a1c]" />
          <div className="pd-bar-b absolute inset-x-0 bottom-0 h-[13%] bg-[#0d0a1c]" />
          <div className="absolute inset-x-0 bottom-[13%] bg-gradient-to-t from-[#0d0a1c]/75 to-transparent pb-[3%] pt-12 text-center">
            <div className="pd-slam">
              <div className="pd-ink-sm text-sm font-black uppercase tracking-[0.3em] text-orange-200 sm:text-base">Trùm xuất hiện</div>
              <div className="pd-ink text-4xl font-black text-[#ff7a3c] sm:text-6xl">{bossName}</div>
            </div>
          </div>
        </div>
      )}
      <IntroClouds show={ctrl.cinematic} />
      {targeting && (
        <div className="pointer-events-none absolute inset-x-0 top-16 flex justify-center px-2">
          <div className="pd-in pd-ink-sm rounded-2xl border-[2.5px] border-[#1a1530] bg-gradient-to-b from-orange-400 to-orange-600 px-4 py-2 text-sm font-black text-white shadow-lg" role="status">
            Chọn chỗ trên bản đồ để thả {SKILLS.meteor.name} · Esc để huỷ
          </div>
        </div>
      )}

      {/* Thanh trên */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-1 p-2 sm:gap-2 sm:p-3">
        <div className="pointer-events-auto flex items-center gap-1 sm:gap-2">
          <button type="button" onClick={exit} aria-label="Thoát trận" className="pd-btn pd-stone pd-ink-sm grid h-10 w-10 place-items-center text-xl sm:h-11 sm:w-11">
            ←
          </button>
          <div className="pd-pill px-2 py-1 sm:px-3">
            <div className="pd-ink-sm text-[10px] font-black uppercase leading-none tracking-wide text-amber-200">{diff.name}</div>
            <div className="pd-ink-sm whitespace-nowrap text-sm font-black leading-tight sm:text-base" data-testid="phao-dai-wave">
              Đợt {waveShown}
              {hud.endless ? (
                <>
                  <span className="hidden sm:inline"> · Vô Tận</span>
                  <span className="sm:hidden" aria-label="Vô Tận">
                    {" ∞"}
                  </span>
                </>
              ) : (
                `/${WAVES.length}`
              )}
            </div>
          </div>
        </div>
        <div className="pd-pill pointer-events-auto flex items-center gap-1 px-1.5 py-1 text-[13px] font-black sm:gap-4 sm:px-4 sm:text-lg">
          <Counter value={hud.gold} icon={<CoinIcon className="h-[18px] w-[18px] sm:h-6 sm:w-6" />} title="Vàng" testId="phao-dai-gold" />
          <Counter value={hud.crystals} icon={<CrystalIcon className="h-[18px] w-[18px] sm:h-6 sm:w-6" />} title="Pha Lê (trả lời đúng câu hỏi để có)" testId="phao-dai-crystals" gainClass="text-cyan-200" />
          <span key={hurt} className={hurt ? "animate-[pd-shake_0.4s]" : ""}>
            <Counter value={hud.lives} icon={<HeartIcon className="h-[18px] w-[18px] sm:h-6 sm:w-6" />} title="Mạng" testId="phao-dai-lives" />
          </span>
        </div>
        <div className="pointer-events-auto flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => changeSettings({ muted: !settings.muted })}
            aria-label={settings.muted ? "Bật tiếng" : "Tắt tiếng"}
            aria-pressed={settings.muted}
            data-testid="phao-dai-mute"
            className="pd-btn pd-night hidden h-11 w-11 place-items-center sm:grid"
          >
            <SoundIcon muted={settings.muted} />
          </button>
          <FullscreenButton className="pd-night hidden h-11 w-11 sm:grid" />
          <button
            type="button"
            onClick={() => {
              const v = ((speed % 3) + 1) as Speed;
              ctrl.setSpeed(v);
              setSpeedState(v);
            }}
            aria-label="Tốc độ"
            className={`pd-btn h-10 min-w-10 px-1.5 text-sm sm:h-11 sm:min-w-11 sm:px-2 ${speed > 1 ? "pd-gold" : "pd-night pd-ink-sm"}`}
          >
            ×{speed}
          </button>
          <button type="button" onClick={() => setPaused(!paused)} aria-label="Tạm dừng" className="pd-btn pd-night pd-ink-sm grid h-10 w-10 place-items-center sm:h-11 sm:w-11">
            {paused ? "▶\uFE0E" : "❚❚"}
          </button>
        </div>
      </div>

      {/* Lá đã có: hàng biểu tượng dưới ô đợt */}
      {hud.perks > 0 && !bossIntro && (
        <div className="absolute left-2 top-[3.6rem] flex max-w-[40vw] flex-wrap gap-1 sm:left-3 sm:top-[4.1rem]" data-testid="phao-dai-owned">
          {ctrl.game.perks.map((id) => (
            <PerkIcon key={id} id={id} className="h-7 w-7 sm:h-8 sm:w-8" />
          ))}
        </div>
      )}

      {building && selected == null && (
        <div className={`pointer-events-none absolute inset-x-0 flex justify-center px-2 ${hud.perks > 0 ? "top-[6rem] sm:top-[4.4rem]" : "top-[3.9rem] sm:top-[4.4rem]"}`}>
          <WavePreview g={ctrl.game} bonus={bonus} />
        </div>
      )}

      {warn && !bossIntro && !result && (
        <div key={warn.key} className="pointer-events-none absolute inset-x-0 top-[7rem] flex justify-center px-3" data-testid="phao-dai-warn" role="status">
          <div className="pd-in text-center">
            <div className="pd-ink text-3xl font-black uppercase text-[#ff7a3c]">{warn.name}!</div>
            <div className="pd-ink-sm mt-0.5 rounded-full bg-[#181434]/80 px-3 py-0.5 text-sm font-black text-amber-100">{warn.tip}</div>
          </div>
        </div>
      )}
      {hud.burning > 0 && !warn && !result && (
        <div className="pointer-events-none absolute inset-x-0 top-[7rem] flex justify-center px-3">
          <div className="pd-ink-sm motion-safe:animate-pulse rounded-full border-[2.5px] border-[#1a1530] bg-gradient-to-b from-orange-400 to-rose-600 px-3 py-1 text-sm font-black text-white">Tháp đang cháy! Chạm vào tháp để dập lửa</div>
        </div>
      )}

      {toast && (
        <div key={toast.key} className="pointer-events-none absolute inset-x-0 top-28 flex justify-center px-3">
          <div className="pd-in pd-ink-sm rounded-2xl border-[2.5px] border-[#1a1530] bg-gradient-to-b from-rose-500 to-rose-700 px-4 py-2 text-sm font-black text-white shadow-lg" role="status">
            {toast.text}
          </div>
        </div>
      )}

      {/* Bảng xây / nâng cấp */}
      {selected != null && !over && !asking && !perkOpen && (
        <div className="absolute inset-x-0 bottom-[80px] flex justify-center px-2" data-testid="phao-dai-panel">
          <TowerPanel
            g={ctrl.game}
            sel={sel}
            gold={hud.gold}
            crystals={hud.crystals}
            onBuild={(k) => buildAt(selected, k)}
            onUpgrade={() => upgradeAt(selected)}
            onBranch={(b) => upgradeAt(selected, b)}
            onFocus={(f) => sel && act(setFocus(ctrl.game, sel.id, f))}
            onSell={() => sel && act(sell(ctrl.game, sel.id), () => setSelected(null))}
            onClose={() => setSelected(null)}
          />
        </div>
      )}

      {/* Thanh dưới */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-center gap-2 p-2 pb-[max(0.6rem,env(safe-area-inset-bottom))] sm:p-3">
        <div className="pointer-events-auto">
          {canStart ? (
            <button type="button" onClick={startNext} className="pd-btn pd-red pd-ink h-14 px-4 text-base sm:px-6 sm:text-lg">
              <span className="hidden sm:inline">Bắt đầu đợt {hud.wave + 1}</span>
              <span className="sm:hidden">Đợt {hud.wave + 1} {"▶\uFE0E"}</span>
            </button>
          ) : (
            hud.phase === "wave" && hud.early != null ? (
              <button type="button" onClick={startNext} data-testid="phao-dai-early" title="Phím Cách" className="pd-btn pd-red pd-ink-sm h-14 px-3 text-sm leading-tight sm:px-5 sm:text-base">
                Gọi đợt {hud.wave + 1} sớm
                <span className="flex items-center justify-center gap-1 text-amber-100">
                  <CoinIcon className="h-4 w-4" /> +{hud.early}
                </span>
              </button>
            ) : hud.phase === "wave" && (
              <div className="pd-pill flex h-14 flex-col justify-center rounded-2xl px-4">
                <div className="pd-ink-sm text-xs font-bold text-sky-200">Đợt {hud.wave}</div>
                <div className="pd-ink-sm text-sm font-black">Còn {hud.left} quái</div>
              </div>
            )
          )}
        </div>
        <button
          type="button"
          onClick={openQuestion}
          disabled={over}
          data-testid="phao-dai-ask"
          className={`pd-btn pd-ink pointer-events-auto flex h-14 items-center gap-2 px-4 text-base sm:px-6 sm:text-lg ${cooling ? "pd-stone" : "pd-blue"}`}
        >
          <CrystalIcon className="h-7 w-7" />
          {cooling ? (
            `Chờ ${Math.ceil((cooldownUntil - now) / 1000)}s`
          ) : (
            <>
              <span>
                <span className="hidden sm:inline">Trả lời lấy Pha Lê</span>
                <span className="sm:hidden">Lấy Pha Lê</span>
                {/* chuỗi đúng liền: đầy thanh thì câu đó được thêm 1 Pha Lê */}
                <span className="mt-0.5 flex justify-center gap-1" title={`Đúng liền ${streakNeed} câu: thêm 1 Pha Lê`} data-streak={hud.streak}>
                  {Array.from({ length: streakNeed }, (_, i) => (
                    <span key={i} className={`h-2 w-5 rounded-full border-[1.5px] border-[#1a1530] ${i < hud.streak % streakNeed ? "bg-amber-300" : "bg-[#1a1530]/45"}`} />
                  ))}
                </span>
              </span>
            </>
          )}
        </button>
      </div>

      {/* Xoay góc nhìn: màn ngang xếp cột bên trái, màn dọc nằm hai đầu hàng kỹ năng */}
      {selected == null && !over && !bossIntro && (
        <div className="pointer-events-none absolute bottom-[86px] left-2 flex flex-col gap-2 sm:left-3 portrait:inset-x-2 portrait:flex-row portrait:justify-between" data-testid="phao-dai-turn">
          {([-1, 1] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => ctrl.turnView?.(d)}
              aria-label={d < 0 ? "Xoay góc nhìn sang trái" : "Xoay góc nhìn sang phải"}
              title={`${d < 0 ? "Xoay trái (phím ←)" : "Xoay phải (phím →)"}. Vuốt hoặc kéo để xoay tự do, bấm đúp để về góc đầu`}
              className="pd-btn pd-night pointer-events-auto grid h-12 w-12 place-items-center portrait:mt-1.5"
            >
              <TurnIcon right={d > 0} />
            </button>
          ))}
        </div>
      )}

      {/* Kỹ năng: màn ngang xếp cột bên phải, màn dọc xếp hàng ngay trên thanh dưới (chỗ trống do camera.ts chừa) */}
      {selected == null && !over && !bossIntro && (
        <div className="pointer-events-none absolute bottom-[86px] right-2 flex flex-col gap-3.5 sm:right-3 portrait:inset-x-0 portrait:flex-row portrait:justify-center portrait:gap-4" data-testid="phao-dai-skills">
          <SkillButton
            label={SKILLS.meteor.name}
            short="Thiên thạch"
            cost={skillCost(ctrl.game, "meteor")}
            wait={hud.skillWait.meteor}
            cooldown={skillCooldown(ctrl.game, "meteor")}
            ready={hud.phase === "wave" && hud.crystals >= skillCost(ctrl.game, "meteor") && hud.skillWait.meteor === 0}
            active={targeting}
            onClick={() => triggerSkill("meteor")}
            className="pd-red"
            testId="phao-dai-skill-meteor"
            hotkey="W"
          >
            <MeteorIcon className="h-8 w-8" />
          </SkillButton>
          <SkillButton
            label={SKILLS.freeze.name}
            short="Đóng băng"
            cost={skillCost(ctrl.game, "freeze")}
            wait={hud.skillWait.freeze}
            cooldown={skillCooldown(ctrl.game, "freeze")}
            ready={hud.phase === "wave" && hud.crystals >= skillCost(ctrl.game, "freeze") && hud.skillWait.freeze === 0}
            onClick={() => triggerSkill("freeze")}
            hint={!!warn && map.roster.boss !== "lavaGolem"}
            className="pd-ice"
            testId="phao-dai-skill-freeze"
            hotkey="E"
          >
            <SnowIcon className="h-8 w-8" />
          </SkillButton>
          <SkillButton
            label={`Khiên Pha Lê: +${ECONOMY.shieldLives} mạng, mỗi đợt một lần`}
            short="Khiên"
            cost={ECONOMY.shieldCost}
            wait={0}
            cooldown={1}
            ready={shieldOk}
            onClick={() => act(raiseShield(ctrl.game))}
            className="pd-violet"
            testId="phao-dai-shield"
          >
            <ShieldIcon className="h-8 w-8" />
          </SkillButton>
        </div>
      )}

      {paused && !result && !asking && (
        <div className="absolute inset-0 z-20 grid place-items-center bg-slate-950/60 p-4">
          <div className="pd-panel pd-in relative w-full max-w-sm p-5 pt-7 text-center">
            <div className="pd-ribbon pd-ink absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap px-6 py-1 text-2xl font-black">Tạm dừng</div>
            <p className="pd-ink-sm text-sm font-semibold text-sky-100">
              {map.name} · Chủ đề: {topicNames.length ? topicNames.join(", ") : "tất cả"}
            </p>
            <div className="mt-4 rounded-2xl border-[2.5px] border-[#1a1530] bg-[#1a1530]/35 p-3 text-left text-sm">
              <div className="pd-ink-sm font-black text-slate-100">Đồ hoạ</div>
              <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Chất lượng đồ hoạ">
                {(["auto", "high", "mid", "low"] as Quality[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    role="radio"
                    aria-checked={settings.quality === q}
                    data-quality={q}
                    onClick={() => changeSettings({ quality: q })}
                    className={`pd-btn rounded-xl py-1.5 ${settings.quality === q ? "pd-gold" : "pd-night pd-ink-sm"}`}
                  >
                    {QUALITY_NAME[q]}
                  </button>
                ))}
              </div>
              {settings.quality === "auto" && <p className="mt-2 text-xs text-slate-300">Đang dùng: {tier === "low" ? "Thấp (máy hơi chậm)" : "Vừa"}</p>}
              <button type="button" onClick={() => changeSettings({ muted: !settings.muted })} className="pd-btn pd-night pd-ink-sm mt-3 flex w-full items-center justify-between rounded-xl px-3 py-1.5">
                Âm thanh <span className="flex items-center gap-1.5">{settings.muted ? "Tắt" : "Bật"} <SoundIcon muted={settings.muted} className="h-4 w-4" /></span>
              </button>
            </div>
            <div className="mt-4 grid gap-2.5">
              <button type="button" onClick={() => setPaused(false)} className="pd-btn pd-green pd-ink py-2.5 text-lg">
                Tiếp tục
              </button>
              <button type="button" onClick={onRestart} className="pd-btn pd-gold py-2.5">
                Chơi lại từ đầu
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaused(false);
                  setTutorial(true);
                }}
                className="pd-btn pd-night pd-ink-sm py-2.5"
              >
                Xem hướng dẫn
              </button>
              <button type="button" onClick={onExit} className="pd-btn pd-night pd-ink-sm py-2.5">
                Đổi bản đồ / chủ đề / độ khó
              </button>
            </div>
          </div>
        </div>
      )}

      {perkOpen && hud.offer && !asking && !result && (
        <PerkModal offer={hud.offer} need={hud.need} cooling={cooling ? Math.ceil((cooldownUntil - now) / 1000) : 0} onPick={pickPerk} onAsk={openQuestion} />
      )}

      {asking && <QuestionModal topics={setup.topics} answerTime={diff.answerTime} cooldownUntil={cooldownUntil} onAnswered={onAnswered} onClose={() => setAsking(false)} />}

      {result && (
        <div className={`absolute inset-0 z-40 grid place-items-center p-4 ${result.won ? "bg-[radial-gradient(closest-side,rgba(13,10,36,.62),rgba(13,10,36,.18))]" : "bg-slate-950/70"}`} data-testid="phao-dai-result">
          <div className="pd-panel pd-in relative w-full max-w-md p-6 pt-8 text-center [@media(max-height:500px)]:max-w-xl [@media(max-height:500px)]:p-4 [@media(max-height:500px)]:pt-7">
            <div className={`pd-ink absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-2xl border-[2.5px] border-[#1a1530] px-6 py-1.5 text-2xl font-black sm:text-3xl ${result.won ? "bg-gradient-to-b from-amber-300 to-amber-500" : "bg-gradient-to-b from-rose-400 to-rose-600"}`}>
              {result.won ? "Pháo đài đứng vững!" : result.endless ? `Trụ tới đợt ${result.endless}!` : "Pha Lê đã vỡ…"}
            </div>
            <Stars n={result.endless ? 3 : result.won ? (hud.lives >= hud.maxLives * 0.8 ? 3 : hud.lives >= hud.maxLives * 0.4 ? 2 : 1) : 0} />
            <p className="pd-ink-sm mt-2 text-sm font-semibold text-sky-100 [@media(max-height:500px)]:mt-1">
              {map.name} · {diff.name} · {result.won ? `thắng cả ${WAVES.length} đợt, còn ${hud.lives} mạng` : result.endless ? `Vô Tận, thêm ${result.endless - WAVES.length} đợt sau trùm` : `thua ở đợt ${hud.wave}/${WAVES.length}`}
            </p>
            {result.newBest && <div className="pd-ribbon mx-auto mt-2 w-fit rounded-full px-3 py-0.5 text-xs font-black text-[#3d2604]">Kỷ lục mới!</div>}
            <div className="mt-4 grid grid-cols-3 gap-2 text-sm [@media(max-height:500px)]:mt-2">
              <Stat label="Quái hạ" value={ctrl.game.stats.kills} />
              <Stat label="Câu đúng" value={`${ctrl.game.stats.correct}/${ctrl.game.stats.correct + ctrl.game.stats.wrong}`} />
              <Stat label="Pha Lê nhận" value={ctrl.game.stats.crystalsEarned} />
            </div>
            {!result.won && !result.endless && ctrl.game.stats.correct < 3 && <p className="mt-3 text-sm font-semibold text-sky-200">Mẹo: trả lời câu hỏi để có Pha Lê nâng tháp lên cấp 2, 3 — tháp mạnh gấp đôi, gấp ba.</p>}
            {ctrl.game.perks.length > 0 && (
              <div className="mt-3 flex justify-center gap-1.5 [@media(max-height:500px)]:mt-2">
                {ctrl.game.perks.map((id) => (
                  <PerkIcon key={id} id={id} className="h-9 w-9" />
                ))}
              </div>
            )}
            {result.won && (
              <button type="button" onClick={continueEndless} data-testid="phao-dai-endless" className="pd-btn pd-violet pd-go pd-ink mt-4 w-full py-2.5 text-lg [@media(max-height:500px)]:mt-2 [@media(max-height:500px)]:py-1.5 [@media(max-height:500px)]:text-base">
                Đánh tiếp Vô Tận
                <span className="pd-ink-sm block text-xs font-bold text-violet-100">Giữ nguyên tháp, quái mạnh dần, xem trụ được tới đợt mấy</span>
              </button>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2.5 [@media(max-height:500px)]:mt-2">
              <button type="button" onClick={onExit} className="pd-btn pd-night pd-ink-sm py-2.5">
                Đổi bản đồ
              </button>
              <button type="button" onClick={onRestart} className="pd-btn pd-green pd-ink py-2.5 text-lg">
                Chơi lại
              </button>
            </div>
          </div>
        </div>
      )}
      {tutorial && !result && (
        <Tutorial
          onDone={() => {
            setTutorial(false);
            if (!settings.tutorialDone) changeSettings({ tutorialDone: true });
          }}
        />
      )}
      <PdStyles />
    </div>
  );
}

/** Mây rẽ hai bên lúc vào trận (máy quay hạ từ trên trời xuống đảo) */
function IntroClouds({ show }: { show: boolean }) {
  const [gone, setGone] = useState(!show);
  if (gone) return null;
  const puffs = [
    [18, 22, 26],
    [4, 48, 30],
    [26, 66, 28],
    [38, 38, 22],
    [10, 88, 30],
    [40, 92, 24],
    [42, 8, 24],
  ];
  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden onAnimationEnd={(e) => e.target === e.currentTarget.lastElementChild && setGone(true)}>
      {[0, 1].map((side) => (
        <svg key={side} viewBox="0 0 50 100" preserveAspectRatio="none" className={`absolute inset-y-0 h-full w-[60%] ${side ? "pd-cloud-r right-0" : "pd-cloud-l left-0"}`}>
          <g transform={side ? "translate(50 0) scale(-1 1)" : undefined}>
            {puffs.map(([x, y, r], i) => (
              <ellipse key={i} cx={x} cy={y + 2} rx={r * 0.62} ry={r * 0.72} fill="#cfe9fb" />
            ))}
            {puffs.map(([x, y, r], i) => (
              <ellipse key={i} cx={x - 1} cy={y - 1} rx={r * 0.58} ry={r * 0.66} fill="#ffffff" />
            ))}
          </g>
        </svg>
      ))}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-2xl border-[2.5px] border-[#1a1530] bg-[#1a1530]/35 p-2 [@media(max-height:500px)]:flex [@media(max-height:500px)]:items-center [@media(max-height:500px)]:justify-center [@media(max-height:500px)]:gap-2 [@media(max-height:500px)]:p-1">
      <div className="pd-ink-sm text-xl font-black text-white">{value}</div>
      <div className="text-xs font-semibold text-sky-200">{label}</div>
    </div>
  );
}

function SkillButton(p: {
  label: string;
  short: string;
  cost: number;
  wait: number;
  /** Thời gian hồi chiêu đầy (giây) để vẽ vòng hồi */
  cooldown: number;
  ready: boolean;
  active?: boolean;
  /** Nhấp nháy mời bấm (trùm đang gồng chiêu chặn được) */
  hint?: boolean;
  onClick: () => void;
  className: string;
  testId: string;
  hotkey?: string;
  children: ReactNode;
}) {
  const frac = p.wait > 0 ? Math.min(1, p.wait / p.cooldown) : 0;
  return (
    <button
      type="button"
      onClick={p.onClick}
      title={`${p.label} — ${p.cost} Pha Lê${p.hotkey ? ` (phím ${p.hotkey})` : ""}`}
      aria-label={p.label}
      aria-pressed={p.active}
      data-testid={p.testId}
      data-ready={p.ready}
      data-dim={!p.ready}
      className={`pd-btn pointer-events-auto relative grid h-[60px] w-[60px] place-items-center rounded-[18px] ${p.className} ${p.active ? "ring-4 ring-amber-300" : p.hint && p.ready ? "ring-4 ring-white motion-safe:animate-bounce" : ""}`}
    >
      {p.children}
      {frac > 0 && (
        <span
          className="pd-ink absolute inset-0 grid place-items-center rounded-[15px] text-lg font-black text-white"
          style={{ background: `conic-gradient(rgba(10,8,30,.7) ${frac * 360}deg, rgba(10,8,30,.2) 0)` }}
        >
          {p.wait}
        </span>
      )}
      <span className="pd-pill pd-ink-sm absolute -bottom-2.5 left-1/2 flex -translate-x-1/2 items-center gap-0.5 px-1.5 text-[11px] font-black leading-4">
        <CrystalIcon className="h-3 w-3" />
        {p.cost}
      </span>
      <span className="sr-only">{p.short}</span>
    </button>
  );
}
