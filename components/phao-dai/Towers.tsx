"use client";
/**
 * Tháp: sáu loại × ba cấp, cấp 4 hai hướng, mô hình riêng dựng bằng Blender (scripts/phao-dai-thap.py, PLAN-do-hoa-moi mục 8, 9, 13).
 * Người canh, lính vẽ ở Actors.tsx; ở đây là thân tháp, nòng pháo / nỏ quay về mục tiêu, phần tự quay của cấp 4, quả cầu phép, vạch cấp,
 * vòng sáng, khoảnh khắc lên cấp và tháp đang cháy.
 */
import { useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { TOWER_KINDS, type TowerKind } from "@/lib/phao-dai/config";
import { isStunned } from "@/lib/phao-dai/sim";
import { lump } from "./batch";
import type { Controller } from "./controller";
import { glowMaterial, paintedOf } from "./creatures";
import { outlineHull, outlineMaterial } from "./outline";
import { useProp } from "./props";
import { markShadows } from "./shadows";
import { tapTexture } from "./textures";
import { BASE, GATLING, headFile, SPIN, spinFile, tierFiles, tierOf, TOWER_TOP, towerFile } from "./tower-spec";

/** Ba cấp đầu của mọi tháp; cấp 4 chỉ tải khi có tháp sắp chọn hướng */
export const towerFiles = () => TOWER_KINDS.flatMap((k) => [0, 1, 2].flatMap((l) => tierFiles(k, l)));

const OUTLINE = 0.03;
/** Màu vòng sáng: cấp 3, rồi cấp 4 hướng 0, hướng 1 */
const GEM = {
  cannon: ["#ffb03a", "#ff4a1a", "#6fb4ff"],
  tesla: ["#c77dff", "#d36bff", "#ffd42a"],
  frost: ["#6fe6ff", "#a8f0ff", "#ff7ad0"],
  archer: ["#ffd257", "#7dff5a", "#ffc02a"],
  alchemy: ["#8dff4a", "#d8ff2a", "#ffcf2a"],
  barracks: ["#59b4ff", "#ffe9a0", "#ff4630"],
};
const GEM_COLOR = Object.fromEntries(TOWER_KINDS.map((k) => [k, GEM[k].map((c) => new THREE.Color(c))])) as Record<TowerKind, THREE.Color[]>;
const gemOf = (kind: TowerKind, tier: number) => GEM_COLOR[kind][Math.max(0, tier - 2)];
/** Máy đặt "giảm chuyển động": tháp không rơi, không nảy */
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Lần bắn gần nhất của từng tháp (theo clock). TowerExtras ghi một lần mỗi khung, các phần khác chỉ đọc */
const fired = new WeakMap<Controller, { seq: number; at: Map<number, number> }>();
function shotsOf(ctrl: Controller) {
  let m = fired.get(ctrl);
  if (!m) fired.set(ctrl, (m = { seq: 0, at: new Map() }));
  return m;
}
/** Giây kể từ lần bắn gần nhất */
const since = (ctrl: Controller, id: number) => ctrl.clock - (shotsOf(ctrl).at.get(id) ?? -99);
const towerOf = (ctrl: Controller, id: number) => {
  for (const t of ctrl.game.towers) if (t.id === id) return t;
  return undefined;
};

/** Tháp bị ném đá lửa: cùng vật liệu nhưng sạm đen */
const burnt = new Map<boolean, THREE.Material>();
function burntMaterial(rich: boolean) {
  let m = burnt.get(rich);
  if (!m) {
    m = glowMaterial(rich).clone();
    (m as THREE.MeshLambertMaterial).color.set("#4b3a3c");
    burnt.set(rich, m);
  }
  return m;
}

/** Thân tháp phủ tranh thì dùng vật liệu phủ tranh (cùng gốc: thường hoặc sạm cháy) */
const skinOf = (geo: THREE.BufferGeometry, base: THREE.Material) => (geo.userData.art ? paintedOf(base, geo.userData.art as THREE.Texture) : base);

/** `line` = có viền đen (máy yếu bỏ viền ở các phần tự quay) */
function Part({ name, high, rich, line = true }: { name: string; high: boolean; rich: boolean; line?: boolean }) {
  const geo = useProp(name);
  useLayoutEffect(() => markShadows(), [geo]);
  return (
    <mesh name="than" geometry={geo} material={skinOf(geo, glowMaterial(rich))} castShadow={high} receiveShadow={high} raycast={() => null}>
      {line && <mesh geometry={outlineHull(geo, high)} material={outlineMaterial(OUTLINE)} raycast={() => null} />}
    </mesh>
  );
}

/** Chuẩn bị sẵn lưới của các tháp, mỗi nhịp rảnh một mô hình: lúc bấm xây khỏi khựng. Bỏ trống `files` = ba cấp đầu của mọi tháp */
export function TowerWarmup({ high, files: own }: { high: boolean; files?: string[] }) {
  const files = useMemo(() => own ?? towerFiles(), [own]);
  const [i, setI] = useState(0);
  useEffect(() => {
    if (i >= files.length) return;
    const id = setTimeout(() => setI(i + 1), i ? 60 : 400);
    return () => clearTimeout(id);
  }, [i, files]);
  return i > 0 && i <= files.length ? (
    <Suspense fallback={null}>
      <WarmOne key={i} name={files[i - 1]} high={high} />
    </Suspense>
  ) : null;
}
function WarmOne({ name, high }: { name: string; high: boolean }) {
  const geo = useProp(name);
  const gl = useThree((s) => s.gl);
  outlineHull(geo, high);
  // đưa tranh lên card hình ngay lúc rảnh, không đợi lần vẽ đầu
  if (geo.userData.art) gl.initTexture(geo.userData.art as THREE.Texture);
  return null;
}

/**
 * Dựng sẵn chương trình vẽ của tháp (thân phủ tranh, viền, bản sạm cháy) ngay đầu trận: vẽ một khung các thân tháp cấp 1 nằm sâu dưới
 * mặt đất rồi bỏ. Không có bước này, lần bấm xây đầu tiên trên máy yếu khựng gần nửa giây.
 */
export function ShaderWarmup({ high, rich }: { high: boolean; rich: boolean }) {
  const [left, setLeft] = useState(4);
  useFrame(() => {
    if (left > 0) setLeft(left - 1);
  });
  if (left <= 0) return null;
  return (
    <Suspense fallback={null}>
      <group position={[0, -60, 0]}>
        {TOWER_KINDS.map((k, i) => (
          <WarmPart key={k} name={towerFile(k, 0)} high={high} rich={rich} burnt={i === 0} />
        ))}
      </group>
    </Suspense>
  );
}
function WarmPart({ name, high, rich, burnt }: { name: string; high: boolean; rich: boolean; burnt: boolean }) {
  const geo = useProp(name);
  return (
    <mesh geometry={geo} material={skinOf(geo, burnt ? burntMaterial(rich) : glowMaterial(rich))} frustumCulled={false} raycast={() => null}>
      <mesh geometry={outlineHull(geo, high)} material={outlineMaterial(OUTLINE)} frustumCulled={false} raycast={() => null} />
    </mesh>
  );
}

/** Thời lượng khoảnh khắc lên cấp 4 */
const SURGE = 1.1;
/** Thân lún và ngả ra sau khi bắn, theo loại tháp */
const JOLT: Record<TowerKind, number> = { cannon: 1, tesla: 0.45, frost: 0.45, archer: 0.4, alchemy: 0.8, barracks: 0 };

interface TowerProps {
  ctrl: Controller;
  id: number;
  pad: number;
  kind: TowerKind;
  level: number;
  branch?: 0 | 1 | null;
  high: boolean;
  rich: boolean;
}

/** Thân tháp trên bệ; bấm chọn do Pad lo */
export function Tower({ ctrl, id, pad, kind, level, branch, high, rich }: TowerProps) {
  const p = ctrl.game.map.pads[pad];
  const root = useRef<THREE.Group>(null);
  const tier = tierOf(level, branch);
  const pop = useRef({ tier: -1, at: 0, fresh: true, calm: false, burnt: false });
  const head = headFile(kind, tier);
  const next = useMemo(() => [...tierFiles(kind, 3), ...tierFiles(kind, 4)], [kind]);
  // trại lính quay cửa ra đường; tháp khác đứng yên, chỉ nòng và người quay
  const yaw = kind === "barracks" ? (ctrl.game.towers.find((t) => t.id === id)?.aim ?? 0) : 0;
  useFrame(() => {
    const s = pop.current;
    if (s.tier !== tier) pop.current = { tier, at: ctrl.clock, fresh: s.tier < 0, calm: calm(), burnt: false };
    const k = ctrl.clock - pop.current.at;
    const g = root.current;
    if (!g) return;
    const t = towerOf(ctrl, id);
    const burning = !!t && isStunned(ctrl.game, t);
    if (burning !== pop.current.burnt) {
      pop.current.burnt = burning;
      g.traverse((o) => {
        if (o.name === "than") (o as THREE.Mesh).material = skinOf((o as THREE.Mesh).geometry, burning ? burntMaterial(rich) : glowMaterial(rich));
      });
    }
    if (pop.current.calm) return;
    let y = BASE;
    let wide = 1;
    let tall = 1;
    let spin = 0;
    if (pop.current.fresh && k < 0.5) {
      // xây mới: rơi xuống bệ, bẹp ra rồi nảy lại (bụi ở Fx.tsx nổ đúng lúc chạm đất)
      const drop = Math.max(0, 1 - k / 0.11);
      const squash = k < 0.11 ? -0.12 : Math.cos((k - 0.11) * 21) * Math.exp(-(k - 0.11) * 9) * 0.26;
      y += drop * drop * 2.2;
      wide = 1 + squash * 0.7;
      tall = 1 - squash;
    } else if (!pop.current.fresh && tier > 2 && k < SURGE) {
      // lên cấp 4: thụp xuống lấy đà, vút lên xoay trọn một vòng, dậm xuống rồi rung tắt dần
      if (k < 0.16) {
        const d = k / 0.16;
        wide = 1 + d * 0.22;
        tall = 1 - d * 0.38;
      } else if (k < 0.56) {
        const d = (k - 0.16) / 0.4;
        const air = Math.sin(d * Math.PI);
        y += air * 0.75;
        wide = 1 + 0.22 * (1 - d) ** 3 - air * 0.16;
        tall = 1 - 0.38 * (1 - d) ** 3 + air * 0.26;
        spin = (1 - (1 - d) ** 2) * Math.PI * 2;
      } else {
        const ring = Math.cos((k - 0.56) * 24) * Math.exp(-(k - 0.56) * 7) * 0.24;
        wide = 1 + ring * 0.7;
        tall = 1 - ring;
      }
    } else if (k < 0.55 && !pop.current.fresh) {
      // lên cấp: thu mình lấy đà rồi vọt cao
      const up = Math.sin(Math.min(1, k / 0.55) * Math.PI * 2) * (1 - k / 0.55);
      wide = 1 + up * 0.14;
      tall = 1 - up * 0.2;
    }
    // bắn: lún xuống và ngả ra sau theo hướng bắn, nảy lại một nhịp
    let lean = 0;
    const f = since(ctrl, id);
    if (f < 0.42 && JOLT[kind]) {
      const big = JOLT[kind] * (tier === 3 && kind === "cannon" ? 1.5 : tier === 4 && kind === "cannon" ? 0.45 : 1);
      const j = Math.sin(Math.sqrt(f / 0.42) * Math.PI * 2) * (1 - f / 0.42) * big;
      wide *= 1 + j * 0.045;
      tall *= 1 - j * 0.075;
      lean = j * 0.05;
    }
    const aim = ctrl.towerYaw.get(id) ?? 0;
    g.position.y = y;
    g.scale.set(wide, tall, wide);
    g.rotation.set(-Math.cos(aim) * lean, yaw + spin, Math.sin(aim) * lean);
  });
  return (
    <group ref={root} position={[p.x, BASE, p.z]} rotation={[0, yaw, 0]}>
      <Part name={towerFile(kind, tier)} high={high} rich={rich} />
      {head && <Head ctrl={ctrl} id={id} kind={kind} tier={tier} name={head} high={high} rich={rich} />}
      {spinFile(kind, tier) && kind !== "cannon" && <Spin ctrl={ctrl} id={id} kind={kind} tier={tier} high={high} rich={rich} />}
      {tier === 2 && <TowerWarmup high={high} files={next} />}
    </group>
  );
}

/** Nòng pháo / nỏ: quay về mục tiêu; bắn thì pháo giật lùi hất nòng, nỏ bật cánh rung dây, nòng xoay quay tít */
function Head({ ctrl, id, kind, tier, name, high, rich }: { ctrl: Controller; id: number; kind: TowerKind; tier: number; name: string; high: boolean; rich: boolean }) {
  const turn = useRef<THREE.Group>(null);
  const barrel = useRef<THREE.Group>(null);
  const roll = useRef<THREE.Group>(null);
  const fast = kind === "cannon" && tier === 4;
  const dragon = kind === "cannon" && tier === 3;
  useFrame((_, delta) => {
    const b = barrel.current;
    if (!turn.current || !b) return;
    turn.current.rotation.y = ctrl.towerYaw.get(id) ?? 0;
    const f = since(ctrl, id);
    if (kind === "archer") {
      // dây bật: cánh nỏ xoè ra rồi rung tắt dần, thân chồm tới trước một chút
      const twang = f < 0.5 ? Math.cos(f * 46) * Math.exp(-f * 9) : 0;
      const push = f < 0.3 ? Math.sin((f / 0.3) * Math.PI) : 0;
      b.scale.set(1 + twang * 0.13, 1 - twang * 0.05, 1 - twang * 0.09);
      b.position.z = 0.24 - push * (tier === 3 ? 0.2 : 0.1);
      b.rotation.x = -push * 0.1;
      return;
    }
    const sec = fast ? 0.16 : dragon ? 0.55 : 0.4;
    const k = f / sec;
    // giật nhanh về sau rồi trôi về chỗ cũ; nòng co lại lúc nổ
    const back = k < 1 ? Math.sin(Math.sqrt(k) * Math.PI) : 0;
    const puff = k < 1 ? Math.sin(k * Math.PI * 2) * (1 - k) : 0;
    b.position.z = 0.24 - back * (fast ? 0.07 : 0.27);
    b.rotation.x = -back * (fast ? 0.03 : dragon ? 0.3 : 0.2);
    b.scale.set(1 + puff * 0.07, 1 + puff * 0.07, fast ? 1 : 1 - puff * 0.13);
    if (roll.current) {
      const t = towerOf(ctrl, id);
      if (!t || !isStunned(ctrl.game, t)) roll.current.rotation.z -= Math.min(delta, 0.1) * (1.2 + 26 * Math.exp(-f * 2.4));
    }
  });
  return (
    <group ref={turn} position={[0, TOWER_TOP[kind][tier], 0]}>
      <group ref={barrel} position={[0, 0.03, 0.24]}>
        <Part name={name} high={high} rich={rich} />
        {fast && (
          <group position={GATLING.at} rotation={[GATLING.tilt, 0, 0]}>
            <group ref={roll}>
              <Part name={spinFile(kind, tier)!} high={high} rich={rich} line={high} />
            </group>
          </group>
        )}
      </group>
    </group>
  );
}

/** Phần tự quay của cấp 4: vòng sấm, mây sét, gió tuyết, trái tim băng */
function Spin({ ctrl, id, kind, tier, high, rich }: { ctrl: Controller; id: number; kind: TowerKind; tier: number; high: boolean; rich: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const y = SPIN[kind]![tier]!;
  const heart = kind === "frost" && tier === 4;
  const snow = kind === "frost" && tier === 3;
  const cloud = kind === "tesla" && tier === 4;
  useFrame(({ camera }, delta) => {
    const g = ref.current;
    if (!g) return;
    const t = towerOf(ctrl, id);
    if (t && isStunned(ctrl.game, t)) return;
    const now = ctrl.clock;
    const f = since(ctrl, id);
    const hot = Math.exp(-f * 4);
    if (heart) {
      // luôn quay mặt về phía người xem, đập hai nhịp như tim thật; phát thứ tư đóng băng cả tốp thì nở to
      const e = camera.matrixWorld.elements;
      const beat = (now * 1.1 + id * 0.3) % 1;
      const thump = Math.exp(-(((beat - 0.12) / 0.06) ** 2)) + 0.6 * Math.exp(-(((beat - 0.34) / 0.07) ** 2));
      const burst = f < 0.5 ? Math.sin((f / 0.5) * Math.PI) * (t && t.shots % 4 === 0 ? 0.42 : 0.14) : 0;
      g.rotation.y = Math.atan2(e[8], e[10]) + Math.sin(now * 1.3 + id) * 0.32;
      g.position.y = y + Math.sin(now * 2 + id) * 0.05;
      g.scale.setScalar(1 + thump * 0.07 + burst);
      return;
    }
    const rate = snow ? -(1.5 + 5 * hot) : cloud ? 0.45 + 5 * hot : 1.2 + 11 * hot;
    g.rotation.y += Math.min(delta, 0.1) * rate;
    const pulse = f < 0.4 ? Math.sin((f / 0.4) * Math.PI) : 0;
    g.position.y = snow ? 0 : y + Math.sin(now * 2 + id) * 0.04 - (cloud ? pulse * 0.16 : 0);
    g.scale.set(1 + pulse * (snow ? 0.1 : 0.16), 1 + pulse * (cloud ? -0.12 : 0.04), 1 + pulse * (snow ? 0.1 : 0.16));
  });
  return (
    <group ref={ref} position={[0, y, 0]}>
      <Part name={spinFile(kind, tier)!} high={high} rich={rich} line={high} />
    </group>
  );
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();
const GOLD = new THREE.Color("#f2c14e");

const orbGeometry = {
  tesla: () =>
    lump([
      [new THREE.IcosahedronGeometry(0.26, 0), "#f3c8ff", 0.9],
      [new THREE.TorusGeometry(0.4, 0.028, 5, 16).rotateX(Math.PI / 2), "#b184ff", 0.8],
      [new THREE.TorusGeometry(0.4, 0.022, 5, 16).rotateX(0.5), "#ffe27a", 0.8],
    ]),
  frost: () =>
    lump([
      [new THREE.OctahedronGeometry(0.26, 0).scale(1, 1.6, 1), "#bdf3ff", 0.75],
      ...[0, 1, 2, 3].map((i) => [new THREE.OctahedronGeometry(0.085, 0).scale(0.7, 1.5, 0.7).translate(Math.cos((i * Math.PI) / 2) * 0.46, -0.1, Math.sin((i * Math.PI) / 2) * 0.46), "#8fe6ff", 0.7] as [THREE.BufferGeometry, string, number]),
    ]),
  /** Ngọn lửa trên nóc tháp cháy: lưỡi lửa cam ôm lõi vàng, đầu nhọn hơi vẹo */
  fire: () => {
    const tongue = (r: number, h: number) => new THREE.LatheGeometry([0, 0.8, 1, 0.62, 0.22, 0].map((x, i) => new THREE.Vector2(x * r, (i / 5) ** 1.15 * h)), 6);
    return lump([
      [tongue(0.2, 0.72), "#ff4d10", 0.95],
      [tongue(0.13, 0.46).translate(0.02, 0.02, 0.11), "#ffd23a", 1],
      [tongue(0.11, 0.42).rotateZ(-0.35).translate(0.15, 0.02, 0.03), "#ff8a1a", 1],
    ]);
  },
};

/** Cột sáng lên cấp 4: ống hở hai đầu, sáng ở chân, tắt dần lên ngọn */
function beamGeometry() {
  const g = new THREE.CylinderGeometry(1.05, 1.25, 3.4, 16, 1, true).translate(0, 1.7, 0);
  const p = g.attributes.position;
  g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => (p.getY(i) > 1.7 ? 0 : 0.85)).flatMap((v) => [v, v, v]), 3));
  return g;
}

const MAX = 16;
const FLAMES = 4;
const PUFFS = 4;
type Kind = "tesla" | "frost" | "fire" | "tick" | "rune" | "beam" | "smoke" | "tap";
/** Đồ bay quanh tháp của cả trận, gộp theo loại: quả cầu sét, pha lê băng, vạch cấp vàng, vòng phép, cột sáng lên cấp 4, lửa khói của tháp cháy */
export function TowerExtras({ ctrl, high }: { ctrl: Controller; high: boolean }) {
  const orbs = useMemo(() => ({ tesla: orbGeometry.tesla(), frost: orbGeometry.frost(), fire: orbGeometry.fire() }), []);
  const beam = useMemo(() => beamGeometry(), []);
  const refs = useRef<Partial<Record<Kind, THREE.InstancedMesh | null>>>({});
  const count = useRef<Record<Kind, number>>({ tesla: 0, frost: 0, fire: 0, tick: 0, rune: 0, beam: 0, smoke: 0, tap: 0 });
  /** Lúc tháp lên cấp 4 (id → clock); -99 = đã có sẵn từ đầu */
  const surge = useRef(new Map<number, number>());
  const still = useRef(false);
  useEffect(() => void (still.current = calm()), []);
  useFrame(({ camera }) => {
    const n = count.current;
    for (const k in n) n[k as Kind] = 0;
    const now = ctrl.clock;
    const shots = shotsOf(ctrl);
    for (let i = ctrl.fx.length - 1; i >= 0 && ctrl.fx[i].seq > shots.seq; i--) {
      const { ev, at } = ctrl.fx[i];
      if (ev.type === "fire" && !((shots.at.get(ev.tower) ?? -99) >= at)) shots.at.set(ev.tower, at);
    }
    shots.seq = ctrl.fxSeq;
    const put = (k: Kind, color?: THREE.Color) => {
      const m = refs.current[k];
      if (!m || n[k] >= m.instanceMatrix.count) return;
      if (color) m.setColorAt(n[k], color);
      m.setMatrixAt(n[k]++, _m.compose(_p, _q, _s));
    };
    for (const t of ctrl.game.towers) {
      const p = ctrl.game.map.pads[t.pad];
      const tier = tierOf(t.level, t.branch);
      const top = BASE + TOWER_TOP[t.kind][tier];
      const burning = isStunned(ctrl.game, t);
      const f = now - (shots.at.get(t.id) ?? -99);
      if (tier < 3 && (t.kind === "tesla" || t.kind === "frost")) {
        // bắn: quả cầu phồng lên, loé trắng, quay tít rồi dịu lại
        const flash = f < 0.6 ? Math.exp(-f * 7) : 0;
        const s = (0.85 + t.level * 0.18) * (1 + flash * 0.42);
        // lơ lửng trên chóp nón (viên càng to càng phải nhích lên)
        const bob = burning ? -0.12 : Math.sin(now * 3 + t.id) * 0.07;
        _p.set(p.x, top + (t.kind === "tesla" ? 1.4 + 0.37 * s : 1.23 + 0.416 * s) + bob, p.z);
        _q.setFromEuler(_e.set(0, burning ? t.id : now * 1.6 + t.id + (f < 1.2 ? (1 - Math.exp(-f * 4)) * Math.PI * 2 : 0), 0));
        _s.setScalar(s);
        put(t.kind, burning ? _c.setScalar(0.25) : _c.setScalar(1 + flash * 1.6));
      }
      // vạch cấp: cấp 4 là bốn vạch theo màu của hướng
      const marks = t.branch == null ? t.level : 3;
      for (let i = 0; i <= marks; i++) {
        _p.set(p.x + (i - marks / 2) * 0.22, BASE + 0.05, p.z + 1.22);
        _q.identity();
        _s.setScalar(1);
        put("tick", marks === 3 ? _c.copy(gemOf(t.kind, tier)) : GOLD);
      }
      if (t.level > 1 && !burning) {
        _p.set(p.x, BASE + 0.03, p.z);
        _q.setFromEuler(_e.set(-Math.PI / 2, 0, now * 0.5));
        _s.setScalar(t.branch == null ? 1 : 1.04);
        put("rune", _c.copy(gemOf(t.kind, tier)));
        if (t.branch != null) {
          // cấp 4: thêm vòng thứ hai quay ngược
          _q.setFromEuler(_e.set(-Math.PI / 2, 0, -now * 0.8));
          _s.setScalar(0.94);
          put("rune", _c);
        }
      }
      // ── khoảnh khắc lên cấp 4: cột sáng phụt lên, ba vòng sáng toả ra ──
      if (t.branch == null) surge.current.set(t.id, -1);
      else {
        const was = surge.current.get(t.id);
        if (was === undefined) surge.current.set(t.id, -99);
        else if (was === -1) surge.current.set(t.id, now);
        const k = now - surge.current.get(t.id)!;
        if (k < 1.5 && !still.current) {
          const up = Math.min(1, Math.max(0, (k - 0.12) / 0.22));
          if (up > 0 && k < 1.15) {
            const fade = 1 - Math.max(0, (k - 0.45) / 0.7);
            _p.set(p.x, BASE, p.z);
            _q.identity();
            _s.set(0.5 + 0.62 * up, 0.2 + up, 0.5 + 0.62 * up);
            put("beam", _c.copy(gemOf(t.kind, tier)).multiplyScalar(fade * fade * 1.5));
          }
          for (let i = 0; i < 3; i++) {
            const r = (k - 0.2 - i * 0.18) / 0.75;
            if (r <= 0 || r >= 1) continue;
            _p.set(p.x, BASE + 0.06 + i * 0.75 * (1 - (1 - r) ** 2), p.z);
            _q.setFromEuler(_e.set(-Math.PI / 2, 0, r * 2));
            _s.setScalar(0.5 + (1 - (1 - r) ** 3) * (2.1 - i * 0.5));
            put("rune", _c.copy(gemOf(t.kind, tier)).multiplyScalar((1 - r) * 2.2));
          }
        }
      }
      if (!burning) continue;
      // ── tháp cháy: lửa nhỏ, khói trên nóc, dấu chạm nảy phía trên ──
      for (let i = 0; i < FLAMES; i++) {
        const a = i * 2.4 + t.id;
        const lick = 0.8 + 0.35 * Math.sin(now * (9 + i * 1.7) + i * 2);
        _p.set(p.x + Math.sin(a) * (0.25 + 0.14 * i), top + (i % 2 ? -0.12 : 0.02), p.z + Math.cos(a) * (0.25 + 0.14 * i));
        _q.setFromEuler(_e.set(0, a + now * 2, Math.sin(now * 7 + i) * 0.16));
        _s.set(1.25, 1.35 * lick, 1.25);
        put("fire");
      }
      for (let i = 0; i < PUFFS; i++) {
        const k = (now * 0.55 + i / PUFFS + t.id * 0.13) % 1;
        _p.set(p.x + Math.sin(i * 2.1 + t.id) * 0.2 + k * 0.35, top + 0.45 + k * 1.7, p.z + Math.cos(i * 2.1) * 0.2);
        _q.setFromEuler(_e.set(i, k * 2, i * 2));
        _s.setScalar(0.16 + 0.34 * Math.sin(Math.min(1, k * 1.25) * Math.PI * 0.8));
        put("smoke");
      }
      const hop = Math.abs(Math.sin(now * 4.2));
      _p.set(p.x, top + (t.kind === "barracks" ? 1.9 : 2.05) + hop * 0.3, p.z);
      _q.copy(camera.quaternion);
      _s.set(1.3 + (1 - hop) * 0.12, 1.3 - (1 - hop) * 0.1, 1);
      put("tap");
    }
    for (const k in n) {
      const m = refs.current[k as Kind];
      if (!m) continue;
      m.count = n[k as Kind];
      m.visible = m.count > 0;
      if (!m.visible) continue;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    // tháp đã bán thì bỏ khỏi sổ
    if (shots.at.size > 40) shots.at.clear();
    if (surge.current.size > 40) surge.current.clear();
  });
  const tap = useMemo(() => tapTexture(), []);
  return (
    <group>
      {(["tesla", "frost", "fire"] as const).map((k) => (
        <instancedMesh key={k} ref={(m) => void (refs.current[k] = m)} args={[orbs[k], glowMaterial(high), k === "fire" ? MAX * FLAMES : MAX]} count={0} visible={false} frustumCulled={false} raycast={() => null} />
      ))}
      <instancedMesh ref={(m) => void (refs.current.tick = m)} args={[undefined, undefined, MAX * 4]} count={0} visible={false} frustumCulled={false} raycast={() => null}>
        <boxGeometry args={[0.15, 0.09, 0.09]} />
        <meshLambertMaterial emissive="#6a4a00" emissiveIntensity={0.6} />
      </instancedMesh>
      <instancedMesh ref={(m) => void (refs.current.rune = m)} args={[undefined, undefined, MAX * 5]} count={0} visible={false} frustumCulled={false} raycast={() => null}>
        <ringGeometry args={[1.2, 1.32, 8, 1]} />
        <meshBasicMaterial transparent opacity={0.75} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} side={THREE.DoubleSide} />
      </instancedMesh>
      <instancedMesh ref={(m) => void (refs.current.beam = m)} args={[beam, undefined, 4]} count={0} visible={false} frustumCulled={false} raycast={() => null} renderOrder={4}>
        <meshBasicMaterial vertexColors transparent opacity={0.8} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} side={THREE.DoubleSide} />
      </instancedMesh>
      <instancedMesh ref={(m) => void (refs.current.smoke = m)} args={[undefined, undefined, MAX * PUFFS]} count={0} visible={false} frustumCulled={false} raycast={() => null} renderOrder={5}>
        <icosahedronGeometry args={[1, 1]} />
        <meshLambertMaterial color="#4a4048" transparent opacity={0.36} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={(m) => void (refs.current.tap = m)} args={[undefined, undefined, MAX]} count={0} visible={false} frustumCulled={false} raycast={() => null} renderOrder={12}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={tap} transparent depthTest={false} depthWrite={false} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}
