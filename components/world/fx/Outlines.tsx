"use client";
/**
 * `<Outlines>` của drei + giải phóng đúng khi gỡ.
 *
 * drei 10.7 tạo cho mỗi viền một bản sao hình học "nếp gấp" (toCreasedNormals, mặc định angle = π) và một vật liệu riêng, rồi định
 * dọn trong useEffect lúc gỡ — nhưng lúc đó ref của nhóm đã bị React gỡ (null) nên không dọn gì: mỗi lần gắn lại (đổi cảnh, avatar,
 * sinh vật…) rò một geometry trên GPU (đo: Valley ↔ Hub, docs/ai-reviews/perf/SMOOTHNESS.md). Ở đây bắt lấy nhóm viền ngay lúc gắn
 * (theo tên riêng) rồi tự dọn khi gỡ. Hình giữ nguyên (cùng component drei bên dưới).
 */
import { useEffect, useId, useRef } from "react";
import { Outlines as DreiOutlines } from "@react-three/drei";
import type * as THREE from "three";

type Props = Parameters<typeof DreiOutlines>[0];

export function Outlines(props: Props) {
  const name = `outline:${useId()}`;
  const probe = useRef<THREE.Group>(null);
  useEffect(() => {
    const parent = probe.current?.parent as THREE.Mesh | null | undefined;
    // nhóm viền drei là anh em của probe (cùng cha = lưới được viền)
    const group = parent?.children.find((c) => c.name === name);
    if (!parent || !group) return;
    return () => {
      for (const o of group.children) {
        const m = o as THREE.Mesh;
        // angle = 0 / lưới instance: viền dùng chính geometry của lưới cha → không đụng tới
        if (m.geometry && m.geometry !== parent.geometry) m.geometry.dispose();
        (m.material as THREE.Material | undefined)?.dispose();
      }
    };
  }, [name]);
  return (
    <>
      <DreiOutlines {...props} name={name} />
      <group ref={probe} />
    </>
  );
}
