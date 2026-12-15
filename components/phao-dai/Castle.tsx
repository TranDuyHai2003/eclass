"use client";
/**
 * Pha Lê ở cuối đường: lơ lửng trên bệ, loé đỏ khi quái lọt vào, thua thì vỡ. Lâu đài và bệ đá nằm trong khối cảnh tĩnh (Scenery.tsx).
 */
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import type { Controller } from "./controller";
import { PALETTE } from "./models";
import { outlineMaterial, smoothNormals } from "./outline";
import { softTexture } from "./textures";

export function CoreGem({ ctrl, high }: { ctrl: Controller; high: boolean }) {
  const c = ctrl.game.map.core;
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
  return (
    <group position={[c.x, 0, c.z]}>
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
      {high && <pointLight position={[0, 2.1, 0]} color={PALETTE.crystal} intensity={6} distance={6} />}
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
