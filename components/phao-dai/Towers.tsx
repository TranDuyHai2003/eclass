"use client";
/**
 * Tháp: ba loại × ba cấp, mô hình riêng dựng bằng Blender (scripts/phao-dai-thap.py, PLAN-do-hoa-moi mục 8). Trên đỉnh có người canh
 * (nhân vật KayKit, chars.tsx); tháp Pháo có nòng xoay về mục tiêu, giật lùi khi bắn.
 */
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import type { TowerKind } from "@/lib/phao-dai/config";
import { CREW, TowerCrew } from "./chars";
import type { Controller } from "./controller";
import { glowMaterial } from "./creatures";
import { PALETTE } from "./models";
import { outlineMaterial, smoothNormals } from "./outline";
import { useProp } from "./props";

/** Độ cao mặt sàn đỉnh tháp theo cấp — phải khớp TOP trong scripts/phao-dai-thap.py (có test) */
export const TOWER_TOP: Record<TowerKind, number[]> = { cannon: [0.95, 1.15, 1.35], tesla: [1.3, 1.55, 1.8], frost: [1.2, 1.45, 1.7] };
export const towerFile = (kind: TowerKind, level: number) => `thap/${kind}-${level + 1}`;
const headFile = (level: number) => `thap/phao-dau-${level + 1}`;
const KINDS: TowerKind[] = ["cannon", "tesla", "frost"];
export const towerFiles = () => [...KINDS.flatMap((k) => [0, 1, 2].map((l) => towerFile(k, l))), ...[0, 1, 2].map(headFile)];

/** Đế bệ cao 0,2 */
const BASE = 0.2;
const OUTLINE = 0.03;
/** Quả cầu phép bay trên đầu người canh (so với sàn) */
const ORB_ABOVE = (kind: TowerKind) => CREW[kind].height + 0.42;
const GEM: Record<TowerKind, string> = { cannon: "#ffb03a", tesla: "#c77dff", frost: "#6fe6ff" };
const RECOIL = 0.35;

/** Độ cao gốc đạn / tia sét: miệng nòng pháo, hoặc quả cầu trên đầu người canh */
export const towerMuzzle = (kind: TowerKind, level: number) => BASE + TOWER_TOP[kind][level] + (kind === "cannon" ? 0.2 : ORB_ABOVE(kind) - 0.35);

function Part({ name, high }: { name: string; high: boolean }) {
  const geo = useProp(name);
  return (
    <mesh geometry={geo} material={glowMaterial()} castShadow={high} receiveShadow={high}>
      <mesh geometry={smoothNormals(geo)} material={outlineMaterial(OUTLINE)} />
    </mesh>
  );
}

export function Tower({ ctrl, id, pad, kind, level, high, onSelect }: { ctrl: Controller; id: number; pad: number; kind: TowerKind; level: number; high: boolean; onSelect: (pad: number) => void }) {
  const p = ctrl.game.map.pads[pad];
  const root = useRef<THREE.Group>(null);
  const orb = useRef<THREE.Group>(null);
  const rune = useRef<THREE.Mesh>(null);
  const pop = useRef({ level: -1, at: 0 });
  const top = TOWER_TOP[kind][level];

  useFrame((_, d) => {
    if (pop.current.level !== level) pop.current = { level, at: ctrl.clock };
    const k = ctrl.clock - pop.current.at;
    if (root.current) root.current.scale.setScalar(k < 0.4 ? 1 + Math.sin((k / 0.4) * Math.PI) * 0.2 : 1);
    if (orb.current) {
      orb.current.rotation.y += d * 1.6;
      orb.current.position.y = top + ORB_ABOVE(kind) + Math.sin(ctrl.clock * 3 + id) * 0.07;
    }
    if (rune.current) rune.current.rotation.z += d * 0.5;
  });

  return (
    <group
      ref={root}
      position={[p.x, BASE, p.z]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(pad);
      }}
    >
      <Part name={towerFile(kind, level)} high={high} />
      {kind === "cannon" ? <Gun ctrl={ctrl} id={id} level={level} y={top} high={high} /> : <TowerCrew ctrl={ctrl} id={id} kind={kind} y={top} />}
      {/* vạch cấp vàng trên đế */}
      {Array.from({ length: level + 1 }, (_, i) => (
        <mesh key={i} position={[(i - level / 2) * 0.22, 0.05, 1.0]}>
          <boxGeometry args={[0.15, 0.09, 0.09]} />
          <meshStandardMaterial color={PALETTE.gold} metalness={0.15} roughness={0.4} emissive="#6a4a00" emissiveIntensity={0.4} />
        </mesh>
      ))}
      {level > 1 && (
        <mesh ref={rune} position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.0, 1.14, 8, 1]} />
          <meshBasicMaterial color={GEM[kind]} transparent opacity={0.75} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </mesh>
      )}
      {kind === "tesla" && (
        <group ref={orb}>
          <mesh>
            <icosahedronGeometry args={[0.22 + level * 0.04, 0]} />
            <meshStandardMaterial color="#f7e36a" emissive="#c77dff" emissiveIntensity={1.6} flatShading toneMapped={false} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.36, 0.025, 6, 16]} />
            <meshStandardMaterial color="#c9a2ff" emissive="#8b5cf6" emissiveIntensity={1.2} toneMapped={false} />
          </mesh>
        </group>
      )}
      {kind === "frost" && (
        <group ref={orb}>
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
      {high && kind !== "cannon" && <pointLight position={[0, top + ORB_ABOVE(kind), 0]} color={GEM[kind]} intensity={1.5} distance={2.5} />}
    </group>
  );
}

/** Nòng pháo + pháo thủ đứng sau, cùng xoay về mục tiêu */
function Gun({ ctrl, id, level, y, high }: { ctrl: Controller; id: number; level: number; y: number; high: boolean }) {
  const turn = useRef<THREE.Group>(null);
  const barrel = useRef<THREE.Group>(null);
  useFrame((_, d) => {
    const t = ctrl.game.towers.find((x) => x.id === id);
    if (!t || !turn.current || !barrel.current) return;
    const diff = t.aim - turn.current.rotation.y;
    turn.current.rotation.y += Math.atan2(Math.sin(diff), Math.cos(diff)) * Math.min(1, d * 10);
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
    barrel.current.position.z = 0.24 - back * 0.22;
    barrel.current.rotation.x = -back * 0.12;
  });
  return (
    <group ref={turn} position={[0, y, 0]}>
      <group ref={barrel} position={[0, 0.03, 0.24]}>
        <Part name={headFile(level)} high={high} />
      </group>
      <TowerCrew ctrl={ctrl} id={id} kind="cannon" y={0.03} z={-0.46} scale={0.82} follow={false} />
    </group>
  );
}
