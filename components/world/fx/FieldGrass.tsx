"use client";
/**
 * Cỏ cánh đồng dùng chung cho các map "bãi cỏ trống" (Bờ Sóng, Quần đảo Xuyến, Thung lũng Hàm số) — rút gọn từ cỏ Quảng trường
 * (HubPlaza: lá Bézier bậc 3, 9 đỉnh / 7 tam giác; gió 2 lớp; rạp quanh người chơi; xa thì thu thấp + hoà màu nền).
 *  • không ghi độ sâu (viền mực theo độ sâu không kẻ từng lá), vẽ sau vật đục;
 *  • MỘT lệnh vẽ (InstancedBufferGeometry, tắt cắt khung nhìn — đỉnh ngoài khung bị GPU loại sớm, rẻ hơn thêm lệnh vẽ trên máy nghẽn CPU);
 *  • màu = ĐÚNG màu cỏ của địa hình vẽ tay tại gốc (cùng hàm GLSL với fx/paintTerrain) → cỏ mọc ra từ đất;
 *  • period > 0 (Quần đảo Xuyến — mặt xuyến phẳng): mỗi lá hiện ở bản lặp gần người chơi nhất (mod theo chu kỳ) → cỏ lặp vô hạn
 *    mà chỉ gieo một ô;
 *  • chỉ toán học trong shader (không texture) — đẩy lên CDN không cần file mới.
 */
import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useWorld } from "../store";
import { useGfx } from "../gfx";
import { WIND, tickWind } from "./water";
import { grassGLSL, type TerrainPalette } from "./paintTerrain";

/** mỗi lá 8 số: [x, y, z, yaw, cao, rộng, nghiêng, sắc độ] */
export const FIELD_STRIDE = 8;

/**
 * Gieo lá theo CỤM (4–9 lá chung hướng nghiêng / độ cao / sắc độ), mật độ đổi theo mảng (dày ↔ thưa).
 * ground(x, z) trả cao độ mặt cỏ, hoặc null nếu chỗ đó không có cỏ.
 */
export function seedField(opts: { count: number; x0: number; x1: number; z0: number; z1: number; ground: (x: number, z: number) => number | null; seed?: number; height?: number }): Float32Array {
  let s = opts.seed ?? 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const out: number[] = [];
  const H = opts.height ?? 1;
  let made = 0;
  let tries = 0;
  while (made < opts.count && tries < opts.count * 4) {
    tries++;
    const cx = opts.x0 + r() * (opts.x1 - opts.x0);
    const cz = opts.z0 + r() * (opts.z1 - opts.z0);
    // mảng thưa / dày (trường mượt) — bỏ bớt cụm ở mảng thưa
    const patch = 0.5 + 0.5 * Math.sin(cx * 0.21 + Math.sin(cz * 0.17) * 1.7) * Math.cos(cz * 0.19 + Math.sin(cx * 0.13) * 1.3);
    if (r() > 0.25 + 0.75 * patch) continue;
    const n = 4 + Math.floor(r() * 6);
    const yaw0 = r() * Math.PI * 2;
    const h0 = (0.16 + 0.2 * r() + (r() < 0.08 ? 0.16 : 0)) * H;
    const shade = (r() - 0.5) * 0.2;
    for (let k = 0; k < n && made < opts.count; k++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 0.38;
      const x = cx + Math.cos(a) * d;
      const z = cz + Math.sin(a) * d;
      const y = opts.ground(x, z);
      if (y === null) continue;
      out.push(x, y, z, yaw0 + (r() - 0.5) * 0.9, h0 * (0.85 + 0.3 * r()), 0.025 + 0.025 * r(), 0.15 + 0.5 * r(), shade + (r() - 0.5) * 0.06);
      made++;
    }
  }
  return new Float32Array(out);
}

const VS = /* glsl */ `attribute float aY; attribute float aX; attribute vec4 aOff; attribute vec4 aB;
  uniform float uT; uniform vec3 uP; uniform vec2 uWindDir; uniform float uGust; uniform float uPeriod; uniform vec2 uFade;
  varying float vY; varying vec3 vLeaf; varying vec2 vCol; varying float vShade; varying float vFade;
  #include <fog_pars_vertex>
  void main(){
    float t = aY, q = 1.0 - t, s = aX;
    float h = aB.x;
    vec3 base = aOff.xyz;
    vCol = base.xz;
    // mặt xuyến phẳng: hiện lá ở bản lặp gần người chơi nhất
    if (uPeriod > 0.0) base.xz = uP.xz + mod(base.xz - uP.xz + 0.5 * uPeriod, uPeriod) - 0.5 * uPeriod;
    vec2 lean = vec2(cos(aOff.w), sin(aOff.w));
    vec3 side = vec3(-lean.y, 0.0, lean.x);
    float fade = smoothstep(uFade.x, uFade.y, length(base.xz - cameraPosition.xz));
    float x = dot(base.xz, uWindDir);
    float gust = 0.07 + 0.05 * uGust + 0.05 * sin(0.78 * x - 1.7 * uT) + 0.022 * sin(2.85 * x - 2.6 * uT + aB.w * 30.0);
    vec2 wind = uWindDir * gust * (1.0 - 0.7 * fade);
    vec2 away = base.xz - uP.xz; float d = length(away);
    float press = (1.0 - smoothstep(0.15, 1.0, d)) * step(abs(uP.y - base.y), 1.2);
    vec2 bend = wind + 0.75 * press * away / max(d, 0.15);
    vec2 mid = 0.35 * bend + lean * (0.25 * aB.z);
    vec2 tip = bend + lean * aB.z;
    vec3 p1 = h * vec3(0.0, 0.31, 0.0);
    vec3 p2 = h * vec3(mid.x, 0.72 - 0.2 * press, mid.y);
    vec3 p3 = h * vec3(tip.x, 1.0 - 0.45 * press - 0.25 * dot(tip, tip), tip.y);
    vec3 center = 3.0 * q * q * t * p1 + 3.0 * q * t * t * p2 + t * t * t * p3;
    vec3 tangent = q * q * p1 + 2.0 * q * t * (p2 - p1) + t * t * (p3 - p2);
    float shrink = 1.0 - fade;
    vec3 w = base + (center + side * (0.5 * aB.y * s * q * (1.0 + t))) * shrink;
    vLeaf = normalize(cross(side, normalize(tangent + vec3(0.0, 1e-4, 0.0))) + 0.35 * s * side);
    vY = t; vShade = aB.w; vFade = fade;
    vec4 mvPosition = viewMatrix * vec4(w, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

function fragment(P: TerrainPalette) {
  return /* glsl */ `uniform vec3 uSun; uniform vec3 uAmb; uniform vec3 uSunCol;
  varying float vY; varying vec3 vLeaf; varying vec2 vCol; varying float vShade; varying float vFade;
  #include <fog_pars_fragment>
  ${grassGLSL(P)}
  void main(){
    vec3 up = vec3(0.0, 1.0, 0.0);
    vec3 leaf = normalize(vLeaf) * (gl_FrontFacing ? 1.0 : -1.0);
    vec3 n = normalize(mix(leaf, up, 0.82));
    float top = smoothstep(0.05, 1.0, vY);
    vec3 g = paintGrass(vCol);
    vec3 albedo = g * mix(vec3(0.82), vec3(1.2, 1.16, 0.88), top) * (1.0 + vShade * (0.25 + 0.4 * top));
    float diffuse = smoothstep(-0.15, 0.85, dot(n, uSun));
    float trans = 0.22 * top * max(-dot(leaf, uSun), 0.0);
    vec3 lit = albedo * (uAmb + uSunCol * (diffuse + trans));
    vec3 ground = g * (uAmb + uSunCol * smoothstep(-0.15, 0.85, uSun.y));
    gl_FragColor = vec4(mix(lit, ground, vFade), 1.0);
    #include <fog_fragment>
  }`;
}

/** sun / palette: hằng số module (đổi tham chiếu = dựng lại vật liệu) */
export function FieldGrass({ blades, palette, sun, sunCol, amb, period = 0, fadeNear = 18, fadeFar = 30 }: { blades: Float32Array; palette: TerrainPalette; sun: THREE.Vector3; sunCol: string; amb: string; period?: number; fadeNear?: number; fadeFar?: number }) {
  const vfx = useGfx((s) => s.vfx);
  const geo = useMemo(() => {
    // lá: 4 đoạn + ngọn (9 đỉnh / 7 tam giác); aX = mép −1 / +1 (ngọn 0), aY = 0 gốc → 1 ngọn
    const X: number[] = [];
    const Y: number[] = [];
    for (let i = 0; i < 4; i++) X.push(-1, 1), Y.push(i / 4, i / 4);
    X.push(0);
    Y.push(1);
    const idx: number[] = [];
    for (let i = 0; i < 3; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    idx.push(6, 7, 8);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(X.length * 3), 3));
    g.setAttribute("aY", new THREE.Float32BufferAttribute(Y, 1));
    g.setAttribute("aX", new THREE.Float32BufferAttribute(X, 1));
    g.setIndex(idx);
    // mật độ theo cài đặt hiệu ứng: thấp 35% · vừa 65% · cao 100% (lấy đều theo bước)
    const all = blades.length / FIELD_STRIDE;
    const keep = Math.max(1, Math.round(all * [0.35, 0.65, 1][vfx]));
    const step = all / keep;
    const off = new Float32Array(keep * 4);
    const bl = new Float32Array(keep * 4);
    for (let k = 0; k < keep; k++) {
      const i = Math.floor(k * step) * FIELD_STRIDE;
      off.set(blades.subarray(i, i + 4), k * 4);
      bl.set(blades.subarray(i + 4, i + 8), k * 4);
    }
    g.setAttribute("aOff", new THREE.InstancedBufferAttribute(off, 4));
    g.setAttribute("aB", new THREE.InstancedBufferAttribute(bl, 4));
    g.instanceCount = keep;
    return g;
  }, [blades, vfx]);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
          uT: WIND.t,
          uWindDir: WIND.dir,
          uGust: WIND.gust,
          uP: { value: new THREE.Vector3() },
          uPeriod: { value: period },
          uFade: { value: new THREE.Vector2(fadeNear, fadeFar) },
          uSun: { value: sun.clone().normalize() },
          uSunCol: { value: new THREE.Color(sunCol) },
          uAmb: { value: new THREE.Color(amb) },
        },
        vertexShader: VS,
        fragmentShader: fragment(palette),
        side: THREE.DoubleSide,
        fog: true,
        // không ghi độ sâu: viền mực (Ink — Laplace của độ sâu) không kẻ từng lá thành nét bút chì đen; vẽ SAU mọi vật đục
        // (renderOrder) nên vẫn bị vật phía trước che đúng, và lá đè lên đất / chân nhân vật phía sau
        depthWrite: false,
      }),
    [palette, sun, sunCol, amb, period, fadeNear, fadeFar],
  );
  useEffect(() => () => geo.dispose(), [geo]);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame(({ clock }) => {
    // gió dùng chung (Quảng trường cũng gọi khi đang mở — chỉ một cảnh chạy một lúc)
    tickWind(clock.elapsedTime);
    mat.uniforms.uP.value.copy(useWorld.getState().player);
  });
  return <mesh name="perf:fieldgrass" geometry={geo} material={mat} frustumCulled={false} renderOrder={5} />;
}
