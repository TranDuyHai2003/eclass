"use client";
/**
 * Cổng Bến Bình Lưu ở Quảng trường: giàn cẩu cảng có băng tải nhỏ trên đỉnh dầm chở kiện chạy ngang;
 * mặt cổng là "cửa sổ" shader nhìn ra đảo nhà máy (biển, đảo, vạch băng chạy). Bấm F → lỗ sâu tới vùng "factory".
 * Gắn trong scene/Hub.tsx (vị trí FACTORY_DOOR ở lib/world/hubLayout.ts).
 * Khung = model Blender `hx_factory_gate` (props/hub_factory_gate.glb, scripts/hub-factory-gate.py — bảng màu đảo Bến Bình Lưu
 * kiểu Endfield: tấm ốp kem, khung xanh ngọc đậm, sọc vàng an toàn, đèn bạc hà); thiếu node thì dùng khung thủ tục bên dưới.
 * Kiện hàng chạy trên băng tải đỉnh dầm (mặt băng cao BELT_TOP trong script Blender).
 */
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useGLTF } from "@react-three/drei";
import { worldAsset } from "@/lib/world/avatars";
import { toonize } from "../fx/glbToon";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { FACTORY_DOOR } from "@/lib/world/hubLayout";
import { MagicCircle } from "../fx/Effects";
import { GRADIENT } from "../fx/shaders";
import { fxReducedMotion } from "../fx/fxClock";
import { useWorld } from "../store";
import { Label3D } from "../ui/Labels";

const faceFrag = /* glsl */ `
uniform float uT; varying vec2 vUv;
void main(){
  vec2 p = vUv;
  vec3 c = mix(vec3(0.98, 0.84, 0.68), vec3(0.38, 0.64, 0.94), smoothstep(0.45, 1.0, p.y));
  // biển
  float sea = step(p.y, 0.46);
  c = mix(c, mix(vec3(0.16, 0.5, 0.72), vec3(0.4, 0.86, 0.86), smoothstep(0.0, 0.46, p.y)), sea);
  // đảo (hình thang) + băng chạy chữ V
  float isl = step(abs(p.x - 0.5) - (0.36 - (0.42 - p.y) * 0.5), 0.0) * step(0.18, p.y) * step(p.y, 0.42);
  c = mix(c, vec3(0.8, 0.89, 0.6), isl);
  float bl = isl * step(abs(p.y - 0.3), 0.035);
  float k = fract(p.x * 12.0 + abs(p.y - 0.3) * 20.0 - uT * 1.5);
  c = mix(c, mix(vec3(0.15, 0.16, 0.24), vec3(1.0, 0.8, 0.36), step(k, 0.3)), bl);
  // hải đăng
  float lh = step(abs(p.x - 0.22), 0.02) * step(0.4, p.y) * step(p.y, 0.62);
  c = mix(c, vec3(0.96, 0.94, 0.9), lh);
  c += vec3(1.0, 0.9, 0.5) * smoothstep(0.05, 0.0, length(p - vec2(0.22, 0.64))) * (0.6 + 0.4 * sin(uT * 3.0));
  gl_FragColor = vec4(c, 1.0);
}`;

const GATE_GLB = worldAsset("props/hub_factory_gate.glb");
/** mặt trên băng tải của model (scripts/hub-factory-gate.py BELT_TOP) + nửa cao kiện hàng */
const CRATE_Y = 5.02 + 0.12;

function GateFrame({ fallback }: { fallback: ReactNode }) {
  const glb = useGLTF(GATE_GLB).scene;
  const node = useMemo(() => {
    const src = glb.getObjectByName("hx_factory_gate");
    return src ? toonize(src) : null;
  }, [glb]);
  return node ? <primitive object={node} /> : <>{fallback}</>;
}

export function FactoryDoor() {
  const vi = useWorld((s) => s.lang === "vi");
  const face = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uT: { value: 0 } },
        vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: faceFrag,
        toneMapped: false,
      }),
    [],
  );
  const steel = useMemo(() => new THREE.MeshToonMaterial({ color: "#3fa7b5", gradientMap: GRADIENT }), []);
  const beam = useMemo(() => new THREE.MeshToonMaterial({ color: "#ffcf6b", gradientMap: GRADIENT }), []);
  const dark = useMemo(() => new THREE.MeshToonMaterial({ color: "#2f3850", gradientMap: GRADIENT }), []);
  const crate = useMemo(() => new THREE.MeshToonMaterial({ color: "#c98a4b", gradientMap: GRADIENT }), []);
  useEffect(
    () => () => {
      [face, steel, beam, dark, crate].forEach((m) => m.dispose());
    },
    [face, steel, beam, dark, crate],
  );
  const crates = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    face.uniforms.uT.value += dt;
    const g = crates.current;
    if (!g || fxReducedMotion()) return;
    g.children.forEach((c, i) => {
      c.position.x = ((face.uniforms.uT.value * 0.5 + i * 0.9) % 3.6) - 1.8;
    });
  });
  const d = FACTORY_DOOR;
  return (
    <group>
      <group position={[d.dx, 0, d.dz]} rotation-y={d.yaw}>
        <GateFrame
          fallback={
            <>
              {[-1, 1].map((s) => (
                <group key={s} position={[s * 1.85, 0, 0]}>
                  <mesh material={steel} position={[0, 2.05, 0]}>
                    <boxGeometry args={[0.36, 4.1, 0.36]} />
                  </mesh>
                  <mesh material={dark} position={[0, 0.12, 0]}>
                    <boxGeometry args={[0.7, 0.24, 0.7]} />
                  </mesh>
                </group>
              ))}
              <mesh material={beam} position={[0, 4.22, 0]}>
                <boxGeometry args={[4.5, 0.34, 0.5]} />
              </mesh>
              {/* băng tải nhỏ trên dầm + kiện chạy ngang */}
              <mesh material={dark} position={[0, 4.43, 0]}>
                <boxGeometry args={[3.8, 0.08, 0.36]} />
              </mesh>
            </>
          }
        />
        <group ref={crates} position={[0, CRATE_Y, 0]}>
          {[0, 1, 2, 3].map((i) => (
            <mesh key={i} material={crate} position={[i * 0.9 - 1.8, 0, 0]}>
              <boxGeometry args={[0.26, 0.24, 0.26]} />
            </mesh>
          ))}
        </group>
        <mesh material={face} position={[0, 2.0, 0.02]}>
          <planeGeometry args={[3.34, 3.7]} />
        </mesh>
      </group>
      <MagicCircle radius={2.1} position={[d.x, 0.05, d.z]} color="#5fd0ff" color2="#ffd27a" intensity={0.75} spin={0.5} />
      <Label3D text={vi ? "Nhà máy · Bến Bình Lưu" : "Factory · Binh Luu Port"} position={[d.dx, 6.1, d.dz]} maxDist={70} />
    </group>
  );
}
