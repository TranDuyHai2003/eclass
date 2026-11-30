"use client";
/**
 * Khí quyển + chỉnh màu RIÊNG từng map (mọi cảnh trừ Quảng trường — Quảng trường có HubAtmos) — MỘT hiệu ứng gộp vào EffectPass
 * có sẵn (cùng lượt với Ink / HeightFog, dùng chung depth đã đọc) → 0 lệnh vẽ, 0 lượt toàn màn hình mới. Thông số: fx/sceneLook.ts.
 *  • Sương theo độ cao (tích phân giải tích e^(−(y − y0)/H) dọc tia, như HeightFog) + phối cảnh khí quyển: màu sương theo hướng nhìn
 *    (phía nguồn sáng ấm / ngược sáng lạnh) → các lớp xa tách khỏi lớp gần, chân công trình chìm vào sương — hết cảm giác "phẳng nhựa".
 *  • Chỉnh màu trên ảnh HDR tuyến tính (trước tone map): tách tông tối / sáng (split-tone), tương phản quanh xám 18% (log),
 *    vibrance (tăng màu nhạt, không đẩy màu đã rực), nâng điểm đen có màu (tối không đen kịt mà mang sắc trời).
 *  • `day`: màu sương + hướng nắng lấy từ chu kỳ ngày đêm (DAY) — Vùng Kỳ quan.
 *  • `lut` (nhà máy, bậc ≥ mid): LUT 3D trong miền log2 HDR thay bộ chỉnh tham số — một lần đọc texture 3D, cùng pass.
 *  • `ao` (nhà máy, bậc high — A1b): AO rẻ từ depth trong CÙNG pass: pháp tuyến dựng lại từ 4 depth kề (chọn phía gần hơn để không
 *    "chảy" qua mép vật), 8 mẫu xoắn ốc vàng trong bán kính thế giới cố định (xoay theo ô 4×4 cố định → không nhấp nháy theo thời
 *    gian), chặn khoảng cách + mờ theo cự ly máy quay. Chỉ nhân lên màu trước sương. Map khác không có `ao` → nhánh tắt.
 */
import { forwardRef, useEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { Effect, EffectAttribute } from "postprocessing";
import * as THREE from "three";
import { DAY } from "./dayState";
import { ATMOS, type SceneLook } from "./sceneLook";

const FRAG = /* glsl */ `
uniform vec2 uTan; uniform mat3 uCamRot; uniform vec3 uCamPos;
uniform float uFogOn; uniform vec3 uSunDir; uniform vec3 uFogA; uniform vec3 uFogS; uniform float uSunPow;
uniform float uStart; uniform float uDens; uniform float uY0; uniform float uInvH; uniform float uMax;
uniform vec3 uShadow; uniform vec3 uHigh; uniform vec3 uLift; uniform float uVib; uniform float uCon; uniform float uSat; uniform float uOff;
uniform vec4 uYard;
uniform highp sampler3D uLut; uniform float uLutOn; uniform vec2 uLutLog;
uniform float uAoOn; uniform float uAoR; uniform float uAoK; uniform float uAoFar;

vec3 atVP(vec2 p) { float vz = -getViewZ(readDepth(p)); return vec3((p * 2.0 - 1.0) * uTan * vz, -vz); }
float atAO(vec2 uv, float depth) {
  float vz = -getViewZ(depth);
  vec3 P = vec3((uv * 2.0 - 1.0) * uTan * vz, -vz);
  vec2 tx = texelSize;
  vec3 pr = atVP(uv + vec2(tx.x, 0.0)), pl = atVP(uv - vec2(tx.x, 0.0));
  vec3 pu = atVP(uv + vec2(0.0, tx.y)), pd = atVP(uv - vec2(0.0, tx.y));
  vec3 dx = abs(pr.z - P.z) < abs(P.z - pl.z) ? pr - P : P - pl;
  vec3 dy = abs(pu.z - P.z) < abs(P.z - pd.z) ? pu - P : P - pd;
  vec3 N = normalize(cross(dx, dy));
  vec2 ruv = min(vec2(uAoR) / (2.0 * uTan * vz), vec2(0.06));
  vec2 q = mod(floor(gl_FragCoord.xy), 4.0);
  float ang = (q.x * 4.0 + q.y) * 0.3927 + mod(q.x + q.y, 2.0) * 1.9;
  float occ = 0.0;
  float R2 = uAoR * uAoR;
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float a = fi * 2.39996 + ang;
    vec2 o = vec2(cos(a), sin(a)) * sqrt((fi + 0.5) / 8.0) * ruv;
    vec3 v = atVP(uv + o) - P;
    float d2 = dot(v, v);
    occ += max(dot(N, v) * inversesqrt(d2 + 1e-5) - 0.1, 0.0) * (1.0 - smoothstep(0.45 * R2, R2, d2));
  }
  return clamp(1.0 - uAoK * occ * 0.25, 0.0, 1.0) * (1.0 - smoothstep(uAoFar * 0.7, uAoFar, vz)) + smoothstep(uAoFar * 0.7, uAoFar, vz);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  vec3 col = inputColor.rgb;
  if (uOff > 0.5) { outputColor = inputColor; return; }
  if (uAoOn > 0.5 && depth < 0.99999) col *= atAO(uv, depth);
  if (uFogOn > 0.5 && depth < 0.99999) {
    float vz = -getViewZ(depth);
    vec3 vp = vec3((uv * 2.0 - 1.0) * uTan * vz, -vz);
    float d = length(vp);
    vec3 dir = uCamRot * (vp / d);
    // mật độ trung bình dọc tia: e^(−h/H), h = độ cao trên y0 (dưới y0 coi như đặc nhất)
    float a = max(uCamPos.y - uY0, 0.0);
    float b = max(uCamPos.y + dir.y * d - uY0, 0.0);
    float x = abs(a - b) * uInvH;
    float avg = exp(-min(a, b) * uInvH) * (x < 1e-3 ? 1.0 - 0.5 * x : (1.0 - exp(-x)) / x);
    float f = 1.0 - exp(-uDens * avg * max(d - uStart, 0.0));
    float mie = pow(max(dot(dir, uSunDir), 0.0), uSunPow);
    float fmax = uMax;
    if (uYard.w > 0.5) {
      // sân xây: kẹp sương (mép mềm 3 m) — điểm chạm của tia nằm trong sân
      vec2 hp = abs(uCamPos.xz + dir.xz * d) - uYard.xy;
      float out_ = smoothstep(0.0, 3.0, max(hp.x, hp.y));
      fmax = mix(min(uMax, uYard.z), uMax, out_);
    }
    col = mix(col, mix(uFogA, uFogS, mie), min(f, fmax));
  }
  if (uLutOn > 0.5) {
    // LUT 3D (factory/factoryLut.ts): log2 trong [lo, hi] stop → tra 32³ (bù nửa texel) → exp2
    vec3 t = clamp((log2(max(col, vec3(1e-6))) - uLutLog.x) / (uLutLog.y - uLutLog.x), 0.0, 1.0);
    vec3 g = texture(uLut, t * (31.0 / 32.0) + 0.5 / 32.0).rgb;
    outputColor = vec4(exp2(uLutLog.x + g * (uLutLog.y - uLutLog.x)), inputColor.a);
    return;
  }
  // chỉnh màu (HDR tuyến tính)
  col = max(col + uLift * (1.0 - smoothstep(0.0, 0.12, col)), 0.0);
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col *= mix(uShadow, uHigh, smoothstep(0.03, 0.6, lum));
  col = 0.18 * pow(max(col, vec3(1e-5)) / 0.18, vec3(1.0 + uCon));
  lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float mx = max(col.r, max(col.g, col.b)), mn = min(col.r, min(col.g, col.b));
  float sat = (mx - mn) / max(mx, 1e-4);
  col = max(mix(vec3(lum), col, uSat + uVib * (1.0 - sat)), 0.0);
  outputColor = vec4(col, inputColor.a);
}
`;

const V3 = (v: readonly number[]) => new THREE.Vector3(v[0], v[1], v[2]);

class SceneAtmosEffect extends Effect {
  private cam: THREE.Camera | null = null;
  /**
   * Máy quay của cảnh (useThree). EffectPass của postprocessing KHÔNG gọi setter mainCamera của hiệu ứng khi khởi tạo → `cam` thường
   * vẫn null và sương tính với máy quay ở gốc toạ độ, tan = 1 (sai rõ khi máy quay cao: nhà máy nhìn từ 100–200 m bị phủ trắng).
   * Đợt C (PLAN.md "Giai đoạn 2 — C sửa nhỏ"): dùng cho MỌI map có look — đã chụp trước / sau 8 map ở điểm xuất hiện: chênh trung
   * bình ≤ 2 / 255, chỉ ở mép vật (chuyển động nhàn rỗi), không đổi mức sương → không cần chỉnh lại tham số từng map.
   */
  sceneCam: THREE.Camera | null = null;
  day = false;
  constructor() {
    super("SceneAtmosEffect", FRAG, {
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, THREE.Uniform>([
        ["uTan", new THREE.Uniform(new THREE.Vector2(1, 1))],
        ["uCamRot", new THREE.Uniform(new THREE.Matrix3())],
        ["uCamPos", new THREE.Uniform(new THREE.Vector3())],
        ["uFogOn", new THREE.Uniform(0)],
        ["uSunDir", new THREE.Uniform(new THREE.Vector3(0, 1, 0))],
        ["uFogA", new THREE.Uniform(new THREE.Color())],
        ["uFogS", new THREE.Uniform(new THREE.Color())],
        ["uSunPow", new THREE.Uniform(6)],
        ["uStart", new THREE.Uniform(20)],
        ["uDens", new THREE.Uniform(0.01)],
        ["uY0", new THREE.Uniform(0)],
        ["uInvH", new THREE.Uniform(1 / 8)],
        ["uMax", new THREE.Uniform(0.85)],
        ["uShadow", new THREE.Uniform(new THREE.Vector3(1, 1, 1))],
        ["uHigh", new THREE.Uniform(new THREE.Vector3(1, 1, 1))],
        ["uLift", new THREE.Uniform(new THREE.Vector3(0, 0, 0))],
        ["uVib", new THREE.Uniform(0)],
        ["uCon", new THREE.Uniform(0)],
        ["uSat", new THREE.Uniform(1)],
        ["uOff", new THREE.Uniform(0)],
        ["uYard", new THREE.Uniform(new THREE.Vector4(0, 0, 1, 0))],
        ["uLut", new THREE.Uniform(null)],
        ["uLutOn", new THREE.Uniform(0)],
        ["uLutLog", new THREE.Uniform(new THREE.Vector2(-10, 5))],
        ["uAoOn", new THREE.Uniform(0)],
        ["uAoR", new THREE.Uniform(0.6)],
        ["uAoK", new THREE.Uniform(0.6)],
        ["uAoFar", new THREE.Uniform(70)],
      ]),
    });
  }
  set mainCamera(c: THREE.Camera) {
    this.cam = c;
  }
  /** không có look (Quảng trường, Siren…): ảnh đi qua nguyên vẹn — hiệu ứng vẫn gắn để chuỗi hậu kỳ không bị dựng lại */
  private off = false;
  /** look theo props (WorldClient) + bản ghi đè lúc chạy (sceneLook.ATMOS) */
  private base: SceneLook | null = null;
  private seenRev = -1;
  setBase(look: SceneLook | null) {
    this.base = look;
    this.apply(ATMOS.look && look ? ATMOS.look : look);
  }
  apply(look: SceneLook | null) {
    const u = this.uniforms;
    this.off = !look;
    u.get("uOff")!.value = look ? 0 : 1;
    if (!look) return;
    const f = look.fog;
    u.get("uFogOn")!.value = f ? 1 : 0;
    if (f) {
      (u.get("uSunDir")!.value as THREE.Vector3).copy(V3(f.sun)).normalize();
      (u.get("uFogA")!.value as THREE.Color).set(f.away);
      (u.get("uFogS")!.value as THREE.Color).set(f.sunward);
      u.get("uSunPow")!.value = f.sunPow ?? 6;
      u.get("uStart")!.value = f.start;
      u.get("uDens")!.value = f.density;
      u.get("uY0")!.value = f.y0;
      u.get("uInvH")!.value = 1 / f.height;
      u.get("uMax")!.value = f.max ?? 0.85;
      (u.get("uYard")!.value as THREE.Vector4).set(f.yard?.hx ?? 0, f.yard?.hz ?? 0, f.yard?.cap ?? 1, f.yard ? 1 : 0);
    }
    const g = look.grade;
    (u.get("uShadow")!.value as THREE.Vector3).copy(V3(g.shadow ?? [1, 1, 1]));
    (u.get("uHigh")!.value as THREE.Vector3).copy(V3(g.high ?? [1, 1, 1]));
    (u.get("uLift")!.value as THREE.Vector3).copy(V3(g.lift ?? [0, 0, 0]));
    u.get("uVib")!.value = g.vibrance ?? 0;
    u.get("uCon")!.value = g.contrast ?? 0;
    u.get("uSat")!.value = g.saturation ?? 1;
    this.day = !!look.day;
    u.get("uLut")!.value = look.lut ?? null;
    u.get("uLutOn")!.value = look.lut ? 1 : 0;
    u.get("uAoOn")!.value = look.ao ? 1 : 0;
    if (look.ao) {
      u.get("uAoR")!.value = look.ao.radius;
      u.get("uAoK")!.value = look.ao.strength;
      u.get("uAoFar")!.value = look.ao.far ?? 70;
    }
  }
  update() {
    const u = this.uniforms;
    // ghi đè lúc chạy (chỉ khi cảnh có look — Quảng trường / Siren… vẫn tắt)
    if (ATMOS.rev !== this.seenRev) {
      this.seenRev = ATMOS.rev;
      if (this.base) this.apply(ATMOS.look ?? this.base);
    }
    // DEV: window.__lookOff = true → tắt để so trước / sau cùng một khung
    if (process.env.NODE_ENV !== "production") u.get("uOff")!.value = this.off || (window as unknown as { __lookOff?: boolean }).__lookOff ? 1 : 0;
    if (this.off) return;
    if (this.day) {
      // Vùng Kỳ quan: ngày ↔ đêm — sương ngược sáng = chân trời pha thiên đỉnh; phía mặt trời ấm theo độ cao nắng; đêm lam tối
      const up = THREE.MathUtils.smoothstep(DAY.sun.value.y, -0.12, 0.05);
      const low = 1 - THREE.MathUtils.smoothstep(DAY.sun.value.y, 0.25, 0.7);
      const fa = u.get("uFogA")!.value as THREE.Color;
      fa.copy(DAY.hor.value).lerp(DAY.zen.value, 0.25).multiplyScalar(1 - 0.3 * DAY.night.value);
      (u.get("uFogS")!.value as THREE.Color).copy(fa).lerp(SUNWARD, 0.5 * up * low + 0.18 * up);
      (u.get("uSunDir")!.value as THREE.Vector3).copy(DAY.sun.value);
    }
    const c = (this.cam ?? this.sceneCam) as THREE.PerspectiveCamera | null;
    if (!c) return;
    const P = c.projectionMatrix.elements;
    (u.get("uTan")!.value as THREE.Vector2).set(1 / P[0], 1 / P[5]);
    (u.get("uCamRot")!.value as THREE.Matrix3).setFromMatrix4(c.matrixWorld);
    (u.get("uCamPos")!.value as THREE.Vector3).setFromMatrixPosition(c.matrixWorld);
  }
}
const SUNWARD = new THREE.Color(1.0, 0.76, 0.52);

export const SceneAtmos = forwardRef<SceneAtmosEffect, { look: SceneLook | null }>(function SceneAtmos({ look }, ref) {
  const effect = useMemo(() => new SceneAtmosEffect(), []);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    effect.sceneCam = camera;
  }, [effect, camera]);
  useEffect(() => effect.setBase(look), [effect, look]);
  useEffect(() => () => effect.dispose(), [effect]);
  if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") (window as unknown as { __atmos: unknown }).__atmos = effect;
  return <primitive ref={ref} object={effect} dispose={null} />;
});
