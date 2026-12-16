"use client";
/**
 * Pha Lê ở cuối đường: lơ lửng trên bệ, loé đỏ khi quái lọt vào, thua thì vỡ. Lâu đài và bệ đá nằm trong khối cảnh tĩnh (Scenery.tsx).
 * Vẻ trong suốt là giả (vân sáng trôi theo tia nhìn bẻ cong, viền fresnel) nên rẻ như một khối thường, mức Thấp vẫn có đủ.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { createRng } from "@/lib/world/rng";
import { lump } from "./batch";
import type { Controller } from "./controller";
import { glowMaterial } from "./creatures";
import { PALETTE } from "./models";
import { outlineMaterial, smoothNormals } from "./outline";

/** Độ cao tâm viên đá */
const GEM_Y = 2.1;

/** Viên đá sáu cạnh: chóp nhọn, vai vát, mũi dưới dài. Mỗi mặt một pháp tuyến cho ra vẻ mài giác */
function cutGem() {
  const N = 6;
  const rings: [number, number][] = [[0.34, 0.68], [0.62, 0.2], [0.5, -0.2]];
  const at = (r: number, y: number, i: number, half: number) => {
    const a = ((i + half) / N) * Math.PI * 2;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  };
  const pos: number[] = [];
  const tri = (a: number[], b: number[], c: number[]) => pos.push(...a, ...b, ...c);
  for (let i = 0; i < N; i++) {
    tri([0, 1.14, 0], at(...rings[0], i + 1, 0), at(...rings[0], i, 0));
    for (let k = 0; k < 2; k++) {
      // hai vành so le nửa múi: mặt tam giác xen kẽ như đá mài thật
      const h0 = k ? 0.5 : 0;
      const h1 = k ? 0 : 0.5;
      const j = k ? i + 1 : i;
      tri(at(...rings[k], i, h0), at(...rings[k], i + 1, h0), at(...rings[k + 1], j, h1));
      tri(at(...rings[k], i + 1, h0), at(...rings[k + 1], j + 1, h1), at(...rings[k + 1], j, h1));
    }
    tri(at(...rings[2], i, 0), at(...rings[2], i + 1, 0), [0, -1.14, 0]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

const GEM_VERT = `
varying vec3 vN; varying vec3 vV; varying vec3 vO; varying vec3 vNo; varying vec3 vRay;
uniform vec3 uEye;
void main(){
  vO = position; vNo = normal;
  vRay = position - uEye;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalMatrix * normal; vV = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;
const GEM_FRAG = `
uniform float uT; uniform float uFlash; uniform float uWorn;
uniform vec3 uDeep; uniform vec3 uTint; uniform vec3 uLight;
varying vec3 vN; varying vec3 vV; varying vec3 vO; varying vec3 vNo; varying vec3 vRay;
float veins(vec3 p) {
  p += 0.35 * sin(p.yzx * 3.1 + vec3(uT * 0.5, uT * 0.37, -uT * 0.43));
  float a = abs(sin(p.x * 3.4 + p.y * 1.7) + sin(p.z * 3.9 - p.y * 2.3)) * 0.5;
  return pow(1.0 - a, 5.0);
}
void main(){
  vec3 N = normalize(vN);
  vec3 V = normalize(vV);
  vec3 no = normalize(vNo);
  float edge = 1.0 - max(dot(N, V), 0.0);
  float rim = edge * edge;
  // tia nhìn bẻ cong khi vào đá: mỗi mặt thấy một mảng vân khác nhau, trông như nhìn xuyên vào trong
  vec3 ray = refract(normalize(vRay), no, 0.62);
  vec3 p = vO + ray * 0.55;
  float v = veins(p * 1.5) + 0.6 * veins(p * 2.3 + 4.0);
  float up = clamp(vO.y * 0.5 + 0.5, 0.0, 1.0);
  float facet = dot(no, vec3(-0.5, 0.62, 0.6)) * 0.5 + 0.5;
  vec3 c = mix(uDeep, uTint, smoothstep(0.28, 1.05, up * 0.5 + facet * 0.62));
  c = mix(c, uLight, min(0.8, v * 0.42) + smoothstep(0.78, 1.0, facet) * 0.22);
  // lõi sáng ở giữa, đập nhẹ
  float heart = smoothstep(0.75, 0.0, length(cross(normalize(vRay), vO)) * 1.25);
  c += uTint * heart * (0.12 + 0.07 * sin(uT * 2.2));
  c += uLight * rim * 0.4;
  // vệt nắng quét qua các mặt khi viên đá xoay
  vec3 H = normalize(V + vec3(-0.45, 0.62, 0.64));
  c += vec3(1.0, 0.97, 0.9) * pow(max(dot(N, H), 0.0), 42.0) * 0.9;
  if (uWorn > 0.01) {
    // nứt dần từ dưới lên theo phần máu đã mất
    vec3 q = vO * 2.6 + 0.5 * sin(vO.zxy * 5.0);
    float line = min(abs(sin(q.x * 2.1 + q.y * 1.3) + 0.6 * sin(q.z * 3.3)), abs(sin(q.z * 2.4 - q.y * 1.9) + 0.6 * sin(q.x * 3.7 + 1.0)));
    float reach = smoothstep(1.15, 0.2, up + 0.25 * sin(vO.x * 7.0 + vO.z * 5.0) - uWorn * 1.2 + 0.75);
    c = mix(c, c * 0.55, uWorn * 0.7);
    c = mix(c, uDeep * 0.22, smoothstep(0.11, 0.03, line) * reach * min(1.0, uWorn * 3.0));
  }
  c = mix(c, vec3(1.0, 0.16, 0.2) * (0.75 + facet * 0.6) + rim * 0.6, uFlash * 0.85);
  gl_FragColor = vec4(min(c, vec3(1.6)), 1.0);
  #include <colorspace_fragment>
}`;

/** Quầng, tia sáng xoay và hạt lấp lánh bay quanh: nhiều tấm ảnh quay về máy quay, gộp một lệnh vẽ, chuyển động tính trên card hình */
const AURA_VERT = `
attribute vec4 aMote; uniform float uT; uniform float uLife;
varying vec2 vUv; varying float vKind; varying float vA;
void main(){
  vUv = uv * 2.0 - 1.0;
  vKind = aMote.w;
  vec3 c = vec3(0.0);
  float size = aMote.x;
  vA = uLife;
  vec2 q = position.xy;
  if (vKind > 1.5) {
    float ang = aMote.y + uT * (0.35 + aMote.x * 2.0);
    float y = fract(aMote.z + uT * 0.11);
    float r = 0.75 + 0.55 * sin(aMote.y * 3.0 + y * 4.0);
    c = vec3(cos(ang) * r, y * 3.0 - 1.4, sin(ang) * r);
    float tw = 0.55 + 0.45 * sin(uT * 5.0 + aMote.y * 9.0);
    vA *= sin(y * 3.1416) * tw;
    size *= 0.7 + 0.5 * tw;
  } else {
    float s = sin(uT * 0.18), k = cos(uT * 0.18);
    if (vKind > 0.5) q = vec2(q.x * k - q.y * s, q.x * s + q.y * k);
    size *= 1.0 + 0.05 * sin(uT * 2.2);
  }
  vec4 mv = modelViewMatrix * vec4(c, 1.0);
  mv.xy += q * size;
  // tấm lớn nằm sau viên đá, hạt nằm đúng chỗ
  mv.z -= vKind > 1.5 ? 0.0 : 0.9;
  gl_Position = projectionMatrix * mv;
}`;
const AURA_FRAG = `
uniform vec3 uTint; uniform vec3 uLight; uniform float uT;
varying vec2 vUv; varying float vKind; varying float vA;
void main(){
  float r = length(vUv);
  float g = max(0.0, 1.0 - r);
  vec3 c;
  float a;
  if (vKind > 1.5) {
    // hạt bốn cánh
    a = max(0.0, 1.0 - sqrt(abs(vUv.x)) - sqrt(abs(vUv.y))) * 2.4 + g * g * g * 0.5;
    c = uLight;
  } else if (vKind > 0.5) {
    float w = atan(vUv.y, vUv.x);
    float beam = pow(abs(sin(w * 3.5)), 9.0) + 0.6 * pow(abs(sin(w * 5.5 + uT * 0.3)), 12.0);
    a = beam * g * g * 0.42;
    c = uLight;
  } else {
    a = g * g * 0.5;
    c = uTint;
  }
  a *= vA;
  if (a < 0.003) discard;
  // đổi sang màu màn hình trước rồi mới nhân độ đục: nhân trước thì chỗ rất mờ bị đẩy sáng lên, trắng cả tường phía sau
  vec3 o = linearToOutputTexel(vec4(c, 1.0)).rgb;
  a = min(a, 1.0);
  gl_FragColor = vec4(o * a, a * (vKind > 1.5 ? 0.3 : 0.55));
}`;

const MOTES = 16;
function auraGeometry() {
  const r = createRng(77);
  const pos: number[] = [];
  const uv: number[] = [];
  const mote: number[] = [];
  const idx: number[] = [];
  const quad = (size: number, a: number, b: number, kind: number) => {
    const i = pos.length / 3;
    for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
      pos.push(x, y, 0);
      uv.push(x + 0.5, y + 0.5);
      mote.push(size, a, b, kind);
    }
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  quad(3.3, 0, 0, 0);
  quad(3.6, 0, 0, 1);
  for (let i = 0; i < MOTES; i++) quad(0.16 + r.next() * 0.16, r.next() * 6.283, i / MOTES, 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("aMote", new THREE.Float32BufferAttribute(mote, 4));
  g.setIndex(idx);
  return g;
}

/** Vòng vàng đính bốn viên đá nhỏ */
const ringGeometry = (tint: string) =>
  lump([
    [new THREE.TorusGeometry(0.98, 0.062, 6, 44), "#ffcf4a", 0.3],
    ...[0, 1, 2, 3].flatMap((i): [THREE.BufferGeometry, string, number][] => {
      const a = (i * Math.PI) / 2 + 0.4;
      return [
        [new THREE.OctahedronGeometry(0.15, 0).scale(1, 1, 0.8).rotateZ(a).translate(Math.cos(a) * 0.98, Math.sin(a) * 0.98, 0), tint, 0.75],
        [new THREE.TorusGeometry(0.1, 0.035, 4, 8).rotateX(Math.PI / 2).rotateZ(a).translate(Math.cos(a + 0.17) * 0.98, Math.sin(a + 0.17) * 0.98, 0), "#f0a828", 0.2],
      ];
    }),
  ]);

export interface GemLook {
  broken: boolean;
  /** Vừa trúng đòn: 1 → 0 */
  flash: number;
  /** Máu còn lại 0…1: càng ít càng nứt, tối, run */
  left: number;
}

/** `at`, `tint`, `look`: chế độ đối kháng đặt hai viên, mỗi nhà một màu, máu riêng. Bỏ trống = Pha Lê của trận thủ thành */
export function CoreGem({ ctrl, high, at, tint = PALETTE.crystal, look }: { ctrl: Controller; high: boolean; at?: { x: number; z: number }; tint?: string; look?: () => GemLook }) {
  const c = at ?? ctrl.game.map.core;
  /** Pha Lê + vòng vàng + quầng sáng: thua thì vỡ, không còn trên bệ */
  const whole = useRef<THREE.Group>(null);
  const gem = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const aura = useRef<THREE.Mesh>(null);
  const gemGeo = useMemo(() => cutGem(), []);
  const auraGeo = useMemo(() => auraGeometry(), []);
  const ringGeo = useMemo(() => ringGeometry(tint), [tint]);
  const { gemMat, auraMat, line } = useMemo(() => {
    const base = new THREE.Color(tint);
    const hsl = { h: 0, s: 0, l: 0 };
    base.getHSL(hsl);
    // sắc sâu ngả xanh lam (đá lạnh) hoặc ngả đỏ (đá nóng), không chỉ là màu gốc tối đi
    const cold = hsl.h > 0.4 && hsl.h < 0.75;
    const deep = new THREE.Color().setHSL(hsl.h + (cold ? 0.055 : -0.035), 0.92, 0.31);
    const u = { uT: { value: 0 }, uDeep: { value: deep }, uTint: { value: base.clone().lerp(deep, 0.34) }, uLight: { value: base.clone().lerp(new THREE.Color("#ffffff"), 0.72) } };
    return {
      line: `#${deep.clone().multiplyScalar(0.3).getHexString()}`,
      gemMat: new THREE.ShaderMaterial({ uniforms: { ...u, uFlash: { value: 0 }, uWorn: { value: 0 }, uEye: { value: new THREE.Vector3() } }, vertexShader: GEM_VERT, fragmentShader: GEM_FRAG, toneMapped: false }),
      auraMat: new THREE.ShaderMaterial({ uniforms: { ...u, uLife: { value: 1 } }, vertexShader: AURA_VERT, fragmentShader: AURA_FRAG, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, toneMapped: false }),
    };
  }, [tint]);
  useEffect(() => () => [gemGeo, auraGeo].forEach((g) => g.dispose()), [gemGeo, auraGeo]);
  useEffect(() => () => ringGeo.dispose(), [ringGeo]);
  useEffect(() => () => [gemMat, auraMat].forEach((m) => m.dispose()), [gemMat, auraMat]);

  useFrame(({ camera }) => {
    const t = ctrl.clock;
    let broken = ctrl.game.phase === "lost";
    let flash = 0;
    let left = 1;
    if (look) ({ broken, flash, left } = look());
    else
      for (let i = ctrl.fx.length - 1; i >= 0; i--) {
        const f = ctrl.fx[i];
        if (f.ev.type !== "leak") continue;
        flash = Math.max(0, 1 - (t - f.at) / 0.6);
        break;
      }
    if (whole.current) whole.current.visible = !broken;
    const worn = Math.min(1, Math.max(0, 1 - left));
    // sắp vỡ thì run liên tục; vừa trúng đòn thì giật và nảy phồng
    const shiver = Math.max(0, worn - 0.55) * 0.07 + flash * 0.1;
    const m = gem.current;
    if (m) {
      const y = GEM_Y + Math.sin(t * 2) * 0.1;
      m.rotation.set(Math.sin(t * 61) * shiver * 0.6, t * 0.5, Math.cos(t * 53) * shiver * 0.6);
      m.position.set(Math.sin(t * 71) * shiver, y, Math.cos(t * 67) * shiver);
      m.scale.setScalar(1.06 * (1 + Math.sin(flash * Math.PI) * 0.12));
      m.updateMatrixWorld();
      const u = (m.material as THREE.ShaderMaterial).uniforms;
      m.worldToLocal(u.uEye.value.copy(camera.position));
      u.uT.value = t;
      u.uFlash.value = flash;
      u.uWorn.value = worn;
    }
    if (aura.current) (aura.current.material as THREE.ShaderMaterial).uniforms.uLife.value = 1 - worn * 0.65;
    ring.current?.rotation.set(Math.PI / 2 + Math.sin(t * 0.8) * 0.16, Math.cos(t * 0.8) * 0.16, t * 0.35);
  });
  return (
    <group position={[c.x, 0, c.z]}>
      <group ref={whole}>
        <mesh ref={ring} geometry={ringGeo} material={glowMaterial(high)} position={[0, GEM_Y - 0.1, 0]} raycast={() => null} />
        <mesh ref={gem} geometry={gemGeo} material={gemMat} position={[0, GEM_Y, 0]} castShadow raycast={() => null}>
          <mesh geometry={smoothNormals(gemGeo)} material={outlineMaterial(0.035, line)} raycast={() => null} />
        </mesh>
        <mesh ref={aura} geometry={auraGeo} material={auraMat} position={[0, GEM_Y, 0]} renderOrder={4} frustumCulled={false} raycast={() => null} />
      </group>
      {high && <pointLight position={[0, GEM_Y, 0]} color={tint} intensity={6} distance={6} />}
    </group>
  );
}
