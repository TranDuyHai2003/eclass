"use client";
/**
 * Phông xa ba lớp + màn trình diễn của từng khu (giai đoạn 3 — bố cục thuần: lib/world/zones/vista.ts).
 *  - VistaBatch: MỌI hình phông của một khu = 1 InstancedMesh (atlas Codex zones_far.webp, alpha-test, không ánh sáng);
 *    chuyển động cắt dán tính hoàn toàn trong vertex shader theo HARMONIC (time / beat) lượng tử hoá 12 · 8 · 4 Hz →
 *    0 cập nhật ma trận mỗi khung, 0 cấp phát; giảm chuyển động: đứng yên.
 *  - Biển Phím: XOẮN ỐC CAO ĐỘ (1 InstancedMesh phím sứ dựng tay — zone_kit.glb): phím cùng tên thẳng một cột; mỗi lần âm nền
 *    gõ một nốt, CẢ CỘT cùng tên sáng lên (cùng lớp cao độ ở mọi quãng tám) — xoay bậc 4 Hz như cột đèn cắt tóc.
 *  - Sa Mạc: TẤM ĐỒNG TRÊN TRỜI (1 lệnh vẽ) — vẽ đường nút của CÙNG mode với tấm dưới chân (bản đồ nhìn từ xa) + hai cổng;
 *    cây vĩ khổng lồ (trong VistaBatch) kéo mép trên mỗi ô nhịp.
 *  - Phòng Chờ: phòng úp ngược dựng trong ZoneWait (gộp vào lô hình cắt của khu — 0 lệnh vẽ thêm) + mặt sàn úp (1 lệnh vẽ).
 * Lệnh vẽ thêm mỗi khu: phông 1 + màn trình diễn 1.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import * as THREE from "three";
import { CHLADNI_GLSL, HARMONIC } from "@/lib/world/harmonicState";
import { worldAsset } from "@/lib/world/avatars";
import { t as tt } from "@/lib/world/i18n";
import { FAR, FAR_ATLAS } from "@/lib/world/zones/farAtlas";
import { HELIX, LAYER_SIL, SKY_PLATE, VISTA, VISTA_SIL, faceCentre, helixKey, type VistaZone } from "@/lib/world/zones/vista";
import { ambientPcAt, isBlack } from "@/lib/world/zones/keySea";
import { DANGER, GATE_E, GATE_W, MODES, MODE_ANSWER, SAND } from "@/lib/world/zones/bronzeDesert";
import { useWorld } from "../../../store";
import { Label3D } from "../../../ui/Labels";
import { reduceMotion } from "../SirenGravity";
import { ZONE_RT } from "./zoneRuntime";
import { useKit, useRepTex } from "./zoneHooks";
import { DESERT_SKY } from "./ZoneDesert";

const FAR_URL = worldAsset(FAR_ATLAS);
useTexture.preload(FAR_URL);

// ───────────── Phông (một lệnh vẽ) ─────────────
const VISTA_VERT = /* glsl */ `
attribute vec4 aUv;
attribute vec4 aUv2;
attribute vec4 aTint;
attribute vec4 aMot;  // x: kiểu, y: biên độ, z: tốc độ, w: pha
attribute vec2 aFlag; // x: quay về máy quay, y: sáng theo phách
uniform float uTime;
uniform float uBeat;
uniform float uCalm;
varying vec2 vUv;
varying vec4 vTint;
varying float vGlow;
float h1(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
float qz(float t, float hz){ return floor(t * hz) / hz; }
void main(){
  float kind = aMot.x;
  float amp = aMot.y;
  float ph = aMot.w;
  float live = 1.0 - uCalm;
  float id = float(gl_InstanceID);
  vec3 p = position;
  // tranh cắt dán: nghiêng run 4 Hz
  float tilt = (h1(id * 7.1 + floor(uTime * 4.0)) - 0.5) * 0.03 * live;
  p.xy = vec2(p.x * cos(tilt) - p.y * sin(tilt), p.x * sin(tilt) + p.y * cos(tilt));
  vec3 base = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 ax = instanceMatrix[0].xyz;
  float sx = length(ax);
  float sy = instanceMatrix[1].y;
  vec3 right = ax / max(sx, 1e-4);
  vec3 off = vec3(0.0);
  float s = 1.0;
  float useB = 0.0;
  if (kind > 0.5 && kind < 1.5) {
    // stop-motion 8 Hz: nhún
    off.y = amp * sin(qz(uTime, 8.0) * 1.3 + ph) * live;
  } else if (kind > 1.5 && kind < 2.5) {
    // rối 12 Hz: bay vòng quanh neo, lật cánh 4 Hz
    float a = ph + qz(uTime, 12.0) * aMot.z * live;
    off = vec3(cos(a) * amp, sin(qz(uTime, 12.0) * 1.7 + ph) * 1.2 * live, sin(a) * amp);
    useB = step(0.5, fract(qz(uTime, 4.0) * 0.5 + ph));
  } else if (kind > 2.5 && kind < 3.5) {
    // vênh tỉ lệ: đổi cỡ mỗi ô nhịp, chuyển theo bậc 4 Hz trong ~0,75 s đầu ô
    float bar = floor(uBeat / 4.0);
    float tb = fract(uBeat / 4.0) * 2.5;
    float k = clamp(floor(tb * 4.0) / 3.0, 0.0, 1.0);
    float a0 = h1(bar * 1.7 + ph * 13.0);
    float a1 = h1((bar - 1.0) * 1.7 + ph * 13.0);
    s = 1.0 + amp * (mix(a1, a0, k) * 2.0 - 1.0) * live;
  } else if (kind > 3.5 && kind < 4.5) {
    // kéo qua lại dọc mặt tranh: tam giác mỗi ô nhịp, lượng tử 8 Hz
    float u = fract(qz(uTime, 8.0) * 0.4 + ph);
    off += right * amp * (abs(u * 2.0 - 1.0) * 2.0 - 1.0) * live;
  } else if (kind > 4.5) {
    // "xoá bản sao": mỗi ô nhịp một số tấm biến mất
    s = h1(floor(uBeat / 4.0) * 3.1 + ph * 7.0 + id) < amp * live ? 0.0 : 1.0;
  }
  vec3 wb = (modelMatrix * vec4(base + off, 1.0)).xyz;
  if (aFlag.x > 0.5) {
    vec3 d = cameraPosition - wb;
    d.y = 0.0;
    d = normalize(d + vec3(1e-4, 0.0, 0.0));
    right = vec3(d.z, 0.0, -d.x);
  }
  vec3 w = wb + right * p.x * sx * s + vec3(0.0, 1.0, 0.0) * p.y * sy * s;
  vUv = mix(mix(aUv.xy, aUv.zw, uv), mix(aUv2.xy, aUv2.zw, uv), useB);
  vTint = aTint;
  vGlow = aFlag.y * exp(-fract(uBeat) * 4.0) * (0.5 + 0.5 * live);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const VISTA_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uSil;
varying vec2 vUv;
varying vec4 vTint;
varying float vGlow;
void main(){
  vec4 t = texture2D(uMap, vUv);
  if (t.a < 0.5) discard;
  vec3 c = t.rgb * vTint.rgb * (1.0 + vGlow * 0.45);
  c = mix(c, uSil, vTint.a);
  gl_FragColor = vec4(c, 1.0);
}`;

function buildVista(zone: VistaZone, tex: THREE.Texture) {
  const items = VISTA[zone];
  const n = items.length;
  const g = new THREE.PlaneGeometry(1, 1);
  g.translate(0, 0.5, 0);
  const uv = new Float32Array(n * 4);
  const uv2 = new Float32Array(n * 4);
  const tint = new Float32Array(n * 4);
  const mot = new Float32Array(n * 4);
  const flag = new Float32Array(n * 2);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VISTA_VERT,
    fragmentShader: VISTA_FRAG,
    side: THREE.DoubleSide,
    uniforms: { uMap: { value: tex }, uTime: { value: 0 }, uBeat: { value: 0 }, uCalm: { value: 0 }, uSil: { value: new THREE.Color(VISTA_SIL[zone]) } },
  });
  const mesh = new THREE.InstancedMesh(g, mat, n);
  const M = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const P = new THREE.Vector3();
  const SC = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  items.forEach((it, i) => {
    const a = FAR[it.cut];
    const b = FAR[it.alt ?? it.cut];
    uv.set(a.uv, i * 4);
    uv2.set(b.uv, i * 4);
    // màu nhân ngả nhẹ theo khu + mức bóng theo lớp
    tint.set([1, 1, 1, LAYER_SIL[it.layer]], i * 4);
    mot.set([it.kind ?? 0, it.amp ?? 0, it.speed ?? 0, it.phase ?? i * 0.37], i * 4);
    flag.set([it.bill ? 1 : 0, it.glow ? 1 : 0], i * 2);
    const h = it.w / a.aspect;
    Q.setFromAxisAngle(UP, it.yaw ?? faceCentre(it.at[0], it.at[2]));
    mesh.setMatrixAt(i, M.compose(P.set(it.at[0], it.at[1], it.at[2]), Q, SC.set(it.w, it.flipY ? -h : h, 1)));
  });
  g.setAttribute("aUv", new THREE.InstancedBufferAttribute(uv, 4));
  g.setAttribute("aUv2", new THREE.InstancedBufferAttribute(uv2, 4));
  g.setAttribute("aTint", new THREE.InstancedBufferAttribute(tint, 4));
  g.setAttribute("aMot", new THREE.InstancedBufferAttribute(mot, 4));
  g.setAttribute("aFlag", new THREE.InstancedBufferAttribute(flag, 2));
  mesh.frustumCulled = false;
  mesh.name = `perf:${zone}:vista`;
  return { mesh, mat };
}

// ───────────── Biển Phím: xoắn ốc cao độ ─────────────
const glaze = (pc: number, black: boolean, out: THREE.Color) => out.setHSL(pc / 12, black ? 0.45 : 0.62, black ? 0.22 : 0.74);

function KeysHelix() {
  const kit = useKit(["zk_key_w"] as const);
  const porc = useRepTex("porcelain", 1, 1);
  const lang = useWorld((s) => (s.lang === "vi" ? "vi" : "en"));
  const rm = useMemo(() => reduceMotion(), []);
  const { mesh, group } = useMemo(() => {
    // không sương (màn trình diễn phải đọc được từ cửa vào, cách ~220 m) + men tự sáng nhẹ như sứ dưới trăng
    const mesh = new THREE.InstancedMesh(kit.zk_key_w, new THREE.MeshLambertMaterial({ map: porc, fog: false, emissive: new THREE.Color("#4a3a66") }), HELIX.n);
    const M = new THREE.Matrix4();
    const Q = new THREE.Quaternion();
    const P = new THREE.Vector3();
    const S = new THREE.Vector3(HELIX.scale, HELIX.scale * 0.8, HELIX.scale);
    const UP = new THREE.Vector3(0, 1, 0);
    const C = new THREE.Color();
    for (let k = 0; k < HELIX.n; k++) {
      const h = helixKey(k);
      Q.setFromAxisAngle(UP, h.yaw);
      mesh.setMatrixAt(k, M.compose(P.set(h.x - HELIX.cx, h.y, h.z - HELIX.cz), Q, S));
      mesh.setColorAt(k, glaze(h.pc, isBlack(h.pc), C));
    }
    mesh.frustumCulled = false;
    mesh.name = "perf:keys:helix";
    const group = new THREE.Group();
    group.position.set(HELIX.cx, 0, HELIX.cz);
    group.add(mesh);
    return { mesh, group };
  }, [kit, porc]);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    },
    [mesh],
  );
  const st = useRef({ pc: -1 });
  const C = useMemo(() => new THREE.Color(), []);
  useFrame(() => {
    if (ZONE_RT.id !== "keys") return;
    // xoay bậc 4 Hz (tranh cắt dán) — trông như cầu thang phím đang leo lên trời
    group.rotation.y = rm ? 0 : Math.floor(HARMONIC.time * 4) * 0.25 * HELIX.spin;
    // âm nền (ZoneKeys) gõ một nốt mỗi 2 phách → sáng CẢ CỘT cùng tên (mọi quãng tám)
    const pc = ambientPcAt(HARMONIC.beat);
    if (pc === st.current.pc) return;
    st.current.pc = pc;
    for (let k = 0; k < HELIX.n; k++) {
      const p = k % 12;
      glaze(p, isBlack(p), C);
      if (p === pc) C.multiplyScalar(1.9);
      mesh.setColorAt(k, C);
    }
    mesh.instanceColor!.needsUpdate = true;
  });
  return (
    <>
      <primitive object={group} />
      <Label3D text={tt(lang, "vsHelix")} position={[HELIX.cx, HELIX.y0 + HELIX.n * HELIX.dh + 8, HELIX.cz]} maxDist={320} />
    </>
  );
}

// ───────────── Sa Mạc: tấm đồng trên trời ─────────────
const SKYPLATE_VERT = /* glsl */ `
varying vec2 vP;
void main(){
  vP = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const SKYPLATE_FRAG = /* glsl */ `
${CHLADNI_GLSL}
uniform sampler2D uBronze;
uniform vec2 uMode;
uniform vec2 uPrev;
uniform float uSettle;
uniform float uTime;
uniform float uBeat;
uniform float uCalm;
uniform float uHalf;
uniform vec2 uGates;
uniform float uConn;
varying vec2 vP;
float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  // nhìn về phía Đông: lên = Đông (x tấm dưới đất), phải = Nam (z) → q = (y, x) / nửa cạnh
  vec2 q = vec2(vP.y, vP.x) / uHalf;
  float g = hsh(floor(vP * 3.0));
  float a = abs(chladni(q, uMode.x, uMode.y));
  float ap = abs(chladni(q, uPrev.x, uPrev.y));
  float sNow = 1.0 - smoothstep(${SAND.toFixed(3)} * 0.5, ${DANGER.toFixed(3)}, a + (g - 0.5) * 0.08);
  float sPrev = 1.0 - smoothstep(${SAND.toFixed(3)} * 0.5, ${DANGER.toFixed(3)}, ap + (g - 0.5) * 0.08);
  float sand = mix(sPrev, sNow, uSettle);
  vec3 bronze = texture2D(uBronze, vP * 0.02).rgb * vec3(1.05, 0.95, 0.85);
  float r = length(vP);
  bronze *= 0.88 + 0.12 * sin(r * 1.2 + 4.0 * sin(atan(vP.y, vP.x) * 6.0));
  // vĩ kéo mép trên mỗi ô nhịp → bụng sóng rung sáng đỏ đồng
  float bow = uCalm > 0.5 ? 0.4 : 0.35 + 0.65 * exp(-fract(uBeat / 4.0) * 3.0);
  float danger = smoothstep(${DANGER.toFixed(3)}, ${DANGER.toFixed(3)} + 0.3, a) * uSettle;
  vec3 c = mix(bronze, bronze * vec3(1.35, 0.8, 0.55) + vec3(0.25, 0.05, 0.0) * bow, danger * 0.7);
  c = mix(c, vec3(0.97, 0.87, 0.62), smoothstep(0.3, 0.7, sand));
  c = mix(c, vec3(0.25, 0.42, 0.5), (1.0 - smoothstep(0.0, 0.035, a)) * uSettle * 0.5);
  // hai cổng (Tây = dưới, Đông = trên): chấm vàng khi có đường nối
  float gw = 1.0 - smoothstep(0.04, 0.07, length(q - vec2(-1.0, uGates.x)));
  float ge = 1.0 - smoothstep(0.04, 0.07, length(q - vec2(1.0, uGates.y)));
  c = mix(c, mix(vec3(0.85, 0.55, 0.9), vec3(1.4, 1.1, 0.5), uConn), gw + ge);
  // khung đồng + bóng mép
  float e = max(abs(q.x), abs(q.y));
  c *= 0.75 + 0.25 * smoothstep(1.0, 0.94, e);
  c = mix(c, vec3(0.35, 0.2, 0.08), smoothstep(0.975, 0.985, e));
  gl_FragColor = vec4(c, 1.0);
}`;

function DesertSkyPlate() {
  const bronzeTex = useRepTex("bronze", 1, 1);
  const lang = useWorld((s) => (s.lang === "vi" ? "vi" : "en"));
  const rm = useMemo(() => reduceMotion(), []);
  const mat = useMemo(() => {
    const m = new THREE.ShaderMaterial({
      vertexShader: SKYPLATE_VERT,
      fragmentShader: SKYPLATE_FRAG,
      side: THREE.DoubleSide,
      uniforms: {
        uBronze: { value: bronzeTex },
        uMode: { value: new THREE.Vector2(DESERT_SKY.m, DESERT_SKY.n) },
        uPrev: { value: new THREE.Vector2(DESERT_SKY.m, DESERT_SKY.n) },
        uSettle: { value: 1 },
        uTime: { value: 0 },
        uBeat: { value: 0 },
        uCalm: { value: 0 },
        uHalf: { value: SKY_PLATE.half },
        uGates: { value: new THREE.Vector2(GATE_W, GATE_E) },
        uConn: { value: 0 },
      },
    });
    return m;
  }, [bronzeTex]);
  useEffect(() => () => mat.dispose(), [mat]);
  const st = useRef({ m: DESERT_SKY.m, n: DESERT_SKY.n, at: -1e9 });
  useFrame(() => {
    if (ZONE_RT.id !== "desert") return;
    const u = mat.uniforms;
    const S = st.current;
    const now = performance.now();
    if (S.m !== DESERT_SKY.m || S.n !== DESERT_SKY.n) {
      (u.uPrev.value as THREE.Vector2).set(S.m, S.n);
      S.m = DESERT_SKY.m;
      S.n = DESERT_SKY.n;
      S.at = now;
      (u.uMode.value as THREE.Vector2).set(S.m, S.n);
    }
    // tấm trời "nghe" chậm hơn tấm dưới chân một chút (2,2 s) — tiếng vang của cùng một mode
    u.uSettle.value = Math.min(1, (now - S.at) / 2200);
    u.uTime.value = HARMONIC.time;
    u.uBeat.value = HARMONIC.beat;
    u.uCalm.value = rm ? 1 : 0;
    const ans = MODES[MODE_ANSWER];
    u.uConn.value = S.m === ans[0] && S.n === ans[1] ? u.uSettle.value : 0;
  });
  return (
    <>
      <mesh position={[SKY_PLATE.cx, SKY_PLATE.cy, SKY_PLATE.cz]} rotation-y={SKY_PLATE.yaw} material={mat} name="perf:desert:skyplate">
        <planeGeometry args={[SKY_PLATE.half * 2, SKY_PLATE.half * 2]} />
      </mesh>
      <Label3D text={tt(lang, "vsSkyPlate")} position={[SKY_PLATE.cx - 2, SKY_PLATE.cy - SKY_PLATE.half - 6, SKY_PLATE.cz]} maxDist={320} />
    </>
  );
}

// ───────────── Gắn ─────────────
export function ZoneVista({ zone }: { zone: VistaZone }) {
  const tex = useTexture(FAR_URL);
  useMemo(() => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
  }, [tex]);
  const { mesh, mat } = useMemo(() => buildVista(zone, tex), [zone, tex]);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      mat.dispose();
      mesh.dispose();
    },
    [mesh, mat],
  );
  const rm = useMemo(() => reduceMotion(), []);
  useFrame(() => {
    if (ZONE_RT.id !== zone) return;
    const u = mat.uniforms;
    u.uTime.value = HARMONIC.time;
    u.uBeat.value = HARMONIC.beat;
    u.uCalm.value = rm ? 1 : 0;
  });
  return (
    <>
      <primitive object={mesh} />
      {zone === "keys" && <KeysHelix />}
      {zone === "desert" && <DesertSkyPlate />}
    </>
  );
}
