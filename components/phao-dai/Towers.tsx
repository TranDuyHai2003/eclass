"use client";
/**
 * Tháp: sáu loại × ba cấp, mô hình riêng dựng bằng Blender (scripts/phao-dai-thap.py, PLAN-do-hoa-moi mục 8, 9). Người canh, lính vẽ ở
 * Actors.tsx; ở đây là thân tháp, nòng pháo / nỏ quay về mục tiêu, quả cầu phép, vạch cấp và vòng sáng cấp 3.
 */
import { useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { TOWER_KINDS, type TowerKind } from "@/lib/phao-dai/config";
import { lump } from "./batch";
import type { Controller } from "./controller";
import { glowMaterial } from "./creatures";
import { outlineHull, outlineMaterial } from "./outline";
import { useProp } from "./props";
import { markShadows } from "./shadows";
import { BASE, headFile, TOWER_TOP, towerFile } from "./tower-spec";

export const towerFiles = () => TOWER_KINDS.flatMap((k) => [0, 1, 2].flatMap((l) => [towerFile(k, l), headFile(k, l)])).filter((f): f is string => !!f);

const OUTLINE = 0.03;
const GEM: Record<TowerKind, string> = { cannon: "#ffb03a", tesla: "#c77dff", frost: "#6fe6ff", archer: "#ffd257", alchemy: "#8dff4a", barracks: "#59b4ff" };
const RECOIL = 0.35;
/** Máy đặt "giảm chuyển động": tháp không rơi, không nảy */
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Part({ name, high, rich }: { name: string; high: boolean; rich: boolean }) {
  const geo = useProp(name);
  useLayoutEffect(() => markShadows(), [geo]);
  return (
    <mesh geometry={geo} material={glowMaterial(rich)} castShadow={high} receiveShadow={high} raycast={() => null}>
      <mesh geometry={outlineHull(geo, high)} material={outlineMaterial(OUTLINE)} raycast={() => null} />
    </mesh>
  );
}

/** Chuẩn bị sẵn lưới của mọi tháp, mỗi nhịp rảnh một mô hình: lúc bấm xây khỏi khựng */
export function TowerWarmup({ high }: { high: boolean }) {
  const files = useMemo(() => towerFiles(), []);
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
  outlineHull(useProp(name), high);
  return null;
}

/** Thân tháp trên bệ; bấm chọn do Pad lo */
export function Tower({ ctrl, id, pad, kind, level, high, rich }: { ctrl: Controller; id: number; pad: number; kind: TowerKind; level: number; high: boolean; rich: boolean }) {
  const p = ctrl.game.map.pads[pad];
  const root = useRef<THREE.Group>(null);
  const pop = useRef({ level: -1, at: 0, fresh: true, calm: false });
  const head = headFile(kind, level);
  // trại lính quay cửa ra đường; tháp khác đứng yên, chỉ nòng và người quay
  const yaw = kind === "barracks" ? (ctrl.game.towers.find((t) => t.id === id)?.aim ?? 0) : 0;
  useFrame(() => {
    if (pop.current.level !== level) pop.current = { level, at: ctrl.clock, fresh: pop.current.level < 0, calm: calm() };
    const k = ctrl.clock - pop.current.at;
    const g = root.current;
    if (!g || pop.current.calm) return;
    if (pop.current.fresh && k < 0.5) {
      // xây mới: rơi xuống bệ, bẹp ra rồi nảy lại (bụi ở Fx.tsx nổ đúng lúc chạm đất)
      const drop = Math.max(0, 1 - k / 0.11);
      const squash = k < 0.11 ? -0.12 : Math.cos((k - 0.11) * 21) * Math.exp(-(k - 0.11) * 9) * 0.26;
      g.position.y = BASE + drop * drop * 2.2;
      g.scale.set(1 + squash * 0.7, 1 - squash, 1 + squash * 0.7);
    } else {
      // lên cấp: thu mình lấy đà rồi vọt cao
      const up = k < 0.55 ? Math.sin(Math.min(1, k / 0.55) * Math.PI * 2) * (1 - k / 0.55) : 0;
      g.position.y = BASE;
      g.scale.set(1 + up * 0.14, 1 - up * 0.2, 1 + up * 0.14);
    }
  });
  return (
    <group ref={root} position={[p.x, BASE, p.z]} rotation={[0, yaw, 0]}>
      <Part name={towerFile(kind, level)} high={high} rich={rich} />
      {head && <Head ctrl={ctrl} id={id} kind={kind} name={head} y={TOWER_TOP[kind][level]} high={high} rich={rich} />}
    </group>
  );
}

/** Nòng pháo / nỏ: quay về mục tiêu, giật lùi khi bắn */
function Head({ ctrl, id, kind, name, y, high, rich }: { ctrl: Controller; id: number; kind: TowerKind; name: string; y: number; high: boolean; rich: boolean }) {
  const turn = useRef<THREE.Group>(null);
  const barrel = useRef<THREE.Group>(null);
  const kick = kind === "cannon" ? 0.22 : 0.1;
  useFrame(() => {
    if (!turn.current || !barrel.current) return;
    turn.current.rotation.y = ctrl.towerYaw.get(id) ?? 0;
    let k = 1;
    for (let i = ctrl.fx.length - 1; i >= 0; i--) {
      const f = ctrl.fx[i];
      if (ctrl.clock - f.at > RECOIL) break;
      if (f.ev.type === "fire" && f.ev.tower === id) {
        k = (ctrl.clock - f.at) / RECOIL;
        break;
      }
    }
    // giật nhanh về sau rồi trôi về chỗ cũ
    const back = k < 1 ? Math.sin(Math.sqrt(k) * Math.PI) : 0;
    barrel.current.position.z = 0.24 - back * kick;
    barrel.current.rotation.x = -back * 0.12;
  });
  return (
    <group ref={turn} position={[0, y, 0]}>
      <group ref={barrel} position={[0, 0.03, 0.24]}>
        <Part name={name} high={high} rich={rich} />
      </group>
    </group>
  );
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();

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
};

const MAX = 16;
/** Đồ bay quanh tháp của cả trận, gộp theo loại: quả cầu sét, pha lê băng, vạch cấp vàng, vòng phép cấp 3 */
export function TowerExtras({ ctrl, high }: { ctrl: Controller; high: boolean }) {
  const orbs = useMemo(() => ({ tesla: orbGeometry.tesla(), frost: orbGeometry.frost() }), []);
  const refs = useRef<Partial<Record<"tesla" | "frost" | "tick" | "rune", THREE.InstancedMesh | null>>>({});
  const white = useMemo(() => new THREE.Color("#ffffff"), []);
  useLayoutEffect(() => {
    for (const k of ["tesla", "frost"] as const) for (let i = 0; i < MAX; i++) refs.current[k]?.setColorAt(i, white);
  }, [white]);
  useFrame(() => {
    const n = { tesla: 0, frost: 0, tick: 0, rune: 0 };
    const now = ctrl.clock;
    for (const t of ctrl.game.towers) {
      const p = ctrl.game.map.pads[t.pad];
      if (t.kind === "tesla" || t.kind === "frost") {
        const s = 0.85 + t.level * 0.18;
        // lơ lửng trên chóp nón (viên càng to càng phải nhích lên)
        const y = BASE + TOWER_TOP[t.kind][t.level] + (t.kind === "tesla" ? 1.4 + 0.37 * s : 1.23 + 0.416 * s) + Math.sin(now * 3 + t.id) * 0.07;
        refs.current[t.kind]?.setMatrixAt(n[t.kind]++, _m.compose(_p.set(p.x, y, p.z), _q.setFromEuler(_e.set(0, now * 1.6 + t.id, 0)), _s.setScalar(s)));
      }
      for (let i = 0; i <= t.level; i++) refs.current.tick?.setMatrixAt(n.tick++, _m.compose(_p.set(p.x + (i - t.level / 2) * 0.22, BASE + 0.05, p.z + 1.22), _q.identity(), _s.setScalar(1)));
      if (t.level > 1 && refs.current.rune) {
        refs.current.rune.setColorAt(n.rune, _c.set(GEM[t.kind]));
        refs.current.rune.setMatrixAt(n.rune++, _m.compose(_p.set(p.x, BASE + 0.03, p.z), _q.setFromEuler(_e.set(-Math.PI / 2, 0, now * 0.5)), _s.setScalar(1)));
      }
    }
    for (const k of ["tesla", "frost", "tick", "rune"] as const) {
      const m = refs.current[k];
      if (!m) continue;
      m.count = n[k];
      m.visible = n[k] > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  });
  return (
    <group>
      {(["tesla", "frost"] as const).map((k) => (
        <instancedMesh key={k} ref={(m) => void (refs.current[k] = m)} args={[orbs[k], glowMaterial(high), MAX]} count={0} frustumCulled={false} raycast={() => null} />
      ))}
      <instancedMesh ref={(m) => void (refs.current.tick = m)} args={[undefined, undefined, MAX * 3]} count={0} frustumCulled={false} raycast={() => null}>
        <boxGeometry args={[0.15, 0.09, 0.09]} />
        <meshLambertMaterial color="#f2c14e" emissive="#6a4a00" emissiveIntensity={0.6} />
      </instancedMesh>
      <instancedMesh ref={(m) => void (refs.current.rune = m)} args={[undefined, undefined, MAX]} count={0} frustumCulled={false} raycast={() => null}>
        <ringGeometry args={[1.2, 1.32, 8, 1]} />
        <meshBasicMaterial transparent opacity={0.75} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}
