"use client";
/**
 * Phòng Học cùng nhau dựng trong Blender (scripts/study-room.py → public/world/study/study.glb, nén scripts/glb-meshopt.mjs):
 *  - study_a / study_b: vỏ phòng + nội thất, màu VÀ ánh sáng đã bake vào atlas (Kuwahara "vết cọ") → MeshBasicMaterial;
 *  - study_vc: sách + đồ nhỏ + chi tiết mảnh, ánh sáng bake vào màu đỉnh (COLOR_0) → MeshBasicMaterial({ vertexColors });
 *  - glow_*: đèn lồng, bóng đèn, đèn giấy, giếng trời, than hồng, ô kính trên cửa → màu HDR (Bloom bắt sáng nhẹ).
 * Không cần đèn thời gian thực cho phòng (đèn trong StudyRoom chỉ để chiếu nhân vật) → ~10 lệnh vẽ cho cả phòng.
 *
 * Tải KHÔNG qua Suspense: chưa xong / hỏng (chưa tải lên CDN, mạng lỗi, máy không giải được meshopt) → `fallback`
 * (bản thủ tục StudyDecor) — không ném lỗi, không làm sập cảnh. Kết quả tải dùng chung cả phiên (vào lại phòng không tải lại);
 * lỗi thì lần vào sau thử lại.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { worldAsset } from "@/lib/world/avatars";

export const STUDY_GLB = "study/study.glb";

/** màu HDR cho vật phát sáng (tuyến tính, > 1 → Bloom bắt nhẹ; không nhấp nháy) */
const GLOW: Record<string, [string, number]> = {
  glow_lantern: ["#ffc98a", 1.9],
  glow_bulb: ["#ffd9a0", 2.2],
  glow_andon: ["#ffe2b8", 1.6],
  glow_sky: ["#d6e6f5", 1.5],
  glow_ember: ["#ff7a30", 2.2],
  glow_transom: ["#ffd7a0", 1.4],
};

let pending: Promise<GLTF> | null = null;
function loadRoom(): Promise<GLTF> {
  if (!pending) {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    pending = loader.loadAsync(worldAsset(STUDY_GLB)).catch((e) => {
      pending = null;
      throw e;
    });
  }
  return pending;
}

/** Đổi vật liệu GLB sang MeshBasic (ánh sáng đã bake) */
function buildRoom(gltf: GLTF) {
  const root = gltf.scene.clone(true);
  const mats: THREE.Material[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const src = m.material as THREE.MeshStandardMaterial;
    const name = `${m.name}|${src.name ?? ""}`;
    const glow = Object.keys(GLOW).find((k) => name.includes(k));
    let mat: THREE.Material;
    if (glow) {
      const [hex, k] = GLOW[glow];
      mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) });
    } else if (src.map) {
      src.map.anisotropy = 4;
      mat = new THREE.MeshBasicMaterial({ map: src.map });
    } else {
      // sách / đồ nhỏ: màu đỉnh đã gồm ánh sáng
      const vc = !!m.geometry.getAttribute("color");
      mat = new THREE.MeshBasicMaterial({ vertexColors: vc, color: vc ? "#ffffff" : src.color });
    }
    mats.push(mat);
    m.material = mat;
    // tĩnh: không cập nhật ma trận mỗi khung
    m.matrixAutoUpdate = false;
    m.updateMatrix();
  });
  root.updateMatrixWorld(true);
  return { root, mats };
}

export function StudyGlb({ fallback }: { fallback: ReactNode }) {
  const [gltf, setGltf] = useState<GLTF | null>(null);
  useEffect(() => {
    let alive = true;
    loadRoom().then(
      (g) => alive && setGltf(g),
      (e) => console.warn("[study] chưa tải được phòng Blender — dùng bản dựng thủ tục", e),
    );
    return () => {
      alive = false;
    };
  }, []);
  const room = useMemo(() => (gltf ? buildRoom(gltf) : null), [gltf]);
  useEffect(() => () => room?.mats.forEach((m) => m.dispose()), [room]);
  if (!room) return <>{fallback}</>;
  return <primitive object={room.root} />;
}
