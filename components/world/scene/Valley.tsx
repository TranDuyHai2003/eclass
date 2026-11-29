"use client";
/**
 * Thung lũng Hàm số — "Nắn dốc, thả ván" (docs/ai-reviews/function-valley/PLAN.md).
 * Đất + đường ray = đồ thị y = f(x) bậc ba dựng từ HAI điểm dừng (tay cầm kéo được, lưới 0,5). Bấm Thả → người lướt phát lại
 * vết mô phỏng tất định (lib/world/valleyLevels.ts): trọng lực chiếu lên tiếp tuyến thật, ma sát nhẹ. Ngọc / tổ / cờ / mây gai /
 * mặt nước / cổng thềm phẳng phản ứng theo hình học thật. Tỉ lệ x : y = 1 : 1 → góc dốc nhìn thấy đúng bằng arctan f′.
 * Bài xác nhận "neo" (ANCHOR) của máy chủ: hiện đường ray của đề, chạm đường ray để đặt neo.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Line, Sparkles } from "@react-three/drei";
import { Outlines } from "../fx/Outlines";
import { Label3D } from "../ui/Labels";
import * as THREE from "three";
import { useWorld, timeScale } from "../store";
import { Avatar } from "../player/Avatar";
import { MagicCircle } from "../fx/Effects";
import { GRADIENT } from "../fx/shaders";
import { paintTerrain, type TerrainPalette } from "../fx/paintTerrain";
import { FieldGrass, seedField } from "../fx/FieldGrass";
import { fxReducedMotion } from "../fx/fxClock";
import { f, fp, type Cubic } from "@/lib/world/cubic";
import { AVATAR_BY_ID, worldAsset } from "@/lib/world/avatars";
import { LEVELS, cubicFromHandles, energyLine, handleKinds, traceAt, type HandleId, type Level } from "@/lib/world/valleyLevels";
import { sfx } from "@/lib/world/sfx";
import { finishRun, moveHandle, playLength, playTime, useValley } from "./valleyState";

/** 1 đơn vị toán = U mét thế giới (cả hai trục — không méo độ dốc) */
const U = 1.35;
const Y0 = 3;
const wx = (x: number) => x * U;
const wy = (y: number) => y * U + Y0;
const RAIL_Z = 0;

export interface Frame {
  wx: (x: number) => number;
  wy: (y: number) => number;
  /** toạ độ thế giới → toán */
  mx: (X: number) => number;
  my: (Y: number) => number;
}
const LEVEL_FRAME: Frame = { wx, wy, mx: (X) => X / U, my: (Y) => (Y - Y0) / U };

/** Khoảng màn hình bị HUD chiếm (px) — máy quay chừa ra để đường ray không nằm dưới chip / thanh nút */
export function hudInsets(w: number, h: number) {
  if (w < 640 && h > w) return { top: 112, bottom: 176, side: 8 };
  if (h < 500) return { top: 58, bottom: 72, side: 8 };
  return { top: 76, bottom: 96, side: 16 };
}

const TAN = Math.tan(THREE.MathUtils.degToRad(22.5));
/** Máy quay nhìn thẳng (gần như trực giao) vừa khung [x0; x1] × [y0; y1] (thế giới), theo dõi người lướt nhẹ khi chạy */
function useFitCamera(box: { x0: number; x1: number; y0: number; y1: number }, follow: React.MutableRefObject<THREE.Vector3 | null>, extraBottom = 0) {
  const { camera, size } = useThree();
  const cur = useRef<{ pos: THREE.Vector3; look: THREE.Vector3 } | null>(null);
  useFrame((_, rawDt) => {
    const ins = { ...hudInsets(size.width, size.height) };
    // bài neo trên điện thoại dọc: tấm dưới cao hơn thanh nút
    if (extraBottom && size.width < 640 && size.height > size.width) ins.bottom += extraBottom;
    const effH = Math.max(120, size.height - ins.top - ins.bottom);
    const effW = Math.max(120, size.width - 2 * ins.side);
    const aspect = size.width / size.height;
    const bw = box.x1 - box.x0;
    const bh = box.y1 - box.y0;
    // chiều cao nhìn thấy cần có (thế giới) để khung vừa vùng không bị che
    const visH = Math.max(bh * (size.height / effH), (bw / aspect) * (size.width / effW));
    let D = visH / (2 * TAN);
    const cx = (box.x0 + box.x1) / 2;
    let cy = (box.y0 + box.y1) / 2 + ((ins.top - ins.bottom) / 2 / size.height) * visH;
    let lx = cx;
    const f0 = follow.current;
    if (f0 && !fxReducedMotion()) {
      // khi chạy: nhích 30 % về phía người lướt, gần thêm 12 %
      lx = cx + (f0.x - cx) * 0.3;
      cy = cy + (f0.y - (box.y0 + box.y1) / 2) * 0.25;
      D *= 0.88;
    }
    const pos = new THREE.Vector3(lx, cy + D * 0.06, D);
    const look = new THREE.Vector3(lx, cy, 0);
    if (!cur.current) cur.current = { pos, look };
    else {
      const k = Math.min(1, rawDt * 3.2);
      cur.current.pos.lerp(pos, k);
      cur.current.look.lerp(look, k);
    }
    camera.position.copy(cur.current.pos);
    camera.lookAt(cur.current.look);
  });
}

/** DEV: toạ độ toán → điểm ảnh trên màn (script kiểm thử trình duyệt kéo tay cầm / chạm đường ray) */
function DevProject({ fr }: { fr: Frame }) {
  const { camera, size } = useThree();
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const w = window as unknown as Record<string, unknown>;
    w.__fvScreen = (x: number, y: number) => {
      const v = new THREE.Vector3(fr.wx(x), fr.wy(y), RAIL_Z).project(camera);
      return [Math.round(((v.x + 1) / 2) * size.width), Math.round(((1 - v.y) / 2) * size.height)];
    };
  }, [camera, size, fr]);
  return null;
}

// ───────────── Đất + đường ray ─────────────

const GRASS = new THREE.Color("#7cc46a");
const GRASS_DK = new THREE.Color("#4f9a5c");
const EARTH = [new THREE.Color("#b88c5e"), new THREE.Color("#a0744c"), new THREE.Color("#c79d6b"), new THREE.Color("#8d6a4f")];
const UPC = new THREE.Color("#3ee08f");
const DNC = new THREE.Color("#ff6f8a");

/** Khối đất có mặt cắt là đồ thị: mặt trước (cỏ → đất phân tầng) + mặt trên (cỏ) — dựng lại khi đổi tay cầm */
function landGeometry(fn: (x: number) => number, x0: number, x1: number, bottom: number, top: number, fr: Frame, slope?: (x: number) => number) {
  const N = 140;
  const zF = 1.0;
  const zB = -1.4;
  const rows = 4; // mặt trước: đỉnh, dưới dải cỏ, giữa, đáy; mặt trên: 2 hàng
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const tmp = new THREE.Color();
  for (let i = 0; i <= N; i++) {
    const x = x0 + ((x1 - x0) * i) / N;
    const y = Math.min(top, Math.max(bottom + 0.05, fn(x)));
    const X = fr.wx(x);
    const Yt = fr.wy(y);
    const Yb = fr.wy(bottom);
    const band = Math.min(0.28 * U, (Yt - Yb) * 0.4);
    const ys = [Yt, Yt - band, (Yt - band + Yb) / 2, Yb];
    for (let r = 0; r < rows; r++) {
      pos.push(X, ys[r], zF);
      if (r === 0) tmp.copy(GRASS);
      else if (r === 1) tmp.copy(GRASS_DK).lerp(EARTH[0], 0.6);
      else tmp.copy(r === 2 ? EARTH[2] : EARTH[3]);
      col.push(tmp.r, tmp.g, tmp.b);
    }
    // mặt trên (cỏ; Cảm Biến Leo: xanh / hồng theo dấu f′)
    const s = slope?.(x);
    tmp.copy(GRASS);
    if (s !== undefined) tmp.lerp(s > 1e-6 ? UPC : s < -1e-6 ? DNC : GRASS, 0.55);
    pos.push(X, Yt, zF, X, Yt, zB);
    col.push(tmp.r, tmp.g, tmp.b, tmp.r * 0.85, tmp.g * 0.85, tmp.b * 0.85);
  }
  const stride = rows + 2;
  for (let i = 0; i < N; i++) {
    const a = i * stride;
    const b = (i + 1) * stride;
    for (let r = 0; r < rows - 1; r++) idx.push(a + r, a + r + 1, b + r, b + r, a + r + 1, b + r + 1);
    const t = rows;
    idx.push(a + t, b + t, a + t + 1, a + t + 1, b + t, b + t + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function railGeometry(fn: (x: number) => number, x0: number, x1: number, fr: Frame, color: (x: number) => THREE.Color, clampY: [number, number]) {
  const pts: THREE.Vector3[] = [];
  const N = 160;
  for (let i = 0; i <= N; i++) {
    const x = x0 + ((x1 - x0) * i) / N;
    pts.push(new THREE.Vector3(fr.wx(x), fr.wy(Math.min(clampY[1], Math.max(clampY[0], fn(x)))) + 0.04, RAIL_Z));
  }
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 320, 0.075, 8, false);
  const p = geo.attributes.position;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = color(fr.mx(p.getX(i)));
    c[i * 3] = k.r;
    c[i * 3 + 1] = k.g;
    c[i * 3 + 2] = k.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return geo;
}

const GOLD = new THREE.Color("#ffd27a");
const BAD = new THREE.Color("#ff4d6d");

function Terrain({ fn, slope, x0, x1, bottom, top, fr, ceil, floor, sense, onRail }: { fn: (x: number) => number; slope: (x: number) => number; x0: number; x1: number; bottom: number; top: number; fr: Frame; ceil: number; floor: number; sense: boolean; onRail?: (e: ThreeEvent<MouseEvent>) => void }) {
  const land = useMemo(() => landGeometry(fn, x0, x1, bottom, top, fr, sense ? slope : undefined), [fn, slope, x0, x1, bottom, top, fr, sense]);
  const rail = useMemo(
    () =>
      railGeometry(fn, x0, x1, fr, (x) => {
        const y = fn(x);
        if (y > ceil || y < floor) return BAD;
        if (!sense) return GOLD;
        const s = slope(x);
        return s > 1e-6 ? UPC : s < -1e-6 ? DNC : GOLD;
      }, [bottom, top]),
    [fn, slope, x0, x1, fr, ceil, floor, sense, bottom, top],
  );
  useEffect(() => () => land.dispose(), [land]);
  useEffect(() => () => rail.dispose(), [rail]);
  return (
    <group>
      <mesh geometry={land} receiveShadow onClick={onRail}>
        <meshToonMaterial vertexColors gradientMap={GRADIENT} />
      </mesh>
      <mesh geometry={rail} onClick={onRail}>
        <meshToonMaterial vertexColors emissive="#3a2a00" emissiveIntensity={0.3} gradientMap={GRADIENT} />
        <Outlines thickness={0.025} color="#2b2d42" />
      </mesh>
    </group>
  );
}

/** Phần đồ thị ngoài đoạn (mờ, đứt nét) — tay cầm có thể nằm ngoài đoạn */
function GhostCurve({ k, lv }: { k: Cubic; lv: Level }) {
  const segs = useMemo(() => {
    const out: [number, number, number][][] = [];
    for (const [a, b] of [
      [-5.6, lv.xa],
      [lv.xb, 5.6],
    ]) {
      if (b - a < 0.05) continue;
      let cur: [number, number, number][] = [];
      for (let i = 0; i <= 40; i++) {
        const x = a + ((b - a) * i) / 40;
        const y = f(k, x);
        if (y > Math.min(lv.ceil, 7) + 1.5 || y < lv.floor - 1) {
          if (cur.length > 1) out.push(cur);
          cur = [];
          continue;
        }
        cur.push([wx(x), wy(y), RAIL_Z]);
      }
      if (cur.length > 1) out.push(cur);
    }
    return out;
  }, [k, lv]);
  return (
    <>
      {segs.map((p, i) => (
        <Line key={i} points={p} color="#fff3d0" lineWidth={1.6} dashed dashSize={0.18} gapSize={0.14} transparent opacity={0.55} />
      ))}
    </>
  );
}

// ───────────── Đồ vật của màn ─────────────

const KIND_COL = { max: "#ffb35c", min: "#5ad1a8", flat: "#b89cff" } as const;

function Handle({ id, lv, k }: { id: HandleId; lv: Level; k: Cubic }) {
  const p = useValley((s) => s.handles[id]);
  const other = useValley((s) => s.handles[id === "A" ? "B" : "A"]);
  const sel = useValley((s) => s.sel === id || s.dragging === id);
  const running = useValley((s) => !!s.run);
  const lang = useWorld((s) => s.lang);
  const locked = !!lv.lock?.includes(id);
  const kind = handleKinds(id === "A" ? { A: p, B: other } : { A: other, B: p })[id === "A" ? "A" : "B"];
  const merged = Math.abs(p.x - other.x) < 1e-9;
  const hitRef = useRef<THREE.Mesh>(null);
  // vùng chạm ≈ 52 px đường kính, theo khoảng cách máy quay
  useFrame(({ camera, size }) => {
    const r = Math.max(0.45, ((2 * Math.max(1, camera.position.z) * TAN) / size.height) * 26);
    hitRef.current?.scale.setScalar(r);
  });
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, 1), -RAIL_Z), []);
  const hitP = useMemo(() => new THREE.Vector3(), []);
  if (merged && id === "B") return null;
  const vi = lang === "vi";
  const name = kind === "max" ? (vi ? "CĐ" : "max") : kind === "min" ? (vi ? "CT" : "min") : vi ? "thềm" : "flat";
  const num = (n: number) => (vi ? String(n).replace(".", ",").replace("-", "−") : String(n).replace("-", "−"));
  const col = locked ? "#c8c8d8" : KIND_COL[kind];
  const X = wx(p.x);
  const Y = wy(f(k, p.x));
  const drag = (e: ThreeEvent<PointerEvent>) => {
    if (!e.ray.intersectPlane(plane, hitP)) return;
    moveHandle(id, { x: LEVEL_FRAME.mx(hitP.x), y: LEVEL_FRAME.my(hitP.y) });
  };
  return (
    <group position={[X, Y, RAIL_Z + 0.05]}>
      {/* tiếp tuyến nằm ngang (f′ = 0) */}
      <mesh>
        <boxGeometry args={[1.5, 0.035, 0.035]} />
        <meshBasicMaterial color={col} transparent opacity={0.85} />
      </mesh>
      <mesh>
        <sphereGeometry args={[sel ? 0.27 : 0.22, 20, 14]} />
        <meshToonMaterial color={col} emissive={col} emissiveIntensity={sel ? 0.9 : 0.45} gradientMap={GRADIENT} />
        <Outlines thickness={0.03} color="#1d1f35" />
      </mesh>
      {sel && <MagicCircle radius={0.62} vertical intensity={0.8} spin={0.6} color={col} />}
      {!locked && !running && (
        <mesh
          ref={hitRef}
          visible={false}
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.target as unknown as Element).setPointerCapture?.(e.pointerId);
            useValley.setState({ dragging: id, sel: id });
            sfx.click();
          }}
          onPointerMove={(e) => {
            if (useValley.getState().dragging !== id) return;
            e.stopPropagation();
            drag(e);
          }}
          onPointerUp={(e) => {
            (e.target as unknown as Element).releasePointerCapture?.(e.pointerId);
            if (useValley.getState().dragging === id) useValley.setState({ dragging: null });
          }}
          onPointerOver={() => (document.body.style.cursor = "grab")}
          onPointerOut={() => (document.body.style.cursor = "")}
        >
          <sphereGeometry args={[1, 12, 8]} />
        </mesh>
      )}
      <Label3D
        text={`${locked ? "🔒 " : ""}${name} (${num(p.x)}; ${num(p.y)})`}
        position={[0, kind === "min" ? -0.62 : 0.62, 0]}
        variant="small"
        scale={0.95}
        maxDist={400}
      />
    </group>
  );
}

function Gem3D({ i, lv, k }: { i: number; lv: Level; k: Cubic }) {
  const g = lv.gems[i];
  const ref = useRef<THREE.Group>(null);
  const running = useValley((s) => !!s.run);
  const col = g.kind === "up" ? "#3ee08f" : g.kind === "down" ? "#ff6f8a" : "#ffd27a";
  useFrame((st) => {
    if (!ref.current) return;
    const rm = fxReducedMotion();
    ref.current.rotation.y = rm ? 0.6 : st.clock.elapsedTime * 1.2;
    ref.current.position.y = wy(g.y) + (rm ? 0 : Math.sin(st.clock.elapsedTime * 2 + i) * 0.06);
    // đã nhặt (theo thời gian phát lại) → ẩn
    const r = useValley.getState().run;
    const ev = r?.result.events.find((e) => e.kind === "gem" && e.i === i);
    ref.current.visible = !(r && ev && ev.t <= playTime(r.result, (performance.now() - r.t0) / 1000));
  });
  const railY = f(k, g.x);
  const off = Math.abs(railY - g.y) > 0.36;
  return (
    <group>
      <group ref={ref} position={[wx(g.x), wy(g.y), RAIL_Z]}>
        <mesh>
          <octahedronGeometry args={[0.24, 0]} />
          <meshToonMaterial color={col} emissive={col} emissiveIntensity={0.7} gradientMap={GRADIENT} />
          <Outlines thickness={0.025} color="#1d1f35" />
        </mesh>
        {g.kind && (
          <mesh position={[0.38, 0, 0]} rotation={[0, 0, g.kind === "up" ? Math.PI / 4 : -Math.PI / 4 - Math.PI / 2]}>
            <coneGeometry args={[0.1, 0.24, 10]} />
            <meshBasicMaterial color={col} />
          </mesh>
        )}
      </group>
      {/* khoảng cách tới đường ray (đọc được: "thấp hơn ngọc 0,8") */}
      {off && !running && <Line points={[[wx(g.x), wy(g.y), RAIL_Z], [wx(g.x), wy(Math.max(lv.floor - 0.5, Math.min(lv.ceil + 0.5, railY))), RAIL_Z]]} color={col} lineWidth={1.4} dashed dashSize={0.1} gapSize={0.08} transparent opacity={0.7} />}
    </group>
  );
}

function Nest({ x, k }: { x: number; k: Cubic }) {
  const X = wx(x);
  const Y = wy(f(k, x));
  return (
    <group>
      <group position={[X, Y + 0.08, RAIL_Z]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.42, 0.13, 8, 20]} />
          <meshToonMaterial color="#9b6b3f" gradientMap={GRADIENT} />
          <Outlines thickness={0.02} color="#3b2a1c" />
        </mesh>
        {[-0.14, 0.12].map((dx, i) => (
          <mesh key={i} position={[dx, 0.08, i ? 0.06 : -0.05]} scale={[1, 1.25, 1]}>
            <sphereGeometry args={[0.1, 12, 8]} />
            <meshToonMaterial color="#fff6e0" gradientMap={GRADIENT} />
          </mesh>
        ))}
      </group>
      {/* cột sáng đánh dấu hoành độ của tổ */}
      <mesh position={[X, wy(0.5), -0.6]}>
        <cylinderGeometry args={[0.05, 0.05, 14 * U, 8, 1, true]} />
        <meshBasicMaterial color="#ffe9a8" transparent opacity={0.22} depthWrite={false} />
      </mesh>
    </group>
  );
}

function Flag({ x, k }: { x: number; k: Cubic }) {
  const cloth = useRef<THREE.Mesh>(null);
  useFrame((st) => {
    if (cloth.current) cloth.current.rotation.y = fxReducedMotion() ? 0 : Math.sin(st.clock.elapsedTime * 2.4) * 0.25;
  });
  return (
    <group position={[wx(x), wy(f(k, x)), RAIL_Z - 0.3]}>
      <mesh position={[0, 0.9, 0]}>
        <cylinderGeometry args={[0.035, 0.035, 1.8, 8]} />
        <meshToonMaterial color="#f3efe6" gradientMap={GRADIENT} />
      </mesh>
      <mesh ref={cloth} position={[0.32, 1.55, 0]}>
        <planeGeometry args={[0.62, 0.38]} />
        <meshToonMaterial color="#ff6b6b" side={THREE.DoubleSide} gradientMap={GRADIENT} />
      </mesh>
      <MagicCircle radius={0.6} position={[0, 0.03, 0.3]} intensity={0.7} />
    </group>
  );
}

function StartPad({ x, k }: { x: number; k: Cubic }) {
  return (
    <group position={[wx(x), wy(f(k, x)), RAIL_Z]}>
      <mesh position={[-0.35, -0.12, 0]}>
        <boxGeometry args={[0.9, 0.22, 1.6]} />
        <meshToonMaterial color="#6a7bd8" gradientMap={GRADIENT} />
        <Outlines thickness={0.02} color="#1d1f35" />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[-0.55 + i * 0.22, 0.01, 0.55]} rotation={[-Math.PI / 2, 0, -Math.PI / 2]}>
          <coneGeometry args={[0.08, 0.16, 3]} />
          <meshBasicMaterial color="#bfe8ff" />
        </mesh>
      ))}
    </group>
  );
}

/** Mây gai (trần) — chóp gai một lệnh vẽ */
function Thorns({ lv }: { lv: Level }) {
  const n = Math.round((lv.xb - lv.xa + 2) / 0.34);
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const x = lv.xa - 1 + (i + 0.5) * 0.34;
      const h = 0.35 + ((i * 37) % 5) * 0.05;
      o.position.set(wx(x), wy(lv.ceil) + 0.3 * U - h / 2, (i % 2) * 0.3 - 0.15);
      o.rotation.set(Math.PI, 0, 0);
      o.scale.set(1, h / 0.4, 1);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  }, [lv, n]);
  const w = (lv.xb - lv.xa + 2) * U;
  return (
    <group>
      <instancedMesh ref={ref} args={[undefined, undefined, n]}>
        <coneGeometry args={[0.11, 0.4, 5]} />
        <meshToonMaterial color="#5b3f7a" gradientMap={GRADIENT} />
      </instancedMesh>
      <mesh position={[wx((lv.xa + lv.xb) / 2), wy(lv.ceil) + 0.5 * U, 0]}>
        <boxGeometry args={[w, 0.5 * U, 1.4]} />
        <meshToonMaterial color="#8a77b8" gradientMap={GRADIENT} />
      </mesh>
      <Line points={[[wx(lv.xa - 1), wy(lv.ceil), 0.75], [wx(lv.xb + 1), wy(lv.ceil), 0.75]]} color="#c9a2ff" lineWidth={1.5} dashed dashSize={0.2} gapSize={0.12} />
    </group>
  );
}

function Water({ lv }: { lv: Level }) {
  const w = (lv.xb - lv.xa + 2.4) * U;
  return (
    <group position={[wx((lv.xa + lv.xb) / 2), wy(lv.floor), 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[w, 3.4]} />
        <meshToonMaterial color="#4fa7d8" transparent opacity={0.78} gradientMap={GRADIENT} />
      </mesh>
      <mesh position={[0, -0.6, 1.7]}>
        <planeGeometry args={[w, 1.2]} />
        <meshToonMaterial color="#3a86c0" transparent opacity={0.7} gradientMap={GRADIENT} />
      </mesh>
      <Line points={[[-w / 2, 0.02, 1.68], [w / 2, 0.02, 1.68]]} color="#e6f7ff" lineWidth={2} />
    </group>
  );
}

function FlatGate({ x, k }: { x: number; k: Cubic }) {
  const open = Math.abs(fp(k, x)) < 1e-6;
  const col = open ? "#5ad1a8" : "#ff6f8a";
  const Y = wy(f(k, x));
  return (
    <group position={[wx(x), Y, RAIL_Z]}>
      {[-0.75, 0.75].map((z) => (
        <mesh key={z} position={[0, 0.8, z]}>
          <boxGeometry args={[0.12, 1.6, 0.12]} />
          <meshToonMaterial color="#e9e4f5" gradientMap={GRADIENT} />
          <Outlines thickness={0.02} color="#1d1f35" />
        </mesh>
      ))}
      <mesh position={[0, 1.65, 0]}>
        <boxGeometry args={[0.16, 0.14, 1.7]} />
        <meshToonMaterial color={col} emissive={col} emissiveIntensity={0.5} gradientMap={GRADIENT} />
      </mesh>
      {!open && (
        <mesh position={[0, 0.55, 0]}>
          <boxGeometry args={[0.08, 0.08, 1.5]} />
          <meshToonMaterial color={col} emissive={col} emissiveIntensity={0.6} gradientMap={GRADIENT} />
        </mesh>
      )}
      <Label3D text={open ? "f′ = 0 ✓" : "f′ = 0 ?"} position={[0, 2.05, 0]} variant="small" maxDist={400} />
    </group>
  );
}

// ───────────── Người lướt ─────────────

function Rider({ lv, k, follow }: { lv: Level; k: Cubic; follow: React.MutableRefObject<THREE.Vector3 | null> }) {
  const g = useRef<THREE.Group>(null);
  const arrow = useRef<THREE.Group>(null);
  const label = useRef<HTMLDivElement | null>(null);
  const trailPts = useRef<number[]>([]);
  const evIdx = useRef(0);
  const lastDir = useRef(1);
  const avatar = useWorld((s) => s.avatar);
  const run = useValley((s) => s.run);
  const moving = !!run && !run.done;
  useEffect(() => {
    evIdx.current = 0;
    trailPts.current = [];
  }, [run?.t0]);
  const trailLine = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(32 * 3), 3));
    geo.setDrawRange(0, 0);
    return new THREE.Line(geo, new THREE.LineBasicMaterial({ color: "#bfefff", transparent: true, opacity: 0.75 }));
  }, []);
  useEffect(() => () => {
    trailLine.geometry.dispose();
    (trailLine.material as THREE.Material).dispose();
  }, [trailLine]);
  useFrame(() => {
    const s = useValley.getState();
    const r = s.run;
    let x = lv.xa;
    let v = 0;
    if (r) {
      const real = (performance.now() - r.t0) / 1000;
      const t = Math.min(r.result.duration, playTime(r.result, real * timeScale()));
      const at = traceAt(r.result.trace, t);
      x = at.x;
      v = at.v;
      // sự kiện theo thời gian (ngọc, quay đầu)
      const evs = r.result.events;
      while (evIdx.current < evs.length && evs[evIdx.current].t <= t) {
        const e = evs[evIdx.current++];
        if (e.kind === "gem") {
          const gem = lv.gems[e.i ?? 0];
          const w = useWorld.getState();
          w.burst([wx(gem.x), wy(gem.y), RAIL_Z], gem.kind === "up" ? "#3ee08f" : gem.kind === "down" ? "#ff6f8a" : "#ffd27a", 50);
          sfx.chime(evIdx.current);
        } else if (e.kind === "gem-miss") sfx.miss();
        else if (e.kind === "gate") sfx.circle();
      }
      if (!r.done && real >= playLength(r.result)) {
        finishRun();
        // tới cờ / nằm yên trong tổ: hạt mềm (không chớp sáng)
        if (r.result.ok) {
          const w = useWorld.getState();
          const px = wx(r.result.rest ?? lv.xb);
          const py = wy(f(k, r.result.rest ?? lv.xb)) + 0.6;
          w.burst([px, py, RAIL_Z], "#ffd27a", 90);
          w.burst([px, py, RAIL_Z], "#8be0ff", 60);
          if (!fxReducedMotion()) w.addShake(0.15);
        }
      }
    }
    if (Math.abs(v) > 0.05) lastDir.current = Math.sign(v);
    const y = f(k, x);
    const s1 = fp(k, x);
    const ang = Math.atan(s1);
    const X = wx(x);
    const Y = wy(y);
    if (g.current) {
      g.current.position.set(X, Y + 0.06, RAIL_Z);
      g.current.rotation.set(0, 0, ang);
    }
    const inner = g.current?.children[0];
    if (inner) inner.rotation.set(0, lastDir.current > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
    if (arrow.current) {
      arrow.current.position.set(X, Y, RAIL_Z + 0.45);
      arrow.current.rotation.set(0, 0, ang);
    }
    if (label.current) {
      const vi = useWorld.getState().lang === "vi";
      const fx = (n: number) => (vi ? n.toFixed(2).replace(".", ",") : n.toFixed(2)).replace("-", "−");
      label.current.textContent = `f′(${fx(x)}) = ${fx(s1)}`;
      label.current.style.background = Math.abs(s1) < 0.05 ? "rgba(255,210,90,.95)" : s1 > 0 ? "rgba(46,190,120,.92)" : "rgba(235,80,110,.92)";
    }
    // vệt sau ván (32 điểm gần nhất)
    const tp = trailPts.current;
    if (r && !r.done && !fxReducedMotion()) {
      tp.push(X, Y + 0.1, RAIL_Z + 0.1);
      if (tp.length > 96) tp.splice(0, 3);
    } else if (!r) tp.length = 0;
    const attr = trailLine.geometry.getAttribute("position") as THREE.BufferAttribute;
    (attr.array as Float32Array).set(tp);
    attr.needsUpdate = true;
    trailLine.geometry.setDrawRange(0, tp.length / 3);
    follow.current = r && !r.done ? new THREE.Vector3(X, Y, 0) : null;
  });
  return (
    <>
      <group ref={g}>
        <group>
          <Avatar url={AVATAR_BY_ID[avatar] ? worldAsset(AVATAR_BY_ID[avatar].file) : undefined} pose={moving ? "stance" : run?.done && run.result.ok ? "cheer" : "idle"} speed={0} />
          <mesh position={[0, 0.02, 0]}>
            <boxGeometry args={[0.5, 0.06, 1.2]} />
            <meshToonMaterial color="#9fe6ff" emissive="#2a9fd6" emissiveIntensity={0.8} gradientMap={GRADIENT} />
          </mesh>
        </group>
      </group>
      <primitive object={trailLine} />
      <group ref={arrow} visible={moving}>
        <mesh>
          <boxGeometry args={[2.2, 0.05, 0.05]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.85} />
        </mesh>
        <mesh position={[1.15, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
          <coneGeometry args={[0.1, 0.22, 10]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
      </group>
      {moving && <RiderLabel onEl={(el) => (label.current = el)} at={arrow} />}
    </>
  );
}

/** Nhãn f′ bám mũi tên tiếp tuyến (chỉ khi đang chạy) */
function RiderLabel({ onEl, at }: { onEl: (el: HTMLDivElement) => void; at: React.RefObject<THREE.Group | null> }) {
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    if (g.current && at.current) g.current.position.set(at.current.position.x, at.current.position.y + 2.3, at.current.position.z);
  });
  return (
    <group ref={g}>
      <Label3D variant="math" onEl={onEl} maxDist={400} scale={0.9} />
    </group>
  );
}

/** Kết quả: dấu ✕ tại chỗ hỏng, vạch nhỏ ở các điểm quay đầu */
function RunMarks({ k }: { k: Cubic }) {
  const run = useValley((s) => s.run);
  if (!run || !run.done) return null;
  const r = run.result;
  const turns = r.events.filter((e) => e.kind === "turn").slice(0, 4);
  return (
    <group>
      {turns.map((e, i) => (
        <mesh key={i} position={[wx(e.x), wy(f(k, e.x)) + 0.35, RAIL_Z]}>
          <boxGeometry args={[0.05, 0.5, 0.05]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.8} />
        </mesh>
      ))}
      {r.fail && (
        <group position={[wx(r.fail.x), wy(Math.max(-6, Math.min(8, f(k, r.fail.x)))) + 0.2, RAIL_Z + 0.2]}>
          {[1, -1].map((s) => (
            <mesh key={s} rotation={[0, 0, (s * Math.PI) / 4]}>
              <boxGeometry args={[0.7, 0.1, 0.1]} />
              <meshBasicMaterial color="#ff4d6d" />
            </mesh>
          ))}
          <mesh rotation={[0, 0, 0]}>
            <torusGeometry args={[0.55, 0.035, 8, 32]} />
            <meshBasicMaterial color="#ff4d6d" transparent opacity={0.8} />
          </mesh>
        </group>
      )}
    </group>
  );
}

function EnergyLine({ lv, k }: { lv: Level; k: Cubic }) {
  const E = energyLine(lv, k);
  const lang = useWorld((s) => s.lang);
  if (E > Math.min(lv.ceil, 7.5)) return null;
  return (
    <group>
      <Line points={[[wx(lv.xa - 0.6), wy(E), RAIL_Z - 0.2], [wx(lv.xb + 0.6), wy(E), RAIL_Z - 0.2]]} color="#9fe6ff" lineWidth={1.4} dashed dashSize={0.16} gapSize={0.12} transparent opacity={0.8} />
      <Label3D text={lang === "vi" ? "mức đà" : "energy"} position={[wx(lv.xb + 0.6), wy(E) + 0.28, RAIL_Z]} variant="small" scale={0.8} maxDist={400} />
    </group>
  );
}

function LevelScene() {
  const level = useValley((s) => s.level);
  const handles = useValley((s) => s.handles);
  const abilities = useWorld((s) => s.state.abilities);
  const lv = LEVELS[level];
  const k = useMemo(() => cubicFromHandles(handles, lv.merge) ?? { a: 0, b: 0, c: 0, d: 0 }, [handles, lv.merge]);
  const fn = useMemo(() => (x: number) => f(k, x), [k]);
  const sl = useMemo(() => (x: number) => fp(k, x), [k]);
  const follow = useRef<THREE.Vector3 | null>(null);
  const top = Math.min(lv.ceil, 7.5) + 0.8;
  const box = useMemo(
    () => ({ x0: wx(lv.xa - 0.9), x1: wx(lv.xb + 0.9), y0: wy(lv.floor - 0.4), y1: wy(Math.min(lv.ceil, 6.5) + (lv.ceil < 6 ? 0.9 : 0.4)) }),
    [lv],
  );
  useFitCamera(box, follow);
  return (
    <group>
      <Terrain fn={fn} slope={sl} x0={lv.xa} x1={lv.xb} bottom={lv.floor - 1.2} top={top} fr={LEVEL_FRAME} ceil={lv.ceil} floor={lv.floor} sense={abilities.includes("sense")} />
      <GhostCurve k={k} lv={lv} />
      <StartPad x={lv.xa} k={k} />
      {lv.win.kind === "reach" ? <Flag x={lv.xb} k={k} /> : <Nest x={lv.win.x} k={k} />}
      {lv.gems.map((_, i) => (
        <Gem3D key={`${lv.id}-${i}`} i={i} lv={lv} k={k} />
      ))}
      {lv.ceil < 6 && <Thorns lv={lv} />}
      <Water lv={lv} />
      {lv.flatGate !== undefined && <FlatGate x={lv.flatGate} k={k} />}
      <EnergyLine lv={lv} k={k} />
      <Handle id="A" lv={lv} k={k} />
      <Handle id="B" lv={lv} k={k} />
      <RunMarks k={k} />
      <Rider lv={lv} k={k} follow={follow} />
      <DevProject fr={LEVEL_FRAME} />
    </group>
  );
}

// ───────────── Bài xác nhận "neo" (đề của máy chủ) ─────────────

function ChallengeScene({ k }: { k: Cubic }) {
  const { xMin, xMax } = useValley((s) => s.chRange);
  // khung riêng: x giữ tỉ lệ, y co cho vừa (đề có thể rất cao)
  const fr = useMemo<Frame>(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i <= 200; i++) {
      const y = f(k, xMin + ((xMax - xMin) * i) / 200);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    const sy = Math.min(U, (8 * U) / Math.max(1, hi - lo));
    const mid = (lo + hi) / 2;
    return { wx: (x) => x * U, wy: (y) => (y - mid) * sy + Y0 + 1.5, mx: (X) => X / U, my: (Y) => (Y - Y0 - 1.5) / sy + mid };
  }, [k, xMin, xMax]);
  const fn = useMemo(() => (x: number) => f(k, x), [k]);
  const sl = useMemo(() => (x: number) => fp(k, x), [k]);
  const follow = useRef<THREE.Vector3 | null>(null);
  const box = useMemo(() => ({ x0: fr.wx(xMin - 0.6), x1: fr.wx(xMax + 0.6), y0: Y0 + 1.5 - 4.8 * U, y1: Y0 + 1.5 + 4.6 * U }), [fr, xMin, xMax]);
  useFitCamera(box, follow, 90);
  const anchors = useWorld((s) => s.anchors);
  const cursor = useRef<THREE.Group>(null);
  useFrame((_, rawDt) => {
    const s = useWorld.getState();
    const dt = Math.min(0.05, rawDt);
    if (Math.abs(s.input.x) > 0.05) {
      const x = Math.max(xMin, Math.min(xMax, s.valleyX + s.input.x * 2.2 * dt));
      useWorld.setState({ valleyX: x });
    }
    if (cursor.current) cursor.current.position.set(fr.wx(s.valleyX), fr.wy(f(k, s.valleyX)) + 0.5, RAIL_Z);
  });
  const lo = Y0 + 1.5 - 6 * U;
  return (
    <group>
      <Terrain
        fn={fn}
        slope={sl}
        x0={xMin}
        x1={xMax}
        bottom={fr.my(lo)}
        top={fr.my(lo + 30)}
        fr={fr}
        ceil={Infinity}
        floor={-Infinity}
        sense={false}
        onRail={(e) => {
          e.stopPropagation();
          const x = Math.round(fr.mx(e.point.x) * 4) / 4;
          useWorld.setState((w) => ({ anchors: [...w.anchors, x], valleyX: x }));
          sfx.circle();
        }}
      />
      <DevProject fr={fr} />
      <group ref={cursor}>
        <mesh rotation={[0, 0, Math.PI]}>
          <coneGeometry args={[0.14, 0.3, 4]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
      </group>
      {anchors.map((x, i) => (
        <group key={i} position={[fr.wx(x), fr.wy(f(k, x)), RAIL_Z]}>
          <mesh position={[0, 0.5, 0]}>
            <coneGeometry args={[0.16, 0.5, 4]} />
            <meshToonMaterial color="#ffd27a" emissive="#ff9d00" emissiveIntensity={0.6} gradientMap={GRADIENT} />
          </mesh>
          <MagicCircle radius={0.5} position={[0, 0.02, 0]} intensity={0.9} />
        </group>
      ))}
    </group>
  );
}

export function Valley() {
  const challengeCubic = useWorld((s) => s.challengeCubic);
  return (
    <group>
      <ValleyGround />
      {challengeCubic ? <ChallengeScene k={challengeCubic} /> : <LevelScene />}
    </group>
  );
}

/** nhiễu giá trị 1D tất định (dãy núi) */
function n1(x: number) {
  const i = Math.floor(x);
  const f = x - i;
  const h = (k: number) => {
    const s = Math.sin(k * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}
/** sống núi kiểu "ridged" (đỉnh sắc, sườn thoải) */
function ridge(x: number, seed: number) {
  let s = 0;
  let a = 0.55;
  let fr = 0.045;
  for (let o = 0; o < 4; o++) {
    s += a * (1 - Math.abs(n1(x * fr + seed + o * 17.3) * 2 - 1));
    a *= 0.5;
    fr *= 2.1;
  }
  return s;
}
/**
 * Một dãy núi: lưới độ cao x ∈ [−80, 80], sâu `depth` sau zFront; đỉnh theo ridge(x), mặt cắt dọc z hình chuông lệch.
 * Thay 14 chóp nón 7 cạnh (14 lệnh vẽ, nhìn như hình học trẻ con) bằng 2 lưới (2 lệnh vẽ).
 */
function rangeGeometry(zFront: number, depth: number, peak: number, seed: number) {
  const NX = 110;
  const NZ = 10;
  const pos = new Float32Array((NX + 1) * (NZ + 1) * 3);
  for (let j = 0; j <= NZ; j++)
    for (let i = 0; i <= NX; i++) {
      const x = -80 + (160 * i) / NX;
      const t = j / NZ;
      const prof = Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.25)), 1.6);
      const h = peak * (0.35 + ridge(x, seed)) * prof + (n1(x * 0.6 + j * 3.1 + seed) - 0.5) * 0.8 * prof;
      const k = (j * (NX + 1) + i) * 3;
      pos[k] = x;
      pos[k + 1] = -3 + Math.max(0, h);
      pos[k + 2] = zFront - t * depth;
    }
  const idx: number[] = [];
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i;
      idx.push(a, a + 1, a + NX + 1, a + 1, a + NX + 2, a + NX + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** núi: chân tối lạnh → đỉnh sáng ấm, sườn dốc thành đá, tuyết trên đỉnh xa, phối cảnh khí quyển theo lớp (hoà vào màu trời) */
function rangeMaterial(o: { foot: string; top: string; rock: string; snow: number; haze: number; hazeCol: string; peakY: number }) {
  const m = new THREE.MeshToonMaterial({ color: "#ffffff", gradientMap: GRADIENT });
  const c = (h: string) => {
    const k = new THREE.Color(h);
    return `vec3(${k.r.toFixed(4)}, ${k.g.toFixed(4)}, ${k.b.toFixed(4)})`;
  };
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vRW; varying vec3 vRN;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvRW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvRN = normalize(mat3(modelMatrix) * objectNormal);");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vRW; varying vec3 vRN;
float rH(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float rN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rH(i), rH(i + vec2(1.0, 0.0)), f.x), mix(rH(i + vec2(0.0, 1.0)), rH(i + vec2(1.0, 1.0)), f.x), f.y); }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  float hy = clamp((vRW.y + 3.0) / ${o.peakY.toFixed(1)}, 0.0, 1.0);
  // nhiễu theo (x, cao độ) — mặt núi gần như đứng nên lấy mẫu theo xz sẽ thành sọc dọc
  vec2 q = vec2(vRW.x + vRW.z * 0.3, vRW.y * 1.6 + vRW.z * 0.2);
  float nz = rN(q * vec2(0.35, 0.5)) * 0.6 + rN(q * 1.3) * 0.4;
  vec3 col = mix(${c(o.foot)}, ${c(o.top)}, smoothstep(0.05, 0.85, hy + (nz - 0.5) * 0.25));
  float steep = smoothstep(0.55, 0.85, 1.0 - vRN.y);
  col = mix(col, ${c(o.rock)} * (0.85 + 0.3 * nz), steep * 0.75);
  float snow = smoothstep(${(1 - o.snow).toFixed(2)}, ${(1 - o.snow + 0.08).toFixed(2)}, hy + (nz - 0.5) * 0.18) * smoothstep(0.2, 0.55, vRN.y) * ${o.snow > 0 ? "1.0" : "0.0"};
  col = mix(col, vec3(0.93, 0.95, 1.0), snow);
  col = mix(col, ${c(o.hazeCol)}, ${o.haze.toFixed(2)} * (1.0 - 0.45 * hy));
  diffuseColor.rgb = col;
}`,
      );
  };
  m.customProgramCacheKey = () => `valley-range-${o.foot}${o.top}${o.snow}${o.haze}`;
  return m;
}

/** thảm cỏ thung lũng vẽ tay (fx/paintTerrain.ts) — lục ngọc ↔ ô-liu ↔ rơm, hoà màu núi gần */
const VALLEY_PALETTE: TerrainPalette = {
  gDeep: "#5c9668",
  gMid: "#86b45e",
  gSun: "#bcc872",
  gDry: "#d3c88c",
  rCool: "#8a88a2",
  rWarm: "#a8968a",
  rDark: "#56526a",
  rTop: "#cdc4b4",
  sand: "#e6d3a2",
  sandWet: "#b99f72",
};

/** gợn đồi của thảm cỏ (toạ độ cục bộ của mặt phẳng; nền đặt ở y −3, z −6) */
const valleyUndulation = (x: number, z: number) => (n1(x * 0.12 + z * 0.05) - 0.5) * 0.9 + (n1(z * 0.2 - x * 0.03 + 9) - 0.5) * 0.6;
const VALLEY_SUN = new THREE.Vector3(12, 20, 8).normalize();
let valleyBlades: Float32Array | null = null;
/** lá cỏ tiền cảnh (cao gấp 1,6 lần cỏ sân — máy quay đứng xa ~13 m) */
const grassBlades = () => (valleyBlades ??= seedField({ count: 20000, x0: -45, x1: 45, z0: -15, z1: 12, ground: (x, z) => -3 + valleyUndulation(x, z + 6), seed: 3, height: 1.6 }));

function ValleyGround() {
  const parts = useMemo(() => {
    const ground = new THREE.PlaneGeometry(160, 46, 64, 18).rotateX(-Math.PI / 2);
    // gợn đồi rất nhẹ (chỉ để nhìn — nhân vật đi trên đường cong f(x), không chạm nền)
    const p = ground.getAttribute("position") as THREE.BufferAttribute;
    const col = new Float32Array(p.count * 3);
    const grass = new THREE.Color("#78c46e");
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      p.setY(i, valleyUndulation(x, z));
      col[i * 3] = grass.r;
      col[i * 3 + 1] = grass.g;
      col[i * 3 + 2] = grass.b;
    }
    ground.setAttribute("color", new THREE.BufferAttribute(col, 3));
    ground.computeVertexNormals();
    const groundMat = paintTerrain(new THREE.MeshToonMaterial({ color: "#ffffff", vertexColors: true, gradientMap: GRADIENT }), VALLEY_PALETTE);
    const far = rangeGeometry(-30, 26, 15, 3.7);
    const mid = rangeGeometry(-16, 14, 8, 11.2);
    const farMat = rangeMaterial({ foot: "#7d98c8", top: "#c9d4ee", rock: "#8e96b8", snow: 0.22, haze: 0.42, hazeCol: "#dfe6f5", peakY: 15 });
    const midMat = rangeMaterial({ foot: "#5c9a74", top: "#b4c878", rock: "#9a98ae", snow: 0, haze: 0.2, hazeCol: "#d6e2f2", peakY: 9 });
    return { ground, groundMat, far, mid, farMat, midMat };
  }, []);
  useEffect(
    () => () => {
      [parts.ground, parts.far, parts.mid].forEach((g) => g.dispose());
      [parts.groundMat, parts.farMat, parts.midMat].forEach((m) => m.dispose());
    },
    [parts],
  );
  return (
    <group>
      <mesh geometry={parts.ground} material={parts.groundMat} position={[0, -3, -6]} receiveShadow />
      <FieldGrass blades={grassBlades()} palette={VALLEY_PALETTE} sun={VALLEY_SUN} sunCol="#e8e0cc" amb="#a8b4c4" fadeNear={30} fadeFar={46} />
      <mesh geometry={parts.far} material={parts.farMat} />
      <mesh geometry={parts.mid} material={parts.midMat} />
      <MagicCircle radius={9} position={[0, 12, -25]} vertical intensity={0.35} spin={0.3} />
      <Sparkles count={150} scale={[30, 12, 8]} position={[0, 5, -2]} size={3} color="#fff6c8" speed={0.3} />
    </group>
  );
}
