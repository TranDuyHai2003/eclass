"use client";
/**
 * Phần cảnh dùng bộ mô hình KayKit (kit.tsx): lâu đài, tháp (cây, nhà, bờ đá ở Scenery.tsx).
 * Tải bất đồng bộ (useGLTF → Suspense ở Scene); các phần dựng bằng code (bệ, quái, hiệu ứng) không phải chờ.
 */
import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { TOWERS, type TowerKind } from "@/lib/phao-dai/config";
import type { Controller } from "./controller";
import { castleSpot } from "./decor";
import { stoneMaterial, useKitScene, type KitName } from "./kit";
import { PALETTE } from "./models";
import { addOutline, outlineMaterial, smoothNormals } from "./outline";
import { softTexture } from "./textures";
import { KIND_COLOR, tierGeometry } from "./tower-tiers";
import { CREW, TowerCrew } from "./chars";

/** Bề dày viền tối quanh tháp / lâu đài (đơn vị thế giới) */
const OUTLINE = 0.04;
/** Màu đá: lâu đài kem sáng; mỗi loại tháp một sắc để phân biệt từ xa */
const STONE: Record<TowerKind | "castle", string> = { castle: "#f3e6cf", cannon: "#e8c99a", tesla: "#c6b2f2", frost: "#b4def2" };

/** Bật bóng + đổi màu đá cho mọi lưới của một bản sao */
function dress(o: THREE.Object3D, tint: string) {
  o.traverse((x) => {
    x.castShadow = true;
    x.receiveShadow = true;
    const m = x as THREE.Mesh;
    if (m.isMesh) m.material = stoneMaterial(m.material as THREE.Material, tint);
  });
}

/** Tỉ lệ lâu đài */
const CASTLE_SCALE = 1.6;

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
    dress(o, STONE.castle);
    addOutline(o, OUTLINE, CASTLE_SCALE);
    return o;
  }, [scene]);
  const flags = useMemo(() => [0, 1].map(() => flagScene.clone(true)), [flagScene]);
  const dir = Math.atan2(last.x - c.x, last.z - c.z);
  /** Pha Lê + vòng vàng + quầng sáng: thua thì vỡ, không còn trên bệ */
  const whole = useRef<THREE.Group>(null);
  const gem = useRef<THREE.Mesh>(null);
  const gemMat = useRef<THREE.MeshStandardMaterial>(null);
  const red = useMemo(() => new THREE.Color("#ff3344"), []);
  const cyan = useMemo(() => new THREE.Color(PALETTE.crystal), []);
  const soft = softTexture();
  const gemGeo = useMemo(() => new THREE.OctahedronGeometry(0.8, 0), []);
  useFrame(() => {
    const t = ctrl.clock;
    if (whole.current) whole.current.visible = ctrl.game.phase !== "lost";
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
      gemMat.current.emissiveIntensity = 0.45 + flash * 1.5;
    }
  });
  const spot = useMemo(() => castleSpot(map), [map]);
  const bx = spot.x;
  const bz = spot.z;
  const face = Math.atan2(c.x - bx, c.z - bz);
  return (
    <group>
      <primitive object={castle} position={[bx, 0, bz]} rotation={[0, face, 0]} scale={CASTLE_SCALE} />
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
          <meshStandardMaterial color={PALETTE.gold} metalness={0.15} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.75, 0]} castShadow>
          <cylinderGeometry args={[0.25, 0.45, 0.7, 8]} />
          <meshStandardMaterial color={PALETTE.gold} metalness={0.15} roughness={0.4} />
        </mesh>
        {/* vòng vàng quay quanh Pha Lê như ảnh concept */}
        <group ref={whole}>
          <GemRings ctrl={ctrl} />
          <mesh ref={gem} geometry={gemGeo} position={[0, 2.1, 0]} scale={[0.75, 1.3, 0.75]} castShadow>
            <mesh geometry={smoothNormals(gemGeo)} material={outlineMaterial(0.05, "#1d4e8c")} />
            <meshStandardMaterial ref={gemMat} color={PALETTE.crystal} emissive={PALETTE.crystal} emissiveIntensity={0.45} flatShading metalness={0.1} roughness={0.15} />
          </mesh>
          <sprite position={[0, 2.1, 0]} scale={[3.4, 3.4, 1]}>
            <spriteMaterial map={soft} color="#7fe9ff" transparent opacity={0.28} depthWrite={false} blending={THREE.AdditiveBlending} />
          </sprite>
        </group>
        <pointLight position={[0, 2.1, 0]} color={PALETTE.crystal} intensity={6} distance={6} />
      </group>
    </group>
  );
}

function GemRings({ ctrl }: { ctrl: Controller }) {
  const a = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const t = ctrl.clock;
    if (a.current) a.current.rotation.set(Math.PI / 2 + Math.sin(t * 0.8) * 0.16, Math.cos(t * 0.8) * 0.16, 0);
  });
  return (
    <mesh ref={a} position={[0, 2.0, 0]}>
      <torusGeometry args={[0.98, 0.065, 8, 40]} />
      <meshStandardMaterial color="#ffd95a" metalness={0.2} roughness={0.35} emissive="#b87a10" emissiveIntensity={0.45} />
    </mesh>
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
  cannon: [1.2, 1.32, 1.45],
  tesla: [1.0, 1.1, 1.2],
  frost: [0.95, 1.05, 1.15],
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
  cannon: () => [0.6, 0, 0.6],
  tesla: (top) => [0, top, 0],
  frost: (top) => [0, top, 0],
};

export function KitTower({ ctrl, id, pad, kind, level, high, onSelect }: { ctrl: Controller; id: number; pad: number; kind: TowerKind; level: number; high: boolean; onSelect: (pad: number) => void }) {
  const p = ctrl.game.map.pads[pad];
  const scene = useKitScene(TOWER_MODEL[kind]);
  const flagScene = useKitScene(level >= 2 ? "flagRed" : "flagBlue");
  const model = useMemo(() => {
    const o = scene.clone(true);
    dress(o, STONE[kind]);
    const roof = ROOF[kind] ? o.getObjectByName(ROOF[kind]) : undefined;
    if (roof) roof.visible = false;
    addOutline(o, OUTLINE, LEVEL_SCALE[kind][1]);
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
      <TierParts kind={kind} level={level} scale={s} high={high} />
      {/* người canh tháp (nhân vật KayKit, chars.tsx) */}
      <TowerCrew ctrl={ctrl} id={id} kind={kind} x={CREW_POS[kind](topY)[0]} y={CREW_POS[kind](topY)[1]} z={CREW_POS[kind](topY)[2]} />
      {/* vạch cấp vàng trên đế */}
      {Array.from({ length: level + 1 }, (_, i) => (
        <mesh key={i} position={[-0.22 + i * 0.22, 0.05, 0.84]}>
          <boxGeometry args={[0.13, 0.08, 0.08]} />
          <meshStandardMaterial color={PALETTE.gold} metalness={0.15} roughness={0.4} emissive="#6a4a00" emissiveIntensity={0.4} />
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

/** Phần thêm theo cấp: đai vàng, tháp con, pha lê, vòng phép quay trên bệ (cấp 3) */
function TierParts({ kind, level, scale, high }: { kind: TowerKind; level: number; scale: number; high: boolean }) {
  const t = tierGeometry(kind, level);
  const rune = useRef<THREE.Mesh>(null);
  const gem = useRef<THREE.MeshStandardMaterial>(null);
  useFrame((st, d) => {
    if (rune.current) rune.current.rotation.z += d * 0.5;
    if (gem.current) gem.current.emissiveIntensity = 0.55 + Math.sin(st.clock.elapsedTime * 2.6) * 0.2;
  });
  if (!t) return null;
  const c = KIND_COLOR[kind];
  return (
    <group>
      <group scale={scale}>
        <mesh geometry={t.body} castShadow={high} receiveShadow={high}>
          <meshStandardMaterial vertexColors flatShading roughness={0.75} />
        </mesh>
        <mesh geometry={smoothNormals(t.body)} material={outlineMaterial(OUTLINE / scale)} />
        {t.gems && (
          <mesh geometry={t.gems}>
            <meshStandardMaterial ref={gem} vertexColors flatShading emissive={c.gem} emissiveIntensity={0.6} roughness={0.2} />
          </mesh>
        )}
      </group>
      {level > 1 && (
        <mesh ref={rune} position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.98, 1.12, 8, 1]} />
          <meshBasicMaterial color={c.gem} transparent opacity={0.75} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

/** Tầm bắn (cho RangeRing) */
export const towerRange = (kind: TowerKind, level: number) => TOWERS[kind].levels[level].range;
