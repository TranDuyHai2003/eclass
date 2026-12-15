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
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SKILLS, TOWERS, type TowerKind } from "@/lib/phao-dai/config";
import { type MapDef } from "@/lib/phao-dai/map";
import type { GameEvent } from "@/lib/phao-dai/sim";
import { createRng } from "@/lib/world/rng";
import type { Cine, Controller } from "./controller";
import { Actors } from "./Actors";
import { CoreGem } from "./Castle";
import { gateYaw, LANDSCAPE_AZ, viewAzimuth } from "./decor";
import { Fx } from "./Fx";
import { Birds, FarIslets, Grass, IslandBoard, Motes } from "./Island";
import { islandShape } from "./island-shape";
import { Scenery } from "./Scenery";
import { shadowStamp } from "./shadows";
import type { Tier } from "./storage";
import { cloudTexture, lavaTexture, mistTexture, softTexture } from "./textures";
import { Tower, TowerExtras } from "./Towers";
import { BASE, TOWER_TOP } from "./tower-spec";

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

/** Thế giới của một bản đồ: ánh sáng, đảo, cây nhà, lâu đài, cổng quái (màn chọn HeroScene dùng lại) */
export function World({ ctrl, tier, fog = [48, 48], hide, az }: { ctrl: Controller; tier: Tier; az?: number; fog?: [number, number]; hide?: (x: number, z: number) => boolean }) {
  const map = ctrl.game.map;
  const th = map.theme;
  const lava = !!th.river;
  /** có bóng đổ thật + đủ hạt / hoa cỏ */
  const high = tier !== "low";
  return (
    <>
      {high && <ShadowClock live={tier === "high"} />}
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
      {th.river && <River ctrl={ctrl} map={map} high={high} />}
      <Clouds map={map} high={high} veil={!hide} />
      <Portal ctrl={ctrl} az={az} />
      {/* mô hình tải bất đồng bộ; phần chơi (bệ, quái) không phải chờ */}
      <Suspense fallback={null}>
        <Scenery map={map} high={high} hide={hide} az={az} />
      </Suspense>
      <CoreGem ctrl={ctrl} high={high} />
    </>
  );
}

/** Cảnh tĩnh: chỉ vẽ lại bản đồ bóng khi cảnh vừa đổi (shadows.ts); `live` = vẽ mỗi khung hình */
function ShadowClock({ live }: { live: boolean }) {
  const get = useThree((s) => s.get);
  const st = useRef({ stamp: 0, until: 0, next: 0 });
  useLayoutEffect(() => {
    const map = get().gl.shadowMap;
    map.autoUpdate = live;
    map.needsUpdate = true;
    return () => void (map.autoUpdate = true);
  }, [get, live]);
  useFrame(({ clock, gl }) => {
    if (live) return;
    const s = st.current;
    const t = clock.elapsedTime;
    if (s.stamp !== shadowStamp()) Object.assign(s, { stamp: shadowStamp(), until: t + 0.8, next: 0 });
    // tháp vừa xây còn đang nảy: vẽ lại vài lần rồi thôi
    if (t < s.until && t >= s.next) {
      gl.shadowMap.needsUpdate = true;
      s.next = t + 0.2;
    }
  });
  return null;
}

/** Tháp, bệ, quái, lính, đạn, hiệu ứng của một trận */
export function Fight({ ctrl, tier, towers, selectedPad = null, onSelectPad, emptyPads = true }: { ctrl: Controller; tier: Tier; towers: TowerView[]; selectedPad?: number | null; onSelectPad: (pad: number) => void; emptyPads?: boolean }) {
  const high = tier !== "low";
  return (
    <>
      {towers.map((t) => (
        <Suspense key={t.id} fallback={null}>
          <Tower ctrl={ctrl} id={t.id} pad={t.pad} kind={t.kind} level={t.level} high={high} />
        </Suspense>
      ))}
      <TowerExtras ctrl={ctrl} high={high} />
      {emptyPads && <Pads ctrl={ctrl} towers={towers} selected={selectedPad} onSelect={onSelectPad} />}
      <Actors ctrl={ctrl} high={tier === "high"} towers={towers} />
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
  const gl = useThree((s) => s.gl);
  useLayoutEffect(() => {
    return ctrl.watchRender(() => ({ calls: gl.info.render.calls, triangles: gl.info.render.triangles }));
  }, [ctrl, gl]);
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
    const play = box([...map.paths.flat(), ...map.pads].map((p) => [p.x, p.z] as [number, number]), [0, 2.4], 1.1);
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

/** Sông dung nham chảy (texture dịch dần), thác dung nham hai đầu; cầu nằm trong khối cảnh tĩnh */
function River({ ctrl, map, high }: { ctrl: Controller; map: MapDef; high: boolean }) {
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
      {high && <pointLight position={[rv.x, 1.2, 0]} color={rv.glow} intensity={10} distance={9} />}
    </group>
  );
}

/** Mây trôi dưới đảo; bản đồ sương có thêm lớp sương trôi trên mặt */
function Clouds({ map, high, veil }: { map: MapDef; high: boolean; veil: boolean }) {
  const tex = cloudTexture(map.theme.river ? "#d9778a" : map.theme.mist ? "#a9b4e6" : "#9fd4f5");
  const fogTex = mistTexture();
  const below = useRef<THREE.InstancedMesh>(null);
  const above = useRef<THREE.InstancedMesh>(null);
  const items = useMemo(() => {
    const r = createRng(777);
    const list: {
      x: number;
      y: number;
      z: number;
      w: number;
      speed: number;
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
          over: true,
        });
      }
    }
    return list;
  }, [map, high, veil]);
  useFrame((st) => {
    const t = st.clock.elapsedTime;
    const span = map.width * 1.6;
    const n = { below: 0, above: 0 };
    for (const it of items) {
      let x = it.x + t * it.speed;
      x = ((((x + span / 2) % span) + span) % span) - span / 2;
      const m = it.over ? above.current : below.current;
      m?.setMatrixAt(it.over ? n.above++ : n.below++, _m.compose(_p.set(x, it.y, it.z), st.camera.quaternion, _s.set(it.w, it.w * 0.5, 1)));
    }
    for (const m of [below.current, above.current]) if (m) m.instanceMatrix.needsUpdate = true;
  });
  const over = items.filter((i) => i.over).length;
  return (
    <group>
      <instancedMesh ref={below} args={[undefined, undefined, items.length - over]} frustumCulled={false} renderOrder={-1} raycast={() => null}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={tex} transparent opacity={0.96} depthWrite={false} fog={false} />
      </instancedMesh>
      {over > 0 && (
        <instancedMesh ref={above} args={[undefined, undefined, over]} frustumCulled={false} renderOrder={5} raycast={() => null}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={fogTex} transparent opacity={0.32 * map.theme.mist + 0.1} depthWrite={false} fog={false} />
        </instancedMesh>
      )}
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

/** Xoáy phép trong lòng mỗi cổng quái và loang trên mặt đất (vòm cổng nằm trong khối cảnh tĩnh) */
function Portal({ ctrl, az = LANDSCAPE_AZ }: { ctrl: Controller; az?: number }) {
  const map = ctrl.game.map;
  const [deep, light] = PORTAL_COLOR[map.id] ?? PORTAL_COLOR.valley;
  const geo = useMemo(() => {
    const parts = map.paths.flatMap((p) => {
      const yaw = gateYaw(p, az);
      const at = (g: THREE.BufferGeometry) => g.translate(p[0].x + 0.4, 0, p[0].z);
      return [
        at(new THREE.CircleGeometry(1.15, 28).rotateX(-Math.PI / 2).translate(Math.sin(yaw) * 0.45, 0.03, Math.cos(yaw) * 0.45)),
        at(new THREE.CircleGeometry(1, 32).scale(0.92, 1.08, 1).translate(0, 0.98, -0.02).rotateY(yaw)),
      ];
    });
    return mergeGeometries(parts);
  }, [map, az]);
  const mat = useMemo(
    () => new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uA: { value: new THREE.Color(deep) }, uB: { value: new THREE.Color(light) } }, vertexShader: PORTAL_VERT, fragmentShader: PORTAL_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    [deep, light],
  );
  const face = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (face.current) (face.current.material as THREE.ShaderMaterial).uniforms.uT.value = ctrl.clock;
  });
  return <mesh ref={face} geometry={geo} material={mat} raycast={() => null} />;
}

/** Vùng bấm của bệ (không vẽ), dấu cộng trên bệ trống, vòng sáng ở bệ đang chọn / đang rê chuột */
function Pads({ ctrl, towers, selected, onSelect }: { ctrl: Controller; towers: TowerView[]; selected: number | null; onSelect: (pad: number) => void }) {
  const pads = ctrl.game.map.pads;
  const [hover, setHover] = useState<number | null>(null);
  const plus = useRef<THREE.InstancedMesh>(null);
  const bar = useMemo(() => mergeGeometries([new THREE.BoxGeometry(0.62, 0.06, 0.18), new THREE.BoxGeometry(0.18, 0.06, 0.62)]), []);
  const tall = useMemo(() => [0.4, 1.2, 1.6, 2, 2.4].map((h) => new THREE.CylinderGeometry(0.95, 1, h, 8).translate(0, h / 2, 0)), []);
  const empty = pads.map((_, i) => i).filter((i) => !towers.some((t) => t.pad === i));
  useFrame((st) => {
    const m = plus.current;
    if (!m) return;
    const k = 1 + Math.sin(st.clock.elapsedTime * 3) * 0.07;
    empty.forEach((i, n) => {
      m.setMatrixAt(n, _m.makeScale(k, 1, k).setPosition(pads[i].x, 0.25, pads[i].z));
      m.setColorAt(n, i === selected || i === hover ? PLUS_ON : PLUS);
    });
    m.count = empty.length;
    m.visible = empty.length > 0;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return (
    <group>
      {pads.map((p, i) => {
        const t = towers.find((x) => x.pad === i);
        const h = t ? BASE + TOWER_TOP[t.kind][t.level] + 0.3 : 0.4;
        return (
          <mesh
            key={i}
            visible={false}
            geometry={tall[Math.min(tall.length - 1, t ? Math.max(1, Math.round(h / 0.4) - 2) : 0)]}
            position={[p.x, 0, p.z]}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(i);
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              setHover(i);
              document.body.style.cursor = "pointer";
            }}
            onPointerOut={() => {
              setHover((v) => (v === i ? null : v));
              document.body.style.cursor = "";
            }}
          />
        );
      })}
      {[...new Set([selected, hover])].map((i) =>
        i == null || !pads[i] ? null : (
          <mesh key={i} position={[pads[i].x, 0.215, pads[i].z]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
            <ringGeometry args={[0.66, 0.86, 28]} />
            <meshBasicMaterial color="#ffe27a" transparent opacity={0.9} depthWrite={false} toneMapped={false} />
          </mesh>
        ),
      )}
      <instancedMesh ref={plus} args={[bar, undefined, pads.length]} count={0} frustumCulled={false} raycast={() => null}>
        <meshBasicMaterial />
      </instancedMesh>
    </group>
  );
}
const PLUS = new THREE.Color("#ffd94a");
const PLUS_ON = new THREE.Color("#fffbe0");
const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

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
