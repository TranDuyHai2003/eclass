"use client";
/**
 * Nhân vật KayKit (CC0, Kay Lousberg — public/games/phao-dai/chars/LICENSE-*.txt), đóng gói bằng
 * scripts/phao-dai-pack-characters.mjs (docs/ai-reviews/phao-dai/PLAN-do-hoa-moi.md).
 *
 * - Quân địch có thể đông (60+ con): mô hình riêng (creatures.ts) "nướng" sẵn động tác thành vài khung hình tĩnh, mỗi khung một
 *   InstancedMesh → mỗi con chọn khung theo thời gian, máy yếu vẫn chạy được, không cần khung xương mỗi con.
 * - Đội phòng thủ trên tháp (tối đa 8): mô hình có xương thật + AnimationMixer, đổi động tác khi bắn / khi thắng.
 */
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { EnemyKind, TowerKind } from "@/lib/phao-dai/config";
import type { Controller } from "./controller";
import { bakeCreature } from "./creatures";
import { addOutline } from "./outline";

export const CHAR_BASE = "/games/phao-dai/chars/";
export type CharFile = "warrior" | "barbarian" | "mage" | "rogue";
/** Quái dựng riêng bằng Blender (creatures.ts) */
const CREATURES = { wolf: "wolf", golem: "golem-da", bat: "bat" } as const;
const creatureUrl = (k: keyof typeof CREATURES) => `${CHAR_BASE}${CREATURES[k]}.glb`;
export const charUrl = (f: CharFile) => `${CHAR_BASE}${f}.glb`;

export function preloadChars() {
  for (const f of ["warrior", "barbarian", "mage", "rogue"] as CharFile[]) useGLTF.preload(charUrl(f));
  for (const k of Object.keys(CREATURES) as (keyof typeof CREATURES)[]) useGLTF.preload(creatureUrl(k));
  useGLTF.preload(`${CHAR_BASE}golem.glb`);
}

/** Quân địch: chiều cao trên bản đồ, tốc độ phát động tác, màu nhân thêm, độ lệch khi đi so le hai hàng (chỉ phần vẽ) */
export const ENEMY_CHAR: Record<EnemyKind, { height: number; rate: number; tint: [number, number, number]; lane: number }> = {
  wolf: { height: 1.3, rate: 1.1, tint: [1.2, 1.2, 1.2], lane: 0.4 },
  golem: { height: 1.65, rate: 0.95, tint: [1.15, 1.15, 1.15], lane: 0.3 },
  bat: { height: 1.12, rate: 1.1, tint: [1.2, 1.2, 1.2], lane: 0.5 },
  // Trùm vẽ riêng ở Boss.tsx, ở đây chỉ dùng chiều cao + tốc độ
  boss: { height: 3.1, rate: 0.6, tint: [1, 1, 1], lane: 0 },
};
/** Chiều cao thanh máu theo loại quái (tính cả độ bay của quái bay) */
export const CHAR_HP_BAR_Y: Record<EnemyKind, number> = { wolf: 1.6, golem: 2.0, bat: 2.8, boss: 3.75 };

export interface Baked {
  /** Mỗi khung một hình (đã gộp mọi phần, nhóm theo vật liệu) */
  frames: THREE.BufferGeometry[];
  materials: THREE.Material[];
  /** Độ dài động tác (giây) */
  duration: number;
  /** Tỉ lệ để cao bằng 1 đơn vị */
  unit: number;
}

const bakeCache = new Map<string, Baked>();
const cached = (key: string, make: () => Baked) => {
  const hit = bakeCache.get(key) ?? make();
  bakeCache.set(key, hit);
  return hit;
};
/** Trùm không nướng khung hình */
const NONE: Baked = { frames: [], materials: [], duration: 1, unit: 1 };

/** Nướng động tác đi (lặp) + ngã (một lần) của mỗi loại quái */
export function useEnemyBakes(frameCount: number) {
  const wolf = useGLTF(creatureUrl("wolf")).scene;
  const golem = useGLTF(creatureUrl("golem")).scene;
  const bat = useGLTF(creatureUrl("bat")).scene;
  return useMemo(() => {
    const walk = { boss: NONE } as Record<EnemyKind, Baked>;
    const death = { boss: NONE } as Record<EnemyKind, Baked>;
    for (const [k, scene] of Object.entries({ wolf, golem, bat }) as [EnemyKind, THREE.Object3D][]) {
      walk[k] = cached(`${k}:walk:${frameCount}`, () => bakeCreature(scene, "walk", frameCount, true));
      death[k] = cached(`${k}:death`, () => bakeCreature(scene, "death", 8, false));
    }
    return { walk, death };
  }, [wolf, golem, bat, frameCount]);
}

/** Đội phòng thủ: nhân vật theo tháp + động tác nghỉ / bắn / mừng */
export const CREW: Record<TowerKind, { file: CharFile; idle: string; attack: string; height: number }> = {
  cannon: { file: "barbarian", idle: "2H_Melee_Idle", attack: "2H_Melee_Attack_Chop", height: 1.2 },
  tesla: { file: "mage", idle: "Idle", attack: "Spellcast_Shoot", height: 1.1 },
  frost: { file: "rogue", idle: "1H_Ranged_Aiming", attack: "1H_Ranged_Shoot", height: 1.1 },
};

/**
 * Nhân vật đứng trên tháp: quay về mục tiêu, bắn thì làm động tác tấn công rồi về nghỉ, thắng trận thì mừng.
 * `follow` = false: nhóm cha đã xoay (pháo thủ). Gốc nhân vật ở chân, mặt hướng +z (aim của engine = atan2(dx, dz)).
 */
export function TowerCrew({ ctrl, id, kind, y, x = 0, z = 0, scale = 1, follow = true }: { ctrl: Controller; id: number; kind: TowerKind; y: number; x?: number; z?: number; scale?: number; follow?: boolean }) {
  const c = CREW[kind];
  const gltf = useGLTF(charUrl(c.file));
  const { root, mixer, actions, unit } = useMemo(() => {
    const r = cloneSkinned(gltf.scene);
    r.traverse((o) => {
      o.castShadow = true;
      o.frustumCulled = false;
    });
    const box = new THREE.Box3().setFromObject(r);
    addOutline(r, 0.03, c.height / Math.max(0.01, box.max.y - box.min.y));
    const mx = new THREE.AnimationMixer(r);
    const get = (n: string) => {
      const clip = gltf.animations.find((a) => a.name === n);
      if (!clip) throw new Error(`Không có động tác ${n}`);
      return mx.clipAction(clip);
    };
    const acts = { idle: get(c.idle), attack: get(c.attack), cheer: get("Cheer") };
    acts.attack.setLoop(THREE.LoopOnce, 1);
    acts.attack.clampWhenFinished = true;
    // lệch pha để các nhân vật không thở cùng nhịp
    acts.idle.time = (id * 0.37) % acts.idle.getClip().duration;
    return { root: r, mixer: mx, actions: acts, unit: 1 / Math.max(0.01, box.max.y - box.min.y) };
  }, [gltf, c.idle, c.attack, c.height, id]);
  const state = useRef({ seq: 0, mode: "idle" as "idle" | "attack" | "cheer", until: 0, yaw: 0 });
  const holder = useRef<THREE.Group>(null);

  useEffect(() => {
    actions.idle.play();
    return () => {
      mixer.stopAllAction();
    };
  }, [actions, mixer]);

  useFrame((_, d) => {
    const s = state.current;
    const g = ctrl.game;
    const t = g.towers.find((x) => x.id === id);
    // sự kiện bắn mới của tháp này
    for (let i = ctrl.fx.length - 1; i >= 0; i--) {
      const f = ctrl.fx[i];
      if (f.seq <= s.seq) break;
      if (f.ev.type === "fire" && f.ev.tower === id && s.mode !== "cheer") {
        actions.attack.reset().setEffectiveTimeScale(1.6).fadeIn(0.06).play();
        actions.idle.fadeOut(0.06);
        s.mode = "attack";
        s.until = ctrl.clock + actions.attack.getClip().duration / 1.6;
        break;
      }
    }
    s.seq = ctrl.fxSeq;
    if (s.mode === "attack" && ctrl.clock >= s.until) {
      actions.idle.reset().fadeIn(0.15).play();
      actions.attack.fadeOut(0.15);
      s.mode = "idle";
    }
    if (g.phase === "won" && s.mode !== "cheer") {
      actions.cheer.reset().fadeIn(0.2).play();
      actions.idle.fadeOut(0.2);
      actions.attack.fadeOut(0.2);
      s.mode = "cheer";
    }
    mixer.update(Math.min(d, 0.1));
    if (follow && holder.current && t) {
      let diff = t.aim - s.yaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      s.yaw += diff * Math.min(1, d * 8);
      holder.current.rotation.y = s.yaw;
    }
  });

  return (
    <group ref={holder} position={[x, y, z]}>
      <primitive object={root} scale={unit * c.height * scale} />
    </group>
  );
}
