"use client";
import { Canvas } from "@react-three/fiber";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { DIFFICULTIES, ECONOMY, SKILLS, TOWERS, WAVES, type SkillKind, type TowerKind } from "@/lib/phao-dai/config";
import type { Topic } from "@/lib/phao-dai/questions";
import { applyAnswer, build, castFreeze, castMeteor, sell, sellValue, startWave, upgrade, upgradeCost, raiseShield, type ActionResult, type GameEvent } from "@/lib/phao-dai/sim";
import { sound } from "./audio";
import { Controller, hudEqual, type Hud } from "./controller";
import { CoinIcon, CrystalIcon, HeartIcon, MeteorIcon, ShieldIcon, SnowIcon, SoundIcon } from "./icons";
import { FloatText, Sky } from "./Overlay";
import { QuestionModal } from "./QuestionModal";
import { Scene, type TowerView } from "./Scene";
import { loadSettings, recordBest, saveSettings, type Quality, type Settings, type Setup } from "./storage";
import { Tutorial } from "./Tutorial";

const KINDS: TowerKind[] = ["cannon", "tesla", "frost"];
const KIND_COLOR: Record<TowerKind, string> = { cannon: "from-slate-500 to-slate-700", tesla: "from-violet-500 to-indigo-700", frost: "from-sky-400 to-cyan-700" };
const INSET_TOP = 60;
const INSET_BOTTOM = 76;
const QUALITY_NAME: Record<Quality, string> = { auto: "Tự động", high: "Cao", low: "Thấp" };
/** Tự giảm đồ hoạ khi FPS dưới mức này 2 lần đo liền (mỗi lần 2,5 giây) */
const LOW_FPS = 32;

interface Result {
  won: boolean;
  newBest: boolean;
}

/** Một trận: cảnh 3D + giao diện. Engine nằm trong Controller (mutable), giao diện đọc ảnh chụp `Hud`. */
export function GameView({ setup, topics, onExit, onRestart }: { setup: Setup; topics: Topic[]; onExit: () => void; onRestart: () => void }) {
  const [ctrl] = useState(() => new Controller(setup.difficulty, setup.map));
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [autoLow, setAutoLow] = useState(false);
  const [targeting, setTargeting] = useState(false);
  const [tutorial, setTutorial] = useState(() => !settings.tutorialDone);
  const [hud, setHud] = useState<Hud>(() => ctrl.hud());
  const hudRef = useRef(hud);
  const [towers, setTowers] = useState<TowerView[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [paused, setPausedState] = useState(false);
  const [speed, setSpeedState] = useState<1 | 2>(1);
  const [asking, setAskingState] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const [invite, setInvite] = useState<{ wave: number; bonus: number } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [hurt, setHurt] = useState(0);
  const diff = DIFFICULTIES[setup.difficulty];
  const map = ctrl.game.map;
  const high = settings.quality === "high" || (settings.quality === "auto" && !autoLow);
  const topicNames = topics.filter((t) => setup.topics.includes(t.id)).map((t) => t.name);

  const syncTowers = useCallback(() => setTowers(ctrl.game.towers.map((t) => ({ id: t.id, pad: t.pad, kind: t.kind, level: t.level }))), [ctrl]);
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
    const h = ctrl.hud();
    if (!hudEqual(h, hudRef.current)) {
      hudRef.current = h;
      setHud(h);
    }
  }, [ctrl]);

  const onEvents = useCallback(
    (ev: GameEvent[]) => {
      for (const e of ev) {
        switch (e.type) {
          case "fire":
            sound.play(e.kind === "cannon" ? "cannon" : e.kind === "tesla" ? "zap" : "frost");
            break;
          case "boom":
            sound.play("boom");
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
            if (e.wave < WAVES.length) setInvite({ wave: e.wave, bonus: e.bonus });
            break;
          case "won":
          case "lost": {
            const g = ctrl.game;
            const newBest = recordBest(g.map.id, g.difficulty, { won: e.type === "won", wave: g.wave, correct: g.stats.correct, lives: g.lives });
            sound.play(e.type === "won" ? "win" : "lose");
            setSelected(null);
            setInvite(null);
            setTargeting(false);
            setResult({ won: e.type === "won", newBest });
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

  const startNext = useCallback(() => {
    setInvite(null);
    act(startWave(ctrl.game));
  }, [act, ctrl]);
  const openQuestion = useCallback(() => {
    if (over || asking) return;
    if (cooldownUntil > Date.now()) return say(`Trả lời sai: chờ ${Math.ceil((cooldownUntil - Date.now()) / 1000)} giây nữa mới hỏi tiếp.`);
    setInvite(null);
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

  /** Bấm nút kỹ năng: Đóng Băng dùng ngay; Thiên Thạch vào chế độ ngắm (bấm lần nữa để huỷ) */
  const triggerSkill = useCallback(
    (k: SkillKind) => {
      if (k === "freeze") return act(castFreeze(ctrl.game));
      if (targeting) return setTargeting(false);
      // kiểm điều kiện trước khi cho ngắm (bấm vào giữa bản đồ chỉ để thử, không tốn Pha Lê)
      const g = ctrl.game;
      if (g.phase !== "wave") return say("Chỉ dùng kỹ năng khi đợt quái đang diễn ra.");
      if (g.crystals < SKILLS.meteor.cost) return say(`Cần ${SKILLS.meteor.cost} Pha Lê — trả lời đúng câu hỏi để có.`);
      if (g.skillReady.meteor > g.t) return say(`${SKILLS.meteor.name} hồi chiêu, còn ${Math.ceil(g.skillReady.meteor - g.t)} giây.`);
      setSelected(null);
      setTargeting(true);
    },
    [act, ctrl, say, targeting],
  );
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
    if (patch.quality) setAutoLow(false);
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
      low = ctrl.fps < LOW_FPS ? low + 1 : 0;
      if (low >= 2) {
        setAutoLow(true);
        say("Máy hơi chậm — đã chuyển đồ hoạ sang Thấp (đổi trong menu Tạm dừng).");
      }
    }, 2500);
    return () => clearInterval(id);
  }, [settings.quality, autoLow, ctrl, say]);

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

  // phím tắt
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (asking || result || tutorial || (e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.code === "Space") {
        e.preventDefault();
        if (canStart) startNext();
      } else if (e.key === "p" || e.key === "P") {
        ctrl.setPaused(!ctrl.userPaused);
        setPausedState(ctrl.userPaused);
      } else if (e.key === "q" || e.key === "Q") openQuestion();
      else if (e.key === "w" || e.key === "W") triggerSkill("meteor");
      else if (e.key === "e" || e.key === "E") triggerSkill("freeze");
      else if (e.key === "Escape") {
        setSelected(null);
        setTargeting(false);
      } else if (selected != null && "123".includes(e.key) && !ctrl.game.towers.some((t) => t.pad === selected)) {
        buildAt(selected, KINDS[Number(e.key) - 1]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [asking, result, tutorial, canStart, startNext, openQuestion, selected, buildAt, triggerSkill, ctrl]);

  // móc cho test e2e (không có ở bản production)
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const w = window as unknown as { __phaoDai?: unknown };
    w.__phaoDai = {
      hud: () => ctrl.hud(),
      towers: () => ctrl.game.towers.map((t) => ({ pad: t.pad, kind: t.kind, level: t.level })),
      stats: () => ({ ...ctrl.game.stats }),
      padScreen: (i: number) => {
        const p = ctrl.game.map.pads[i];
        return p ? ctrl.project(p.x, 0.2, p.z) : null;
      },
      setGold: (n: number) => ctrl.debugGold(n),
      setCrystals: (n: number) => ctrl.debugCrystals(n),
      runToEnd: () => ctrl.debugRunToEnd(),
      mapId: () => ctrl.game.map.id,
      pads: () => ctrl.game.map.pads.length,
      enemies: () => ctrl.game.enemies.map((e) => ({ id: e.id, kind: e.kind, hp: e.hp, x: e.x, z: e.z, frozen: e.frozenUntil > ctrl.game.t })),
      meteors: () => ctrl.game.meteors.length,
      /** Điểm ảnh trên màn hình của toạ độ (x, z) mặt đất — để test bấm chọn chỗ thả thiên thạch */
      groundScreen: (x: number, z: number) => ctrl.project(x, 0.6, z),
      fps: () => ctrl.fps,
      resetView: () => ctrl.resetView?.(),
    };
    return () => {
      delete w.__phaoDai;
    };
  }, [ctrl]);

  useEffect(() => () => void (document.body.style.cursor = ""), []);

  const exit = () => {
    if (!over && hud.wave > 0 && !window.confirm("Thoát trận? Tiến độ trận này sẽ mất.")) return;
    onExit();
  };

  const sel = selected == null ? null : ctrl.game.towers.find((t) => t.pad === selected) ?? null;
  const up = sel ? upgradeCost(sel) : null;
  const shieldOk = !over && !hud.shieldUsed && hud.crystals >= ECONOMY.shieldCost && hud.lives < hud.maxLives;
  // đang chạy / đã hết trận → đợt hiện tại; lúc xây → đợt sắp tới
  const waveShown = hud.phase === "build" ? Math.min(hud.wave + 1, WAVES.length) : hud.wave;

  return (
    <div className="relative h-dvh w-full touch-none select-none overflow-hidden bg-[#9fd8f5]" data-testid="phao-dai-game" data-map={map.id}>
      <Sky theme={map.theme} seed={map.id.length * 131} />
      <Canvas
        shadows="soft"
        dpr={high ? [1, 1.5] : 1}
        gl={{ antialias: high, alpha: true }}
        onPointerMissed={() => {
          if (ctrl.gestureMoved) return;
          setSelected(null);
          setTargeting(false);
        }}
      >
        <Scene
          ctrl={ctrl}
          towers={towers}
          selectedPad={selected}
          onSelectPad={(i) => !over && !targeting && !ctrl.gestureMoved && setSelected(i)}
          onEvents={onEvents}
          onFrame={onFrame}
          insetTop={INSET_TOP}
          insetBottom={INSET_BOTTOM}
          high={high}
          targeting={targeting}
          onTarget={onTarget}
        />
      </Canvas>
      <FloatText ctrl={ctrl} high={high} />
      {hud.frozen && <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_120px_40px_rgba(143,212,255,0.55)]" data-testid="phao-dai-frozen" />}
      {targeting && (
        <div className="pointer-events-none absolute inset-x-0 top-16 flex justify-center px-2">
          <div className="rounded-2xl bg-orange-600/90 px-4 py-2 text-sm font-bold text-white shadow-lg" role="status">
            Chọn chỗ trên bản đồ để thả {SKILLS.meteor.name} · Esc để huỷ
          </div>
        </div>
      )}

      {/* Thanh trên */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2 sm:p-3">
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          <button type="button" onClick={exit} aria-label="Thoát trận" className="grid h-10 w-10 place-items-center rounded-xl bg-slate-900/75 text-lg font-bold text-white hover:bg-slate-800">
            ←
          </button>
          <div className="rounded-xl bg-slate-900/75 px-2.5 py-1.5 text-white sm:px-3">
            <div className="text-[10px] font-semibold uppercase leading-none tracking-wide text-sky-200">{diff.name}</div>
            <div className="whitespace-nowrap text-sm font-black leading-tight sm:text-base" data-testid="phao-dai-wave">
              Đợt {waveShown}/{WAVES.length}
            </div>
          </div>
        </div>
        <div className="pointer-events-auto flex items-center gap-1 rounded-xl bg-slate-900/75 px-2 py-1.5 text-sm font-black text-white sm:gap-3 sm:px-3 sm:text-base">
          <span className="flex items-center gap-1" title="Vàng" data-testid="phao-dai-gold">
            <CoinIcon /> {hud.gold}
          </span>
          <span className="flex items-center gap-1" title="Pha Lê (trả lời đúng câu hỏi để có)" data-testid="phao-dai-crystals">
            <CrystalIcon /> {hud.crystals}
          </span>
          <span key={hurt} className={`flex items-center gap-1 ${hurt ? "animate-[pd-shake_0.4s]" : ""}`} title="Mạng" data-testid="phao-dai-lives">
            <HeartIcon /> {hud.lives}
          </span>
        </div>
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => changeSettings({ muted: !settings.muted })}
            aria-label={settings.muted ? "Bật tiếng" : "Tắt tiếng"}
            aria-pressed={settings.muted}
            data-testid="phao-dai-mute"
            className="hidden h-10 w-10 place-items-center rounded-xl bg-slate-900/75 text-white sm:grid"
          >
            <SoundIcon muted={settings.muted} />
          </button>
          <button
            type="button"
            onClick={() => {
              const v = speed === 1 ? 2 : 1;
              ctrl.setSpeed(v);
              setSpeedState(v);
            }}
            aria-label="Tốc độ"
            className={`h-10 min-w-10 rounded-xl px-2 text-sm font-black ${speed === 2 ? "bg-amber-300 text-slate-900" : "bg-slate-900/75 text-white"}`}
          >
            ×{speed}
          </button>
          <button type="button" onClick={() => setPaused(!paused)} aria-label="Tạm dừng" className="grid h-10 w-10 place-items-center rounded-xl bg-slate-900/75 text-white">
            {paused ? "▶" : "❚❚"}
          </button>
        </div>
      </div>

      {/* Lời mời trả lời giữa hai đợt */}
      {invite && !asking && !result && (
        <div className="absolute inset-x-0 top-16 flex justify-center px-2">
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl bg-slate-900/85 px-4 py-2 text-sm text-white shadow-lg">
            <span>
              Qua đợt {invite.wave}! +{invite.bonus} vàng. Lấy thêm Pha Lê trước đợt sau?
            </span>
            <button type="button" onClick={openQuestion} disabled={cooling} className="rounded-lg bg-amber-300 px-3 py-1 font-bold text-slate-900 disabled:opacity-50">
              Trả lời
            </button>
            <button type="button" onClick={() => setInvite(null)} className="rounded-lg bg-slate-700 px-3 py-1">
              Để sau
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div key={toast.key} className="pointer-events-none absolute inset-x-0 top-28 flex justify-center px-3">
          <div className="rounded-xl bg-rose-600/95 px-4 py-2 text-sm font-semibold text-white shadow-lg" role="status">
            {toast.text}
          </div>
        </div>
      )}

      {/* Bảng xây / nâng cấp */}
      {selected != null && !over && !asking && (
        <div className="absolute inset-x-0 bottom-[78px] flex justify-center px-2" data-testid="phao-dai-panel">
          <div className="w-full max-w-xl rounded-2xl border border-amber-200/40 bg-slate-900/90 p-3 text-white shadow-xl">
            {!sel ? (
              <>
                <div className="mb-2 flex items-center justify-between text-sm">
                  <span className="font-bold text-amber-100">Xây tháp</span>
                  <button type="button" onClick={() => setSelected(null)} className="px-2 text-slate-400 hover:text-white" aria-label="Đóng">
                    ✕
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {KINDS.map((k) => {
                    const def = TOWERS[k];
                    const cost = def.levels[0].gold;
                    const can = hud.gold >= cost;
                    return (
                      <button
                        key={k}
                        type="button"
                        data-build={k}
                        onClick={() => buildAt(selected, k)}
                        className={`rounded-xl bg-gradient-to-b p-2 text-left ${KIND_COLOR[k]} ${can ? "hover:brightness-110" : "opacity-50"}`}
                      >
                        <div className="text-sm font-black leading-tight">{def.name}</div>
                        <div className="mt-0.5 flex items-center gap-1 text-sm font-bold text-amber-200">
                          <CoinIcon className="h-4 w-4" /> {cost}
                        </div>
                        <div className="mt-1 hidden text-[11px] leading-snug text-slate-100/90 sm:block">{def.desc}</div>
                        <div className="mt-1 text-[10px] font-semibold uppercase text-white/80">{def.air ? "Bắn cả quái bay" : "Không bắn quái bay"}</div>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-black text-amber-100">
                      {TOWERS[sel.kind].name} · cấp {sel.level + 1}
                    </div>
                    <div className="text-xs text-slate-300">
                      Sát thương {TOWERS[sel.kind].levels[sel.level].damage} · {TOWERS[sel.kind].levels[sel.level].rate} phát/giây · tầm {TOWERS[sel.kind].levels[sel.level].range}
                      {sel.kind === "tesla" && ` · giật ${TOWERS.tesla.levels[sel.level].chain} quái`}
                      {sel.kind === "frost" && ` · chậm ${Math.round((TOWERS.frost.levels[sel.level].slow ?? 0) * 100)}%`}
                    </div>
                  </div>
                  <button type="button" onClick={() => setSelected(null)} className="px-2 text-slate-400 hover:text-white" aria-label="Đóng">
                    ✕
                  </button>
                </div>
                <div className="mt-3 flex gap-2">
                  {up ? (
                    <button
                      type="button"
                      data-action="upgrade"
                      onClick={() => act(upgrade(ctrl.game, sel.id), () => sound.play("build"))}
                      className={`flex flex-1 flex-wrap items-center justify-center gap-x-2 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 px-3 py-2 font-black text-slate-900 ${hud.gold >= up.gold && hud.crystals >= up.crystals ? "hover:brightness-110" : "opacity-60"}`}
                    >
                      Nâng cấp {sel.level + 2}
                      <span className="flex items-center gap-1 text-sm">
                        <CoinIcon className="h-4 w-4" /> {up.gold} + <CrystalIcon className="h-4 w-4" /> {up.crystals}
                      </span>
                    </button>
                  ) : (
                    <div className="flex-1 rounded-xl bg-slate-800 py-2 text-center text-sm font-bold text-amber-200">Cấp tối đa</div>
                  )}
                  <button type="button" data-action="sell" onClick={() => act(sell(ctrl.game, sel.id), () => setSelected(null))} className="rounded-xl bg-slate-700 px-3 py-2 text-sm font-semibold hover:bg-slate-600">
                    Bán +{sellValue(sel)}
                  </button>
                </div>
                {up && hud.crystals < up.crystals && <p className="mt-2 text-xs text-sky-200">Cần Pha Lê: bấm “Trả lời lấy Pha Lê” ở dưới.</p>}
              </>
            )}
          </div>
        </div>
      )}

      {/* Thanh dưới */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-center gap-2 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-3">
        <div className="pointer-events-auto">
          {canStart ? (
            <button type="button" onClick={startNext} className="h-14 rounded-2xl bg-gradient-to-b from-rose-500 to-rose-700 px-4 text-base font-black text-white shadow-lg hover:brightness-110 sm:px-5 sm:text-lg">
              <span className="hidden sm:inline">Bắt đầu đợt {hud.wave + 1}</span>
              <span className="sm:hidden">Đợt {hud.wave + 1} ▶</span>
            </button>
          ) : (
            hud.phase === "wave" && (
              <div className="flex h-14 flex-col justify-center rounded-2xl bg-slate-900/80 px-4 text-white">
                <div className="text-xs text-slate-300">Đợt {hud.wave}</div>
                <div className="text-sm font-black">Còn {hud.left} quái</div>
              </div>
            )
          )}
        </div>
        <button
          type="button"
          onClick={openQuestion}
          disabled={over}
          data-testid="phao-dai-ask"
          className={`pointer-events-auto flex h-14 items-center gap-2 rounded-2xl px-4 text-base font-black shadow-lg sm:px-6 sm:text-lg ${cooling ? "bg-slate-600 text-slate-200" : "bg-gradient-to-b from-cyan-300 to-indigo-500 text-white shadow-cyan-900/40 hover:brightness-110"}`}
        >
          <CrystalIcon className="h-6 w-6" />
          {cooling ? (
            `Chờ ${Math.ceil((cooldownUntil - now) / 1000)}s`
          ) : (
            <>
              <span className="hidden sm:inline">Trả lời lấy Pha Lê</span>
              <span className="sm:hidden">Lấy Pha Lê</span>
            </>
          )}
        </button>
      </div>

      {/* Cột kỹ năng (phải, trên thanh dưới) */}
      {selected == null && !over && (
        <div className="pointer-events-none absolute bottom-[84px] right-2 flex flex-col gap-2 sm:right-3" data-testid="phao-dai-skills">
          <SkillButton
            label={SKILLS.meteor.name}
            short="Thiên thạch"
            cost={SKILLS.meteor.cost}
            wait={hud.skillWait.meteor}
            ready={hud.phase === "wave" && hud.crystals >= SKILLS.meteor.cost && hud.skillWait.meteor === 0}
            active={targeting}
            onClick={() => triggerSkill("meteor")}
            className="from-orange-400 to-rose-700"
            testId="phao-dai-skill-meteor"
            hotkey="W"
          >
            <MeteorIcon className="h-7 w-7" />
          </SkillButton>
          <SkillButton
            label={SKILLS.freeze.name}
            short="Đóng băng"
            cost={SKILLS.freeze.cost}
            wait={hud.skillWait.freeze}
            ready={hud.phase === "wave" && hud.crystals >= SKILLS.freeze.cost && hud.skillWait.freeze === 0}
            onClick={() => triggerSkill("freeze")}
            className="from-sky-400 to-indigo-700"
            testId="phao-dai-skill-freeze"
            hotkey="E"
          >
            <SnowIcon className="h-7 w-7" />
          </SkillButton>
          <SkillButton
            label={`Khiên Pha Lê: +${ECONOMY.shieldLives} mạng, mỗi đợt một lần`}
            short="Khiên"
            cost={ECONOMY.shieldCost}
            wait={0}
            ready={shieldOk}
            onClick={() => act(raiseShield(ctrl.game))}
            className="from-slate-500 to-slate-800"
            testId="phao-dai-shield"
          >
            <ShieldIcon className="h-7 w-7" />
          </SkillButton>
        </div>
      )}

      {paused && !result && !asking && (
        <div className="absolute inset-0 z-20 grid place-items-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-slate-900 p-5 text-center text-white">
            <div className="text-2xl font-black text-amber-200">Tạm dừng</div>
            <p className="mt-1 text-sm text-slate-300">
              {map.name} · Chủ đề: {topicNames.length ? topicNames.join(", ") : "tất cả"}
            </p>
            <div className="mt-4 rounded-xl bg-slate-800/80 p-3 text-left text-sm">
              <div className="font-semibold text-slate-200">Đồ hoạ</div>
              <div className="mt-2 grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Chất lượng đồ hoạ">
                {(["auto", "high", "low"] as Quality[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    role="radio"
                    aria-checked={settings.quality === q}
                    data-quality={q}
                    onClick={() => changeSettings({ quality: q })}
                    className={`rounded-lg py-1.5 font-bold ${settings.quality === q ? "bg-amber-300 text-slate-900" : "bg-slate-700 text-slate-200"}`}
                  >
                    {QUALITY_NAME[q]}
                  </button>
                ))}
              </div>
              {settings.quality === "auto" && <p className="mt-1.5 text-xs text-slate-400">Đang dùng: {high ? "Cao" : "Thấp (máy hơi chậm)"}</p>}
              <button type="button" onClick={() => changeSettings({ muted: !settings.muted })} className="mt-3 flex w-full items-center justify-between rounded-lg bg-slate-700 px-3 py-1.5 font-semibold">
                Âm thanh <span className="flex items-center gap-1.5">{settings.muted ? "Tắt" : "Bật"} <SoundIcon muted={settings.muted} className="h-4 w-4" /></span>
              </button>
            </div>
            <div className="mt-3 grid gap-2">
              <button type="button" onClick={() => setPaused(false)} className="rounded-xl bg-amber-300 py-2.5 font-black text-slate-900">
                Tiếp tục
              </button>
              <button type="button" onClick={onRestart} className="rounded-xl bg-slate-700 py-2.5 font-semibold">
                Chơi lại từ đầu
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaused(false);
                  setTutorial(true);
                }}
                className="rounded-xl bg-slate-800 py-2.5 font-semibold"
              >
                Xem hướng dẫn
              </button>
              <button type="button" onClick={onExit} className="rounded-xl bg-slate-800 py-2.5 font-semibold">
                Đổi bản đồ / chủ đề / độ khó
              </button>
            </div>
          </div>
        </div>
      )}

      {asking && <QuestionModal topics={setup.topics} answerTime={diff.answerTime} cooldownUntil={cooldownUntil} onAnswered={onAnswered} onClose={() => setAsking(false)} />}

      {result && (
        <div className="absolute inset-0 z-40 grid place-items-center bg-slate-950/70 p-4" data-testid="phao-dai-result">
          <div className="w-full max-w-md rounded-2xl border-2 border-amber-300/70 bg-gradient-to-b from-[#24365f] to-[#18233f] p-6 text-center text-white shadow-2xl">
            <div className={`text-3xl font-black ${result.won ? "text-amber-200" : "text-rose-300"}`}>{result.won ? "Pháo đài đứng vững!" : "Pha Lê đã vỡ…"}</div>
            <p className="mt-1 text-sm text-slate-300">
              {map.name} · {diff.name} · {result.won ? `thắng cả ${WAVES.length} đợt, còn ${hud.lives} mạng` : `thua ở đợt ${hud.wave}/${WAVES.length}`}
            </p>
            {result.newBest && <div className="mx-auto mt-2 w-fit rounded-full bg-amber-300 px-3 py-0.5 text-xs font-black text-slate-900">Kỷ lục mới!</div>}
            <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
              <Stat label="Quái hạ" value={ctrl.game.stats.kills} />
              <Stat label="Câu đúng" value={`${ctrl.game.stats.correct}/${ctrl.game.stats.correct + ctrl.game.stats.wrong}`} />
              <Stat label="Pha Lê nhận" value={ctrl.game.stats.crystalsEarned} />
            </div>
            {!result.won && ctrl.game.stats.correct < 3 && <p className="mt-3 text-sm text-sky-200">Mẹo: trả lời câu hỏi để có Pha Lê nâng tháp lên cấp 2, 3 — tháp mạnh gấp đôi, gấp ba.</p>}
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button type="button" onClick={onExit} className="rounded-xl bg-slate-700 py-2.5 font-semibold">
                Đổi bản đồ
              </button>
              <button type="button" onClick={onRestart} className="rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 py-2.5 font-black text-slate-900">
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
      <style>{`@keyframes pd-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}`}</style>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl bg-slate-900/60 p-2">
      <div className="text-lg font-black text-white">{value}</div>
      <div className="text-xs text-slate-400">{label}</div>
    </div>
  );
}

function SkillButton(p: {
  label: string;
  short: string;
  cost: number;
  wait: number;
  ready: boolean;
  active?: boolean;
  onClick: () => void;
  className: string;
  testId: string;
  hotkey?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={p.onClick}
      title={`${p.label} — ${p.cost} Pha Lê${p.hotkey ? ` (phím ${p.hotkey})` : ""}`}
      aria-label={p.label}
      aria-pressed={p.active}
      data-testid={p.testId}
      data-ready={p.ready}
      className={`pointer-events-auto relative flex h-[58px] w-[58px] flex-col items-center justify-center rounded-2xl bg-gradient-to-b text-white shadow-lg transition ${p.className} ${p.ready ? "hover:brightness-110" : "opacity-55 saturate-50"} ${p.active ? "ring-4 ring-amber-300" : ""}`}
    >
      {p.children}
      <span className="mt-0.5 flex items-center gap-0.5 text-[10px] font-black leading-none">
        <CrystalIcon className="h-3 w-3" />
        {p.cost}
      </span>
      {p.wait > 0 && <span className="absolute inset-0 grid place-items-center rounded-2xl bg-slate-950/65 text-lg font-black">{p.wait}</span>}
      <span className="sr-only">{p.short}</span>
    </button>
  );
}
