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
import type { Cine, Controller } from "./controller";
import { Boss } from "./Boss";
import { Fx } from "./Fx";
import { Birds, FarIslets, Grass, IslandBoard, Motes } from "./Island";
import { islandShape } from "./island-shape";
import { Castle } from "./Castle";
import { Tower } from "./Towers";
import { Scenery } from "./Scenery";
import { glowMaterial } from "./creatures";
import { gateYaw, LANDSCAPE_AZ, viewAzimuth } from "./decor";
import { gateFile, useProp } from "./props";
import { BAT_Y, PALETTE, torchGeometry } from "./models";
import type { Tier } from "./storage";
import { outlineMaterial, smoothNormals } from "./outline";
import { CHAR_HP_BAR_Y, ENEMY_CHAR, useEnemyBakes } from "./chars";
import { brickTexture, cloudTexture, lavaTexture, mistTexture, plankTexture, softTexture } from "./textures";

/**
 * Chặn điểm ảnh hỏng: tam giác flatShading nhìn gần như cạnh cho pháp tuyến NaN, mặt quá sát đèn điểm thì sáng gần vô hạn.
 * Một điểm như vậy qua Bloom là loang trắng cả màn hình trong một khung hình. `max(NaN, 0)` = 0.
 */
const RAW_OUT = "gl_FragColor = vec4( outgoingLight, diffuseColor.a );";
if (THREE.ShaderChunk.opaque_fragment.includes(RAW_OUT))
  THREE.ShaderChunk.opaque_fragment = THREE.ShaderChunk.opaque_fragment.replace(RAW_OUT, "gl_FragColor = vec4( min( max( outgoingLight, vec3( 0.0 ) ), vec3( 16.0 ) ), diffuseColor.a );");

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
export function World({ ctrl, tier, fog = [48, 48], hide, az }: { ctrl: Controller; tier: Tier; az?: number; fog?: [number, number]; hide?: (x: number, z: number) => boolean }) {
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
      <Portal ctrl={ctrl} az={az} />
      {/* mô hình tải bất đồng bộ; phần chơi (bệ, quái) không phải chờ */}
      <Suspense fallback={null}>
        <Scenery map={map} high={high} hide={hide} az={az} />
        <Castle ctrl={ctrl} />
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
          <Tower key={t.id} ctrl={ctrl} id={t.id} pad={t.pad} kind={t.kind} level={t.level} high={high} onSelect={onSelectPad} />
        ))}
      </Suspense>
      {map.pads.map((pad, i) => {
        const hasTower = towers.some((t) => t.pad === i);
        return hasTower || emptyPads ? <Pad key={i} index={i} x={pad.x} z={pad.z} selected={selectedPad === i} hasTower={hasTower} onSelect={onSelectPad} /> : null;
      })}
      {/* quái dựng riêng (creatures.ts) — tải bất đồng bộ, nướng khung hình một lần */}
      <Suspense fallback={null}>
        <Enemies ctrl={ctrl} high={high} />
        <Boss ctrl={ctrl} high={high} />
      </Suspense>
      <Fx ctrl={ctrl} high={high} />
    </>
  );
}

export function Scene(p: SceneProps) {
  const az = useThree((s) => viewAzimuth(s.size.width, s.size.height));
  return (
    <>
      <CameraRig ctrl={p.ctrl} insetTop={p.insetTop} insetBottom={p.insetBottom} />
      <Loop ctrl={p.ctrl} onEvents={p.onEvents} onFrame={p.onFrame} />
      <World ctrl={p.ctrl} tier={p.tier} az={az} />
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
  /** Đoạn máy quay bay: w = 1 ở khung đặc biệt, 0 ở khung người chơi đang đặt */
  const fly = useRef<{ w: number; kind: Cine["kind"]; x: number; z: number }>({ w: ctrl.cine?.kind === "intro" ? 1 : 0, kind: "intro", x: 0, z: 0 });

  // hướng nhìn, khung đảo / vùng chơi trên mặt phẳng camera, giới hạn phóng
  const frame = useMemo(() => {
    const map = ctrl.game.map;
    const { width: W, depth: D } = map;
    const portrait = size.height > size.width * 1.05;
    const az = viewAzimuth(size.width, size.height);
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
      // đang lia máy quay: bấm là bỏ qua, không tính là chọn bệ
      if (ctrl.cine && ctrl.cine.kind !== "win") {
        ctrl.skipCine();
        ctrl.gestureMoved = true;
        return;
      }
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
    const cine = ctrl.cine;
    const f = fly.current;
    const step = Math.min(dt, 0.05);
    if (cine) Object.assign(f, { kind: cine.kind, x: cine.x, z: cine.z });
    if (cine && cine.kind !== "intro") f.w = Math.min(1, f.w + step / 0.7);
    else f.w = Math.max(0, f.w - step / (cine ? 1.9 : 0.55));
    ctrl.flying = f.w > 0.001;
    if (ctrl.flying) {
      const e = f.w * f.w * (3 - 2 * f.w);
      const home = frame.home;
      const at = (x: number, y: number, z: number, m: number): View => {
        const q = new THREE.Vector3(x, y, z);
        return { u: q.dot(frame.right), v: q.dot(frame.up), zoom: home.zoom * m };
      };
      // thắng: bảng kết quả nằm giữa màn hình nên lâu đài né sang phải (máy ngang) hoặc lên trên (máy dọc)
      const beside = (p: View): View => (size.width > size.height ? { ...p, u: p.u - (size.width * 0.31) / p.zoom } : { ...p, v: p.v - (size.height * 0.35) / p.zoom });
      const t: View = f.kind === "intro" ? { u: home.u, v: home.v - 7, zoom: frame.zMin * 0.5 } : f.kind === "boss" ? at(f.x, 1.6, f.z, 2.1) : beside(at(f.x, 2.6, f.z, 1.35));
      place(c, { u: w.u + (t.u - w.u) * e, v: w.v + (t.v - w.v) * e, zoom: Math.exp(Math.log(w.zoom) * (1 - e) + Math.log(t.zoom) * e) });
    } else place(c, w);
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
const PORTAL_FRAG = `uniform float uT; uniform vec3 uA; uniform vec3 uB; varying vec2 vUv;
void main(){
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  float a = atan(p.y, p.x);
  float s = sin(a * 3.0 + r * 9.0 - uT * 3.2) * 0.5 + 0.5;
  float q = sin(a * 5.0 - r * 14.0 + uT * 2.1) * 0.5 + 0.5;
  vec3 c = mix(uA * 0.35, uA, s);
  c = mix(c, uB, smoothstep(0.62, 0.95, s * 0.6 + q * 0.5));
  c = mix(c, uB * 1.15, smoothstep(0.34, 0.0, r));
  gl_FragColor = vec4(c, smoothstep(1.0, 0.86, r));
  #include <colorspace_fragment>
}`;
const PORTAL_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** Màu xoáy cổng quái theo bản đồ: [nền, sáng] */
const PORTAL_COLOR: Record<string, [string, string]> = { valley: ["#7a2fe0", "#e6b8ff"], mist: ["#128c9c", "#b4fff0"], lava: ["#e0401a", "#ffe08a"] };

/** Cổng quái: miệng quỷ bằng đá riêng từng bản đồ (props.tsx), bên trong là xoáy phép */
function Portal({ ctrl, az = LANDSCAPE_AZ }: { ctrl: Controller; az?: number }) {
  const map = ctrl.game.map;
  const a = map.path[0];
  const rot = gateYaw(map, az);
  const [deep, light] = PORTAL_COLOR[map.id] ?? PORTAL_COLOR.valley;
  const mat = useMemo(
    () => new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uA: { value: new THREE.Color(deep) }, uB: { value: new THREE.Color(light) } }, vertexShader: PORTAL_VERT, fragmentShader: PORTAL_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    [deep, light],
  );
  const face = useRef<THREE.Mesh>(null);
  const soft = softTexture();
  useFrame(() => {
    if (face.current) (face.current.material as THREE.ShaderMaterial).uniforms.uT.value = ctrl.clock;
  });
  return (
    <group position={[a.x + 0.4, 0, a.z]}>
      {/* xoáy loang trên mặt đất */}
      <mesh position={[0.45, 0.03, 0.1]} rotation={[-Math.PI / 2, 0, 0]} material={mat} scale={[1.15, 1.15, 1]}>
        <circleGeometry args={[1, 28]} />
      </mesh>
      <mesh position={[0.5, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.7, 24]} />
        <meshBasicMaterial map={soft} color={deep} transparent opacity={0.8} depthWrite={false} />
      </mesh>
      <group rotation={[0, rot, 0]}>
        <Suspense fallback={null}>
          <Gate name={gateFile(map.id)} />
        </Suspense>
        <mesh ref={face} position={[0, 0.98, -0.02]} scale={[0.92, 1.08, 1]} material={mat}>
          <circleGeometry args={[1, 32]} />
        </mesh>
        <sprite position={[0, 0.9, 0.3]} scale={[3, 3, 1]}>
          <spriteMaterial map={soft} color={light} transparent opacity={0.38} depthWrite={false} blending={THREE.AdditiveBlending} />
        </sprite>
      </group>
    </group>
  );
}

function Gate({ name }: { name: string }) {
  const geo = useProp(name);
  return (
    <mesh geometry={geo} material={glowMaterial()} castShadow receiveShadow>
      <mesh geometry={smoothNormals(geo)} material={outlineMaterial(0.028)} />
    </mesh>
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
const HIT_SEC = 0.2;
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
  const track = useRef(new Map<number, { hp: number; flash: number; hitAt: number; x: number; z: number; y: number; angle: number; kind: EnemyKind; seen: number; ox: number; oz: number }>());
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
        const mat = outlineMaterial(0.022 / (bake[k].unit * ENEMY_CHAR[k].height));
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
      // trùm vẽ riêng (Boss.tsx), ở đây chỉ lo bóng + thanh máu
      const boss = e.kind === "boss";
      if (!boss && (!mesh || list[f] >= MAX_ENEMIES[e.kind])) continue;
      const i = boss ? 0 : list[f]++;
      const tt = frozen ? 0 : clock;
      const y = def.flying ? BAT_Y + Math.sin(tt * 4 + e.id) * 0.12 : 0;
      // đi so le hai hàng cho khỏi dính vào nhau; qua khúc cua thì trượt dần sang, không nhảy
      const lane = c.lane * (e.id % 2 ? 1 : -1);
      // trúng đòn → loé trắng, giật lùi và bẹp xuống một chút
      let t0 = tr.get(e.id);
      if (!t0) {
        t0 = { hp: e.hp, flash: 0, hitAt: -9, x: e.x, z: e.z, y, angle: e.angle, kind: e.kind, seen: clock, ox: Math.cos(e.angle) * lane, oz: -Math.sin(e.angle) * lane };
        tr.set(e.id, t0);
      }
      const turn = Math.min(1, Math.max(0, clock - t0.seen) * 5);
      t0.ox += (Math.cos(e.angle) * lane - t0.ox) * turn;
      t0.oz += (-Math.sin(e.angle) * lane - t0.oz) * turn;
      const ex = e.x + t0.ox;
      const ez = e.z + t0.oz;
      if (e.hp < t0.hp) {
        t0.flash = clock + FLASH_SEC;
        if (clock - t0.hitAt > HIT_SEC) t0.hitAt = clock;
      }
      const hk = (clock - t0.hitAt) / HIT_SEC;
      const jolt = hk < 1 ? Math.sin(hk * Math.PI) : 0;
      const back = jolt * 0.16;
      _q.setFromAxisAngle(_yAxis, e.angle);
      const sc = b.unit * c.height;
      _m.compose(_p.set(ex - Math.sin(e.angle) * back, y, ez - Math.cos(e.angle) * back), _q, _s.set(sc * (1 + jolt * 0.1), sc * (1 - jolt * 0.14), sc * (1 + jolt * 0.1)));
      if (!boss && mesh) mesh.setMatrixAt(i, _m);
      Object.assign(t0, { hp: e.hp, x: ex, z: ez, y, angle: e.angle, seen: clock });
      if (!boss && mesh) {
        const tint = c.tint;
        if (clock < t0.flash) mesh.setColorAt(i, FLASH);
        else if (frozen) mesh.setColorAt(i, FROZEN);
        else if (e.slowUntil > g.t) mesh.setColorAt(i, ICY);
        else mesh.setColorAt(i, _c.setRGB(tint[0], tint[1], tint[2]));
      }
      // bóng tròn dưới chân
      if (shadows.current && ns < MAX_BARS) {
        const r = e.kind === "boss" ? 2.6 : e.kind === "golem" ? 1.55 : def.flying ? 0.9 : 1.2;
        shadows.current.setMatrixAt(ns++, _m.compose(_p.set(ex, 0.03, ez), FLAT, _s.set(r, r, 1)));
      }
      // khối băng bao quanh khi bị Đóng Băng
      if (frozen && ice.current && ni < MAX_BARS) {
        const sz = e.kind === "boss" ? 2.8 : e.kind === "golem" ? 1.6 : 1.2;
        ice.current.setMatrixAt(ni++, _m.compose(_p.set(ex, y + sz * 0.45, ez), _q.setFromAxisAngle(_yAxis, e.id), _s.set(sz, sz * 1.05, sz)));
      }
      // thanh máu (chỉ khi đã mất máu); lúc lia cận cảnh trùm thì ẩn để không che mặt
      const ratio = Math.max(0, e.hp / e.maxHp);
      if (ratio < 1 && !(boss && ctrl.cine?.kind === "boss") && bars < MAX_BARS && barBg.current && barFg.current) {
        const w = e.kind === "boss" ? 2.1 : 1;
        const yb = CHAR_HP_BAR_Y[e.kind] + (def.flying ? y - BAT_Y : 0);
        _m.compose(_p.set(ex, yb, ez), camera.quaternion, _s.set(w + 0.09, 0.22, 1));
        barBg.current.setMatrixAt(bars, _m);
        _p.set(ex, yb, ez).addScaledVector(right, (-(1 - ratio) * w) / 2);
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
      if (ev.kind !== "boss") corpses.current.push({ kind: ev.kind, x: ev.x, z: ev.z, y: t?.y ?? 0, angle: t?.angle ?? 0, at: fx.at });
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
