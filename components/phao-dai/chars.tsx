"use client";
/**
 * Nhân vật KayKit (CC0, Kay Lousberg — public/games/phao-dai/chars/LICENSE-*.txt), đóng gói bằng
 * scripts/phao-dai-pack-characters.mjs (docs/ai-reviews/phao-dai/PLAN-do-hoa-moi.md).
 *
 * - Quân địch có thể đông (60+ con): "nướng" sẵn động tác thành vài khung hình tĩnh (tính skinning một lần trên CPU),
 *   mỗi khung một InstancedMesh → mỗi con chọn khung theo thời gian, máy yếu vẫn chạy được, không cần khung xương mỗi con.
 * - Đội phòng thủ trên tháp (tối đa 8): mô hình có xương thật + AnimationMixer, đổi động tác khi bắn / khi thắng.
 */
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { EnemyKind, TowerKind } from "@/lib/phao-dai/config";
import type { Controller } from "./controller";
import { addOutline } from "./outline";

export const CHAR_BASE = "/games/phao-dai/chars/";
export type CharFile = "minion" | "warrior" | "mage-skel" | "barbarian" | "mage" | "rogue";
export const charUrl = (f: CharFile) => `${CHAR_BASE}${f}.glb`;

export function preloadChars() {
  for (const f of ["minion", "warrior", "mage-skel", "barbarian", "mage", "rogue"] as CharFile[]) useGLTF.preload(charUrl(f));
  useGLTF.preload(`${CHAR_BASE}golem.glb`);
}

/** Quân địch: mô hình, động tác đi, chiều cao trên bản đồ, tốc độ phát động tác, màu nhuộm */
export const ENEMY_CHAR: Record<EnemyKind, { file: CharFile; walk: string; height: number; rate: number; tint: [number, number, number] }> = {
  wolf: { file: "minion", walk: "Running_A", height: 1.25, rate: 1.25, tint: [1, 1, 1] },
  golem: { file: "warrior", walk: "Walking_D_Skeletons", height: 1.6, rate: 0.9, tint: [1, 1, 1] },
  bat: { file: "mage-skel", walk: "Jump_Idle", height: 1.2, rate: 1, tint: [1, 1, 1] },
  // Trùm: chiến binh to gấp đôi, nhuộm đỏ dung nham
  boss: { file: "warrior", walk: "Walking_D_Skeletons", height: 3.1, rate: 0.6, tint: [1.5, 0.72, 0.5] },
};
/** Chiều cao thanh máu theo loại quái (tính cả độ bay của quái bay) */
export const CHAR_HP_BAR_Y: Record<EnemyKind, number> = { wolf: 1.5, golem: 1.85, bat: 2.7, boss: 3.75 };

export interface Baked {
  /** Mỗi khung một hình (đã gộp mọi phần, nhóm theo vật liệu) */
  frames: THREE.BufferGeometry[];
  materials: THREE.Material[];
  /** Độ dài động tác (giây) */
  duration: number;
  /** Tỉ lệ để cao bằng 1 đơn vị */
  unit: number;
}

const _m = new THREE.Matrix4();
const _sum = new THREE.Matrix4();
const _n3 = new THREE.Matrix3();
const _v = new THREE.Vector3();
const _nv = new THREE.Vector3();

/** Tư thế hiện tại của một SkinnedMesh → hình tĩnh (vị trí + pháp tuyến + uv), trong toạ độ của gốc mô hình */
function skinnedToStatic(mesh: THREE.SkinnedMesh): THREE.BufferGeometry {
  const src = mesh.geometry;
  const pos = src.attributes.position;
  const nor = src.attributes.normal;
  const si = src.attributes.skinIndex;
  const sw = src.attributes.skinWeight;
  const sk = mesh.skeleton;
  sk.update();
  const bm = sk.boneMatrices!;
  const outP = new Float32Array(pos.count * 3);
  const outN = new Float32Array(pos.count * 3);
  const world = mesh.matrixWorld;
  for (let i = 0; i < pos.count; i++) {
    _sum.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(i, k);
      if (!w) continue;
      _m.fromArray(bm, si.getComponent(i, k) * 16);
      const e = _sum.elements;
      const a = _m.elements;
      for (let c = 0; c < 16; c++) e[c] += a[c] * w;
    }
    // giống shader: bindMatrixInverse * skin * bindMatrix, rồi ma trận thế giới của lưới
    _m.multiplyMatrices(mesh.bindMatrixInverse, _sum).multiply(mesh.bindMatrix).premultiply(world);
    _v.fromBufferAttribute(pos, i).applyMatrix4(_m);
    outP.set([_v.x, _v.y, _v.z], i * 3);
    // xương KayKit chỉ xoay + tỉ lệ đều → dùng thẳng phần 3×3 cho pháp tuyến (bỏ phép nghịch đảo mỗi đỉnh)
    _n3.setFromMatrix4(_m);
    _nv.fromBufferAttribute(nor, i).applyMatrix3(_n3).normalize();
    outN.set([_nv.x, _nv.y, _nv.z], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(outP, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(outN, 3));
  if (src.attributes.uv) g.setAttribute("uv", src.attributes.uv.clone());
  if (src.index) g.setIndex(src.index.clone());
  return g;
}

function staticPart(mesh: THREE.Mesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const src = mesh.geometry;
  g.setAttribute("position", src.attributes.position.clone());
  g.setAttribute("normal", src.attributes.normal.clone());
  if (src.attributes.uv) g.setAttribute("uv", src.attributes.uv.clone());
  if (src.index) g.setIndex(src.index.clone());
  g.applyMatrix4(mesh.matrixWorld);
  return g;
}

const bakeCache = new Map<string, Baked>();

/**
 * Nướng một động tác thành `count` khung (khung cuối = cuối động tác nếu `loop` = false). Gộp mọi phần của mô hình,
 * mỗi vật liệu một nhóm (InstancedMesh vẽ nhiều vật liệu theo nhóm).
 */
export function bakeClip(scene: THREE.Object3D, clips: THREE.AnimationClip[], clipName: string, count: number, loop: boolean, key: string): Baked {
  const hit = bakeCache.get(key);
  if (hit) return hit;
  const clip = clips.find((c) => c.name === clipName);
  if (!clip) throw new Error(`Không có động tác ${clipName}`);
  const root = cloneSkinned(scene);
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  root.scale.set(1, 1, 1);
  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(clip);
  action.play();
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o.visible) meshes.push(o as THREE.Mesh);
  });
  const materials: THREE.Material[] = [];
  const matIndex = (m: THREE.Material) => {
    const i = materials.findIndex((x) => x.name === m.name);
    if (i >= 0) return i;
    materials.push(m);
    return materials.length - 1;
  };
  const frames: THREE.BufferGeometry[] = [];
  for (let f = 0; f < count; f++) {
    const t = loop ? (f / count) * clip.duration : (f / Math.max(1, count - 1)) * clip.duration * 0.999;
    mixer.setTime(t);
    root.updateMatrixWorld(true);
    const byMat = new Map<number, THREE.BufferGeometry[]>();
    for (const m of meshes) {
      const g = (m as THREE.SkinnedMesh).isSkinnedMesh ? skinnedToStatic(m as THREE.SkinnedMesh) : staticPart(m);
      const mi = matIndex(Array.isArray(m.material) ? m.material[0] : m.material);
      byMat.set(mi, [...(byMat.get(mi) ?? []), g.index ? g.toNonIndexed() : g]);
    }
    const groups = [...byMat.entries()].sort((a, b) => a[0] - b[0]).map(([mi, gs]) => ({ mi, g: gs.length === 1 ? gs[0] : mergeGeometries(gs, false)! }));
    const merged = mergeGeometries(groups.map((x) => x.g), true);
    if (!merged) throw new Error(`Không gộp được ${key}`);
    // nhóm i của hình gộp ↔ vật liệu groups[i].mi
    merged.groups.forEach((gr, i) => (gr.materialIndex = groups[i].mi));
    merged.computeBoundingSphere();
    frames.push(merged);
  }
  mixer.stopAllAction();
  const box = new THREE.Box3().setFromBufferAttribute(frames[0].attributes.position as THREE.BufferAttribute);
  const height = Math.max(0.01, box.max.y - box.min.y);
  const baked: Baked = { frames, materials, duration: clip.duration, unit: 1 / height };
  bakeCache.set(key, baked);
  return baked;
}

/** Nướng động tác đi (lặp) + ngã (một lần) của mỗi loại quái */
export function useEnemyBakes(frameCount: number) {
  const minion = useGLTF(charUrl("minion"));
  const warrior = useGLTF(charUrl("warrior"));
  const mage = useGLTF(charUrl("mage-skel"));
  return useMemo(() => {
    const src: Record<CharFile, { scene: THREE.Object3D; animations: THREE.AnimationClip[] }> = { minion, warrior, "mage-skel": mage } as never;
    const walk = {} as Record<EnemyKind, Baked>;
    const death = {} as Record<EnemyKind, Baked>;
    for (const k of Object.keys(ENEMY_CHAR) as EnemyKind[]) {
      const c = ENEMY_CHAR[k];
      const s = src[c.file];
      walk[k] = bakeClip(s.scene, s.animations, c.walk, frameCount, true, `${c.file}:${c.walk}:${frameCount}`);
      death[k] = bakeClip(s.scene, s.animations, "Death_A", 8, false, `${c.file}:Death_A:8`);
    }
    return { walk, death };
  }, [minion, warrior, mage, frameCount]);
}

/** Đội phòng thủ: nhân vật theo tháp + động tác nghỉ / bắn / mừng */
export const CREW: Record<TowerKind, { file: CharFile; idle: string; attack: string; height: number }> = {
  cannon: { file: "barbarian", idle: "2H_Melee_Idle", attack: "2H_Melee_Attack_Chop", height: 1.2 },
  tesla: { file: "mage", idle: "Idle", attack: "Spellcast_Shoot", height: 1.1 },
  frost: { file: "rogue", idle: "1H_Ranged_Aiming", attack: "1H_Ranged_Shoot", height: 1.1 },
};

/**
 * Nhân vật đứng trên tháp: quay về mục tiêu, bắn thì làm động tác tấn công rồi về nghỉ, thắng trận thì mừng.
 * Gốc nhân vật ở chân, mặt hướng +z (aim của engine = atan2(dx, dz)).
 */
export function TowerCrew({ ctrl, id, kind, y, x = 0, z = 0, scale = 1 }: { ctrl: Controller; id: number; kind: TowerKind; y: number; x?: number; z?: number; scale?: number }) {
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
    if (holder.current && t) {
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
