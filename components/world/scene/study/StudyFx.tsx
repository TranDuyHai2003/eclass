"use client";
/**
 * Hiệu ứng động của phòng Học cùng nhau (dùng cho cả bản GLB lẫn bản thủ tục dự phòng) — rẻ, chậm, êm:
 *  - tia nắng (god rays) giả: các dải mềm tự quay mặt về máy quay, xuất phát từ các ô kính cửa sổ vòm theo hướng nắng
 *    SUN_DIR (khớp vệt nắng đã bake trên sàn) + cột sáng mát dưới giếng trời; cộng màu, không ghi depth, mờ dần theo chiều
 *    dài / sát sàn;
 *  - bụi lơ lửng trong luồng nắng (một lệnh vẽ Points, 64 hạt; máy yếu 32);
 *  - gợn nước chậu đá góc thiền; lửa lò sưởi (một tấm shader) + đèn điểm chập chờn rất nhẹ.
 * Chế độ tập trung: mọi thứ chậm lại (ít chuyển động ở rìa tầm nhìn); giảm chuyển động (reduceMotion): đứng yên.
 * Không có chớp sáng nhanh (an toàn cho người nhạy cảm ánh sáng).
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useWorld } from "../../store";
import { reduceMotion } from "../../fx/fxClock";
import { FIREPLACE, ROUND_PROPS, SKYLIGHT, SR, SUN_DIR, WINDOWS, ZEN } from "@/lib/world/studyRoom";
import { useStudy } from "./studyState";

/** nhịp chung: 1 bình thường, 0,35 khi tập trung, 0 khi giảm chuyển động */
function useFxTime() {
  const t = useRef(0);
  const rm = useRef(false);
  useEffect(() => {
    rm.current = reduceMotion();
  }, []);
  useFrame((_, dt) => {
    if (rm.current) return;
    t.current += Math.min(0.05, dt) * (useStudy.getState().focus ? 0.35 : 1);
  });
  return t;
}

// ───────────── Tia nắng ─────────────

/** đường viền khung cửa sổ vòm (x, y) trong mặt phẳng tường bắc */
export function archOutline(x: number, y0: number, y1: number, hw: number, seg = 16): [number, number][] {
  const pts: [number, number][] = [[x + hw, y0]];
  for (let i = 0; i <= seg; i++) {
    const a = (Math.PI * i) / seg;
    pts.push([x + hw * Math.cos(a), y1 + hw * Math.sin(a)]);
  }
  pts.push([x - hw, y0]);
  return pts;
}

/**
 * Một chùm tia = nhiều dải mềm, mỗi dải là một tứ giác TỰ XOAY quanh trục tia để luôn quay mặt về máy quay (billboard trụ)
 * → nhìn dọc hay nhìn ngang tia đều thấy một luồng sáng mềm (ống đùn từ khung cửa thì nhìn dọc bị mỏng dẹt).
 * Gộp mọi dải vào một BufferGeometry → 1 lệnh vẽ; vị trí tính trong vertex shader.
 */
interface Beam {
  a: THREE.Vector3;
  b: THREE.Vector3;
  w0: number;
  w1: number;
  k: number;
}
function beamGeometry(beams: Beam[]) {
  const n = beams.length;
  const A = new Float32Array(n * 4 * 3);
  const B = new Float32Array(n * 4 * 3);
  const Wd = new Float32Array(n * 4 * 3);
  const ST = new Float32Array(n * 4 * 2);
  const idx: number[] = [];
  beams.forEach((bm, i) => {
    const corners: [number, number][] = [
      [0, -1],
      [0, 1],
      [1, -1],
      [1, 1],
    ];
    corners.forEach(([s, t], c) => {
      const v = i * 4 + c;
      A.set([bm.a.x, bm.a.y, bm.a.z], v * 3);
      B.set([bm.b.x, bm.b.y, bm.b.z], v * 3);
      Wd.set([bm.w0, bm.w1, bm.k], v * 3);
      ST.set([s, t], v * 2);
    });
    const o = i * 4;
    idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
  });
  const g = new THREE.BufferGeometry();
  // "position" giữ điểm đầu (three cần thuộc tính này để tính khung bao); vị trí thật dựng trong shader
  g.setAttribute("position", new THREE.BufferAttribute(A, 3));
  g.setAttribute("aB", new THREE.BufferAttribute(B, 3));
  g.setAttribute("aW", new THREE.BufferAttribute(Wd, 3));
  g.setAttribute("aST", new THREE.BufferAttribute(ST, 2));
  g.setIndex(idx);
  return g;
}

const beamShader = {
  vertexShader: /* glsl */ `
    attribute vec3 aB;
    attribute vec3 aW;
    attribute vec2 aST;
    varying vec2 vST;
    varying float vK;
    varying float vY;
    varying float vSeed;
    void main() {
      vec3 a = (modelMatrix * vec4(position, 1.0)).xyz;
      vec3 b = (modelMatrix * vec4(aB, 1.0)).xyz;
      vec3 axis = normalize(b - a);
      vec3 p = mix(a, b, aST.x);
      vec3 toCam = normalize(cameraPosition - p);
      vec3 side = cross(axis, toCam);
      float l = length(side);
      side = l > 1e-4 ? side / l : vec3(1.0, 0.0, 0.0);
      float w = mix(aW.x, aW.y, aST.x);
      p += side * aST.y * w;
      vST = aST;
      vK = aW.z;
      vY = p.y;
      vSeed = dot(position, vec3(0.37, 0.71, 0.13));
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    uniform vec3 uColor;
    varying vec2 vST;
    varying float vK;
    varying float vY;
    varying float vSeed;
    void main() {
      float across = 1.0 - vST.y * vST.y;
      across *= across;
      // max(): nội suy có thể vượt 1 một chút → pow(âm) = NaN → Bloom lan NaN trắng / đen cả màn hình
      float along = pow(max(1.0 - vST.x, 0.0), 1.4) * smoothstep(0.0, 0.08, vST.x);
      across = max(across, 0.0);
      // thở rất chậm (chu kỳ ~25 s), lệch pha theo dải — không nhấp nháy
      float breathe = 0.82 + 0.18 * sin(uTime * 0.25 + vSeed * 6.0);
      float floorFade = smoothstep(0.0, 1.2, vY);
      gl_FragColor = vec4(uColor * across * along * breathe * floorFade * vK, 1.0);
    }`,
};

function Beams({ beams, color, k }: { beams: Beam[]; color: string; k: number }) {
  const geo = useMemo(() => beamGeometry(beams), [beams]);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        ...beamShader,
        uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color).multiplyScalar(k) } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    [color, k],
  );
  const t = useFxTime();
  useFrame(() => (mat.uniforms.uTime.value = t.current));
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  return <mesh geometry={geo} material={mat} renderOrder={3} frustumCulled={false} />;
}

export function SunShafts() {
  const low = useWorld((s) => s.quality) === "low";
  const { sun, sky } = useMemo(() => {
    const win = WINDOWS[0];
    const dir = new THREE.Vector3(-SUN_DIR[0], -SUN_DIR[1], -SUN_DIR[2]).normalize();
    // tia nắng: mỗi ô kính lớn của cửa sổ vòm một dải (song cửa chia luồng), dài tới khi chạm sàn
    let seed = 21;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const sun: Beam[] = [];
    const cols = 4;
    for (let i = 0; i < cols; i++) {
      for (const yk of [0.25, 0.62, 0.95]) {
        const x = win.x + (-1 + (2 * (i + 0.5)) / cols) * win.hw * 0.85;
        const top = win.y1 + Math.sqrt(Math.max(0, win.hw * win.hw - x * x)) * 0.9;
        const y = win.y0 + (top - win.y0) * yk;
        const a = new THREE.Vector3(x, y, -SR.D - 0.1);
        const len = Math.min(16, (y - 0.05) / -dir.y);
        sun.push({ a, b: a.clone().addScaledVector(dir, len), w0: 0.42 + r() * 0.15, w1: 0.9 + r() * 0.4, k: 0.55 + r() * 0.45 });
      }
    }
    const s = SKYLIGHT;
    const down = new THREE.Vector3(0.06, -1, 0.08).normalize();
    const sky: Beam[] = [-0.5, 0.5].map((o) => {
      const a = new THREE.Vector3(s.x + o * s.hw * 0.8, SR.H - 0.1, s.z);
      return { a, b: a.clone().addScaledVector(down, SR.H - 0.6), w0: s.hw * 0.75, w1: s.hw * 0.95, k: 1 };
    });
    return { sun, sky };
  }, []);
  return (
    <group>
      <Beams beams={low ? sun.filter((_, i) => i % 3 !== 2) : sun} color="#ffc583" k={low ? 0.5 : 0.45} />
      {!low && <Beams beams={sky} color="#cfe2f2" k={0.3} />}
    </group>
  );
}

// ───────────── Bụi trong nắng ─────────────

function dotTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, "rgba(255,240,210,1)");
  gr.addColorStop(0.4, "rgba(255,225,180,0.45)");
  gr.addColorStop(1, "rgba(255,220,170,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

export function Motes() {
  const low = useWorld((s) => s.quality) === "low";
  const N = low ? 32 : 64;
  const geo = useMemo(() => {
    // rải hạt trong luồng nắng: điểm ngẫu nhiên trên khung cửa sổ, trượt theo hướng nắng
    const win = WINDOWS[0];
    const dir = new THREE.Vector3(-SUN_DIR[0], -SUN_DIR[1], -SUN_DIR[2]).normalize();
    let seed = 9;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const p = new Float32Array(N * 3);
    const ph = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const x = win.x + (r() * 2 - 1) * win.hw * 0.9;
      const y = win.y0 + r() * (win.y1 + win.hw * 0.6 - win.y0);
      const s = 1 + r() * 9;
      const v = new THREE.Vector3(x, y, -SR.D).addScaledVector(dir, s);
      if (v.y < 0.4) v.y = 0.4 + r() * 1.2;
      p.set([v.x, v.y, v.z], i * 3);
      ph[i] = r() * 6.28;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("phase", new THREE.BufferAttribute(ph, 1));
    return g;
  }, [N]);
  const tex = useMemo(() => dotTexture(), []);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uMap: { value: tex }, uScale: { value: 1 } },
        vertexShader: /* glsl */ `
          uniform float uTime;
          uniform float uScale;
          attribute float phase;
          varying float vA;
          void main() {
            vec3 p = position;
            p.x += sin(uTime * 0.13 + phase) * 0.35;
            p.y += sin(uTime * 0.09 + phase * 1.7) * 0.25;
            p.z += cos(uTime * 0.11 + phase * 0.6) * 0.3;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            // lấp lánh RẤT chậm (chu kỳ ~20 s) — không nhấp nháy
            vA = 0.45 + 0.4 * sin(uTime * 0.3 + phase * 3.0);
            gl_PointSize = uScale * 16.0 / -mv.z;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap;
          varying float vA;
          void main() { vec4 c = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(c.rgb * c.a * vA * 0.9, 1.0); }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [tex],
  );
  const t = useFxTime();
  useFrame((st) => {
    mat.uniforms.uTime.value = t.current;
    mat.uniforms.uScale.value = st.gl.getPixelRatio() * (st.size.height / 720) * 1.6;
  });
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
    [geo, mat, tex],
  );
  return <points geometry={geo} material={mat} renderOrder={4} frustumCulled={false} />;
}

// ───────────── Gợn nước chậu đá ─────────────

export function Ripple() {
  const basin = ROUND_PROPS.find((p) => p.kind === "basin")!;
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            vec2 p = vUv - 0.5;
            float d = length(p) * 2.0;
            if (d > 1.0) discard;
            // giọt nước từ ống tre rơi chậm → vòng gợn lan ra (mỗi ~4 s)
            vec2 drip = p - vec2(-0.12, -0.18);
            float r = length(drip) * 2.0;
            float ph = fract(uTime * 0.25);
            float ring = smoothstep(0.05, 0.0, abs(r - ph * 1.4)) * (1.0 - ph);
            vec3 deep = vec3(0.12, 0.22, 0.25);
            vec3 sky = vec3(0.55, 0.62, 0.66);
            vec3 c = mix(deep, sky, smoothstep(0.2, 1.0, d) * 0.5 + p.y * 0.3);
            c += vec3(1.0, 0.93, 0.8) * ring * 0.35;
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    [],
  );
  const t = useFxTime();
  useFrame(() => (mat.uniforms.uTime.value = t.current));
  useEffect(() => () => mat.dispose(), [mat]);
  return (
    <mesh position={[basin.x, ZEN.h + 0.445, basin.z]} rotation-x={-Math.PI / 2} material={mat}>
      <circleGeometry args={[basin.r * 0.72, 24]} />
    </mesh>
  );
}

// ───────────── Lửa lò sưởi ─────────────

const fireShader = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    varying vec2 vUv;
    float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    void main() {
      vec2 p = vUv;
      float t = uTime;
      float q = n(vec2(p.x * 5.0, p.y * 3.0 - t * 2.2)) * 0.6 + n(vec2(p.x * 11.0, p.y * 6.0 - t * 3.7)) * 0.4;
      float w = 1.0 - abs(p.x - 0.5) * 2.0;
      float flame = smoothstep(0.0, 0.5, w * (1.15 - p.y) - q * 0.55 + 0.1);
      vec3 col = mix(vec3(1.0, 0.35, 0.08), vec3(1.0, 0.85, 0.45), smoothstep(0.2, 0.9, flame * (1.0 - p.y)));
      gl_FragColor = vec4(col * 2.0 * flame * smoothstep(1.0, 0.6, p.y), 1.0);
    }`,
};

/** Lửa (một tấm shader cộng màu) + đèn điểm ấm chập chờn rất nhẹ (biên độ ±8 %, chậm) */
export function Fire({ light = true }: { light?: boolean }) {
  const mat = useMemo(() => new THREE.ShaderMaterial({ ...fireShader, uniforms: { uTime: { value: 0 } }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), []);
  const lt = useRef<THREE.PointLight>(null);
  const t = useFxTime();
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame(() => {
    mat.uniforms.uTime.value = t.current;
    if (lt.current) lt.current.intensity = 6 * (1 + Math.sin(t.current * 2.1) * 0.05 + Math.sin(t.current * 5.3) * 0.03);
  });
  const x = -SR.W + FIREPLACE.depth - 0.02;
  return (
    <group>
      <mesh position={[x, 0.42, FIREPLACE.z]} rotation-y={Math.PI / 2} material={mat}>
        <planeGeometry args={[1.05, 0.75]} />
      </mesh>
      {light && <pointLight ref={lt} position={[x + 0.6, 0.8, FIREPLACE.z]} color="#ff8a3d" intensity={6} distance={6} decay={1.6} />}
    </group>
  );
}
