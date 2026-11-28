"use client";
/**
 * Thung lũng Hàm số: địa hình là đồ thị y = f(x) (bậc ba). Nhân vật trượt theo đường cong, nghiêng theo độ dốc;
 * mũi tên tiếp tuyến + số độ dốc; đồ thị f′ mờ phía dưới; neo; năng lực Cảm Biến Leo (tô màu dấu f′) và Kính Đổi Dấu.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Line, Sparkles, Float } from "@react-three/drei";
import { Outlines } from "../fx/Outlines";
import { Label3D } from "../ui/Labels";
import * as THREE from "three";
import { useWorld, timeScale, useT } from "../store";
import { Avatar } from "../player/Avatar";
import { MagicCircle } from "../fx/Effects";
import { GRADIENT } from "../fx/shaders";
import { paintTerrain, type TerrainPalette } from "../fx/paintTerrain";
import { FieldGrass, seedField } from "../fx/FieldGrass";
import { criticalPoints, f, fp, type Cubic } from "@/lib/world/cubic";
import { AVATAR_BY_ID, worldAsset } from "@/lib/world/avatars";

export const X_MIN = -5;
export const X_MAX = 5;
const SX = 2.2;

/** Ánh xạ toạ độ toán → thế giới (co giãn theo chiều cao để đường ray luôn vừa khung) */
export function useMapping(k: Cubic) {
  return useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i <= 200; i++) {
      const x = X_MIN + ((X_MAX - X_MIN) * i) / 200;
      const y = f(k, x);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    const range = Math.max(1, hi - lo);
    const SY = Math.min(1.6, 9 / range);
    const mid = (lo + hi) / 2;
    return {
      SY,
      wx: (x: number) => x * SX,
      wy: (y: number) => (y - mid) * SY + 5,
      lo,
      hi,
    };
  }, [k]);
}

export function Valley({ showDeriv = true }: { showDeriv?: boolean }) {
  const valleyCubic = useWorld((s) => s.valleyCubic);
  const challengeCubic = useWorld((s) => s.challengeCubic);
  const k = challengeCubic ?? valleyCubic;
  const abilities = useWorld((s) => s.state.abilities);
  const map = useMapping(k);
  const sense = abilities.includes("sense");
  const lens = abilities.includes("lens");
  const anchorAbility = abilities.includes("anchor");
  const t = useT();

  const track = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 240; i++) {
      const x = X_MIN + ((X_MAX - X_MIN) * i) / 240;
      pts.push(new THREE.Vector3(map.wx(x), map.wy(f(k, x)), 0));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, 480, 0.14, 10, false);
    // Màu theo dấu f′ (khi có Cảm Biến Leo)
    const colors = new Float32Array(geo.attributes.position.count * 3);
    const pos = geo.attributes.position;
    const up = new THREE.Color("#3ee08f");
    const down = new THREE.Color("#ff5d7a");
    const gold = new THREE.Color("#ffd27a");
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) / SX;
      const c = sense ? (fp(k, x) >= 0 ? up : down) : gold;
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return geo;
  }, [k, map, sense]);
  // đổi hàm / rời cảnh: giải phóng ống cũ (trước đây rò một geometry mỗi lần vào Valley)
  useEffect(() => () => track.dispose(), [track]);

  const derivPts = useMemo(() => {
    const pts: [number, number, number][] = [];
    let maxD = 0;
    for (let i = 0; i <= 160; i++) maxD = Math.max(maxD, Math.abs(fp(k, X_MIN + ((X_MAX - X_MIN) * i) / 160)));
    const s = 2.2 / Math.max(1, maxD);
    for (let i = 0; i <= 160; i++) {
      const x = X_MIN + ((X_MAX - X_MIN) * i) / 160;
      pts.push([map.wx(x), -1.2 + fp(k, x) * s, -1.5]);
    }
    return pts;
  }, [k, map]);

  const cp = criticalPoints(k);
  const stationary = cp.kind === "two" ? [cp.x1, cp.x2] : cp.kind === "double" ? [cp.x0] : [];
  const signChanges = cp.kind === "two" ? [cp.x1, cp.x2] : [];

  return (
    <group>
      <ValleyGround />
      <mesh geometry={track}>
        <meshToonMaterial vertexColors emissive="#3a2a00" emissiveIntensity={0.25} />
        <Outlines thickness={0.03} color="#2b2d42" />
      </mesh>
      {/* Trục hoành phụ + vạch số nguyên */}
      <Line points={[[map.wx(X_MIN), -1.2, -1.5], [map.wx(X_MAX), -1.2, -1.5]]} color="#ffffff" lineWidth={1} transparent opacity={0.5} />
      {showDeriv && <Line points={derivPts} color="#8be0ff" lineWidth={2.5} dashed dashSize={0.25} gapSize={0.15} transparent opacity={0.9} />}
      {showDeriv && (
        <Label3D text={t("derivGraph")} position={[map.wx(X_MAX) + 0.4, -1.2, -1.5]} variant="small" />
      )}
      {Array.from({ length: X_MAX - X_MIN + 1 }, (_, i) => X_MIN + i).map((x) => (
        <Label3D key={x} text={String(x)} position={[map.wx(x), -1.6, -1.5]} variant="small" scale={0.7} />
      ))}
      {/* Neo đã đặt */}
      <AnchorPins map={map} k={k} />
      {/* Điểm dừng lấp lánh khi có Neo Móc (chỉ ở sandbox, không lộ khi làm bài xác nhận) */}
      {anchorAbility &&
        !challengeCubic &&
        stationary.map((x) => (
          <Float key={`s${x}`} speed={3} floatIntensity={0.3}>
            <mesh position={[map.wx(x), map.wy(f(k, x)) + 0.35, 0]}>
              <octahedronGeometry args={[0.16, 0]} />
              <meshBasicMaterial color="#fff3b0" />
            </mesh>
          </Float>
        ))}
      {lens &&
        !challengeCubic &&
        signChanges.map((x) => (
          <mesh key={`l${x}`} position={[map.wx(x), map.wy(f(k, x)), 0]}>
            <cylinderGeometry args={[0.03, 0.03, 4, 8]} />
            <meshBasicMaterial color="#c9a2ff" transparent opacity={0.7} />
          </mesh>
        ))}
      <Rider k={k} map={map} />
    </group>
  );
}

function AnchorPins({ map, k }: { map: ReturnType<typeof useMapping>; k: Cubic }) {
  const anchors = useWorld((s) => s.anchors);
  return (
    <>
      {anchors.map((x, i) => (
        <group key={i} position={[map.wx(x), map.wy(f(k, x)), 0]}>
          <mesh position={[0, 0.5, 0]}>
            <coneGeometry args={[0.16, 0.5, 4]} />
            <meshToonMaterial color="#ffd27a" emissive="#ff9d00" emissiveIntensity={0.6} />
          </mesh>
          <MagicCircle radius={0.5} position={[0, 0.02, 0]} intensity={0.9} />
        </group>
      ))}
    </>
  );
}

function Rider({ k, map }: { k: Cubic; map: ReturnType<typeof useMapping> }) {
  const g = useRef<THREE.Group>(null);
  const arrow = useRef<THREE.Group>(null);
  const label = useRef<HTMLDivElement>(null);
  const { camera } = useThree();
  const avatar = useWorld((s) => s.avatar);
  const cam = useRef(new THREE.Vector3(0, 6, 14));
  const lastDir = useRef(1);

  useFrame((_, rawDt) => {
    const dt = Math.min(0.05, rawDt) * timeScale();
    const s = useWorld.getState();
    let x = s.valleyX;
    const dx = s.input.x * (s.input.run ? 3.2 : 1.8) * dt;
    if (Math.abs(dx) > 1e-4) lastDir.current = Math.sign(dx);
    x = Math.max(X_MIN + 0.05, Math.min(X_MAX - 0.05, x + dx));
    if (x !== s.valleyX) useWorld.setState({ valleyX: x });
    const y = f(k, x);
    const slope = fp(k, x);
    const wx = map.wx(x);
    const wy = map.wy(y);
    const worldSlope = (slope * map.SY) / SX;
    const ang = Math.atan(worldSlope);
    if (g.current) {
      g.current.position.set(wx, wy + 0.12, 0);
      g.current.rotation.set(0, lastDir.current > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
      // Nghiêng người theo dốc
      g.current.rotateX(-ang * lastDir.current * 0.6);
    }
    if (arrow.current) {
      arrow.current.position.set(wx, wy, 0.35);
      arrow.current.rotation.set(0, 0, ang);
    }
    if (label.current) {
      const flat = Math.abs(slope) < 0.08;
      const vi = s.lang === "vi";
      const fx = (n: number) => (vi ? n.toFixed(2).replace(".", ",") : n.toFixed(2));
      label.current.textContent = `f′(${fx(x)}) = ${fx(slope)}`;
      label.current.style.background = flat ? "rgba(255,210,90,.95)" : slope > 0 ? "rgba(62,224,143,.9)" : "rgba(255,93,122,.9)";
    }
    // Máy quay ngang theo người lướt
    cam.current.lerp(new THREE.Vector3(wx, wy + 2.2, 13), Math.min(1, rawDt * 3));
    camera.position.copy(cam.current);
    camera.lookAt(wx, wy + 0.8, 0);
  });

  const moving = useWorld((s) => Math.abs(s.input.x) > 0.05);
  return (
    <>
      <group ref={g}>
        <Avatar url={AVATAR_BY_ID[avatar] ? worldAsset(AVATAR_BY_ID[avatar].file) : undefined} pose={moving ? "walk" : "idle"} speed={1} />
        {/* Ván lướt ánh sáng */}
        <mesh position={[0, 0.02, 0]} rotation={[0, 0, 0]}>
          <boxGeometry args={[0.5, 0.05, 1.2]} />
          <meshToonMaterial color="#9fe6ff" emissive="#2a9fd6" emissiveIntensity={0.8} />
        </mesh>
      </group>
      <group ref={arrow}>
        {/* Tiếp tuyến */}
        <mesh>
          <boxGeometry args={[3.2, 0.06, 0.06]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.85} />
        </mesh>
        <mesh position={[1.7, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
          <coneGeometry args={[0.14, 0.3, 12]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
        <Label3D position={[0, 1.9, 0]} variant="math" onEl={(el) => (label.current = el)} />
      </group>
    </>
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
