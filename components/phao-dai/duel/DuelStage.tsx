"use client";
/**
 * Cảnh 3D "Đấu Pha Lê" (PLAN docs/ai-reviews/phao-dai-doi-khang): hai lâu đài ở hai đầu con đường. Nhận trạng thái từ giao diện
 * (stage-types.ts), tự diễn lại hiệp đấu bằng đúng bộ luật của máy chủ. Dùng chung đất, tháp, hiệu ứng, máy quay với chế độ thủ thành.
 */
import { useTexture } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PADS, padOf, ROAD, DUEL_MAP } from "@/lib/phao-dai/duel/field";
import { towerRange } from "@/lib/phao-dai/duel/fight";
import { slotsOf } from "@/lib/phao-dai/duel/home";
import { isPortrait } from "../camera";
import { LANDSCAPE_AZ } from "../decor";
import { landArt } from "../Land";
import { ResGovernor } from "../resolution";
import { CameraRig, Fight, type Framing, World } from "../Scene";
import { loadSettings, rememberSlow, type Tier, weakDevice } from "../storage";
import { DuelActors } from "./DuelActors";
import { DuelController } from "./DuelController";
import { Home, HOMES } from "./Homes";
import type { DuelStageProps } from "./stage-types";

const GL = { antialias: true, alpha: false, powerPreference: "high-performance" } as const;
/** Độ nét [tối đa, tối thiểu] theo mức vẽ, như trận thủ thành */
const DPR: Record<Tier, [number, number]> = { high: [1.5, 1], mid: [1.5, 0.85], low: [1.25, 0.72] };
const LOW_FPS = 45;
/** Màn dọc: máy quay ở phía nhà mình, nhà đối thủ trên cao. Cộng đủ vòng để phần cảnh vẫn nhận ra là màn dọc (> 1) */
const PORTRAIT_AZ = Math.PI * 1.5 + 0.22;

const around = (p: { x: number; z: number }, r: number, y: number) => [-r, r].flatMap((i) => [{ x: p.x + i, y, z: p.z + i }, { x: p.x + i, y, z: p.z - i }]);
const homePts = (side: 0 | 1) => [...around(HOMES[side].core, 1.4, 0), ...around(HOMES[side].castle, 1.9, 0), ...around(HOMES[side].castle, 0.9, 5.2), ...PADS.slice(side * 4, side * 4 + 4).flatMap((p) => [...around(p, 1, 0), ...around(p, 0.6, 2.4)])];
const MATCH_PTS = [...homePts(0), ...homePts(1), ...ROAD.filter((_, i) => i % 4 === 0).flatMap((p) => around(p, 1, 0))];
const HOME_PTS = [...homePts(0), ...ROAD.filter((p, i) => i % 4 === 0 && p.x < -2.4).flatMap((p) => around(p, 0.9, 0))];

export default function DuelStage(p: DuelStageProps) {
  const [ctrl] = useState(() => {
    const c = new DuelController();
    c.follow = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return c;
  });
  const [quality] = useState(() => loadSettings().quality);
  const [autoLow, setAutoLow] = useState(weakDevice);
  const tier: Tier = quality === "auto" ? (autoLow ? "low" : "mid") : quality;
  const governor = useMemo(() => new ResGovernor(window.devicePixelRatio || 1, ...DPR[tier]), [tier]);
  const [res, setRes] = useState({ governor, value: governor.value });
  const cb = useRef(p);
  useLayoutEffect(() => {
    cb.current = p;
  });

  const { mine, theirs, fight, view } = p;
  useLayoutEffect(() => ctrl.setHomes([mine, theirs]), [ctrl, mine, theirs]);
  useLayoutEffect(() => {
    ctrl.setSpeed(p.speed);
    ctrl.setPaused(p.paused);
  }, [ctrl, p.speed, p.paused]);
  const at = useRef({ frame: 0, tick: 0 });
  const turned = useRef(p.turn ?? 0);
  useEffect(() => {
    const n = (p.turn ?? 0) - turned.current;
    turned.current = p.turn ?? 0;
    if (n) ctrl.turnBy(n);
  }, [ctrl, p.turn]);
  useLayoutEffect(() => {
    const set = cb.current.onControl;
    set?.({
      command: (kind) => {
        const ok = ctrl.command(kind);
        // nút đổi ngay, không chờ nhịp sau
        if (ok) at.current.tick = 0;
        return ok;
      },
      commands: () => ctrl.commands,
    });
    return () => set?.(null);
  }, [ctrl]);
  const id = fight?.id;
  useLayoutEffect(() => {
    const f = cb.current.fight;
    if (f) ctrl.begin(f.match, f.mine);
    else ctrl.clear();
  }, [ctrl, id]);

  // máy đuối dù đã giảm hết độ nét: xuống mức Thấp
  useEffect(() => {
    if (quality !== "auto" || autoLow) return;
    let low = 0;
    const t = setInterval(() => {
      low = governor.stuck && ctrl.fps < LOW_FPS ? low + 1 : 0;
      if (low >= 2) {
        rememberSlow();
        setAutoLow(true);
      }
    }, 2500);
    return () => clearInterval(t);
  }, [quality, autoLow, governor, ctrl]);

  const onFrame = useCallback(() => {
    const t = performance.now();
    const next = governor.frame(t - at.current.frame);
    at.current.frame = t;
    if (next) setRes({ governor, value: next });
    const f = ctrl.fight;
    if (!f) return;
    if (ctrl.duelEvents.length) cb.current.onEvents?.(ctrl.duelEvents);
    const done = ctrl.finished();
    if (done || t - at.current.tick > 100) {
      at.current.tick = t;
      cb.current.onTick(ctrl.snapshot()!);
    }
    if (done) cb.current.onFightEnd();
  }, [ctrl, governor]);

  const onReady = useCallback(() => cb.current.onReady(), []);
  const onSelectPad = useCallback((pad: number) => {
    if (!ctrl.gestureMoved && pad < 4) cb.current.onSelectSlot(pad);
  }, [ctrl]);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const w = window as unknown as { __duelStage?: unknown };
    w.__duelStage = {
      fps: () => ctrl.fps,
      render: () => ctrl.renderInfo?.() ?? null,
      padScreen: (i: number) => ctrl.project(PADS[i].x, 0.2, PADS[i].z),
      state: () => (ctrl.fight ? { t: ctrl.fight.t, core: ctrl.fight.core, units: ctrl.fight.units.length, over: ctrl.fight.over } : null),
      turnView: (n: number, tilt?: number) => ctrl.turnView?.(n, tilt),
    };
    return () => {
      delete w.__duelStage;
    };
  }, [ctrl]);

  return (
    <div className="absolute inset-0 touch-none select-none bg-[#f0cfae]" data-testid="duel-stage" data-view={view}>
      <Canvas flat shadows={tier === "high" ? "soft" : "percentage"} dpr={res.governor === governor ? res.value : governor.value} gl={GL}>
        <StageScene ctrl={ctrl} tier={tier} p={p} onFrame={onFrame} onReady={onReady} onSelectPad={onSelectPad} />
      </Canvas>
    </div>
  );
}

function StageScene({ ctrl, tier, p, onFrame, onReady, onSelectPad }: { ctrl: DuelController; tier: Tier; p: DuelStageProps; onFrame: () => void; onReady: () => void; onSelectPad: (pad: number) => void }) {
  const tall = useThree((s) => isPortrait(s.size.width, s.size.height));
  const height = useThree((s) => s.size.height);
  // bảng chuẩn bị che gần hết màn hình nằm ngang: thà mất chút ngọn lâu đài còn hơn cảnh bé tí
  const strip = height - p.insetTop - p.insetBottom;
  const crop = tall ? (strip < 440 ? 0.86 : 1) : strip < 200 ? 0.5 : strip < 300 ? 0.72 : 1;
  const az = tall ? PORTRAIT_AZ : LANDSCAPE_AZ;
  const atHome = p.view === "home";
  const framing = useMemo<Framing>(() => ({ az, pts: atHome ? HOME_PTS : MATCH_PTS, insetRight: atHome || tall ? 0 : 50, el: tall ? undefined : atHome ? 0.56 : 0.64, crop }), [az, atHome, tall, crop]);
  const high = tier !== "low";
  const { mine, theirs } = p;
  const towers = useMemo(() => [mine, theirs].flatMap((h, side) => (h?.towers ?? []).map((t) => ({ id: side * 4 + t.slot + 1, pad: side * 4 + t.slot, kind: t.kind, level: t.level }))), [mine, theirs]);
  const slots = slotsOf(mine.castle);
  const own = useMemo(() => Array.from({ length: slots }, (_, i) => padOf(0, i)), [slots]);
  const picked = atHome && p.selectedSlot != null ? mine.towers.find((t) => t.slot === p.selectedSlot) : undefined;
  return (
    <>
      <CameraRig ctrl={ctrl} insetTop={p.insetTop} insetBottom={p.insetBottom} framing={framing} />
      <Ticker ctrl={ctrl} onFrame={onFrame} zoom={tall ? 1.35 : 1.62} />
      <World ctrl={ctrl} tier={tier} az={az} />
      <Home ctrl={ctrl} side={0} level={mine.castle} left={p.coreLeft[0]} az={az} high={high} rich={tier === "high"} />
      {theirs && <Home ctrl={ctrl} side={1} level={theirs.castle} left={p.coreLeft[1]} az={az} high={high} rich={tier === "high"} />}
      <Fight ctrl={ctrl} tier={tier} towers={towers} selectedPad={atHome ? p.selectedSlot : null} onSelectPad={onSelectPad} emptyPads={atHome ? own : false} />
      <DuelActors ctrl={ctrl} high={high} army={[mine.army, theirs?.army ?? mine.army]} guards={[true, !!theirs]} />
      {picked && <Reach x={PADS[picked.slot].x} z={PADS[picked.slot].z} r={towerRange(picked)} />}
      <Suspense fallback={null}>
        <Ready onReady={onReady} />
      </Suspense>
    </>
  );
}

/** Nhịp của cảnh: chạy trước mọi phần vẽ */
function Ticker({ ctrl, onFrame, zoom }: { ctrl: DuelController; onFrame: () => void; zoom: number }) {
  const get = useThree((s) => s.get);
  const dpr = useThree((s) => s.viewport.dpr);
  useLayoutEffect(() => ctrl.watchRender(() => ({ calls: get().gl.info.render.calls, triangles: get().gl.info.render.triangles })), [ctrl, get]);
  // đổi độ nét làm canvas trống một nhịp: vẽ lại ngay cho khỏi chớp
  useLayoutEffect(() => {
    const s = get();
    s.gl.render(s.scene, s.camera);
  }, [dpr, get]);
  useFrame((_, delta) => {
    ctrl.tick(delta);
    ctrl.chase(Math.min(delta, 0.05), zoom);
    onFrame();
  }, -1);
  return null;
}

/** Ảnh đất trời về đủ và đã vẽ được hai khung hình thì mới coi là sẵn sàng */
function Ready({ onReady }: { onReady: () => void }) {
  useTexture(landArt(DUEL_MAP.id));
  const n = useRef(0);
  useFrame(() => {
    if (++n.current === 3) onReady();
  });
  return null;
}

/** Vòng tầm bắn của tháp đang chọn */
function Reach({ x, z, r }: { x: number; z: number; r: number }) {
  return (
    <group position={[x, 0.09, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh raycast={() => null}>
        <circleGeometry args={[r, 48]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.12} depthWrite={false} />
      </mesh>
      <mesh raycast={() => null}>
        <ringGeometry args={[r - 0.07, r, 48]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.75} />
      </mesh>
    </group>
  );
}
