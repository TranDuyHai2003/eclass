"use client";
/**
 * Cảnh 3D "Pháo Đài Pha Lê": camera trực giao nhìn chéo (kiểu isometric), mô hình low-poly + texture vẽ bằng code.
 * Chỉ ĐỌC trạng thái engine (Controller) mỗi khung hình; thao tác của người chơi đi qua callback lên GameView.
 * GĐ 2: nền vẽ tay theo bản đồ (textures.ts), sông dung nham + cầu, sương, mây, đuốc, hạt hiệu ứng, thiên thạch,
 * rung màn hình, chế độ ngắm kỹ năng. GĐ 3b: ba mức vẽ (`Tier`), màu giống nhau ở cả ba vì không dùng tone mapping.
 */
import { useFrame, useThree } from "@react-three/fiber";
import { OrthographicCamera } from "@react-three/drei";
import { Suspense, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Bloom, EffectComposer, HueSaturation, N8AO, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import { ENEMIES, SKILLS, TOWERS, type EnemyKind, type TowerKind } from "@/lib/phao-dai/config";
import { distanceToPath, type MapDef } from "@/lib/phao-dai/map";
import type { GameEvent } from "@/lib/phao-dai/sim";
import { createRng } from "@/lib/world/rng";
import type { Controller } from "./controller";
import { Birds, FarIslets, Grass, IslandBoard, Motes } from "./Island";
import { islandShape } from "./island-shape";
import { KitCastle, KitTower, kitTowerTop } from "./KitScene";
import { Scenery } from "./Scenery";
import { BAT_Y, PALETTE, torchGeometry } from "./models";
import type { Tier } from "./storage";
import { outlineMaterial, smoothNormals } from "./outline";
import { CHAR_HP_BAR_Y, ENEMY_CHAR, useEnemyBakes } from "./chars";
import { brickTexture, cloudTexture, lavaTexture, mistTexture, plankTexture, softTexture } from "./textures";

export interface TowerView {
  id: number;
  pad: number;
  kind: TowerKind;
  level: number;
}

interface SceneProps {
  ctrl: Controller;
  towers: TowerView[];
  selectedPad: number | null;
  onSelectPad: (pad: number) => void;
  onEvents: (ev: GameEvent[]) => void;
  onFrame: () => void;
  /** Khoảng trống (px) dành cho thanh trên / dưới của giao diện */
  insetTop: number;
  insetBottom: number;
  /** Mức vẽ theo sức máy */
  tier: Tier;
  /** Đang chọn chỗ thả Mưa Thiên Thạch */
  targeting: boolean;
  onTarget: (x: number, z: number) => void;
}

const ENEMY_KINDS: EnemyKind[] = ["wolf", "golem", "bat", "boss"];
const MAX_ENEMIES: Record<EnemyKind, number> = {
  wolf: 64,
  golem: 32,
  bat: 48,
  boss: 2,
};

/** Thế giới của một bản đồ: ánh sáng, đảo, cây nhà, lâu đài, cổng quái (màn chọn HeroScene dùng lại) */
export function World({ ctrl, tier, fog = [48, 48], hide }: { ctrl: Controller; tier: Tier; fog?: [number, number]; hide?: (x: number, z: number) => boolean }) {
  const map = ctrl.game.map;
  const th = map.theme;
  const lava = !!th.river;
  /** có bóng đổ thật + đủ hạt / hoa cỏ */
  const high = tier !== "low";
  return (
    <>
      {th.mist > 0 && <fog attach="fog" args={[th.skyBottom, fog[0], fog[1] + 22 / (th.mist * 0.75)]} />}
      {/* nắng ấm + trời mát (bóng ngả tím nhẹ thay vì xám) */}
      <hemisphereLight args={[lava ? "#ffd0c0" : th.mist ? "#dfe6ff" : "#dcefff", lava ? "#7a3a4a" : "#7d8a5a", lava ? 1.45 : 1.5]} />
      <ambientLight color={lava ? "#b06a8a" : "#9a9ee0"} intensity={0.3} />
      {/* nắng chiều ấm, hơi thấp (bóng dài hơn → khối rõ hơn) */}
      <directionalLight
        position={[-10, 14, 10]}
        intensity={lava ? 2.3 : th.mist ? 2.05 : 2.45}
        color={lava ? "#ffcf98" : th.mist ? "#f4f7ff" : "#ffe6bf"}
        castShadow={high}
        shadow-mapSize={tier === "high" ? [2048, 2048] : [1536, 1536]}
        shadow-camera-left={-18}
        shadow-camera-right={18}
        shadow-camera-top={16}
        shadow-camera-bottom={-16}
        shadow-bias={-0.0006}
        shadow-normalBias={0.02}
      />
      {/* đèn hắt lạnh phía đối diện: mặt khuất nắng ngả lam thay vì tối xỉn */}
      <directionalLight position={[9, 6, -8]} intensity={lava ? 0.25 : 0.45} color={lava ? "#ff9a6a" : "#9cc4ff"} />
      <IslandBoard map={map} high={high} />
      <FarIslets map={map} />
      <Grass map={map} high={high} />
      <Motes map={map} high={high} />
      <Birds map={map} />
      {th.river && <River ctrl={ctrl} map={map} />}
      <Clouds map={map} high={high} veil={!hide} />
      <Torches ctrl={ctrl} map={map} />
      <Portal ctrl={ctrl} />
      {/* mô hình KayKit tải bất đồng bộ; phần chơi (bệ, quái) không phải chờ */}
      <Suspense fallback={null}>
        <Scenery map={map} high={high} hide={hide} />
        <KitCastle ctrl={ctrl} />
      </Suspense>
    </>
  );
}

/** Tháp, bệ, quái, đạn, hiệu ứng của một trận */
export function Fight({ ctrl, tier, towers, selectedPad = null, onSelectPad, emptyPads = true }: { ctrl: Controller; tier: Tier; towers: TowerView[]; selectedPad?: number | null; onSelectPad: (pad: number) => void; emptyPads?: boolean }) {
  const map = ctrl.game.map;
  const high = tier !== "low";
  return (
    <>
      <Suspense fallback={null}>
        {towers.map((t) => (
          <KitTower key={t.id} ctrl={ctrl} id={t.id} pad={t.pad} kind={t.kind} level={t.level} high={high} onSelect={onSelectPad} />
        ))}
      </Suspense>
      {map.pads.map((pad, i) => {
        const hasTower = towers.some((t) => t.pad === i);
        return hasTower || emptyPads ? <Pad key={i} index={i} x={pad.x} z={pad.z} selected={selectedPad === i} hasTower={hasTower} onSelect={onSelectPad} /> : null;
      })}
      {/* nhân vật KayKit (chars.tsx) — tải bất đồng bộ, nướng khung hình một lần */}
      <Suspense fallback={null}>
        <Enemies ctrl={ctrl} high={high} />
      </Suspense>
      <Shots ctrl={ctrl} />
      <Meteors ctrl={ctrl} />
      <Effects ctrl={ctrl} />
      <Particles ctrl={ctrl} high={high} />
    </>
  );
}

export function Scene(p: SceneProps) {
  return (
    <>
      <CameraRig ctrl={p.ctrl} insetTop={p.insetTop} insetBottom={p.insetBottom} />
      <Loop ctrl={p.ctrl} onEvents={p.onEvents} onFrame={p.onFrame} />
      <World ctrl={p.ctrl} tier={p.tier} />
      <Fight ctrl={p.ctrl} tier={p.tier} towers={p.towers} selectedPad={p.selectedPad} onSelectPad={p.onSelectPad} />
      <RangeRing ctrl={p.ctrl} towers={p.towers} selectedPad={p.selectedPad} />
      {p.targeting && <TargetPlane map={p.ctrl.game.map} onTarget={p.onTarget} />}
      {p.tier === "high" && (
        <EffectComposer multisampling={4}>
          {/* bóng khuất ở chân tháp / cây / vách — cảm giác mô hình sa bàn */}
          <N8AO halfRes aoRadius={1.6} distanceFalloff={1.2} intensity={1.5} color="#2b2350" />
          <Bloom mipmapBlur intensity={0.55} luminanceThreshold={0.93} luminanceSmoothing={0.2} />
          <HueSaturation saturation={0.05} />
          <Vignette offset={0.3} darkness={0.32} />
        </EffectComposer>
      )}
    </>
  );
}

// ───────────── Vòng lặp + camera ─────────────

function Loop({ ctrl, onEvents, onFrame }: { ctrl: Controller; onEvents: (ev: GameEvent[]) => void; onFrame: () => void }) {
  useFrame((_, delta) => {
    const ev = ctrl.tick(delta);
    if (ev.length) onEvents(ev);
    onFrame();
  }, -1);
  return null;
}

/** Biên độ rung màn hình (đơn vị thế giới) theo hiệu ứng gần đây */
function shakeAmount(ctrl: Controller) {
  let a = 0;
  for (let i = ctrl.fx.length - 1; i >= 0; i--) {
    const f = ctrl.fx[i];
    const age = ctrl.clock - f.at;
    if (age > 0.5) break;
    const t = f.ev.type;
    if (t === "meteor") a = Math.max(a, 0.28 * (1 - age / 0.5));
    else if (t === "leak") a = Math.max(a, 0.16 * Math.max(0, 1 - age / 0.35));
    else if (t === "boom") a = Math.max(a, 0.035 * Math.max(0, 1 - age / 0.15));
  }
  return a;
}

/** Giới hạn phóng to so với khung vừa vùng chơi; thu nhỏ tối đa = thấy cả đảo */
const ZOOM_MAX = 2.4;
/** Kéo quá bấy nhiêu điểm ảnh thì là kéo camera, không phải bấm */
const DRAG_PX = 7;

interface View {
  /** Toạ độ trên mặt phẳng camera (đơn vị thế giới) của điểm nằm giữa vùng trống giữa hai thanh giao diện */
  u: number;
  v: number;
  zoom: number;
}

/**
 * Camera trực giao nhìn chéo. Dọc màn hình thì xoay để đường đi chạy từ trên xuống.
 * Mặc định khung vừa VÙNG CHƠI (đường + bệ), gần hơn cả đảo; kéo một ngón / chuột để dời, chụm hai ngón / lăn chuột để
 * phóng to thu nhỏ (từ thấy cả đảo tới ZOOM_MAX lần), chạm đúp để về khung mặc định. Rung khi nổ lớn không làm lệch
 * điểm bấm.
 */
function CameraRig({ ctrl, insetTop, insetBottom }: { ctrl: Controller; insetTop: number; insetBottom: number }) {
  const cam = useRef<THREE.OrthographicCamera>(null);
  const size = useThree((s) => s.size);
  const dom = useThree((s) => s.gl.domElement);
  const view = useRef<View>({ u: 0, v: 0, zoom: 1 });
  const goal = useRef<View>({ u: 0, v: 0, zoom: 1 });
  const steady = useRef(new THREE.Matrix4());

  // hướng nhìn, khung đảo / vùng chơi trên mặt phẳng camera, giới hạn phóng
  const frame = useMemo(() => {
    const map = ctrl.game.map;
    const { width: W, depth: D } = map;
    const portrait = size.height > size.width * 1.05;
    const az = portrait ? Math.PI / 2 + 0.22 : 0.32;
    // góc nhìn hơi thấp hơn kiểu bàn cờ để thấy vách đảo (cảm giác sa bàn nổi)
    const el = portrait ? 0.98 : 0.84;
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const m = new THREE.Matrix4().lookAt(dir, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
    const right = new THREE.Vector3().setFromMatrixColumn(m, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(m, 1);
    const box = (pts: [number, number][], ys: number[], pad: number) => {
      const b = { minU: Infinity, maxU: -Infinity, minV: Infinity, maxV: -Infinity };
      for (const [x, z] of pts)
        for (const y of ys)
          for (const [ox, oz] of [[-pad, -pad], [pad, -pad], [-pad, pad], [pad, pad]]) {
            const q = new THREE.Vector3(x + ox, y, z + oz);
            const u = q.dot(right);
            const v = q.dot(up);
            b.minU = Math.min(b.minU, u);
            b.maxU = Math.max(b.maxU, u);
            b.minV = Math.min(b.minV, v);
            b.maxV = Math.max(b.maxV, v);
          }
      return b;
    };
    const island = box([[-W / 2, -D / 2], [W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2]], [-2.2, 1.5], 0);
    const play = box([...map.path, ...map.pads].map((p) => [p.x, p.z] as [number, number]), [0, 2.4], 1.1);
    const availH = Math.max(120, size.height - insetTop - insetBottom);
    const fit = (b: typeof island) => Math.min(size.width / (b.maxU - b.minU), availH / (b.maxV - b.minV)) * 0.97;
    const zMin = fit(island);
    const zPlay = Math.max(zMin, fit(play));
    return {
      dir,
      right,
      up,
      island,
      availH,
      zMin,
      zMax: zPlay * ZOOM_MAX,
      home: { u: (play.minU + play.maxU) / 2, v: (play.minV + play.maxV) / 2, zoom: zPlay } as View,
    };
  }, [ctrl, size, insetTop, insetBottom]);

  /** Giữ khung nhìn trong phạm vi đảo (khi khung rộng hơn đảo thì cho trượt trong phần dư) */
  const clamp = (w: View) => {
    const f = frame;
    w.zoom = Math.min(f.zMax, Math.max(f.zMin, w.zoom));
    const hw = size.width / 2 / w.zoom;
    const hh = f.availH / 2 / w.zoom;
    const lim = (c: number, lo: number, hi: number) => Math.min(Math.max(lo, hi), Math.max(Math.min(lo, hi), c));
    w.u = lim(w.u, f.island.minU + hw, f.island.maxU - hw);
    w.v = lim(w.v, f.island.minV + hh, f.island.maxV - hh);
    return w;
  };

  /** Đặt camera theo khung nhìn (chưa rung) */
  const place = (c: THREE.OrthographicCamera, w: View) => {
    const f = frame;
    const shift = (insetBottom - insetTop) / 2 / w.zoom;
    c.position.copy(f.dir).multiplyScalar(60).addScaledVector(f.right, w.u).addScaledVector(f.up, w.v + shift);
    if (c.zoom !== w.zoom) {
      c.zoom = w.zoom;
      c.updateProjectionMatrix();
    }
    c.updateMatrixWorld();
    steady.current.copy(c.matrixWorld).invert();
  };

  useLayoutEffect(() => {
    const c = cam.current;
    if (!c) return;
    c.up.set(0, 1, 0);
    c.position.copy(frame.dir);
    c.lookAt(0, 0, 0);
    view.current = clamp({ ...frame.home });
    goal.current = { ...view.current };
    place(c, view.current);
    ctrl.setProjector((x, y, z) => {
      // toạ độ điểm ảnh trên trang (cộng vị trí canvas), theo ma trận lúc chưa rung
      const v = new THREE.Vector3(x, y, z).applyMatrix4(steady.current).applyMatrix4(c.projectionMatrix);
      const r = dom.getBoundingClientRect();
      return {
        x: r.left + ((v.x + 1) / 2) * size.width,
        y: r.top + ((1 - v.y) / 2) * size.height,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clamp / place chỉ đọc frame + size đã có trong deps
  }, [frame, ctrl, dom, size]);

  // kéo / chụm / lăn chuột
  useLayoutEffect(() => {
    const pts = new Map<number, { x: number; y: number }>();
    let start: { x: number; y: number; u: number; v: number } | null = null;
    let pinch: { d: number; zoom: number; au: number; av: number } | null = null;
    const local = (e: { clientX: number; clientY: number }) => {
      const r = dom.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    // điểm ảnh (sx, sy) trong canvas → toạ độ trên mặt phẳng camera theo khung nhìn w
    const toPlane = (w: View, sx: number, sy: number) => ({
      u: w.u + (sx - size.width / 2) / w.zoom,
      v: w.v - (sy - (insetTop + frame.availH / 2)) / w.zoom,
    });
    const set = (w: View, snap: boolean) => {
      clamp(w);
      goal.current = w;
      if (snap) view.current = { ...w };
    };
    const beginPan = () => {
      const [p] = [...pts.values()];
      start = p ? { x: p.x, y: p.y, u: view.current.u, v: view.current.v } : null;
    };
    const beginPinch = () => {
      const [a, b] = [...pts.values()];
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const anchor = toPlane(view.current, m.x, m.y);
      pinch = { d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), zoom: view.current.zoom, au: anchor.u, av: anchor.v };
      ctrl.gestureMoved = true;
    };
    // chạm / bấm đúp tại chỗ → về khung mặc định
    let lastTap = { at: -1e9, x: 0, y: 0 };
    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const p = local(e);
      if (pts.size === 0) {
        ctrl.gestureMoved = false;
        // giờ tạo sự kiện (không phải giờ xử lý): khung hình chậm không làm lỡ chạm đúp
        const now = e.timeStamp;
        if (now - lastTap.at < 350 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30) {
          ctrl.resetView?.();
          lastTap.at = -1e9;
        } else lastTap = { at: now, x: p.x, y: p.y };
      }
      pts.set(e.pointerId, p);
      if (pts.size === 1) beginPan();
      else if (pts.size === 2) beginPinch();
    };
    const move = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, local(e));
      if (pts.size >= 2 && pinch) {
        const [a, b] = [...pts.values()];
        const zoom = pinch.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d);
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const w: View = { u: 0, v: 0, zoom: Math.min(frame.zMax, Math.max(frame.zMin, zoom)) };
        w.u = pinch.au - (mx - size.width / 2) / w.zoom;
        w.v = pinch.av + (my - (insetTop + frame.availH / 2)) / w.zoom;
        set(w, true);
        return;
      }
      if (!start) return;
      const p = pts.get(e.pointerId)!;
      const dx = p.x - start.x;
      const dy = p.y - start.y;
      if (!ctrl.gestureMoved && Math.hypot(dx, dy) < DRAG_PX) return;
      ctrl.gestureMoved = true;
      set({ u: start.u - dx / view.current.zoom, v: start.v + dy / view.current.zoom, zoom: view.current.zoom }, true);
    };
    const up = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      if (ctrl.gestureMoved) lastTap.at = -1e9;
      pinch = null;
      if (pts.size === 1) beginPan();
      else start = null;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = local(e);
      const g = goal.current;
      const anchor = toPlane(g, p.x, p.y);
      const zoom = Math.min(frame.zMax, Math.max(frame.zMin, g.zoom * Math.exp(-e.deltaY * 0.0015)));
      set({ zoom, u: anchor.u - (p.x - size.width / 2) / zoom, v: anchor.v + (p.y - (insetTop + frame.availH / 2)) / zoom }, false);
    };
    ctrl.resetView = () => set({ ...frame.home }, false);
    dom.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    dom.addEventListener("wheel", wheel, { passive: false });
    return () => {
      dom.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      dom.removeEventListener("wheel", wheel);
      ctrl.resetView = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clamp đọc frame + size đã có trong deps
  }, [dom, ctrl, frame, size, insetTop]);

  useFrame((_, dt) => {
    const c = cam.current;
    if (!c) return;
    // lăn chuột: trượt mềm tới đích
    const w = view.current;
    const g = goal.current;
    const k = 1 - Math.exp(-dt * 14);
    if (Math.abs(g.zoom - w.zoom) > 1e-4 * g.zoom || Math.abs(g.u - w.u) > 1e-4 || Math.abs(g.v - w.v) > 1e-4) {
      w.zoom += (g.zoom - w.zoom) * k;
      w.u += (g.u - w.u) * k;
      w.v += (g.v - w.v) * k;
    }
    place(c, w);
    const a = shakeAmount(ctrl);
    if (a > 0.001) {
      const t = ctrl.clock;
      c.position.x += Math.sin(t * 97) * a;
      c.position.y += Math.sin(t * 83 + 1.3) * a * 0.6;
      c.position.z += Math.cos(t * 89) * a;
    }
  });
  return <OrthographicCamera ref={cam} makeDefault near={0.1} far={200} />;
}

// ───────────── Bản đồ tĩnh ─────────────

/** Sông dung nham chảy (texture dịch dần), thác dung nham hai đầu, cầu gỗ chỗ đường cắt qua */
function River({ ctrl, map }: { ctrl: Controller; map: MapDef }) {
  const rv = map.theme.river!;
  // sông chạy tới tận mép đảo (đảo rộng hơn vùng chơi — island-shape.ts)
  const D = islandShape(map).hd * 2;
  const tex = useMemo(() => {
    const t = lavaTexture().clone();
    t.repeat.set(1, D / 4);
    return t;
  }, [D]);
  const fall = useMemo(() => {
    const t = lavaTexture().clone();
    t.repeat.set(1, 1);
    return t;
  }, []);
  const plank = useMemo(() => {
    const t = plankTexture().clone();
    t.repeat.set(2, 1);
    return t;
  }, []);
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  const flow = useRef<THREE.MeshBasicMaterial>(null);
  const falls = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  useFrame((_, d) => {
    // dịch texture qua vật liệu (dung nham chảy dọc sông, đổ xuống vách)
    if (flow.current?.map) flow.current.map.offset.y -= d * 0.06;
    const f = falls.current[0]?.map;
    if (f) f.offset.y += d * 0.4;
    if (glow.current) glow.current.opacity = 0.35 + Math.sin(ctrl.clock * 2.4) * 0.12;
  });
  // chỗ đường cắt ngang sông
  const bridges = useMemo(() => {
    const out: number[] = [];
    const pts = map.path;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      if (Math.abs(a.z - b.z) < 1e-6 && Math.min(a.x, b.x) < rv.x && Math.max(a.x, b.x) > rv.x) out.push(a.z);
    }
    return out;
  }, [map.path, rv.x]);
  const soft = softTexture();
  return (
    <group>
      <mesh position={[rv.x, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[rv.width, D]} />
        <meshBasicMaterial ref={flow} map={tex} toneMapped={false} />
      </mesh>
      <mesh position={[rv.x, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[rv.width * 2.6, D]} />
        <meshBasicMaterial ref={glow} map={soft} color={rv.glow} transparent opacity={0.35} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[rv.x, -1.75, s * (D / 2 + 0.14)]} rotation={[0, s > 0 ? 0 : Math.PI, 0]}>
          <planeGeometry args={[rv.width, 3.4]} />
          <meshBasicMaterial
            ref={(m) => {
              falls.current[s > 0 ? 0 : 1] = m;
            }}
            map={fall}
            toneMapped={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
      <pointLight position={[rv.x, 1.2, 0]} color={rv.glow} intensity={10} distance={9} />
      {bridges.map((z, i) => (
        <group key={i} position={[rv.x, 0, z]}>
          <mesh position={[0, 0.08, 0]} castShadow receiveShadow>
            <boxGeometry args={[rv.width + 1.1, 0.1, 1.7]} />
            <meshStandardMaterial map={plank} color="#ffffff" />
          </mesh>
          {[-1, 1].map((s) => (
            <group key={s}>
              <mesh position={[0, 0.42, s * 0.86]} castShadow>
                <boxGeometry args={[rv.width + 1.1, 0.07, 0.07]} />
                <meshStandardMaterial color="#5b3a20" flatShading />
              </mesh>
              {[-1, 0, 1].map((k) => (
                <mesh key={k} position={[(k * (rv.width + 1)) / 2, 0.26, s * 0.86]} castShadow>
                  <boxGeometry args={[0.1, 0.36, 0.1]} />
                  <meshStandardMaterial color="#4a2e18" flatShading />
                </mesh>
              ))}
            </group>
          ))}
        </group>
      ))}
    </group>
  );
}

/** Mây trôi dưới đảo; bản đồ sương có thêm lớp sương trôi trên mặt */
function Clouds({ map, high, veil }: { map: MapDef; high: boolean; veil: boolean }) {
  const tex = cloudTexture(map.theme.river ? "#d9778a" : map.theme.mist ? "#a9b4e6" : "#9fd4f5");
  const fogTex = mistTexture();
  const refs = useRef<(THREE.Sprite | null)[]>([]);
  const items = useMemo(() => {
    const r = createRng(777);
    const list: {
      x: number;
      y: number;
      z: number;
      w: number;
      speed: number;
      opacity: number;
      over: boolean;
    }[] = [];
    for (let i = 0; i < (high ? 8 : 4); i++) {
      const side = i % 2 ? 1 : -1;
      list.push({
        x: (r.next() - 0.5) * map.width * 1.4,
        y: -3.5 - r.next() * 3,
        z: side * (map.depth / 2 + 1 + r.next() * 3),
        w: 6 + r.next() * 5,
        speed: 0.15 + r.next() * 0.2,
        opacity: 0.96,
        over: false,
      });
    }
    const mist = map.theme.mist;
    if (mist > 0 && veil) {
      for (let i = 0; i < (high ? 10 : 5); i++) {
        list.push({
          x: (r.next() - 0.5) * map.width,
          y: 1.6 + r.next() * 1.2,
          z: (r.next() - 0.5) * map.depth,
          w: 5 + r.next() * 4,
          speed: 0.25 + r.next() * 0.3,
          opacity: 0.32 * mist + 0.1,
          over: true,
        });
      }
    }
    return list;
  }, [map, high, veil]);
  useFrame((st) => {
    const t = st.clock.elapsedTime;
    const span = map.width * 1.6;
    items.forEach((it, i) => {
      const s = refs.current[i];
      if (!s) return;
      let x = it.x + t * it.speed;
      x = ((((x + span / 2) % span) + span) % span) - span / 2;
      s.position.set(x, it.y, it.z);
    });
  });
  return (
    <group>
      {items.map((it, i) => (
        <sprite
          key={i}
          ref={(s) => {
            refs.current[i] = s;
          }}
          position={[it.x, it.y, it.z]}
          scale={[it.w, it.w * 0.5, 1]}
          renderOrder={it.over ? 5 : -1}
        >
          <spriteMaterial map={it.over ? fogTex : tex} transparent opacity={it.opacity} depthWrite={false} fog={false} />
        </sprite>
      ))}
    </group>
  );
}

/** Đuốc hai bên cổng quái và cổng lâu đài: lửa nhấp nháy + quầng sáng */
function Torches({ ctrl, map }: { ctrl: Controller; map: MapDef }) {
  const geo = useMemo(() => torchGeometry(), []);
  const soft = softTexture();
  const spots = useMemo(() => {
    const a = map.path[0];
    const c = map.core;
    const last = map.path[map.path.length - 1];
    // vuông góc với hướng đường đi vào lâu đài
    const dx = c.x - last.x;
    const dz = c.z - last.z;
    const l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l;
    const nz = dx / l;
    return [
      { x: a.x + 1.1, z: a.z - 1.25 },
      { x: a.x + 1.1, z: a.z + 1.25 },
      { x: last.x - 0.3 + nx * 1.25, z: last.z + nz * 1.25 },
      { x: last.x - 0.3 - nx * 1.25, z: last.z - nz * 1.25 },
    ];
  }, [map]);
  const flames = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => {
    flames.current.forEach((f, i) => {
      if (!f) return;
      const t = ctrl.clock * 9 + i * 2.1;
      const k = 1 + Math.sin(t) * 0.12 + Math.sin(t * 2.3) * 0.08;
      f.scale.set(k, k * (1.05 + Math.sin(t * 1.7) * 0.1), k);
    });
  });
  return (
    <group>
      {spots.map((s, i) => (
        <group key={i} position={[s.x, 0, s.z]}>
          <mesh geometry={geo} castShadow>
            <meshStandardMaterial vertexColors flatShading />
          </mesh>
          <group
            ref={(g) => {
              flames.current[i] = g;
            }}
            position={[0, 0.98, 0]}
          >
            <mesh position={[0, 0.1, 0]}>
              <coneGeometry args={[0.1, 0.3, 6]} />
              <meshBasicMaterial color="#ffb347" toneMapped={false} />
            </mesh>
            <mesh position={[0, 0.07, 0]}>
              <coneGeometry args={[0.06, 0.18, 6]} />
              <meshBasicMaterial color="#fff3b0" toneMapped={false} />
            </mesh>
            <sprite scale={[0.9, 0.9, 1]} position={[0, 0.1, 0]}>
              <spriteMaterial map={soft} color="#ff9a3c" transparent opacity={0.55} depthWrite={false} blending={THREE.AdditiveBlending} />
            </sprite>
          </group>
        </group>
      ))}
    </group>
  );
}

/** Cổng quái (đầu đường): vòm đá gạch + xoáy tím + quầng sáng */
function Portal({ ctrl }: { ctrl: Controller }) {
  const a = ctrl.game.map.path[0];
  const b = ctrl.game.map.path[1];
  // vòm nghiêng về phía camera (nhìn thẳng dọc đường thì vòm chỉ là một tấm mỏng)
  const rot = Math.atan2(b.x - a.x, b.z - a.z) - 0.75;
  const swirl = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const ground = useRef<THREE.Mesh>(null);
  const brick = brickTexture();
  const soft = softTexture();
  useFrame((_, d) => {
    if (swirl.current) swirl.current.rotation.z += d * 2;
    if (ring.current) ring.current.rotation.z -= d * 0.8;
    if (ground.current) ground.current.rotation.z += d * 1.4;
  });
  return (
    <group position={[a.x + 0.4, 0, a.z]}>
      {/* xoáy tím trên mặt đất */}
      <mesh ref={ground} position={[0.5, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.25, 1.05, 7, 1]} />
        <meshBasicMaterial color="#8b4fe0" transparent opacity={0.75} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh position={[0.5, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.25, 24]} />
        <meshBasicMaterial map={soft} color="#6d28d9" transparent opacity={0.8} depthWrite={false} />
      </mesh>
      <group rotation={[0, rot, 0]}>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.95, 0.9, 0]} castShadow>
            <boxGeometry args={[0.42, 1.8, 0.55]} />
            <meshStandardMaterial map={brick} color="#5d5c74" flatShading />
          </mesh>
        ))}
        <mesh position={[0, 1.9, 0]} castShadow>
          <boxGeometry args={[2.5, 0.42, 0.65]} />
          <meshStandardMaterial map={brick} color="#4b4a62" flatShading />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.95, 2.25, 0]}>
            <octahedronGeometry args={[0.16, 0]} />
            <meshStandardMaterial color="#b48cff" emissive="#7b3fd4" emissiveIntensity={1.2} flatShading />
          </mesh>
        ))}
        <mesh ref={swirl} position={[0, 0.9, 0]}>
          <circleGeometry args={[0.8, 7]} />
          <meshBasicMaterial color="#7b3fd4" side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
        <mesh ref={ring} position={[0, 0.9, 0.01]}>
          <ringGeometry args={[0.35, 0.55, 5]} />
          <meshBasicMaterial color="#c9a2ff" side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
        <sprite position={[0, 0.9, 0.2]} scale={[2.6, 2.6, 1]}>
          <spriteMaterial map={soft} color="#9b5cff" transparent opacity={0.5} depthWrite={false} blending={THREE.AdditiveBlending} />
        </sprite>
      </group>
    </group>
  );
}

function Pad({ index, x, z, selected, hasTower, onSelect }: { index: number; x: number; z: number; selected: boolean; hasTower: boolean; onSelect: (pad: number) => void }) {
  const [hover, setHover] = useState(false);
  const glow = selected || hover;
  const brick = brickTexture();
  return (
    <group
      position={[x, 0, z]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(index);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHover(true);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        setHover(false);
        document.body.style.cursor = "";
      }}
    >
      <mesh position={[0, 0.1, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[0.9, 1.0, 0.2, 12]} />
        <meshStandardMaterial map={brick} color={glow ? "#c9dbf5" : PALETTE.stoneLight} flatShading />
      </mesh>
      <mesh position={[0, 0.205, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.7, 0.81, 24]} />
        <meshStandardMaterial color={PALETTE.gold} emissive={PALETTE.gold} emissiveIntensity={glow ? 0.9 : 0.15} metalness={0.4} />
      </mesh>
      {!hasTower && <PadPlus glow={glow} />}
    </group>
  );
}

/** Dấu cộng vàng nhấp nhô trên bệ trống: chỗ này xây được */
function PadPlus({ glow }: { glow: boolean }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((st) => {
    const k = 1 + Math.sin(st.clock.elapsedTime * 3) * 0.07;
    ref.current?.scale.set(k, 1, k);
  });
  return (
    <group ref={ref} position={[0, 0.23, 0]}>
      {[0, Math.PI / 2].map((a) => (
        <mesh key={a} rotation={[0, a, 0]}>
          <boxGeometry args={[0.62, 0.06, 0.18]} />
          <meshBasicMaterial color={glow ? "#fffbe0" : "#ffd94a"} />
        </mesh>
      ))}
    </group>
  );
}

function RangeRing({ ctrl, towers, selectedPad }: { ctrl: Controller; towers: TowerView[]; selectedPad: number | null }) {
  const t = selectedPad == null ? undefined : towers.find((x) => x.pad === selectedPad);
  if (!t) return null;
  const pad = ctrl.game.map.pads[t.pad];
  const r = TOWERS[t.kind].levels[t.level].range;
  return (
    <group position={[pad.x, 0.09, pad.z]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh>
        <circleGeometry args={[r, 48]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.12} depthWrite={false} />
      </mesh>
      <mesh>
        <ringGeometry args={[r - 0.07, r, 48]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.75} />
      </mesh>
    </group>
  );
}

/** Vùng bấm khi ngắm Mưa Thiên Thạch: phủ cả bản đồ, vòng đỏ theo con trỏ */
function TargetPlane({ map, onTarget }: { map: MapDef; onTarget: (x: number, z: number) => void }) {
  const ring = useRef<THREE.Group>(null);
  const r = SKILLS.meteor.radius + SKILLS.meteor.spread;
  useFrame((st) => {
    if (ring.current) ring.current.scale.setScalar(1 + Math.sin(st.clock.elapsedTime * 6) * 0.05);
  });
  return (
    <group>
      <mesh
        position={[0, 0.6, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerMove={(e) => {
          e.stopPropagation();
          if (ring.current) ring.current.position.set(e.point.x, 0.12, e.point.z);
        }}
        onClick={(e) => {
          e.stopPropagation();
          onTarget(e.point.x, e.point.z);
        }}
      >
        <planeGeometry args={[map.width + 2, map.depth + 2]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <group ref={ring} position={[0, -10, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <mesh>
          <circleGeometry args={[r, 40]} />
          <meshBasicMaterial color="#ff5a1a" transparent opacity={0.18} depthWrite={false} />
        </mesh>
        <mesh>
          <ringGeometry args={[r - 0.1, r, 40]} />
          <meshBasicMaterial color="#ffb347" transparent opacity={0.9} />
        </mesh>
      </group>
    </group>
  );
}

// ───────────── Quái + thanh máu + bóng ─────────────

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _yAxis = new THREE.Vector3(0, 1, 0);
const _xAxis = new THREE.Vector3(1, 0, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _right = new THREE.Vector3();
const _e = new THREE.Euler();
const WHITE = new THREE.Color("#ffffff");
const ICY = new THREE.Color("#8fd4ff");
const FROZEN = new THREE.Color("#d8f6ff");
const FLAT = new THREE.Quaternion().setFromAxisAngle(_xAxis, -Math.PI / 2);
/** Loé trắng khi trúng đòn (màu nhân > 1 → sáng gần trắng) */
const FLASH = new THREE.Color(2.4, 2.4, 2.4);
const FLASH_SEC = 0.09;
/** Xác ngã: động tác ngã rồi nằm, sau đó lún xuống đất */
const CORPSE_HOLD = 0.7;
const CORPSE_SINK = 0.6;
const MAX_CORPSES = 40;
type Corpse = { kind: EnemyKind; x: number; z: number; y: number; angle: number; at: number };

function Enemies({ ctrl, high }: { ctrl: Controller; high: boolean }) {
  const bakes = useEnemyBakes(high ? 10 : 6);
  /** refs[loại][khung] — mỗi khung đi một InstancedMesh */
  const refs = useRef<Partial<Record<EnemyKind, (THREE.InstancedMesh | null)[]>>>({});
  const deadRefs = useRef<Partial<Record<EnemyKind, (THREE.InstancedMesh | null)[]>>>({});
  const barBg = useRef<THREE.InstancedMesh>(null);
  const barFg = useRef<THREE.InstancedMesh>(null);
  const shadows = useRef<THREE.InstancedMesh>(null);
  const ice = useRef<THREE.InstancedMesh>(null);
  const camera = useThree((s) => s.camera);
  const soft = softTexture();
  const MAX_BARS = 160;
  /** máu lần trước + hạn loé, vị trí cuối của từng con (để đặt xác) */
  const track = useRef(new Map<number, { hp: number; flash: number; x: number; z: number; y: number; angle: number; kind: EnemyKind; seen: number }>());
  const corpses = useRef<Corpse[]>([]);
  const fxSeq = useRef(0);

  useLayoutEffect(() => {
    for (const set of [refs.current, deadRefs.current]) {
      for (const k of ENEMY_KINDS) {
        for (const m of set[k] ?? []) {
          if (!m) continue;
          for (let i = 0; i < m.instanceMatrix.count; i++) m.setColorAt(i, WHITE);
          m.count = 0;
        }
      }
    }
    if (barFg.current) {
      for (let i = 0; i < MAX_BARS; i++) barFg.current.setColorAt(i, WHITE);
      barFg.current.count = 0;
    }
    for (const m of [barBg.current, shadows.current, ice.current]) if (m) m.count = 0;
    // viền tối: thêm một lưới phồng dùng chung ma trận với lưới chính
    const added: THREE.InstancedMesh[] = [];
    for (const [set, bake] of [
      [refs.current, bakes.walk],
      [deadRefs.current, bakes.death],
    ] as const) {
      for (const k of ENEMY_KINDS) {
        const mat = outlineMaterial((k === "boss" ? 0.05 : 0.032) / (bake[k].unit * ENEMY_CHAR[k].height));
        for (const m of set[k] ?? []) {
          if (!m) continue;
          const o = new THREE.InstancedMesh(smoothNormals(m.geometry), mat, 1);
          o.instanceMatrix = m.instanceMatrix;
          o.count = 0;
          o.frustumCulled = false;
          o.raycast = () => {};
          m.add(o);
          m.userData.outline = o;
          added.push(o);
        }
      }
    }
    return () => added.forEach((o) => o.removeFromParent());
  }, [bakes]);

  useFrame(() => {
    const g = ctrl.game;
    const clock = ctrl.clock;
    const counts = {} as Record<EnemyKind, number[]>;
    const deadCounts = {} as Record<EnemyKind, number[]>;
    for (const k of ENEMY_KINDS) {
      counts[k] = bakes.walk[k].frames.map(() => 0);
      deadCounts[k] = bakes.death[k].frames.map(() => 0);
    }
    let bars = 0;
    let ns = 0;
    let ni = 0;
    const right = _right.setFromMatrixColumn(camera.matrixWorld, 0);
    const tr = track.current;
    for (const e of g.enemies) {
      const c = ENEMY_CHAR[e.kind];
      const b = bakes.walk[e.kind];
      const F = b.frames.length;
      const def = ENEMIES[e.kind];
      const frozen = e.frozenUntil > g.t;
      const phase = (e.id * 0.618) % 1;
      const f = frozen ? Math.floor(phase * F) % F : Math.floor(((clock * c.rate) / b.duration + phase) * F) % F;
      const mesh = refs.current[e.kind]?.[f];
      const list = counts[e.kind];
      if (!mesh || list[f] >= MAX_ENEMIES[e.kind]) continue;
      const i = list[f]++;
      const tt = frozen ? 0 : clock;
      const y = def.flying ? BAT_Y + Math.sin(tt * 4 + e.id) * 0.12 : 0;
      _q.setFromAxisAngle(_yAxis, e.angle);
      const sc = b.unit * c.height;
      _m.compose(_p.set(e.x, y, e.z), _q, _s.set(sc, sc, sc));
      mesh.setMatrixAt(i, _m);
      // trúng đòn → loé trắng
      let t0 = tr.get(e.id);
      if (!t0) {
        t0 = { hp: e.hp, flash: 0, x: e.x, z: e.z, y, angle: e.angle, kind: e.kind, seen: clock };
        tr.set(e.id, t0);
      }
      if (e.hp < t0.hp) t0.flash = clock + FLASH_SEC;
      Object.assign(t0, { hp: e.hp, x: e.x, z: e.z, y, angle: e.angle, seen: clock });
      const tint = c.tint;
      if (clock < t0.flash) mesh.setColorAt(i, FLASH);
      else if (frozen) mesh.setColorAt(i, FROZEN);
      else if (e.slowUntil > g.t) mesh.setColorAt(i, ICY);
      else mesh.setColorAt(i, _c.setRGB(tint[0], tint[1], tint[2]));
      // bóng tròn dưới chân
      if (shadows.current && ns < MAX_BARS) {
        const r = e.kind === "boss" ? 2.6 : e.kind === "golem" ? 1.55 : def.flying ? 0.9 : 1.2;
        shadows.current.setMatrixAt(ns++, _m.compose(_p.set(e.x, 0.03, e.z), FLAT, _s.set(r, r, 1)));
      }
      // khối băng bao quanh khi bị Đóng Băng
      if (frozen && ice.current && ni < MAX_BARS) {
        const sz = e.kind === "boss" ? 2.8 : e.kind === "golem" ? 1.6 : 1.2;
        ice.current.setMatrixAt(ni++, _m.compose(_p.set(e.x, y + sz * 0.45, e.z), _q.setFromAxisAngle(_yAxis, e.id), _s.set(sz, sz * 1.05, sz)));
      }
      // thanh máu (chỉ khi đã mất máu)
      const ratio = Math.max(0, e.hp / e.maxHp);
      if (ratio < 1 && bars < MAX_BARS && barBg.current && barFg.current) {
        const w = e.kind === "boss" ? 2.1 : 1;
        const yb = CHAR_HP_BAR_Y[e.kind] + (def.flying ? y - BAT_Y : 0);
        _m.compose(_p.set(e.x, yb, e.z), camera.quaternion, _s.set(w + 0.09, 0.22, 1));
        barBg.current.setMatrixAt(bars, _m);
        _p.set(e.x, yb, e.z).addScaledVector(right, (-(1 - ratio) * w) / 2);
        _m.compose(_p, camera.quaternion, _s.set(Math.max(0.001, w * ratio), 0.13, 1));
        barFg.current.setMatrixAt(bars, _m);
        barFg.current.setColorAt(bars, _c.setHSL(ratio * 0.33, 0.85, 0.5));
        bars++;
      }
    }
    // quái vừa bị hạ → xác ngã tại vị trí cuối (sự kiện kill chỉ có toạ độ: lấy con gần nhất cùng loại đã biến mất)
    for (let k = ctrl.fx.length - 1; k >= 0; k--) {
      const fx = ctrl.fx[k];
      if (fx.seq <= fxSeq.current) break;
      const ev = fx.ev;
      if (ev.type !== "kill") continue;
      let best: number | null = null;
      let bd = 1.5;
      for (const [id, t] of tr) {
        if (t.kind !== ev.kind || t.seen === clock) continue;
        const dd = Math.hypot(t.x - ev.x, t.z - ev.z);
        if (dd < bd) {
          bd = dd;
          best = id;
        }
      }
      const t = best !== null ? tr.get(best)! : null;
      corpses.current.push({ kind: ev.kind, x: ev.x, z: ev.z, y: t?.y ?? 0, angle: t?.angle ?? 0, at: fx.at });
      if (best !== null) tr.delete(best);
      if (corpses.current.length > MAX_CORPSES) corpses.current.shift();
    }
    fxSeq.current = ctrl.fxSeq;
    // bỏ theo dõi con đã ra khỏi bản đồ (lọt vào lâu đài)
    for (const [id, t] of tr) if (clock - t.seen > 1) tr.delete(id);
    // vẽ xác
    corpses.current = corpses.current.filter((cp) => clock - cp.at < bakes.death[cp.kind].duration + CORPSE_HOLD + CORPSE_SINK);
    for (const cp of corpses.current) {
      const b = bakes.death[cp.kind];
      const c = ENEMY_CHAR[cp.kind];
      const el = clock - cp.at;
      const F = b.frames.length;
      const f = Math.min(F - 1, Math.floor((el / b.duration) * F));
      const mesh = deadRefs.current[cp.kind]?.[f];
      if (!mesh || deadCounts[cp.kind][f] >= MAX_CORPSES) continue;
      const i = deadCounts[cp.kind][f]++;
      const fall = Math.min(1, el / Math.max(0.01, b.duration * 0.6));
      const sink = Math.max(0, el - b.duration - CORPSE_HOLD) / CORPSE_SINK;
      const sc = b.unit * c.height;
      _q.setFromAxisAngle(_yAxis, cp.angle);
      _m.compose(_p.set(cp.x, cp.y * (1 - fall) - sink * c.height * 0.6, cp.z), _q, _s.set(sc, sc, sc));
      mesh.setMatrixAt(i, _m);
      mesh.setColorAt(i, _c.setRGB(c.tint[0] * 0.8, c.tint[1] * 0.8, c.tint[2] * 0.8));
    }
    for (const k of ENEMY_KINDS) {
      for (const [set, cnt] of [
        [refs.current[k], counts[k]],
        [deadRefs.current[k], deadCounts[k]],
      ] as const) {
        set?.forEach((m, f) => {
          if (!m) return;
          m.count = cnt[f];
          if (m.userData.outline) (m.userData.outline as THREE.InstancedMesh).count = cnt[f];
          m.instanceMatrix.needsUpdate = true;
          if (m.instanceColor) m.instanceColor.needsUpdate = true;
        });
      }
    }
    for (const [b, c] of [
      [barBg.current, bars],
      [barFg.current, bars],
      [shadows.current, ns],
      [ice.current, ni],
    ] as const) {
      if (!b) continue;
      b.count = c;
      b.instanceMatrix.needsUpdate = true;
      if (b.instanceColor) b.instanceColor.needsUpdate = true;
    }
  });

  return (
    <group>
      <instancedMesh ref={shadows} args={[undefined, undefined, MAX_BARS]} frustumCulled={false} renderOrder={1}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={soft} color="#000000" transparent opacity={0.32} depthWrite={false} />
      </instancedMesh>
      {ENEMY_KINDS.flatMap((k) =>
        bakes.walk[k].frames.map((geo, f) => (
          <instancedMesh
            key={`${k}-${f}-${bakes.walk[k].frames.length}`}
            ref={(m) => {
              (refs.current[k] ??= [])[f] = m;
              if (m) m.count = 0;
            }}
            args={[geo, bakes.walk[k].materials, MAX_ENEMIES[k]]}
            frustumCulled={false}
            castShadow={high}
          />
        )),
      )}
      {ENEMY_KINDS.flatMap((k) =>
        bakes.death[k].frames.map((geo, f) => (
          <instancedMesh
            key={`dead-${k}-${f}`}
            ref={(m) => {
              (deadRefs.current[k] ??= [])[f] = m;
              if (m) m.count = 0;
            }}
            args={[geo, bakes.death[k].materials, MAX_CORPSES]}
            frustumCulled={false}
            castShadow={high}
          />
        )),
      )}
      <instancedMesh ref={ice} args={[undefined, undefined, MAX_BARS]} frustumCulled={false}>
        <dodecahedronGeometry args={[0.6, 0]} />
        <meshStandardMaterial color="#cdf3ff" emissive="#5fd0ff" emissiveIntensity={0.35} transparent opacity={0.45} flatShading depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={barBg} args={[undefined, undefined, MAX_BARS]} frustumCulled={false} renderOrder={10}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial color="#1b1f2e" depthTest={false} transparent opacity={0.85} />
      </instancedMesh>
      <instancedMesh ref={barFg} args={[undefined, undefined, MAX_BARS]} frustumCulled={false} renderOrder={11}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial depthTest={false} transparent />
      </instancedMesh>
    </group>
  );
}

function Shots({ ctrl }: { ctrl: Controller }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const MAX = 64;
  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    let i = 0;
    for (const s of ctrl.game.shots) {
      if (i >= MAX) break;
      m.setMatrixAt(i++, _m.compose(_p.set(s.x, 1.0, s.z), _q.identity(), _s.set(1, 1, 1)));
    }
    m.count = i;
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, MAX]} frustumCulled={false}>
      <sphereGeometry args={[0.15, 8, 6]} />
      <meshStandardMaterial color="#2b2f3a" emissive="#ff7a1a" emissiveIntensity={0.25} />
    </instancedMesh>
  );
}

/** Thiên thạch đang rơi (đọc g.meteors): vòng đánh dấu trên đất + khối đá cháy lao xuống */
function Meteors({ ctrl }: { ctrl: Controller }) {
  const rocks = useRef<THREE.InstancedMesh>(null);
  const glows = useRef<THREE.InstancedMesh>(null);
  const marks = useRef<THREE.InstancedMesh>(null);
  const camera = useThree((s) => s.camera);
  const soft = softTexture();
  const MAX = 12;
  const FALL = 0.5;
  useFrame(() => {
    const g = ctrl.game;
    let nr = 0;
    let nm = 0;
    for (const m of g.meteors) {
      if (nm >= MAX) break;
      const left = m.at - g.t;
      const pulse = 1 + Math.sin(ctrl.clock * 14) * 0.08;
      marks.current?.setMatrixAt(nm++, _m.compose(_p.set(m.x, 0.06, m.z), FLAT, _s.setScalar(SKILLS.meteor.radius * pulse)));
      if (left < FALL && rocks.current && glows.current) {
        const k = 1 - left / FALL;
        _p.set(m.x - 3 * (1 - k), 0.4 + 10 * (1 - k), m.z - 4 * (1 - k));
        rocks.current.setMatrixAt(nr, _m.compose(_p, _q.setFromAxisAngle(_yAxis, ctrl.clock * 8), _s.setScalar(1)));
        glows.current.setMatrixAt(nr, _m.compose(_p, camera.quaternion, _s.setScalar(2.4)));
        nr++;
      }
    }
    for (const [mesh, c] of [
      [rocks.current, nr],
      [glows.current, nr],
      [marks.current, nm],
    ] as const) {
      if (!mesh) continue;
      mesh.count = c;
      mesh.instanceMatrix.needsUpdate = true;
    }
  });
  return (
    <group>
      <instancedMesh ref={marks} args={[undefined, undefined, MAX]} frustumCulled={false}>
        <ringGeometry args={[0.88, 1, 32]} />
        <meshBasicMaterial color="#ff5a1a" transparent opacity={0.85} depthWrite={false} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={rocks} args={[undefined, undefined, MAX]} frustumCulled={false}>
        <dodecahedronGeometry args={[0.45, 0]} />
        <meshStandardMaterial color="#5a3a30" emissive="#ff6a1a" emissiveIntensity={1.4} flatShading />
      </instancedMesh>
      <instancedMesh ref={glows} args={[undefined, undefined, MAX]} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={soft} color="#ff8a3a" transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

// ───────────── Hiệu ứng ─────────────

/** Nhiễu cố định theo (thời điểm, chỉ số) cho tia sét gấp khúc */
const jitter = (a: number, i: number) => {
  const s = Math.sin(a * 912.7 + i * 78.233) * 43758.5453;
  return (s - Math.floor(s) - 0.5) * 0.5;
};

function Effects({ ctrl }: { ctrl: Controller }) {
  const booms = useRef<THREE.InstancedMesh>(null);
  const ices = useRef<THREE.InstancedMesh>(null);
  const coins = useRef<THREE.InstancedMesh>(null);
  const bolts = useRef<THREE.InstancedMesh>(null);
  const waves = useRef<THREE.InstancedMesh>(null);
  const MAX = 96;

  useFrame(() => {
    const now = ctrl.clock;
    let nb = 0;
    let ni = 0;
    let nc = 0;
    let nz = 0;
    let nw = 0;
    const towerTop = (id: number) => {
      const t = ctrl.game.towers.find((x) => x.id === id);
      return t ? kitTowerTop(t.kind, t.level) + 0.35 : 2;
    };
    const bolt = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => {
      if (!bolts.current || nz >= MAX) return;
      _a.set(x1, y1, z1);
      _b.set(x2, y2, z2);
      const len = _a.distanceTo(_b);
      if (len < 1e-3) return;
      _q.setFromUnitVectors(_yAxis, _d.subVectors(_b, _a).normalize());
      bolts.current.setMatrixAt(nz++, _m.compose(_a.add(_b).multiplyScalar(0.5), _q, _s.set(1, len, 1)));
    };
    const shock = (x: number, z: number, r: number, k: number) => {
      if (!waves.current || nw >= MAX) return;
      waves.current.setMatrixAt(nw++, _m.compose(_p.set(x, 0.08, z), FLAT, _s.setScalar(r * (0.3 + k))));
    };
    for (const f of ctrl.fx) {
      const age = now - f.at;
      const e = f.ev;
      if ((e.type === "boom" && age < 0.4) || (e.type === "meteor" && age < 0.6)) {
        const life = e.type === "meteor" ? 0.6 : 0.4;
        const k = age / life;
        if (booms.current && nb < MAX) {
          const s = e.r * (0.35 + 0.75 * Math.sqrt(k)) * (1 - k * 0.5);
          booms.current.setMatrixAt(nb++, _m.compose(_p.set(e.x, 0.35, e.z), _q.identity(), _s.set(s, s * 0.6, s)));
        }
        shock(e.x, e.z, e.r * (e.type === "meteor" ? 1.5 : 1), k);
      } else if (e.type === "frost" && age < 0.35 && ices.current && ni < MAX) {
        const s = 0.5 * (1 - age / 0.35) + 0.1;
        ices.current.setMatrixAt(ni++, _m.compose(_p.set(e.x, 0.6, e.z), _q.setFromAxisAngle(_yAxis, age * 8), _s.set(s, s * 1.4, s)));
      } else if (e.type === "kill" && age < 0.8 && coins.current && nc < MAX) {
        const k = age / 0.8;
        coins.current.setMatrixAt(nc++, _m.compose(_p.set(e.x, 0.7 + k * 1.3, e.z), _q.setFromAxisAngle(_yAxis, age * 10), _s.setScalar(1 - k * 0.6)));
      } else if (e.type === "zap" && age < 0.16) {
        // gấp khúc mỗi đoạn thành 3 khúc nhỏ
        for (let i = 1; i < e.points.length; i++) {
          const p0 = e.points[i - 1];
          const p1 = e.points[i];
          const y0 = i === 1 ? towerTop(e.from) : 0.7;
          let px = p0.x;
          let py = y0;
          let pz = p0.z;
          for (let s = 1; s <= 3; s++) {
            const k = s / 3;
            const nx = p0.x + (p1.x - p0.x) * k + (s < 3 ? jitter(f.at, i * 7 + s) : 0);
            const ny = y0 + (0.7 - y0) * k + (s < 3 ? jitter(f.at, i * 11 + s) : 0);
            const nzz = p0.z + (p1.z - p0.z) * k + (s < 3 ? jitter(f.at, i * 13 + s) : 0);
            bolt(px, py, pz, nx, ny, nzz);
            px = nx;
            py = ny;
            pz = nzz;
          }
        }
      } else if (e.type === "build" && age < 0.5) {
        shock(e.x, e.z, 1.2, age / 0.5);
      }
    }
    for (const [m, n] of [
      [booms.current, nb],
      [ices.current, ni],
      [coins.current, nc],
      [bolts.current, nz],
      [waves.current, nw],
    ] as const) {
      if (!m) continue;
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      <instancedMesh ref={booms} args={[undefined, undefined, MAX]} frustumCulled={false}>
        <icosahedronGeometry args={[1, 1]} />
        <meshBasicMaterial color="#ffae42" transparent opacity={0.6} depthWrite={false} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={waves} args={[undefined, undefined, MAX]} frustumCulled={false}>
        <ringGeometry args={[0.8, 1, 32]} />
        <meshBasicMaterial color="#fff1c9" transparent opacity={0.55} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={ices} args={[undefined, undefined, MAX]} frustumCulled={false}>
        <octahedronGeometry args={[0.5, 0]} />
        <meshBasicMaterial color="#bdf0ff" transparent opacity={0.75} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={coins} args={[undefined, undefined, MAX]} frustumCulled={false}>
        <cylinderGeometry args={[0.16, 0.16, 0.05, 10]} />
        <meshStandardMaterial color={PALETTE.gold} emissive="#b8860b" emissiveIntensity={0.6} metalness={0.6} roughness={0.3} />
      </instancedMesh>
      <instancedMesh ref={bolts} args={[undefined, undefined, MAX]} frustumCulled={false}>
        <boxGeometry args={[0.07, 1, 0.07]} />
        <meshBasicMaterial color="#fff59a" toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

// ───────────── Hạt (tia lửa, mảnh vỡ, khói, băng, bụi) ─────────────

interface Pool {
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  vz: Float32Array;
  life: Float32Array;
  max: Float32Array;
  size: Float32Array;
  grav: Float32Array;
  /** > 0: to dần (khói); ≤ 0: nhỏ dần */
  grow: Float32Array;
  col: THREE.Color[];
  next: number;
}

function makePool(n: number): Pool {
  const f = () => new Float32Array(n);
  return {
    x: f(),
    y: f(),
    z: f(),
    vx: f(),
    vy: f(),
    vz: f(),
    life: f(),
    max: f(),
    size: f(),
    grav: f(),
    grow: f(),
    col: Array.from({ length: n }, () => new THREE.Color()),
    next: 0,
  };
}

const KILL_COLOR: Record<EnemyKind, string[]> = {
  wolf: ["#5c6182", "#3a3d55"],
  golem: ["#8d8577", "#7fe9ff"],
  bat: ["#6a3d8f", "#ff5d73"],
  boss: ["#ff7a1a", "#5a3a30", "#ffb347"],
};
const SPARK = ["#ffe08a", "#ffb347", "#ff7a1a"];
const SMOKE = ["#9aa0aa", "#7d838e", "#b8bcc4"];

function Particles({ ctrl, high }: { ctrl: Controller; high: boolean }) {
  const MAX = high ? 700 : 240;
  const ref = useRef<THREE.InstancedMesh>(null);
  const pool = useRef<Pool | null>(null);
  const seen = useRef(0);
  // seed riêng của phần vẽ hạt (không ảnh hưởng engine)
  const rng = useMemo(() => createRng(99), []);

  useLayoutEffect(() => {
    pool.current = makePool(MAX);
    seen.current = ctrl.fxSeq;
    if (ref.current) {
      for (let i = 0; i < MAX; i++) ref.current.setColorAt(i, WHITE);
      ref.current.count = 0;
    }
  }, [MAX, ctrl]);

  useFrame((_, delta) => {
    const P = pool.current;
    const mesh = ref.current;
    if (!P || !mesh) return;
    const rnd = () => rng.next();
    const scale = high ? 1 : 0.45;
    const emit = (
      x: number,
      y: number,
      z: number,
      count: number,
      o: {
        speed: number;
        up?: number;
        life: number;
        size: number;
        grav?: number;
        grow?: number;
        colors: string[];
      },
    ) => {
      const n = Math.max(1, Math.round(count * scale));
      for (let k = 0; k < n; k++) {
        const i = P.next;
        P.next = (P.next + 1) % MAX;
        const a = rnd() * Math.PI * 2;
        const sp = o.speed * (0.4 + rnd() * 0.8);
        P.x[i] = x + (rnd() - 0.5) * 0.2;
        P.y[i] = y;
        P.z[i] = z + (rnd() - 0.5) * 0.2;
        P.vx[i] = Math.cos(a) * sp;
        P.vz[i] = Math.sin(a) * sp;
        P.vy[i] = (o.up ?? 1) * (0.5 + rnd()) * o.speed;
        P.max[i] = P.life[i] = o.life * (0.7 + rnd() * 0.6);
        P.size[i] = o.size * (0.6 + rnd() * 0.8);
        P.grav[i] = o.grav ?? -9;
        P.grow[i] = o.grow ?? 0;
        P.col[i].set(o.colors[Math.floor(rnd() * o.colors.length)]);
      }
    };
    // sự kiện mới từ lần vẽ trước
    for (const f of ctrl.fx) {
      if (f.seq <= seen.current) continue;
      const e = f.ev;
      switch (e.type) {
        case "boom":
          emit(e.x, 0.4, e.z, 10, {
            speed: 3,
            life: 0.5,
            size: 0.8,
            colors: SPARK,
          });
          emit(e.x, 0.3, e.z, 4, {
            speed: 0.6,
            up: 1.2,
            life: 0.9,
            size: 1.4,
            grav: 0.5,
            grow: 1.5,
            colors: SMOKE,
          });
          break;
        case "meteor":
          emit(e.x, 0.5, e.z, 30, {
            speed: 5,
            life: 0.7,
            size: 1,
            colors: SPARK,
          });
          emit(e.x, 0.4, e.z, 14, {
            speed: 4,
            up: 1.4,
            life: 1.1,
            size: 1.6,
            grav: -14,
            colors: ["#5a3a30", "#3a2a24", "#7a5040"],
          });
          emit(e.x, 0.3, e.z, 10, {
            speed: 1,
            up: 1.4,
            life: 1.2,
            size: 2.4,
            grav: 0.6,
            grow: 1.4,
            colors: SMOKE,
          });
          break;
        case "kill":
          emit(e.x, 0.6, e.z, e.kind === "boss" ? 40 : 7, {
            speed: e.kind === "boss" ? 4 : 2.4,
            life: 0.6,
            size: e.kind === "boss" ? 1.6 : 0.9,
            colors: KILL_COLOR[e.kind],
          });
          emit(e.x, 0.4, e.z, e.kind === "boss" ? 14 : 4, {
            speed: 0.6,
            up: 1,
            life: 0.7,
            size: 1.2,
            grav: 0.4,
            grow: 1.2,
            colors: ["#e9edf3", "#c9ced8"],
          });
          break;
        case "frost":
          emit(e.x, 0.7, e.z, 4, {
            speed: 1.8,
            life: 0.45,
            size: 0.7,
            colors: ["#e6fbff", "#9fe3ff"],
          });
          break;
        case "zap":
          for (const p of e.points.slice(1))
            emit(p.x, 0.7, p.z, 3, {
              speed: 2.4,
              life: 0.25,
              size: 0.6,
              grav: -4,
              colors: ["#fff59a", "#c77dff"],
            });
          break;
        case "leak": {
          const c = ctrl.game.map.core;
          emit(c.x, 2.4, c.z, 14, {
            speed: 3,
            life: 0.6,
            size: 0.9,
            colors: ["#ff3344", "#ff7a8a", "#7fe9ff"],
          });
          break;
        }
        case "freeze":
          for (const en of ctrl.game.enemies)
            emit(en.x, 0.8, en.z, 5, {
              speed: 2,
              life: 0.6,
              size: 0.8,
              colors: ["#ffffff", "#d8f6ff", "#8fd4ff"],
            });
          break;
        case "build":
          emit(e.x, 0.25, e.z, 14, {
            speed: 1.6,
            up: 0.6,
            life: 0.6,
            size: 1,
            grav: -2,
            grow: 0.8,
            colors: ["#d9c7a0", "#bfae8a", "#efe3c4"],
          });
          break;
        case "waveStart": {
          const a = ctrl.game.map.path[0];
          emit(a.x + 0.4, 0.9, a.z, 18, {
            speed: 2.5,
            life: 0.7,
            size: 0.9,
            grav: -2,
            colors: ["#a36bff", "#c9a2ff", "#7b3fd4"],
          });
          break;
        }
        case "won": {
          const c = ctrl.game.map.core;
          emit(c.x, 2.6, c.z, 80, {
            speed: 5,
            up: 1.6,
            life: 1.6,
            size: 1,
            grav: -6,
            colors: ["#f2c14e", "#7fe9ff", "#ff5d73", "#8b6cff", "#ffffff"],
          });
          break;
        }
      }
    }
    seen.current = ctrl.fxSeq;

    const dt = Math.min(delta, 0.05);
    let n = 0;
    for (let i = 0; i < MAX; i++) {
      if (P.life[i] <= 0) continue;
      P.life[i] -= dt;
      if (P.life[i] <= 0) continue;
      P.vy[i] += P.grav[i] * dt;
      P.x[i] += P.vx[i] * dt;
      P.y[i] += P.vy[i] * dt;
      P.z[i] += P.vz[i] * dt;
      if (P.y[i] < 0.05) {
        P.y[i] = 0.05;
        P.vy[i] *= -0.3;
        P.vx[i] *= 0.6;
        P.vz[i] *= 0.6;
      }
      const k = P.life[i] / P.max[i];
      const s = 0.12 * P.size[i] * (P.grow[i] > 0 ? 1 + (1 - k) * P.grow[i] : k);
      mesh.setMatrixAt(n, _m.compose(_p.set(P.x[i], P.y[i], P.z[i]), _q.setFromAxisAngle(_yAxis, P.life[i] * 9 + i), _s.setScalar(s)));
      mesh.setColorAt(n, P.col[i]);
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh key={MAX} ref={ref} args={[undefined, undefined, MAX]} frustumCulled={false}>
      <octahedronGeometry args={[1, 0]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}
