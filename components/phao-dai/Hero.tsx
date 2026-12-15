"use client";
/**
 * Ba người hùng ở màn chọn (GĐ 8): tranh vẽ riêng cho cỡ lớn (nhân vật trong trận dựng để nhìn nhỏ, phóng to lộ mặt gãy khúc).
 * Tấm tranh đứng trong cảnh 3D nên cỏ, đất che chân như thật; lưới mịn để thở, áo choàng bay, nhún người khi đổi bản đồ.
 */
import { useTexture } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { softTexture } from "./textures";

export interface HeroSpec {
  file: string;
  height: number;
  side: number;
  ahead: number;
  /** Chỗ phát sáng trên tranh (đá quý, đầu gậy): x, y từ 0…1, cỡ, màu */
  glow?: [number, number, number, string];
}

export const heroUrl = (file: string) => `/games/phao-dai/nen/hero-${file}.webp`;

const VERT = `uniform float uT; uniform float uHop; uniform float uPhase;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 p = position;
  float t = uT + uPhase;
  // thở: ngực nở, vai nâng; chân đứng yên
  float chest = smoothstep(0.35, 0.62, uv.y) * (1.0 - smoothstep(0.7, 0.95, uv.y));
  float breath = sin(t * 1.9);
  p.x *= 1.0 + chest * 0.012 * breath;
  p.y += smoothstep(0.3, 0.8, uv.y) * 0.011 * breath;
  // người đung đưa nhẹ quanh bàn chân, mép ngoài (áo choàng, tà áo) bay thêm
  float edge = abs(uv.x - 0.5) * 2.0;
  p.x += uv.y * uv.y * 0.012 * sin(t * 0.9);
  p.x += edge * edge * (1.0 - smoothstep(0.1, 0.75, uv.y)) * smoothstep(0.03, 0.3, uv.y) * 0.035 * sin(t * 2.3 + uv.y * 7.0);
  // nhún rồi bật lên
  float hop = sin(uHop * 3.14159);
  float squat = sin(min(1.0, uHop * 4.0) * 3.14159) * (1.0 - step(0.25, uHop));
  p.y = p.y * (1.0 - squat * 0.06 + hop * 0.03) + hop * 0.13;
  p.x *= 1.0 + squat * 0.04;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}`;
const FRAG = `uniform sampler2D uMap; uniform vec3 uTint; uniform vec3 uFoot;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(uMap, vUv);
  if (c.a < 0.02) discard;
  // chân ngả theo màu đất cho ăn với nền
  c.rgb *= uTint * mix(uFoot, vec3(1.0), smoothstep(0.0, 0.3, vUv.y));
  gl_FragColor = c;
  #include <colorspace_fragment>
}`;

/** Ánh sáng từng bản đồ phủ lên tranh: [cả người, dưới chân] */
const TINT: Record<string, [string, string]> = { valley: ["#ffffff", "#c3cfa0"], mist: ["#e6eefb", "#a9c6c2"], lava: ["#ffdcc4", "#b98574"] };
const HOP_SEC = 0.55;

export function Hero({ spec, mapId, x, z, yaw, delay, cheerKey }: { spec: HeroSpec; mapId: string; x: number; z: number; yaw: number; delay: number; cheerKey: string }) {
  const map = useTexture(heroUrl(spec.file));
  const img = map.image as { width: number; height: number };
  const w = (spec.height * img.width) / img.height;
  const geo = useMemo(() => new THREE.PlaneGeometry(w, spec.height, 10, 18).translate(0, spec.height / 2, 0), [w, spec.height]);
  const mat = useMemo(() => {
    const t = map.clone();
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    const [all, foot] = TINT[mapId] ?? TINT.valley;
    return new THREE.ShaderMaterial({
      uniforms: { uMap: { value: t }, uT: { value: 0 }, uHop: { value: 0 }, uPhase: { value: delay * 2.1 }, uTint: { value: new THREE.Color(all) }, uFoot: { value: new THREE.Color(foot) } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
    });
  }, [map, mapId, delay]);
  useEffect(() => () => geo.dispose(), [geo]);
  useEffect(
    () => () => {
      (mat.uniforms.uMap.value as THREE.Texture).dispose();
      mat.dispose();
    },
    [mat],
  );
  /** Giây còn chờ tới lúc nhún (âm = đang nhún) */
  const hop = useRef(Infinity);
  useEffect(() => {
    hop.current = 0.3 + delay * 0.3;
  }, [cheerKey, delay]);
  const body = useRef<THREE.Mesh>(null);
  const light = useRef<THREE.SpriteMaterial>(null);
  useFrame((s, d) => {
    const t = s.clock.elapsedTime;
    hop.current -= Math.min(d, 0.1);
    const k = -hop.current / HOP_SEC;
    if (k >= 1) hop.current = Infinity;
    const u = (body.current?.material as THREE.ShaderMaterial | undefined)?.uniforms;
    if (u) {
      u.uT.value = t;
      u.uHop.value = k > 0 && k < 1 ? k : 0;
    }
    if (light.current) light.current.opacity = 0.55 + Math.sin(t * 2.6 + delay * 3) * 0.18 + Math.sin(t * 17) * 0.04;
  });
  return (
    <group position={[x, 0, z]} rotation={[0, yaw, 0]}>
      <mesh position={[spec.height * 0.1, 0.025, -spec.height * 0.06]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[w * 1.25, spec.height * 0.5]} />
        <meshBasicMaterial map={softTexture()} color="#10202a" transparent opacity={0.62} depthWrite={false} />
      </mesh>
      <mesh ref={body} geometry={geo} material={mat} renderOrder={3} />
      {spec.glow && (
        <sprite position={[(spec.glow[0] - 0.5) * w, spec.glow[1] * spec.height, 0.05]} scale={[spec.glow[2], spec.glow[2], 1]} renderOrder={4}>
          <spriteMaterial ref={light} map={softTexture()} color={spec.glow[3]} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
        </sprite>
      )}
    </group>
  );
}
