"use client";
/**
 * Lâu đài (mô hình riêng từng bản đồ, props.tsx) và bệ Pha Lê ở cuối đường. Tải bất đồng bộ (Suspense ở Scene).
 */
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import type { Controller } from "./controller";
import { glowMaterial } from "./creatures";
import { castleSpot } from "./decor";
import { PALETTE } from "./models";
import { outlineMaterial, smoothNormals } from "./outline";
import { castleFile, useProp } from "./props";
import { softTexture } from "./textures";

// ───────────── Lâu đài ─────────────

/** Lâu đài (mỗi bản đồ một sắc, props.tsx) sau bệ Pha Lê; Pha Lê lơ lửng trên bệ ở cuối đường, loé đỏ khi quái lọt vào */
export function Castle({ ctrl }: { ctrl: Controller }) {
  const map = ctrl.game.map;
  const c = map.core;
  const castle = useProp(castleFile(map.id));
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
      <mesh geometry={castle} material={glowMaterial()} position={[bx, 0, bz]} rotation={[0, face, 0]} castShadow receiveShadow>
        <mesh geometry={smoothNormals(castle)} material={outlineMaterial(0.03)} />
      </mesh>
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
