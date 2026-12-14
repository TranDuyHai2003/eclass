"use client";
/**
 * Phần cảnh dùng bộ mô hình KayKit (kit.tsx): lâu đài, tháp, rào đá dọc đường, cây / đá.
 * Tải bất đồng bộ (useGLTF → Suspense ở Scene); các phần dựng bằng code (bệ, quái, hiệu ứng) không phải chờ.
 */
import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { TOWERS, type TowerKind } from "@/lib/phao-dai/config";
import { distanceToPath, type MapDef } from "@/lib/phao-dai/map";
import { createRng } from "@/lib/world/rng";
import type { Controller } from "./controller";
import { insideIsland } from "./island-shape";
import { useKitGeometry, useKitScene, type KitName } from "./kit";
import { PALETTE, crystalClusterGeometry, deadTreeGeometry } from "./models";
import { softTexture } from "./textures";
import { CREW, TowerCrew } from "./chars";

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _y = new THREE.Vector3(0, 1, 0);

interface Placed {
  x: number;
  z: number;
  rot: number;
  s: number;
  /** Tỉ lệ riêng theo trục (rào kéo cao) */
  sy?: number;
}

/** Vẽ nhiều bản sao một mô hình KayKit bằng InstancedMesh */
function KitInstances({ name, items, shadow, y = 0 }: { name: KitName; items: Placed[]; shadow: boolean; y?: number }) {
  const { geometry, material } = useKitGeometry(name);
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    items.forEach((it, i) => m.setMatrixAt(i, _m.compose(_p.set(it.x, y, it.z), _q.setFromAxisAngle(_y, it.rot), _s.set(it.s, it.sy ?? it.s, it.s))));
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [items, y]);
  if (!items.length) return null;
  return <instancedMesh key={items.length} ref={ref} args={[geometry, material, items.length]} castShadow={shadow} receiveShadow />;
}

function CodeInstances({ geo, items, glow, shadow }: { geo: THREE.BufferGeometry; items: Placed[]; glow: boolean; shadow: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    items.forEach((it, i) => m.setMatrixAt(i, _m.compose(_p.set(it.x, 0, it.z), _q.setFromAxisAngle(_y, it.rot), _s.setScalar(it.s))));
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [items]);
  if (!items.length) return null;
  return (
    <instancedMesh key={items.length} ref={ref} args={[geo, undefined, items.length]} castShadow={shadow}>
      <meshStandardMaterial vertexColors flatShading emissive={glow ? "#3aa6c8" : "#000000"} emissiveIntensity={glow ? 0.55 : 0} roughness={glow ? 0.3 : 0.9} />
    </instancedMesh>
  );
}

// ───────────── Trang trí theo bản đồ ─────────────

type DecorKind = KitName | "crystal" | "dead";
interface DecorRule {
  kind: DecorKind;
  /** Tỉ lệ */
  s: [number, number];
  /** Bán kính chiếm chỗ (để tránh đường / bệ / nhau) */
  r: number;
  count: number;
  /** Chỉ đặt sát mép đảo (núi) */
  edge?: boolean;
}

const RULES: Record<string, DecorRule[]> = {
  valley: [
    { kind: "treesLarge", s: [0.8, 0.95], r: 1.0, count: 4 },
    { kind: "treesA", s: [0.75, 0.9], r: 0.95, count: 6 },
    { kind: "treesB", s: [0.7, 0.85], r: 0.95, count: 5 },
    { kind: "treeA", s: [1.0, 1.3], r: 0.45, count: 12 },
    { kind: "treeB", s: [1.0, 1.3], r: 0.45, count: 10 },
    { kind: "rockC", s: [1.6, 2.2], r: 0.4, count: 6 },
    { kind: "rockB", s: [1.6, 2.2], r: 0.35, count: 5 },
    { kind: "crystal", s: [0.9, 1.3], r: 0.4, count: 7 },
    { kind: "barrel", s: [1.6, 1.8], r: 0.25, count: 3 },
    { kind: "crate", s: [1.6, 1.8], r: 0.25, count: 3 },
  ],
  mist: [
    { kind: "treesB", s: [0.75, 0.9], r: 0.95, count: 8 },
    { kind: "treesLarge", s: [0.75, 0.9], r: 1.0, count: 3 },
    { kind: "treeB", s: [1.0, 1.3], r: 0.45, count: 14 },
    { kind: "rockC", s: [1.8, 2.4], r: 0.45, count: 9 },
    { kind: "rockA", s: [1.8, 2.4], r: 0.35, count: 6 },
    { kind: "crystal", s: [0.9, 1.3], r: 0.4, count: 8 },
  ],
  lava: [
    { kind: "dead", s: [0.9, 1.3], r: 0.4, count: 10 },
    { kind: "rockC", s: [1.8, 2.6], r: 0.45, count: 12 },
    { kind: "rockB", s: [1.8, 2.4], r: 0.35, count: 8 },
    { kind: "stones", s: [1.4, 1.8], r: 0.4, count: 5 },
    { kind: "crystal", s: [1.0, 1.4], r: 0.4, count: 9 },
  ],
};

/** Đặt trang trí cố định theo seed, tránh đường, bệ, lâu đài, cổng, sông */
export function KitDecor({ map, high }: { map: MapDef; high: boolean }) {
  const crystal = useMemo(() => crystalClusterGeometry(), []);
  const dead = useMemo(() => deadTreeGeometry(), []);
  const groups = useMemo(() => {
    const rules = RULES[map.id] ?? RULES.valley;
    const r = createRng(20261214 + map.id.length * 7);
    const W = map.width;
    const D = map.depth;
    const taken: { x: number; z: number; r: number }[] = [];
    const out = new Map<DecorKind, Placed[]>();
    const river = map.theme.river;
    const free = (x: number, z: number, rad: number) => {
      if (Math.abs(x) > W / 2 - rad - 0.15 || Math.abs(z) > D / 2 - rad - 0.15) return false;
      if (!insideIsland(map, x, z, rad + 0.35)) return false;
      if (distanceToPath(map.path, { x, z }) < 1.25 + rad) return false;
      if (map.pads.some((q) => Math.hypot(q.x - x, q.z - z) < 0.95 + rad)) return false;
      if (Math.hypot(map.core.x + 1.2 - x, map.core.z - z) < 2.3 + rad) return false;
      if (Math.hypot(map.path[0].x - x, map.path[0].z - z) < 1.6 + rad) return false;
      if (river && Math.abs(x - river.x) < river.width / 2 + 0.5 + rad) return false;
      return !taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + rad + 0.1);
    };
    for (const rule of rules) {
      const want = Math.max(1, Math.round(rule.count * (high || rule.edge ? 1 : 0.6)));
      const list = out.get(rule.kind) ?? [];
      for (let n = 0, guard = 0; n < want && guard < 3000; guard++) {
        let x: number;
        let z: number;
        if (rule.edge) {
          // sát mép sau / mép trái-phải (phía camera không nhìn xuyên qua)
          const side = r.next();
          if (side < 0.6) {
            x = (r.next() - 0.5) * (W - 3);
            z = -D / 2 + rule.r * 0.9 + 0.3;
          } else {
            x = (side < 0.8 ? -1 : 1) * (W / 2 - rule.r * 0.9 - 0.3);
            z = (r.next() - 0.5) * (D - 3);
          }
        } else {
          x = (r.next() - 0.5) * (W - 1);
          z = (r.next() - 0.5) * (D - 1);
        }
        const s = rule.s[0] + r.next() * (rule.s[1] - rule.s[0]);
        const rad = rule.r * s;
        if (!free(x, z, rad)) continue;
        taken.push({ x, z, r: rad });
        list.push({ x, z, s, rot: r.next() * Math.PI * 2 });
        n++;
      }
      out.set(rule.kind, list);
    }
    return [...out.entries()];
  }, [map, high]);
  return (
    <group>
      {groups.map(([kind, items]) =>
        kind === "crystal" ? (
          <CodeInstances key={kind} geo={crystal} items={items} glow shadow={high} />
        ) : kind === "dead" ? (
          <CodeInstances key={kind} geo={dead} items={items} glow={false} shadow={high} />
        ) : (
          <KitInstances key={kind} name={kind} items={items} shadow={high} />
        ),
      )}
    </group>
  );
}

// ───────────── Rào đá dọc đường + tường thành mép đảo ─────────────

/** Rào đá thấp hai bên đường (như đường trên thành luỹ trong ảnh concept); chừa chỗ bệ, góc rẽ, cầu, cổng */
export function PathFences({ map, high }: { map: MapDef; high: boolean }) {
  const items = useMemo(() => {
    const out: Placed[] = [];
    const river = map.theme.river;
    const PIECE = 1.15;
    const OFF = 1.02;
    for (let i = 1; i < map.path.length; i++) {
      const a = map.path[i - 1];
      const b = map.path[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const dx = (b.x - a.x) / len;
      const dz = (b.z - a.z) / len;
      const rot = Math.atan2(dx, dz);
      const n = Math.floor((len - 1.2) / PIECE);
      for (let k = 0; k < n; k++) {
        const t = 0.6 + PIECE / 2 + k * PIECE + (len - 1.2 - n * PIECE) / 2;
        for (const side of [-1, 1]) {
          const x = a.x + dx * t - dz * OFF * side;
          const z = a.z + dz * t + dx * OFF * side;
          if (map.pads.some((p) => Math.hypot(p.x - x, p.z - z) < 1.0)) continue;
          if (river && Math.abs(x - river.x) < river.width / 2 + 0.7) continue;
          if (i === 1 && t < 2.2) continue;
          if (Math.abs(x) > map.width / 2 - 0.3 || Math.abs(z) > map.depth / 2 - 0.3) continue;
          // phần đường khác chạy sát bên cạnh → bỏ (tránh rào chắn ngang đường)
          if (distanceToPath(map.path, { x, z }) < OFF - 0.05) continue;
          out.push({ x, z, rot, s: 1, sy: 1.7 });
        }
      }
    }
    return out;
  }, [map]);
  return <KitFence items={items} shadow={high} />;
}

/** Rào KayKit lệch tâm (đặt sẵn ở mép ô lục giác) → dời tâm về gốc trước khi vẽ */
function KitFence({ items, shadow }: { items: Placed[]; shadow: boolean }) {
  const { geometry, material } = useKitGeometry("fence");
  const centered = useMemo(() => {
    const g = geometry.clone();
    g.computeBoundingBox();
    const c = new THREE.Vector3();
    g.boundingBox!.getCenter(c);
    g.translate(-c.x, 0, -c.z);
    g.computeBoundingSphere();
    return g;
  }, [geometry]);
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    items.forEach((it, i) => m.setMatrixAt(i, _m.compose(_p.set(it.x, 0, it.z), _q.setFromAxisAngle(_y, it.rot), _s.set(it.s, it.sy ?? it.s, it.s))));
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [items]);
  if (!items.length) return null;
  return <instancedMesh key={items.length} ref={ref} args={[centered, material, items.length]} castShadow={shadow} receiveShadow />;
}

// ───────────── Lâu đài ─────────────

/** Lâu đài KayKit sau bệ Pha Lê; Pha Lê lơ lửng trên bệ ở cuối đường, loé đỏ khi quái lọt vào */
export function KitCastle({ ctrl }: { ctrl: Controller }) {
  const map = ctrl.game.map;
  const c = map.core;
  const last = map.path[map.path.length - 1];
  const scene = useKitScene("castle");
  const flagScene = useKitScene("flagBlue");
  const castle = useMemo(() => {
    const o = scene.clone(true);
    o.traverse((x) => {
      x.castShadow = true;
      x.receiveShadow = true;
    });
    return o;
  }, [scene]);
  const flags = useMemo(() => [0, 1].map(() => flagScene.clone(true)), [flagScene]);
  const dir = Math.atan2(last.x - c.x, last.z - c.z);
  const gem = useRef<THREE.Mesh>(null);
  const gemMat = useRef<THREE.MeshStandardMaterial>(null);
  const red = useMemo(() => new THREE.Color("#ff3344"), []);
  const cyan = useMemo(() => new THREE.Color(PALETTE.crystal), []);
  const soft = softTexture();
  useFrame(() => {
    const t = ctrl.clock;
    if (gem.current) {
      gem.current.rotation.y = t * 0.8;
      gem.current.position.y = 2.1 + Math.sin(t * 2) * 0.1;
    }
    if (gemMat.current) {
      let flash = 0;
      for (let i = ctrl.fx.length - 1; i >= 0; i--) {
        const f = ctrl.fx[i];
        if (f.ev.type === "leak") {
          flash = Math.max(0, 1 - (t - f.at) / 0.6);
          break;
        }
      }
      gemMat.current.emissive.copy(cyan).lerp(red, flash);
      gemMat.current.emissiveIntensity = 0.8 + flash * 1.2;
    }
  });
  // chỗ đặt lâu đài: quanh bệ Pha Lê, nằm gọn trong đảo, không đè bệ tháp / đường; ưu tiên phía sau (xa đường, xa camera)
  const spot = useMemo(() => {
    const HALF = 1.45;
    let best = { x: c.x, z: c.z, score: -Infinity };
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      for (const r of [1.8, 2.1, 2.4]) {
        const x = c.x + Math.sin(a) * r;
        const z = c.z + Math.cos(a) * r;
        if (Math.abs(x) > map.width / 2 - HALF - 0.2 || Math.abs(z) > map.depth / 2 - HALF - 0.2) continue;
        if (map.pads.some((q) => Math.hypot(q.x - x, q.z - z) < HALF + 0.9)) continue;
        if (distanceToPath(map.path, { x, z }) < HALF + 0.75) continue;
        const away = -Math.cos(a - dir); // 1 = ngay sau bệ
        const score = away * 2 - z * 0.15 - r * 0.5;
        if (score > best.score) best = { x, z, score };
      }
    }
    return best;
  }, [c.x, c.z, dir, map]);
  const bx = spot.x;
  const bz = spot.z;
  const face = Math.atan2(c.x - bx, c.z - bz);
  return (
    <group>
      <primitive object={castle} position={[bx, 0, bz]} rotation={[0, face, 0]} scale={1.35} />
      {flags.map((f, i) => (
        <primitive key={i} object={f} position={[c.x + Math.cos(dir) * (i ? 0.9 : -0.9), 0.55, c.z - Math.sin(dir) * (i ? 0.9 : -0.9)]} rotation={[0, dir + Math.PI / 2, 0]} scale={2.2} />
      ))}
      {/* bệ Pha Lê */}
      <group position={[c.x, 0, c.z]}>
        <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.85, 1.0, 0.36, 8]} />
          <meshStandardMaterial color={PALETTE.stoneLight} flatShading />
        </mesh>
        <mesh position={[0, 0.39, 0]}>
          <cylinderGeometry args={[0.88, 0.88, 0.06, 8]} />
          <meshStandardMaterial color={PALETTE.gold} metalness={0.55} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.75, 0]} castShadow>
          <cylinderGeometry args={[0.25, 0.45, 0.7, 8]} />
          <meshStandardMaterial color={PALETTE.gold} metalness={0.55} roughness={0.3} />
        </mesh>
        {/* vòng vàng quay quanh Pha Lê như ảnh concept */}
        <GemRings ctrl={ctrl} />
        <mesh ref={gem} position={[0, 2.1, 0]} scale={[0.7, 1.25, 0.7]} castShadow>
          <octahedronGeometry args={[0.8, 0]} />
          <meshStandardMaterial ref={gemMat} color={PALETTE.crystal} emissive={PALETTE.crystal} emissiveIntensity={0.8} flatShading metalness={0.1} roughness={0.15} />
        </mesh>
        <sprite position={[0, 2.1, 0]} scale={[3.4, 3.4, 1]}>
          <spriteMaterial map={soft} color="#7fe9ff" transparent opacity={0.45} depthWrite={false} blending={THREE.AdditiveBlending} />
        </sprite>
        <pointLight position={[0, 2.1, 0]} color={PALETTE.crystal} intensity={6} distance={6} />
      </group>
    </group>
  );
}

function GemRings({ ctrl }: { ctrl: Controller }) {
  const a = useRef<THREE.Mesh>(null);
  const b = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const t = ctrl.clock;
    if (a.current) a.current.rotation.set(Math.PI / 2 + 0.5, t * 0.9, 0);
    if (b.current) b.current.rotation.set(Math.PI / 2 - 0.6, -t * 0.7, 0.4);
  });
  return (
    <>
      <mesh ref={a} position={[0, 2.1, 0]}>
        <torusGeometry args={[1.15, 0.04, 6, 32]} />
        <meshStandardMaterial color={PALETTE.gold} metalness={0.7} roughness={0.25} emissive="#7a5a10" emissiveIntensity={0.4} />
      </mesh>
      <mesh ref={b} position={[0, 2.1, 0]}>
        <torusGeometry args={[1.32, 0.035, 6, 32]} />
        <meshStandardMaterial color={PALETTE.gold} metalness={0.7} roughness={0.25} emissive="#7a5a10" emissiveIntensity={0.4} />
      </mesh>
    </>
  );
}

// ───────────── Tháp ─────────────

const TOWER_MODEL: Record<TowerKind, KitName> = {
  cannon: "catapult",
  tesla: "towerA",
  frost: "towerB",
};
/** Tỉ lệ theo cấp (cấp cao to hơn) */
const LEVEL_SCALE: Record<TowerKind, number[]> = {
  cannon: [0.95, 1.05, 1.15],
  tesla: [0.78, 0.86, 0.94],
  frost: [0.72, 0.8, 0.88],
};
/** Sàn phẳng trên thân tháp (mô hình gốc, trước tỉ lệ) — tháp Sét / Băng bỏ mái nhọn để người canh đứng ở đây */
const BODY_TOP = 1.5;
/** Mái nhọn của tháp KayKit (ẩn đi) */
const ROOF: Partial<Record<TowerKind, string>> = { tesla: "building_tower_A_top_blue", frost: "building_tower_B_top_blue" };
/** Chiều cao đỉnh mô hình (trước tỉ lệ) khi đã bỏ mái: máy bắn đá cao 1,5 */
const MODEL_TOP: Record<TowerKind, number> = { cannon: 1.5, tesla: BODY_TOP, frost: BODY_TOP };
/** Quả cầu phép bay trên đầu người canh (so với sàn) */
const ORB_ABOVE = (kind: TowerKind) => CREW[kind].height + 0.42;

/** Độ cao đỉnh tháp (gốc tia sét / hiệu ứng): tháp Sét / Băng là quả cầu trên đầu người canh */
export const kitTowerTop = (kind: TowerKind, level: number) => 0.2 + MODEL_TOP[kind] * LEVEL_SCALE[kind][level] + (kind === "cannon" ? 0 : ORB_ABOVE(kind) - 0.35);

/** Người canh: tháp Sét / Băng đứng giữa sàn; tháp Pháo đứng trên bệ đá cạnh chân tháp (đỉnh tháp là máy bắn đá) */
const CREW_POS: Record<TowerKind, (topY: number) => [number, number, number]> = {
  cannon: () => [0.46, 0, 0.46],
  tesla: (top) => [0, top, 0],
  frost: (top) => [0, top, 0],
};

export function KitTower({ ctrl, id, pad, kind, level, high, onSelect }: { ctrl: Controller; id: number; pad: number; kind: TowerKind; level: number; high: boolean; onSelect: (pad: number) => void }) {
  const p = ctrl.game.map.pads[pad];
  const scene = useKitScene(TOWER_MODEL[kind]);
  const flagScene = useKitScene(level >= 2 ? "flagRed" : "flagBlue");
  const model = useMemo(() => {
    const o = scene.clone(true);
    o.traverse((x) => {
      x.castShadow = true;
    });
    const roof = ROOF[kind] ? o.getObjectByName(ROOF[kind]) : undefined;
    if (roof) roof.visible = false;
    return o;
  }, [scene, kind]);
  const flag = useMemo(() => flagScene.clone(true), [flagScene]);
  // phần đầu + cánh tay máy bắn đá (giữ trong ref để xoay mỗi khung hình)
  const parts = useRef<{
    turret: THREE.Object3D | null;
    arm: THREE.Object3D | null;
  }>({ turret: null, arm: null });
  useLayoutEffect(() => {
    parts.current = {
      turret: model.getObjectByName("catapult_turret_blue") ?? null,
      arm: model.getObjectByName("catapult_arm_blue") ?? null,
    };
  }, [model]);
  const root = useRef<THREE.Group>(null);
  const top = useRef<THREE.Group>(null);
  const pop = useRef({ level: -1, at: 0 });
  const s = LEVEL_SCALE[kind][level];
  const topY = MODEL_TOP[kind] * s;

  useFrame((_, d) => {
    const t = ctrl.game.towers.find((x) => x.id === id);
    if (pop.current.level !== level) pop.current = { level, at: ctrl.clock };
    const k = ctrl.clock - pop.current.at;
    if (root.current) root.current.scale.setScalar(k < 0.4 ? 1 + Math.sin((k / 0.4) * Math.PI) * 0.2 : 1);
    const { turret, arm } = parts.current;
    if (turret && t) {
      // máy bắn đá: phần đầu quay về mục tiêu (mô hình gốc hướng −z), cánh tay bật lên khi bắn
      const want = t.aim + Math.PI;
      let diff = want - turret.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      turret.rotation.y += diff * Math.min(1, d * 10);
      if (arm) {
        let fire = 0;
        for (let i = ctrl.fx.length - 1; i >= 0; i--) {
          const f = ctrl.fx[i];
          if (ctrl.clock - f.at > 0.35) break;
          if (f.ev.type === "fire" && f.ev.tower === id) {
            fire = ctrl.clock - f.at;
            break;
          }
        }
        arm.rotation.x = fire > 0 ? -Math.sin(Math.min(1, fire / 0.35) * Math.PI) * 0.9 : 0;
      }
    }
    if (top.current) {
      top.current.rotation.y += d * 1.6;
      top.current.position.y = topY + ORB_ABOVE(kind) + Math.sin(ctrl.clock * 3 + id) * 0.07;
    }
  });

  return (
    <group
      ref={root}
      position={[p.x, 0.2, p.z]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(pad);
      }}
    >
      <primitive object={model} scale={s} />
      {/* người canh tháp (nhân vật KayKit, chars.tsx) */}
      <TowerCrew ctrl={ctrl} id={id} kind={kind} x={CREW_POS[kind](topY)[0]} y={CREW_POS[kind](topY)[1]} z={CREW_POS[kind](topY)[2]} />
      {/* vạch cấp vàng trên đế */}
      {Array.from({ length: level + 1 }, (_, i) => (
        <mesh key={i} position={[-0.2 + i * 0.2, 0.05, 0.66]}>
          <boxGeometry args={[0.13, 0.08, 0.08]} />
          <meshStandardMaterial color={PALETTE.gold} metalness={0.55} roughness={0.3} emissive="#6a4a00" emissiveIntensity={0.4} />
        </mesh>
      ))}
      {level >= 1 && <primitive object={flag} position={kind === "cannon" ? [0, topY - 0.05, 0] : [0.3, topY - 0.05, -0.32]} scale={2.4} />}
      {kind === "tesla" && (
        <group ref={top}>
          <mesh>
            <icosahedronGeometry args={[0.22 + level * 0.04, 0]} />
            <meshStandardMaterial color="#f7e36a" emissive="#c77dff" emissiveIntensity={1.6} flatShading toneMapped={false} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.34, 0.025, 6, 16]} />
            <meshStandardMaterial color="#c9a2ff" emissive="#8b5cf6" emissiveIntensity={1.2} toneMapped={false} />
          </mesh>
        </group>
      )}
      {kind === "frost" && (
        <group ref={top}>
          <mesh scale={[1, 1.6, 1]}>
            <octahedronGeometry args={[0.22 + level * 0.05, 0]} />
            <meshStandardMaterial color="#e6fbff" emissive="#5fd0ff" emissiveIntensity={1.3} flatShading transparent opacity={0.92} toneMapped={false} />
          </mesh>
          {Array.from({ length: 2 + level }, (_, i) => {
            const a = (i / (2 + level)) * Math.PI * 2;
            return (
              <mesh key={i} position={[Math.cos(a) * 0.45, -0.1, Math.sin(a) * 0.45]} scale={[0.6, 1.4, 0.6]}>
                <octahedronGeometry args={[0.08, 0]} />
                <meshStandardMaterial color="#e6fbff" emissive="#5fd0ff" emissiveIntensity={1} flatShading toneMapped={false} />
              </mesh>
            );
          })}
        </group>
      )}
      {high && kind !== "cannon" && <pointLight position={[0, topY + ORB_ABOVE(kind), 0]} color={kind === "tesla" ? "#c77dff" : "#5fd0ff"} intensity={1.5} distance={2.5} />}
    </group>
  );
}

/** Tầm bắn (cho RangeRing) */
export const towerRange = (kind: TowerKind, level: number) => TOWERS[kind].levels[level].range;
