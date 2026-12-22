"use client";
/**
 * Cảnh 3D "Pháo Đài Pha Lê": camera trực giao nhìn chéo (kiểu isometric), mô hình low-poly + texture vẽ bằng code.
 * Chỉ ĐỌC trạng thái engine (Controller) mỗi khung hình; thao tác của người chơi đi qua callback lên GameView.
 * GĐ 2: nền vẽ tay theo bản đồ (textures.ts), sông dung nham + cầu, sương, mây, đuốc, hạt hiệu ứng, thiên thạch,
 * rung màn hình, chế độ ngắm kỹ năng. GĐ 3b: ba mức vẽ (`Tier`), màu giống nhau ở cả ba vì không dùng tone mapping.
 */
import { type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera } from "@react-three/drei";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Bloom, EffectComposer, HueSaturation, N8AO, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SKILLS, type TowerKind } from "@/lib/phao-dai/config";
import { type MapDef } from "@/lib/phao-dai/map";
import { statsOf, type GameEvent } from "@/lib/phao-dai/sim";
import { createRng } from "@/lib/world/rng";
import type { Cine, Controller } from "./controller";
import { Actors } from "./Actors";
import { distanceOf, Homes, isPortrait, type Lens, nearAngle, placeCamera, pose, TILT, toGround, toScreen, TURN_STEP, type View } from "./camera";
import { CoreGem } from "./Castle";
import { loadPaint } from "./creatures";
import { gateYaw, LANDSCAPE_AZ, meander, viewAzimuth } from "./decor";
import { Fx } from "./Fx";
import { Birds, Grass, Motes } from "./Island";
import { Land } from "./Land";
import { Critters, SkyWonder } from "./Life";
import { Scenery } from "./Scenery";
import { markShadows, shadowStamp } from "./shadows";
import type { Tier } from "./storage";
import { lavaTexture, mistTexture, softTexture } from "./textures";
import { ShaderWarmup, Tower, TowerExtras, TowerWarmup } from "./Towers";
import { BASE, tierOf, TOWER_TOP } from "./tower-spec";
import { FIELD, LAND_GLSL, setTurn, turnUniforms } from "./turn";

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
  /** Cấp 4: hướng đã chọn (PLAN-gameplay mục 2); không có = chưa */
  branch?: 0 | 1 | null;
}

export interface SceneProps {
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

/** Màu chân trời: đất xa nhạt dần vào màu này, khớp với chân núi trong tranh nền */
const HORIZON: Record<string, string> = { valley: "#bcd9c8", duel: "#f0cfae", mist: "#cfdcec", lava: "#84495a" };

/** Thế giới của một bản đồ: ánh sáng, đảo, cây nhà, lâu đài, cổng quái (màn chọn HeroScene dùng lại) */
export function World({ ctrl, tier, fog = [30, 85], hide, az = LANDSCAPE_AZ, face }: { ctrl: Controller; tier: Tier; az?: number; face?: number; fog?: [number, number]; hide?: (x: number, z: number) => boolean }) {
  const map = ctrl.game.map;
  const th = map.theme;
  const lava = !!th.river;
  /** Đấu trường hai nhà: chiều muộn, nắng cam thấp, bóng tím — giữa hai màu phe xanh và đỏ */
  const duel = !!map.core2;
  /** có bóng đổ thật + đủ hạt / hoa cỏ */
  const high = tier !== "low";
  useEffect(loadPaint, []);
  // hướng gốc; trong trận CameraRig đổi tiếp theo góc người chơi xoay
  useLayoutEffect(() => {
    FIELD.value.set(map.width / 2, map.depth / 2, 0);
    setTurn(az, az);
  }, [map, az]);
  const horizon = HORIZON[map.id] ?? HORIZON.valley;
  return (
    <>
      <color attach="background" args={[horizon]} />
      {high && <ShadowClock live={tier === "high"} />}
      <fog attach="fog" args={[horizon, fog[0], fog[1]]} />
      {/* nắng ấm + trời mát (bóng ngả tím nhẹ thay vì xám) */}
      <hemisphereLight args={[lava ? "#ffd0c0" : duel ? "#c9d2ff" : th.mist ? "#dfe6ff" : "#dcefff", lava ? "#7a3a4a" : duel ? "#6d5f6a" : "#7d8a5a", lava ? 1.45 : duel ? 1.15 : 1.5]} />
      <ambientLight color={lava ? "#b06a8a" : duel ? "#a58be0" : "#9a9ee0"} intensity={duel ? 0.4 : 0.3} />
      {/* nắng chiều ấm, hơi thấp (bóng dài hơn → khối rõ hơn) */}
      <directionalLight
        position={duel ? [-11, 11, 9] : [-10, 14, 10]}
        intensity={lava ? 2.3 : duel ? 2.75 : th.mist ? 2.05 : 2.45}
        color={lava ? "#ffcf98" : duel ? "#ffd49a" : th.mist ? "#f4f7ff" : "#ffe6bf"}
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
      <Suspense fallback={null}>
        <Land map={map} high={high} az={az} face={face} />
      </Suspense>
      <Grass map={map} high={high} />
      <Motes map={map} high={high} />
      <Birds map={map} high={high} />
      {!hide && (high || !map.core2) && <Critters map={map} high={high} />}
      {!lava && !hide && <SkyWonder map={map} az={az} />}
      {th.river && <River ctrl={ctrl} map={map} high={tier === "high"} />}
      {th.mist > 0 && !hide && <MistVeil map={map} high={high} />}
      {!map.core2 && <Portal ctrl={ctrl} az={az} />}
      {/* mô hình tải bất đồng bộ; phần chơi (bệ, quái) không phải chờ */}
      <Suspense fallback={null}>
        <Scenery map={map} high={high} rich={tier === "high"} hide={hide} az={az} />
      </Suspense>
      {!map.core2 && <CoreGem ctrl={ctrl} high={tier === "high"} />}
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
export function Fight({ ctrl, tier, towers, selectedPad = null, onSelectPad, emptyPads = true }: { ctrl: Controller; tier: Tier; towers: TowerView[]; selectedPad?: number | null; onSelectPad?: (pad: number) => void; emptyPads?: boolean | number[] }) {
  const high = tier !== "low";
  return (
    <>
      {towers.map((t) => (
        <Suspense key={t.id} fallback={null}>
          <Tower ctrl={ctrl} id={t.id} pad={t.pad} kind={t.kind} level={t.level} branch={t.branch} high={high} rich={tier === "high"} />
        </Suspense>
      ))}
      <TowerExtras ctrl={ctrl} high={tier === "high"} />
      {emptyPads && onSelectPad && <Pads ctrl={ctrl} towers={towers} selected={selectedPad} onSelect={onSelectPad} only={emptyPads === true ? undefined : emptyPads} />}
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
      <TowerWarmup high={p.tier !== "low"} />
      <ShaderWarmup high={p.tier !== "low"} rich={p.tier === "high"} />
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

export function Loop({ ctrl, onEvents, onFrame }: { ctrl: Controller; onEvents: (ev: GameEvent[]) => void; onFrame: () => void }) {
  const gl = useThree((s) => s.gl);
  useLayoutEffect(() => {
    return ctrl.watchRender(() => ({ calls: gl.info.render.calls, triangles: gl.info.render.triangles }));
  }, [ctrl, gl]);
  // đổi độ nét làm canvas trống một nhịp: vẽ lại ngay cho khỏi chớp
  const dpr = useThree((s) => s.viewport.dpr);
  const get = useThree((s) => s.get);
  useLayoutEffect(() => {
    const s = get();
    s.gl.render(s.scene, s.camera);
  }, [dpr, get]);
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
    else if (t === "towerStun") a = Math.max(a, 0.2 * (1 - age / 0.5));
    else if (t === "bossCharge") a = Math.max(a, 0.14 * (1 - age / 0.5));
    else if (t === "boom") a = Math.max(a, 0.035 * Math.max(0, 1 - age / 0.15));
  }
  // heo đang lao: đất rung đều tới khi dừng
  for (const e of ctrl.game.enemies) if (e.chargeUntil > ctrl.game.t) a = Math.max(a, 0.05);
  return a;
}

/** Giới hạn phóng to so với khung vừa vùng chơi; thu nhỏ tối đa = thấy cả đảo */
const ZOOM_MAX = 2.4;
const ZOOM_MIN = 0.8;
/** Kéo quá bấy nhiêu điểm ảnh thì là kéo camera, không phải bấm */
const DRAG_PX = 7;

/**
 * Máy quay phối cảnh nhìn chéo (camera.ts). Dọc màn hình thì xoay để đường đi chạy từ trên xuống.
 * Mặc định khung vừa VÙNG CHƠI (đường + bệ); kéo một ngón / chuột để dời, chụm hai ngón / lăn chuột để phóng to thu nhỏ,
 * giữ chuột phải / vặn hai ngón / nút xoay để đổi hướng nhìn, chạm đúp để về khung mặc định. Rung khi nổ lớn không làm lệch điểm bấm.
 */
export interface Framing {
  /** Những điểm phải thấy; bỏ trống = cả đường, bệ và Pha Lê */
  pts?: { x: number; y: number; z: number }[];
  /** Hướng gốc; bỏ trống = theo chiều màn hình */
  az?: number;
  insetRight?: number;
  /** Góc nhìn xuống (rad) */
  el?: number;
  /** Xem Lens.crop */
  crop?: number;
}
export function CameraRig({ ctrl, insetTop, insetBottom, framing }: { ctrl: Controller; insetTop: number; insetBottom: number; framing?: Framing }) {
  const cam = useRef<THREE.PerspectiveCamera>(null);
  const size = useThree((s) => s.size);
  const dom = useThree((s) => s.gl.domElement);
  const view = useRef<View>({ x: 0, y: 0, z: 0, zoom: 1, el: 1, az: 0 });
  const goal = useRef<View>({ x: 0, y: 0, z: 0, zoom: 1, el: 1, az: 0 });
  /** Khung đang hiện (chưa rung), để đổi toạ độ thế giới ra điểm ảnh */
  const shown = useRef<View>(view.current);
  /** Góc máy lúc vẽ bóng đổ gần nhất */
  const shadowAz = useRef(0);
  /** Đoạn máy quay bay: w = 1 ở khung đặc biệt, 0 ở khung người chơi đang đặt */
  const last = useRef<{ width: number; height: number } | null>(null);
  const fly = useRef<{ w: number; kind: Cine["kind"]; x: number; z: number }>({ w: ctrl.cine?.kind === "intro" ? 1 : 0, kind: "intro", x: 0, z: 0 });

  const frame = useMemo(() => {
    const map = ctrl.game.map;
    const tall = isPortrait(size.width, size.height);
    const p = pose(tall);
    const lens: Lens = { width: size.width, height: size.height, insetTop, insetBottom: insetBottom + (tall && !framing ? 76 : 0), insetRight: framing?.insetRight ?? (tall ? 0 : 64), fov: p.fov, crop: framing?.crop };
    const az = framing?.az ?? viewAzimuth(size.width, size.height);
    const pts = framing?.pts ? [...framing.pts] : [...map.paths.flatMap((road) => road.filter((_, i) => i % 4 === 0)), ...map.pads].flatMap((q) => [-1, 1].flatMap((i) => [{ x: q.x + i, y: 0, z: q.z + i }, { x: q.x + i, y: 1.6, z: q.z - i }]));
    // bệ Pha Lê to hơn bệ tháp, viên đá cao
    if (!framing?.pts) for (const i of [-1.6, 1.6]) pts.push({ x: map.core.x + i, y: 0, z: map.core.z + i }, { x: map.core.x + i, y: 0, z: map.core.z - i });
    if (!framing?.pts) pts.push({ x: map.core.x, y: 3, z: map.core.z });
    const homes = new Homes(lens, framing?.el ?? p.el, az, pts);
    return { lens, az, homes, home: homes.get(az), halfW: map.width / 2, halfD: map.depth / 2 };
  }, [ctrl, size, insetTop, insetBottom, framing]);

  /** Giữ khung nhìn quanh vùng chơi: càng phóng to càng dời được xa */
  const clamp = (w: View) => {
    const f = frame;
    const home = f.homes.get(w.az);
    w.zoom = Math.min(home.zoom * ZOOM_MAX, Math.max(home.zoom * ZOOM_MIN, w.zoom));
    w.el = Math.min(TILT.max, Math.max(TILT.min, w.el));
    const k = Math.max(0, 1 - home.zoom / w.zoom) + 0.06;
    const lim = (c: number, mid: number, r: number) => Math.min(mid + r, Math.max(mid - r, c));
    w.x = lim(w.x, home.x, f.halfW * k);
    w.z = lim(w.z, home.z, f.halfD * k);
    return w;
  };
  /** Xoay tới góc `az`: giữ nguyên phần người chơi đã dời và phóng so với khung mặc định của góc đó */
  const spin = (w: View, az: number): View => {
    const a = frame.homes.get(w.az);
    const b = frame.homes.get(az);
    return { ...w, az, x: w.x + b.x - a.x, z: w.z + b.z - a.z, zoom: (w.zoom * b.zoom) / a.zoom };
  };

  const place = (c: THREE.PerspectiveCamera, w: View) => {
    placeCamera(c, frame.lens, w);
    shown.current = w;
  };

  useLayoutEffect(() => {
    const c = cam.current;
    if (!c) return;
    const home = clamp({ ...frame.home });
    goal.current = home;
    // cùng cỡ màn hình mà đổi khung (từ nhà mình ra toàn cảnh): lướt tới chứ không nhảy
    const glide = framing && last.current?.width === size.width && last.current.height === size.height;
    last.current = size;
    if (!glide) view.current = { ...home };
    place(c, view.current);
    let at = -1;
    let r: DOMRect | null = null;
    ctrl.setProjector((x, y, z) => {
      const p = toScreen(frame.lens, shown.current, x, y, z);
      // chữ vàng bay hỏi vị trí rất nhiều lần mỗi khung hình: đo khung canvas một lần là đủ
      if (ctrl.clock !== at || !r) {
        at = ctrl.clock;
        r = dom.getBoundingClientRect();
      }
      return { x: r.left + p.x, y: r.top + p.y };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clamp / place chỉ đọc frame đã có trong deps
  }, [frame, ctrl, dom]);

  // kéo / chụm / lăn chuột
  useLayoutEffect(() => {
    const L = frame.lens;
    const pts = new Map<number, { x: number; y: number }>();
    /** Điểm mặt đất dưới ngón tay lúc bắt đầu kéo */
    let start: { x: number; y: number; gx: number; gz: number } | null = null;
    let pinch: { d: number; a: number; zoom: number; az: number; gx: number; gz: number; twist: boolean } | null = null;
    /** Đang xoay bằng chuột phải, hoặc vuốt một ngón khi chưa phóng to; v = tốc độ xoay (rad/giây) lúc nhả tay để lướt thêm */
    let turn: { x: number; y: number; from: View; id: number; v: number; at: number; az: number } | null = null;
    /** Xoay theo quãng kéo: vuốt hết bề ngang màn hình = nửa vòng, hết bề cao = nghiêng chừng 50° */
    const orbit = (t: NonNullable<typeof turn>, p: { x: number; y: number }, time: number) => {
      const az = t.from.az - ((p.x - t.x) / L.width) * Math.PI;
      const dt = Math.max(1, time - t.at) / 1000;
      t.v = t.v * 0.6 + ((az - t.az) / dt) * 0.4;
      t.at = time;
      t.az = az;
      set({ ...spin(t.from, az), el: t.from.el + ((p.y - t.y) / L.height) * 0.9 }, false);
    };
    const local = (e: { clientX: number; clientY: number }) => {
      const r = dom.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const set = (w: View, snap: boolean) => {
      clamp(w);
      goal.current = w;
      if (snap) view.current = { ...w };
    };
    /** Khung nhìn phóng `zoom` mà điểm mặt đất (gx, gz) vẫn nằm dưới điểm ảnh (sx, sy) */
    const pin = (from: View, zoom: number, gx: number, gz: number, sx: number, sy: number): View => {
      const z0 = frame.homes.get(from.az).zoom;
      const w = { ...from, zoom: Math.min(z0 * ZOOM_MAX, Math.max(z0 * ZOOM_MIN, zoom)) };
      const g = toGround(L, w, sx, sy);
      return { ...w, x: w.x + gx - g.x, z: w.z + gz - g.z };
    };
    const beginPan = () => {
      const [p] = [...pts.values()];
      if (!p) return void (start = null);
      const g = toGround(L, view.current, p.x, p.y);
      start = { x: p.x, y: p.y, gx: g.x, gz: g.z };
    };
    const beginPinch = () => {
      const [a, b] = [...pts.values()];
      const g = toGround(L, view.current, (a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch = { d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), a: Math.atan2(b.y - a.y, b.x - a.x), zoom: view.current.zoom, az: view.current.az, gx: g.x, gz: g.z, twist: false };
      ctrl.gestureMoved = true;
    };
    // chạm / bấm đúp tại chỗ → về khung mặc định
    let lastTap = { at: -1e9, x: 0, y: 0 };
    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button === 2 && !ctrl.cine) {
        turn = { ...local(e), from: { ...goal.current }, id: e.pointerId, v: 0, at: e.timeStamp, az: goal.current.az };
        ctrl.gestureMoved = true;
        return;
      }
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
      else if (pts.size === 2) {
        turn = null;
        beginPinch();
      }
    };
    const move = (e: PointerEvent) => {
      if (turn && e.pointerType === "mouse" && turn.id === e.pointerId && !pts.size) {
        orbit(turn, local(e), e.timeStamp);
        return;
      }
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, local(e));
      if (pts.size >= 2 && pinch) {
        const [a, b] = [...pts.values()];
        const zoom = pinch.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d);
        // vặn hai ngón: quá một chút mới tính là xoay, để chụm thường không làm lệch hướng
        let da = Math.atan2(b.y - a.y, b.x - a.x) - pinch.a;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        if (!pinch.twist && Math.abs(da) > 0.2) {
          pinch.twist = true;
          pinch.a += da;
          da = 0;
        }
        const from = pinch.twist ? { ...view.current, az: pinch.az + da } : view.current;
        set(pin(from, zoom, pinch.gx, pinch.gz, (a.x + b.x) / 2, (a.y + b.y) / 2), true);
        return;
      }
      if (!start) return;
      const p = pts.get(e.pointerId)!;
      if (!ctrl.gestureMoved && Math.hypot(p.x - start.x, p.y - start.y) < DRAG_PX) return;
      if (!ctrl.gestureMoved && !ctrl.cine) {
        // chưa phóng to: vuốt là xoay góc nhìn; đã phóng to thì kéo để dời
        const home = frame.homes.get(goal.current.az);
        if (goal.current.zoom < home.zoom * 1.15) turn = { x: start.x, y: start.y, from: { ...goal.current }, id: e.pointerId, v: 0, at: e.timeStamp, az: goal.current.az };
      }
      ctrl.gestureMoved = true;
      if (turn && turn.id === e.pointerId) return orbit(turn, p, e.timeStamp);
      set(pin(view.current, view.current.zoom, start.gx, start.gz, p.x, p.y), true);
    };
    const up = (e: PointerEvent) => {
      if (turn && turn.id === e.pointerId) {
        // nhả tay lúc đang vuốt nhanh: lướt thêm một đoạn rồi dừng êm
        const fast = e.timeStamp - turn.at < 80 ? Math.max(-6, Math.min(6, turn.v)) : 0;
        if (Math.abs(fast) > 0.5) set(spin(goal.current, goal.current.az + fast * 0.15), false);
        turn = null;
      }
      if (!pts.delete(e.pointerId)) return;
      if (ctrl.gestureMoved) lastTap.at = -1e9;
      pinch = null;
      if (pts.size === 1) beginPan();
      else start = null;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = local(e);
      const from = goal.current;
      const g = toGround(L, from, p.x, p.y);
      set(pin(from, from.zoom * Math.exp(-e.deltaY * 0.0015), g.x, g.z, p.x, p.y), false);
    };
    const menu = (e: Event) => e.preventDefault();
    ctrl.resetView = () => set({ ...frame.home, az: nearAngle(goal.current.az, frame.az) }, false);
    ctrl.turnView = (steps, tilt = 0) => {
      const g = goal.current;
      // về đúng nấc gần nhất theo chiều xoay
      const at = (g.az - frame.az) / TURN_STEP;
      const az = steps ? frame.az + (steps > 0 ? Math.floor(at + 0.35) + steps : Math.ceil(at - 0.35) + steps) * TURN_STEP : g.az;
      set({ ...spin(g, az), el: g.el + tilt }, false);
    };
    ctrl.lookAt = (x, z, k) => {
      const home = frame.homes.get(goal.current.az);
      set({ ...goal.current, x: home.x + (x - home.x) * Math.min(1, (k - 1) * 3), z: home.z + (z - home.z) * Math.min(1, (k - 1) * 3), zoom: home.zoom * k }, false);
    };
    ctrl.viewAngle = () => ({ az: view.current.az - frame.az, el: view.current.el });
    dom.addEventListener("contextmenu", menu);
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
      dom.removeEventListener("contextmenu", menu);
      ctrl.resetView = ctrl.lookAt = ctrl.turnView = ctrl.viewAngle = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clamp chỉ đọc frame đã có trong deps
  }, [dom, ctrl, frame]);

  useFrame((s, dt) => {
    const c = cam.current;
    if (!c) return;
    // lăn chuột: trượt mềm tới đích
    const w = view.current;
    const g = goal.current;
    const k = 1 - Math.exp(-dt * 14);
    if (Math.abs(g.zoom - w.zoom) > 1e-4 * g.zoom || Math.abs(g.x - w.x) > 1e-4 || Math.abs(g.z - w.z) > 1e-4 || Math.abs(g.az - w.az) > 1e-4 || Math.abs(g.el - w.el) > 1e-4) {
      // xoay chậm hơn kéo một chút cho mắt theo kịp
      const kt = 1 - Math.exp(-dt * 7);
      const turning = Math.abs(g.az - w.az) > 1e-3;
      w.az += (g.az - w.az) * kt;
      w.el += (g.el - w.el) * kt;
      if (turning) {
        const a = frame.homes.get(w.az);
        const b = frame.homes.get(g.az);
        w.zoom = (g.zoom * a.zoom) / b.zoom;
        w.x = g.x + a.x - b.x;
        w.z = g.z + a.z - b.z;
      } else {
        w.zoom += (g.zoom - w.zoom) * k;
        w.x += (g.x - w.x) * k;
        w.z += (g.z - w.z) * k;
      }
    }
    // cây che đường vừa co / mọc lại theo hướng nhìn: tới nơi mới vẽ lại bóng đổ một lượt
    if (Math.abs(g.az - w.az) < 0.02 && Math.abs(w.az - shadowAz.current) > 0.05) {
      shadowAz.current = w.az;
      markShadows();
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
      const { az } = w;
      const wide = size.width > size.height;
      // thắng: bảng kết quả nằm giữa màn hình nên lâu đài né sang phải (máy ngang) hoặc lên trên (máy dọc)
      const aside = (p: View): View => {
        const d = (wide ? size.width * 0.31 : 0) / p.zoom;
        return { ...p, x: p.x - Math.cos(az) * d, z: p.z + Math.sin(az) * d, y: p.y - (wide ? 0 : (size.height * 0.33) / p.zoom) };
      };
      const t: View =
        f.kind === "intro"
          ? { ...home, zoom: home.zoom * 0.62, el: home.el - 0.22, az: az - 0.9 }
          : f.kind === "boss"
            ? { x: f.x, y: 1.2, z: f.z, zoom: home.zoom * 2.1, el: home.el - 0.22, az }
            : aside({ x: f.x, y: 1.6, z: f.z, zoom: home.zoom * 1.35, el: home.el - 0.16, az: az + Math.sin(ctrl.clock * 0.18) * 0.25 });
      const mix = (a: number, b: number) => a + (b - a) * e;
      place(c, { x: mix(w.x, t.x), y: mix(w.y, t.y), z: mix(w.z, t.z), el: mix(w.el, t.el), az: mix(w.az, t.az), zoom: Math.exp(mix(Math.log(w.zoom), Math.log(t.zoom))) });
    } else place(c, w);
    setTurn(shown.current.az, frame.az);
    // sương xa tính từ điểm ngắm: vùng chơi luôn trong, chỉ phần đất phía xa nhạt dần vào chân trời
    if (s.scene.fog instanceof THREE.Fog) {
      const d = distanceOf(frame.lens, shown.current.zoom);
      s.scene.fog.near = d + 8;
      s.scene.fog.far = d + 55;
    }
    const a = shakeAmount(ctrl);
    if (a > 0.001) {
      const t = ctrl.clock;
      c.position.x += Math.sin(t * 97) * a;
      c.position.y += Math.sin(t * 83 + 1.3) * a * 0.6;
      c.position.z += Math.cos(t * 89) * a;
    }
  });
  return <PerspectiveCamera ref={cam} makeDefault manual />;
}

// ───────────── Bản đồ tĩnh ─────────────

/** Nước chảy xuống theo bìa đất ở phía xa, không lơ lửng giữa trời */
function sink(s: { uniforms: Record<string, THREE.IUniform>; vertexShader: string }) {
  Object.assign(s.uniforms, turnUniforms());
  s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${LAND_GLSL}`).replace("#include <project_vertex>", "transformed.z -= landDrop((modelMatrix * vec4(transformed, 1.0)).xz);\n#include <project_vertex>");
}

const FLOW = { value: 0 };
/** Dòng dung nham: hai lớp trôi lệch tốc độ, mặt sánh lượn, mép nguội sẫm lại, lòng sông sáng phập phồng */
function molten(s: Parameters<typeof sink>[0] & { fragmentShader: string }) {
  sink(s);
  s.uniforms.uT = FLOW;
  s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uT;").replace(
    "#include <map_fragment>",
    `vec2 flow_ = vMapUv + vec2(0.06 * sin(vMapUv.y * 5.0 + uT * 0.7), 0.02 * sin(vMapUv.x * 7.0 - uT * 0.9));
    vec3 near_ = texture2D(map, flow_).rgb;
    vec3 deep_ = texture2D(map, flow_ * vec2(0.8, 0.62) + vec2(0.37, -uT * 0.022)).rgb;
    float bank_ = abs(fract(vMapUv.x) - 0.5) * 2.0;
    diffuseColor.rgb = mix(near_, deep_, 0.38) * vec3(1.0, 0.86, 0.8) * (0.96 + 0.1 * sin(uT * 1.7 + vMapUv.y * 6.0)) * mix(1.06, 0.5, smoothstep(0.72, 1.0, bank_ + 0.06 * sin(vMapUv.y * 40.0)));`,
  );
}

/** Dải sông dọc trục z, ra ngoài vùng chơi thì uốn lượn */
function riverGeometry(width: number, len: number) {
  const g = new THREE.PlaneGeometry(width, len, 1, 120);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + meander(-p.getY(i)));
  return g;
}

/** Sông dung nham chảy suốt cảnh (texture dịch dần); cầu nằm trong khối cảnh tĩnh */
function River({ ctrl, map, high }: { ctrl: Controller; map: MapDef; high: boolean }) {
  const rv = map.theme.river!;
  const len = 92;
  const [bed, halo] = useMemo(() => [riverGeometry(rv.width, len), riverGeometry(rv.width * 2.6, len)], [rv.width]);
  const tex = useMemo(() => {
    const t = lavaTexture().clone();
    t.repeat.set(1, len / 4);
    return t;
  }, []);
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  const flow = useRef<THREE.MeshBasicMaterial>(null);
  useFrame((_, d) => {
    if (flow.current?.map) flow.current.map.offset.y -= d * 0.06;
    FLOW.value = ctrl.clock;
    if (glow.current) glow.current.opacity = 0.35 + Math.sin(ctrl.clock * 2.4) * 0.12;
  });
  return (
    <group position={[rv.x, 0, 0]}>
      <mesh geometry={bed} position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <meshBasicMaterial ref={flow} onBeforeCompile={molten} map={tex} toneMapped={false} />
      </mesh>
      <mesh geometry={halo} position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <meshBasicMaterial ref={glow} onBeforeCompile={sink} map={softTexture()} color={rv.glow} transparent opacity={0.35} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      {high && <pointLight position={[0, 1.2, 0]} color={rv.glow} intensity={10} distance={9} />}
    </group>
  );
}

/** Dải sương trôi trên mặt đất (Đèo Sương Mù) */
function MistVeil({ map, high }: { map: MapDef; high: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const items = useMemo(() => {
    const r = createRng(777);
    return Array.from({ length: high ? 12 : 6 }, () => ({ x: (r.next() - 0.5) * map.width * 1.4, y: 0.9 + r.next() * 1.2, z: -map.depth / 2 - 4 + r.next() * map.depth, w: 6 + r.next() * 6, speed: 0.25 + r.next() * 0.3 }));
  }, [map, high]);
  useFrame((st) => {
    const m = ref.current;
    if (!m) return;
    const span = map.width * 1.6;
    items.forEach((it, i) => {
      const x = ((((it.x + st.clock.elapsedTime * it.speed + span / 2) % span) + span) % span) - span / 2;
      m.setMatrixAt(i, _m.compose(_p.set(x, it.y, it.z), st.camera.quaternion, _s.set(it.w, it.w * 0.4, 1)));
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]} frustumCulled={false} renderOrder={5} raycast={() => null}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={mistTexture()} transparent opacity={0.32 * map.theme.mist + 0.08} depthWrite={false} fog={false} />
    </instancedMesh>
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
function Pads({ ctrl, towers, selected, onSelect, only }: { ctrl: Controller; towers: TowerView[]; selected: number | null; onSelect: (pad: number) => void; only?: number[] }) {
  const pads = ctrl.game.map.pads;
  const [hover, setHover] = useState<number | null>(null);
  const plus = useRef<THREE.InstancedMesh>(null);
  const bar = useMemo(() => mergeGeometries([new THREE.BoxGeometry(0.62, 0.06, 0.18), new THREE.BoxGeometry(0.18, 0.06, 0.62)]), []);
  const tall = useMemo(() => [0.4, 1.2, 1.6, 2, 2.4].map((h) => new THREE.CylinderGeometry(0.95, 1, h, 8).translate(0, h / 2, 0)), []);
  /** Tháp trước che bệ sau: trong các bệ tia chạm cắt qua, lấy bệ (tháp: giữa thân) nằm gần tia nhất chứ không phải bệ gần máy quay nhất */
  const nearest = (e: ThreeEvent<MouseEvent>) => {
    let best = { i: e.eventObject.userData.pad as number, d: Infinity };
    for (const x of e.intersections) {
      const i = x.eventObject.userData.pad as number | undefined;
      if (i == null) continue;
      const t = towers.find((v) => v.pad === i);
      const d = e.ray.distanceToPoint(_p.set(pads[i].x, t ? (BASE + TOWER_TOP[t.kind][tierOf(t.level, t.branch)]) / 2 : 0.2, pads[i].z));
      if (d < best.d) best = { i, d };
    }
    return best.i;
  };
  const empty = pads.map((_, i) => i).filter((i) => (!only || only.includes(i)) && !towers.some((t) => t.pad === i));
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
        if (only && !only.includes(i)) return null;
        const t = towers.find((x) => x.pad === i);
        const h = t ? BASE + TOWER_TOP[t.kind][tierOf(t.level, t.branch)] + 0.3 : 0.4;
        return (
          <mesh
            key={i}
            visible={false}
            userData={{ pad: i }}
            geometry={tall[Math.min(tall.length - 1, t ? Math.max(1, Math.round(h / 0.4) - 2) : 0)]}
            position={[p.x, 0, p.z]}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(nearest(e));
            }}
            onPointerMove={(e) => {
              e.stopPropagation();
              setHover(nearest(e));
              document.body.style.cursor = "pointer";
            }}
            onPointerOut={() => {
              setHover(null);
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
  const t = selectedPad == null ? undefined : towers.find((x) => x.pad === selectedPad) && ctrl.game.towers.find((x) => x.pad === selectedPad);
  if (!t) return null;
  const pad = ctrl.game.map.pads[t.pad];
  const r = statsOf(ctrl.game, t).range;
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
