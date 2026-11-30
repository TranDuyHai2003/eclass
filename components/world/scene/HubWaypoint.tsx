"use client";
/**
 * Cột sáng dẫn đường ở Quảng trường (ui/hubNav.ts): cột sáng cao ở cổng / cửa đang dẫn tới (nhìn thấy từ mọi chỗ
 * trong sân, kể cả sau tượng đài) + vòng sáng trên chỗ đứng bấm F. Tới nơi (≤ ARRIVE_R) thì tự tắt và báo một dòng.
 * Giảm chuyển động: cột đứng yên, không nhấp nháy.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { ARRIVE_R, HUB_DEST_BY_ID } from "@/lib/world/hubMap";
import { useWorld } from "../store";
import { fxReducedMotion } from "../fx/fxClock";
import { guideTo, useHubNav } from "../ui/hubNav";
import { qolToast } from "../ui/notes";
import { GATE_TOP } from "../factory/factoryGateRig";
import { GATE_TOP as FARM_GATE_TOP } from "./farmgate/farmGateRig";

/** độ cao viên kim cương: trên đỉnh cổng (cổng Nhà máy cao hơn các cửa khác — đỉnh bánh răng ~9,3 m; Cổng Mây ~5,3 m) */
const gemHeight = (id: string) => (id === "factory" ? GATE_TOP + 1.4 : id === "farm" ? FARM_GATE_TOP + 1.5 : 7.4);

const beamVert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const beamFrag = /* glsl */ `
uniform float uT; uniform vec3 uC; varying vec2 vUv;
void main(){
  // mờ dần lên trên, lõi sáng giữa, vạch chạy lên (chậm)
  float side = 1.0 - abs(vUv.x - 0.5) * 2.0;
  float core = pow(side, 2.2);
  float up = smoothstep(1.0, 0.25, vUv.y) * smoothstep(0.0, 0.04, vUv.y);
  float band = 0.8 + 0.2 * sin(vUv.y * 40.0 - uT * 3.0);
  // trộn thường (không cộng): trời chiều sáng → cột cộng sáng gần như biến mất; lõi trắng, viền màu điểm đến
  vec3 c = mix(uC, vec3(1.0), smoothstep(0.55, 1.0, side));
  gl_FragColor = vec4(c, clamp(pow(side, 1.3) * up * band, 0.0, 1.0) * 0.8);
}`;

export function HubWaypoint() {
  const dest = useHubNav((s) => s.dest);
  // rời Quảng trường (cảnh Hub gỡ ra) → thôi dẫn đường + đóng bản đồ (điểm đến chỉ có nghĩa trong sân)
  useEffect(
    () => () => {
      useHubNav.setState({ dest: null, open: false });
    },
    [],
  );
  if (!dest) return null;
  return <Beacon key={dest} id={dest} />;
}

function Beacon({ id }: { id: NonNullable<ReturnType<typeof useHubNav.getState>["dest"]> }) {
  const d = HUB_DEST_BY_ID[id];
  const col = useMemo(() => new THREE.Color(d.color), [d.color]);
  const beam = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uT: { value: 0 }, uC: { value: col } },
        vertexShader: beamVert,
        fragmentShader: beamFrag,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [col],
  );
  const ring = useMemo(() => new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }), [col]);
  // viên kim cương lơ lửng trên đỉnh cổng: vẽ sau cùng, không bị cây / mái che (luôn thấy hướng đi)
  const gem = useMemo(() => new THREE.MeshBasicMaterial({ color: col, depthTest: false, depthWrite: false, transparent: true, opacity: 0.95, toneMapped: false }), [col]);
  const gemEdge = useMemo(() => new THREE.MeshBasicMaterial({ color: "#ffffff", wireframe: true, depthTest: false, depthWrite: false, transparent: true, opacity: 0.9, toneMapped: false }), []);
  useEffect(
    () => () => {
      beam.dispose();
      ring.dispose();
      gem.dispose();
      gemEdge.dispose();
    },
    [beam, ring, gem, gemEdge],
  );
  const gemRef = useRef<THREE.Group>(null);
  const gemY = gemHeight(id);
  const beamRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const done = useRef(false);
  useFrame(({ camera }, dt) => {
    const still = fxReducedMotion();
    if (!still) beam.uniforms.uT.value += dt;
    // cột (một mặt phẳng) luôn quay về máy quay quanh trục đứng
    const g = beamRef.current;
    if (g) g.rotation.y = Math.atan2(camera.position.x - g.position.x, camera.position.z - g.position.z);
    const r = ringRef.current;
    if (r && !still) r.scale.setScalar(1 + 0.08 * Math.sin(beam.uniforms.uT.value * 2.4));
    const gm = gemRef.current;
    if (gm && !still) {
      gm.rotation.y += dt * 1.6;
      gm.position.y = gemY + 0.25 * Math.sin(beam.uniforms.uT.value * 2);
    }
    if (done.current) return;
    const p = useWorld.getState().player;
    if (Math.hypot(p.x - d.x, p.z - d.z) < ARRIVE_R) {
      done.current = true;
      const vi = useWorld.getState().lang === "vi";
      qolToast(vi ? `Đã đến ${d.name.vi} — nhấn F để vào` : `Arrived at ${d.name.en} — press F`, { key: "hubnav", ms: 3500 });
      guideTo(null);
    }
  });
  return (
    <group>
      <group ref={beamRef} position={[d.mx ?? d.x, 0, d.mz ?? d.z]}>
        <mesh material={beam} position={[0, 15, 0]}>
          <planeGeometry args={[2.4, 30]} />
        </mesh>
      </group>
      <group ref={gemRef} position={[d.mx ?? d.x, gemY, d.mz ?? d.z]} scale={[1, 1.4, 1]}>
        <mesh material={gem} renderOrder={20}>
          <octahedronGeometry args={[0.7, 0]} />
        </mesh>
        <mesh material={gemEdge} renderOrder={21}>
          <octahedronGeometry args={[0.72, 0]} />
        </mesh>
      </group>
      <mesh ref={ringRef} material={ring} position={[d.x, 0.08, d.z]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[1.25, 1.5, 48]} />
      </mesh>
    </group>
  );
}
