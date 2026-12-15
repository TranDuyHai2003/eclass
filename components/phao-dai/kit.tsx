"use client";
/**
 * Vài món lặt vặt từ bộ KayKit Medieval Hexagon (CC0, Kay Lousberg — public/games/phao-dai/kaykit/LICENSE.txt): thùng, hòm gỗ.
 * Lâu đài, tháp, cảnh vật giờ là mô hình riêng (props.tsx, Towers.tsx).
 */
import { useGLTF } from "@react-three/drei";
import { useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const BASE = "/games/phao-dai/kaykit/";

export const KIT = {
  barrel: "barrel",
  crate: "crate_A_big",
} as const;

export type KitName = keyof typeof KIT;

export const kitUrl = (n: KitName) => `${BASE}${KIT[n]}.gltf`;

/** Tải trước khi vào trận (gọi khi màn chọn hiện) */
export function preloadKit() {
  for (const n of Object.keys(KIT) as KitName[]) useGLTF.preload(kitUrl(n));
}

/** Cây đối tượng của mô hình (dùng với <Clone object=…>) */
export function useKitScene(n: KitName) {
  return useGLTF(kitUrl(n)).scene;
}

const merged = new Map<string, { geometry: THREE.BufferGeometry; material: THREE.Material }>();

/** Gộp mọi lưới của mô hình (đã nhân ma trận) thành một hình + một vật liệu — cho InstancedMesh */
export function useKitGeometry(n: KitName) {
  const scene = useKitScene(n);
  return useMemo(() => {
    const hit = merged.get(n);
    if (hit) return hit;
    scene.updateMatrixWorld(true);
    const parts: THREE.BufferGeometry[] = [];
    let material: THREE.Material | null = null;
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const g = m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
      parts.push(g.index ? g.toNonIndexed() : g);
      material ??= m.material as THREE.Material;
    });
    const geometry = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
    if (!geometry || !material) throw new Error(`KayKit: không gộp được ${n}`);
    geometry.computeBoundingSphere();
    const out = { geometry, material };
    merged.set(n, out);
    return out;
  }, [n, scene]);
}
