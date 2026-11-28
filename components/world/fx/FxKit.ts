"use client";
/**
 * FX kit modelled in Blender (public/world/fx/fxkit.glb): anime sparkle star, crystal shard, cyber hex chip,
 * light arrow, brilliant gem, quantum orbital, crescent slash ribbon (UV), zigzag bolt ribbon (UV),
 * crystal meteor, accretion disk, photon ring. Geometries are shared by every pool / instanced mesh.
 */
import { useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { worldAsset } from "@/lib/world/avatars";
import { toonize } from "./glbToon";

const FX_GLB = worldAsset("fx/fxkit.glb");
useGLTF.preload(FX_GLB);

export type FxGeoName = "fx_star" | "fx_shard" | "fx_hex" | "fx_arrow" | "fx_gem" | "fx_orbital" | "fx_slash" | "fx_bolt" | "fx_disk" | "fx_photon";

const NAMES: FxGeoName[] = ["fx_star", "fx_shard", "fx_hex", "fx_arrow", "fx_gem", "fx_orbital", "fx_slash", "fx_bolt", "fx_disk", "fx_photon"];
/**
 * Hình học dùng chung CẢ MODULE theo GLB (useGLTF giữ GLB mãi): trước đây mỗi lần gắn (mỗi lần vào Hub: CombatFx, DropsView,
 * OrbitersView…) lại clone 10 lưới mà không dispose → rò geometry trên GPU mỗi vòng chuyển cảnh (docs/ai-reviews/perf/SMOOTHNESS.md).
 */
const GEO = new WeakMap<object, Record<FxGeoName, THREE.BufferGeometry>>();
function kitGeo(scene: THREE.Object3D): Record<FxGeoName, THREE.BufferGeometry> {
  let geo = GEO.get(scene);
  if (geo) return geo;
  geo = {} as Record<FxGeoName, THREE.BufferGeometry>;
  for (const n of NAMES) {
    const node = scene.getObjectByName(n);
    let mesh: THREE.Mesh | null = null;
    node?.traverse((o) => {
      if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh;
    });
    geo[n] = (mesh as THREE.Mesh | null)?.geometry.clone() ?? new THREE.IcosahedronGeometry(0.5, 0);
  }
  // Vệt chém xuất trong mặt phẳng đứng → xoay về mặt phẳng ngang, cung hướng +Z như cũ
  geo.fx_slash.rotateX(Math.PI / 2);
  GEO.set(scene, geo);
  return geo;
}

export function useFxKit() {
  const gltf = useGLTF(FX_GLB);
  return useMemo(() => {
    const geo = kitGeo(gltf.scene);
    // thiên thạch: một Object3D gắn vào cảnh → mỗi chỗ dùng một bản (lưới dùng chung với GLB, không tạo geometry mới)
    const meteorSrc = gltf.scene.getObjectByName("fx_meteor");
    const meteor = meteorSrc ? toonize(meteorSrc) : null;
    return { geo, meteor };
  }, [gltf]);
}
