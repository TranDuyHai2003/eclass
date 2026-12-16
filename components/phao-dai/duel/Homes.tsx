"use client";
/** Hai ngôi nhà của chế độ đối kháng: lâu đài lớn dần theo cấp (mô hình riêng mỗi phe) và viên Pha Lê phải giữ. */
import { useFrame } from "@react-three/fiber";
import { Suspense, useCallback, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { DUEL_MAP } from "@/lib/phao-dai/duel/field";
import type { Side } from "@/lib/phao-dai/duel/types";
import { CoreGem } from "../Castle";
import { glowMaterial } from "../creatures";
import { castleSeen, homesOf, seenSize } from "../decor";
import { outlineHull, outlineMaterial } from "../outline";
import { useProp } from "../props";
import { markShadows } from "../shadows";
import { TURN } from "../turn";
import type { DuelController } from "./DuelController";

export const HOMES = homesOf(DUEL_MAP);
const TEAM = ["nha-xanh", "nha-do"];
const GEM = [undefined, "#ff7a5c"];
/** Lâu đài là thứ to nhất trên sân */
const SIZE = 1.22;
/** Cấp lâu đài 1…5 → một trong ba dáng */
const shapeOf = (level: number) => (level >= 5 ? 3 : level >= 3 ? 2 : 1);

function Keep({ side, level, az, high, rich, ctrl }: { side: Side; level: number; az: number; high: boolean; rich: boolean; ctrl: DuelController }) {
  const geo = useProp(`canh/${TEAM[side]}-${shapeOf(level)}`);
  const ref = useRef<THREE.Group>(null);
  const { core, castle } = HOMES[side];
  const seen = useMemo(() => castleSeen(DUEL_MAP, az, castle), [az, castle]);
  const pop = useRef({ level, at: -9 });
  useLayoutEffect(() => markShadows(), [geo]);
  useFrame(() => {
    if (pop.current.level !== level) {
      pop.current = { level, at: ctrl.clock };
      ctrl.shine(castle.x, castle.z);
    }
    const k = ctrl.clock - pop.current.at;
    // đứng chắn giữa máy quay và đường thì thu lại
    const s = SIZE * seenSize(seen, TURN.value.z);
    ref.current?.scale.setScalar(Math.max(0.001, s * (k < 0.5 ? 1 + Math.sin((k / 0.5) * Math.PI) * 0.14 : 1)));
  });
  return (
    <group ref={ref} position={[castle.x, 0, castle.z]} rotation={[0, Math.atan2(core.x - castle.x, core.z - castle.z), 0]}>
      <mesh geometry={geo} material={glowMaterial(rich)} castShadow={high} receiveShadow={high} raycast={() => null}>
        <mesh geometry={outlineHull(geo, high)} material={outlineMaterial(0.03)} raycast={() => null} />
      </mesh>
    </group>
  );
}

export function Home({ ctrl, side, level, left, az, high, rich }: { ctrl: DuelController; side: Side; level: number; /** Máu Pha Lê lúc không giao tranh, 0…1 */ left: number; az: number; high: boolean; rich: boolean }) {
  const look = useCallback(() => ctrl.look(side, left), [ctrl, side, left]);
  return (
    <>
      <Suspense fallback={null}>
        <Keep ctrl={ctrl} side={side} level={level} az={az} high={high} rich={rich} />
      </Suspense>
      <CoreGem ctrl={ctrl} high={rich} at={HOMES[side].core} tint={GEM[side]} look={look} />
    </>
  );
}
