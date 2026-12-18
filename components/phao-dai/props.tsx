"use client";
/**
 * Mô hình cảnh vật riêng của từng bản đồ, dựng bằng Blender (scripts/phao-dai-canh.py, PLAN-do-hoa-moi mục 8): lâu đài, cổng quái,
 * nhà, nấm, tượng, núi lửa… Mỗi file một lưới, màu theo đỉnh; chỉ tải bộ của bản đồ đang hiện.
 */
import { useGLTF } from "@react-three/drei";
import { useMemo } from "react";
import * as THREE from "three";
import { poseGeometry, readModel } from "./creatures";
import type { DecorKind } from "./decor";

const url = (file: string) => `/games/phao-dai/${file}.glb`;

/** Loại vật → tên mô hình trong canh/ theo bản đồ (nhiều mô hình: xen kẽ nhau) */
export const PROPS: Record<string, Partial<Record<DecorKind, string[]>>> = {
  valley: { cottage: ["cottage-a", "cottage-b"], oak: ["oak"], well: ["well"], farm: ["farm"], boulder: ["boulder-valley"], shard: ["shard-blue"] },
  duel: { cottage: ["cottage-a", "cottage-b"], oak: ["oak"], farm: ["farm"], boulder: ["boulder-valley"], shard: ["shard-red", "shard-blue"] },
  mist: { statue: ["statue"], ruin: ["ruin"], shroom: ["shroom-a", "shroom-b"], gnarl: ["gnarl"], lantern: ["lantern"], boulder: ["boulder-mist"], shard: ["shard-violet", "shard-blue"] },
  lava: { volcano: ["volcano"], bones: ["bones"], basalt: ["basalt"], vent: ["vent"], ember: ["ember-tree"], boulder: ["boulder-lava"], shard: ["shard-red"] },
};
const setOf = (mapId: string) => (PROPS[mapId] ? mapId : "valley");
export const castleFile = (mapId: string) => `canh/castle-${setOf(mapId)}`;
export const gateFile = (mapId: string) => `canh/gate-${setOf(mapId)}`;
/** Mọi file một bản đồ cần (`gates` = có lâu đài và cổng quái đứng yên trong cảnh) */
export const propFiles = (mapId: string, gates = true) => [...(gates ? [castleFile(mapId), gateFile(mapId)] : []), ...Object.values(PROPS[setOf(mapId)]).flat().map((n) => `canh/${n}`)];

export const preloadFiles = (files: string[]) => files.forEach((f) => useGLTF.preload(url(f)));

const geos = new WeakMap<THREE.Object3D, THREE.BufferGeometry>();

function geometryOf(scene: THREE.Object3D, file: string) {
  const hit = geos.get(scene);
  if (hit) return hit;
  let src: THREE.BufferGeometry | null = null;
  scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) src = (o as THREE.Mesh).geometry;
  });
  if (!src) throw new Error(`Mô hình ${file} trống`);
  const g = poseGeometry(readModel(src, scene.userData.scale));
  // mô hình phủ tranh: giữ tranh cạnh lưới để chỗ vẽ chọn vật liệu phủ tranh (paintedOf)
  let art: THREE.Texture | null = null;
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) art = (m.material as THREE.MeshStandardMaterial).map ?? null;
  });
  if (art && g.attributes.aArt) g.userData.art = art;
  geos.set(scene, g);
  return g;
}

/** `file` tính từ public/games/phao-dai, không có đuôi: "canh/oak", "thap/cannon-1" */
export function useProp(file: string): THREE.BufferGeometry {
  const { scene } = useGLTF(url(file));
  return useMemo(() => geometryOf(scene, file), [scene, file]);
}

/** Nhiều mô hình một lúc (cùng thứ tự với `files`) */
export function useProps(files: string[]): THREE.BufferGeometry[] {
  const all = useGLTF(useMemo(() => files.map(url), [files]));
  return useMemo(() => all.map((g, i) => geometryOf(g.scene, files[i])), [all, files]);
}
