"use client";
/**
 * Thư khố — lối thoát nhìn thấy được (người chơi mới không bị kẹt; lib/world/archiveExit.ts + test):
 *  • mũi tên sơn dạ quang trên sàn mọi ô hành lang quanh người chơi, chỉ theo đường thoát (tầng 0: về cửa sảnh rồi tới ô cửa
 *    trăng; tầng sâu: về giếng cầu thang gần nhất để leo lên) — sơn quang phát lục nhạt, đọc được cả trong ô đèn hỏng;
 *  • hộp đèn "LỐI RA" bốn mặt treo trần ở các ngã tư hành lang + trong sảnh: mỗi mặt vẽ mũi tên theo hướng người nhìn mặt đó
 *    (đi thẳng / rẽ trái / rẽ phải / quay lại), quầng lục hắt xuống sàn;
 *  • ô cửa trăng: vệt sáng trăng in hình khung cửa sổ trên sàn sảnh + sàn dưới cửa (điểm "trèo ra").
 * Chữ biển theo ngôn ngữ (vẽ canvas, chữ Việt chuẩn). Không thêm đèn thật (giữ biến thể shader), chỉ phát xạ / cộng màu.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useWorld } from "../../store";
import { archiveFloor, CEIL, CELL, DIR_ROT, DIR_X, DIR_Z, EXIT, HALL, isCorridor } from "@/lib/world/archiveLayout";
import { routeDir, routeFor, routeNode } from "@/lib/world/archiveExit";
import type { Lang } from "@/lib/world/i18n";

const WIN = 4;
const ARROW_CAP = 100;
const SIGN_CAP = 16;
/** hộp đèn: cạnh ngang, chiều cao mặt, độ cao tâm (lưới ô) */
const BOX = { w: 0.62, h: 0.24, y: CEIL - 0.62 };
const HALL_SIGN_Y = 3.4;
/** hộp đèn trong sảnh (tầng 0): giữa sảnh và gần ô cửa trăng — hướng 0 (−z, về cửa sổ) */
const HALL_SIGNS: [number, number][] = [
  [0, -7.5],
  [0, -17.5],
];

type Variant = 0 | 1 | 2 | 3; // đi thẳng, rẽ trái, rẽ phải, quay lại

/** vẽ biển "LỐI RA" (mica xanh lục chiếu sáng sau, chữ + người chạy + mũi tên trắng) — 4 biến thể xếp dọc trong atlas */
function drawSignAtlas(c: HTMLCanvasElement, lang: Lang) {
  const g = c.getContext("2d");
  if (!g) return;
  const W = c.width;
  const H = c.height / 4;
  for (let v = 0; v < 4; v++) {
    const y0 = v * H;
    const grd = g.createLinearGradient(0, y0, 0, y0 + H);
    grd.addColorStop(0, "#1fae5b");
    grd.addColorStop(1, "#11853f");
    g.fillStyle = grd;
    g.fillRect(0, y0, W, H);
    g.strokeStyle = "rgba(235,255,240,0.9)";
    g.lineWidth = 8;
    g.strokeRect(10, y0 + 10, W - 20, H - 20);
    const left = v === 1;
    // mũi tên
    const ax = left ? 110 : W - 110;
    const ay = y0 + H / 2;
    g.save();
    g.translate(ax, ay);
    g.rotate(v === 0 ? -Math.PI / 2 : v === 1 ? Math.PI : v === 2 ? 0 : Math.PI / 2);
    g.fillStyle = "#f4fff6";
    g.beginPath();
    g.moveTo(58, 0);
    g.lineTo(8, -46);
    g.lineTo(8, -18);
    g.lineTo(-56, -18);
    g.lineTo(-56, 18);
    g.lineTo(8, 18);
    g.lineTo(8, 46);
    g.closePath();
    g.fill();
    g.restore();
    // người chạy (đơn giản hoá kiểu biển an toàn): đầu + thân nghiêng + tay chân
    const mx = left ? 250 : W - 250;
    const dir = left ? -1 : 1;
    g.save();
    g.translate(mx, ay);
    g.scale(dir, 1);
    g.strokeStyle = "#f4fff6";
    g.fillStyle = "#f4fff6";
    g.lineCap = "round";
    g.lineJoin = "round";
    g.lineWidth = 15;
    g.beginPath();
    g.arc(14, -56, 13, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(6, -36);
    g.lineTo(-10, 8); // thân
    g.moveTo(4, -30);
    g.lineTo(34, -16);
    g.lineTo(48, -30); // tay trước
    g.moveTo(2, -30);
    g.lineTo(-24, -20);
    g.lineTo(-38, -2); // tay sau
    g.moveTo(-10, 8);
    g.lineTo(18, 26);
    g.lineTo(16, 56); // chân trước
    g.moveTo(-10, 8);
    g.lineTo(-30, 34);
    g.lineTo(-56, 36); // chân sau
    g.stroke();
    g.restore();
    // chữ
    g.fillStyle = "#f4fff6";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `bold ${lang === "vi" ? 84 : 92}px Arial, 'Noto Sans', sans-serif`;
    g.fillText(lang === "vi" ? "LỐI RA" : "EXIT", left ? W - 230 : 230 + 40, ay + 4);
    // bụi / ố trên mica (nhẹ, tất định)
    let s = 7 + v * 13;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 40; k++) {
      g.fillStyle = `rgba(40,30,10,${0.03 + rnd() * 0.07})`;
      const r = 4 + rnd() * 26;
      g.beginPath();
      g.ellipse(rnd() * W, y0 + (k < 14 ? rnd() * 30 : rnd() * H), r * 1.6, r * 0.5, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
}

/** mũi tên sơn sàn (chevron đôi) — trắng ngà, mép sơn mòn */
function drawArrow(c: HTMLCanvasElement) {
  const g = c.getContext("2d");
  if (!g) return;
  const W = c.width;
  g.clearRect(0, 0, W, W);
  g.fillStyle = "#ffffff";
  for (const oy of [0.12, 0.44]) {
    g.beginPath();
    // chevron hướng lên (−v ↔ −z cục bộ sau khi xoay)
    g.moveTo(W * 0.5, W * oy);
    g.lineTo(W * 0.9, W * (oy + 0.32));
    g.lineTo(W * 0.74, W * (oy + 0.42));
    g.lineTo(W * 0.5, W * (oy + 0.2));
    g.lineTo(W * 0.26, W * (oy + 0.42));
    g.lineTo(W * 0.1, W * (oy + 0.32));
    g.closePath();
    g.fill();
  }
  // mòn: đục lỗ ngẫu nhiên tất định
  g.globalCompositeOperation = "destination-out";
  let s = 99;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 260; k++) {
    g.fillStyle = `rgba(0,0,0,${0.2 + rnd() * 0.6})`;
    const r = 1 + rnd() * 7;
    g.beginPath();
    g.arc(rnd() * W, rnd() * W, r, 0, Math.PI * 2);
    g.fill();
  }
  g.globalCompositeOperation = "source-over";
}

/** vệt trăng qua ô cửa vòm (khung chia ô) — trắng = sáng */
function drawMoonPatch(c: HTMLCanvasElement) {
  const g = c.getContext("2d");
  if (!g) return;
  const W = c.width;
  const H = c.height;
  g.fillStyle = "#000";
  g.fillRect(0, 0, W, H);
  g.filter = "blur(6px)";
  g.fillStyle = "#fff";
  // vòm ở đầu xa (v = 0), chân cửa ở v = H
  const r = W * 0.42;
  g.beginPath();
  g.moveTo(W / 2 - r, H * 0.97);
  g.lineTo(W / 2 - r, H * 0.3);
  g.ellipse(W / 2, H * 0.3, r, H * 0.27, 0, Math.PI, 0);
  g.lineTo(W / 2 + r, H * 0.97);
  g.closePath();
  g.fill();
  // song cửa
  g.fillStyle = "#000";
  for (const fx of [-r / 3, r / 3]) g.fillRect(W / 2 + fx - 5, 0, 10, H);
  for (const fy of [0.42, 0.6, 0.78]) g.fillRect(0, H * fy - 6, W, 12);
  g.filter = "none";
}

function additive(color: string, tex: THREE.Texture, strength: number) {
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uC: { value: new THREE.Color(color) }, uK: { value: strength }, uMap: { value: null }, uT: { value: 0 } }]),
    vertexShader: `varying vec2 vUv;
      #include <common>
      #include <fog_pars_vertex>
      void main(){ vUv = uv;
        #ifdef USE_INSTANCING
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `varying vec2 vUv; uniform vec3 uC; uniform float uK; uniform sampler2D uMap; uniform float uT;
      #include <common>
      #include <fog_pars_fragment>
      void main(){ float a = texture2D(uMap, vUv).r * (0.92 + 0.08 * sin(uT * 0.35));
        gl_FragColor = vec4(uC * a * uK, 1.0);
        #include <fog_fragment>
      }`,
  });
  m.uniforms.uMap.value = tex;
  return m;
}

/** quầng lục mềm (radial) dưới hộp đèn */
function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, "#fff");
  grd.addColorStop(0.5, "#555");
  grd.addColorStop(1, "#000");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function ArchiveEgress() {
  const lang = useWorld((s) => s.lang);
  const res = useMemo(() => {
    // ── mũi tên sàn ──
    const acv = document.createElement("canvas");
    acv.width = acv.height = 256;
    drawArrow(acv);
    const aTex = new THREE.CanvasTexture(acv);
    aTex.colorSpace = THREE.SRGBColorSpace;
    aTex.anisotropy = 4;
    const aGeo = new THREE.PlaneGeometry(0.95, 0.95);
    aGeo.rotateX(-Math.PI / 2);
    // sơn dạ quang: albedo ngà + phát lục nhạt (thấy trong ô tối, không chói)
    const aMat = new THREE.MeshStandardMaterial({ name: "ar_egress_arrow", color: "#d9e6cf", map: aTex, alphaMap: aTex, transparent: true, depthWrite: false, roughness: 0.75, emissive: new THREE.Color("#5fe39a"), emissiveMap: aTex, emissiveIntensity: 0.32, polygonOffset: true, polygonOffsetFactor: -2 });
    const arrows = new THREE.InstancedMesh(aGeo, aMat, ARROW_CAP);
    arrows.count = 0;
    arrows.frustumCulled = false;
    arrows.renderOrder = 2;
    arrows.receiveShadow = true;
    arrows.name = "perf:ar_egress_arrow";
    // ── hộp đèn LỐI RA ──
    const scv = document.createElement("canvas");
    scv.width = 768;
    scv.height = 1024;
    const sTex = new THREE.CanvasTexture(scv);
    sTex.colorSpace = THREE.SRGBColorSpace;
    sTex.anisotropy = 4;
    const sMat = new THREE.MeshStandardMaterial({ name: "ar_egress_sign", color: "#ffffff", map: sTex, emissive: new THREE.Color("#ffffff"), emissiveMap: sTex, emissiveIntensity: 1.25, roughness: 0.3 });
    const faces = ([0, 1, 2, 3] as Variant[]).map((v) => {
      const g = new THREE.PlaneGeometry(BOX.w - 0.04, BOX.h - 0.03);
      // atlas: biến thể v ở dải v (từ trên xuống) — UV v của canvas lật (flipY)
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (v + (1 - uv.getY(k))) / 4);
      const im = new THREE.InstancedMesh(g, sMat, SIGN_CAP * 4);
      im.count = 0;
      im.frustumCulled = false;
      im.name = "perf:ar_egress_sign";
      return im;
    });
    const housing = new THREE.InstancedMesh(new THREE.BoxGeometry(BOX.w, BOX.h, BOX.w), new THREE.MeshStandardMaterial({ name: "ar_egress_box", color: "#c9cbc4", roughness: 0.55, metalness: 0.3 }), SIGN_CAP);
    housing.count = 0;
    housing.frustumCulled = false;
    housing.castShadow = true;
    housing.name = "perf:ar_egress_box";
    const rodGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 6);
    rodGeo.translate(0, 0.5, 0);
    const rods = new THREE.InstancedMesh(rodGeo, housing.material as THREE.Material, SIGN_CAP * 2);
    rods.count = 0;
    rods.frustumCulled = false;
    rods.name = "perf:ar_egress_rod";
    const glowTex = glowTexture();
    const pGeo = new THREE.PlaneGeometry(2.6, 2.6);
    pGeo.rotateX(-Math.PI / 2);
    const glow = new THREE.InstancedMesh(pGeo, additive("#38ff8a", glowTex, 0.085), SIGN_CAP);
    glow.count = 0;
    glow.frustumCulled = false;
    glow.renderOrder = 1;
    glow.name = "perf:ar_egress_glow";
    // ── vệt trăng in khung cửa sổ trên sàn sảnh (tầng 0) ──
    const mcv = document.createElement("canvas");
    mcv.width = 256;
    mcv.height = 512;
    drawMoonPatch(mcv);
    const mTex = new THREE.CanvasTexture(mcv);
    // đầu canvas (vòm) → phía +z (xa tường cửa sổ)
    mTex.flipY = false;
    // trăng chiếu chếch xuống: chân cửa sổ (y 1 m) in gần tường, đỉnh vòm (4,8 m) in xa ~6 m
    const mGeo = new THREE.PlaneGeometry(2.3, 6.4);
    mGeo.rotateX(-Math.PI / 2);
    const moon = new THREE.Mesh(mGeo, additive("#9fb8ff", mTex, 0.16));
    moon.position.set(-0.35, 0.02, HALL.end + 1.6 + 3.2);
    moon.rotation.y = 0.06;
    moon.renderOrder = 1;
    moon.name = "perf:ar_moonpatch";
    return { aTex, aGeo, aMat, arrows, scv, sTex, sMat, faces, housing, rodGeo, rods, glowTex, pGeo, glow, mTex, mGeo, moon };
  }, []);
  useEffect(
    () => () => {
      res.aTex.dispose();
      res.aGeo.dispose();
      res.aMat.dispose();
      res.arrows.dispose();
      res.sTex.dispose();
      res.sMat.dispose();
      res.faces.forEach((f) => (f.geometry.dispose(), f.dispose()));
      res.housing.geometry.dispose();
      (res.housing.material as THREE.Material).dispose();
      res.housing.dispose();
      res.rodGeo.dispose();
      res.rods.dispose();
      res.glowTex.dispose();
      res.pGeo.dispose();
      (res.glow.material as THREE.Material).dispose();
      res.glow.dispose();
      res.mTex.dispose();
      res.mGeo.dispose();
      (res.moon.material as THREE.Material).dispose();
    },
    [res],
  );
  // chữ biển theo ngôn ngữ
  useEffect(() => {
    drawSignAtlas(res.scv, lang);
    res.sTex.needsUpdate = true;
  }, [res, lang]);

  const st = useMemo(() => ({ ci: 1e9, cj: 1e9, floor: -1 }), []);
  const M = useMemo(() => new THREE.Matrix4(), []);
  const Q = useMemo(() => new THREE.Quaternion(), []);
  const V = useMemo(() => new THREE.Vector3(), []);
  const S = useMemo(() => new THREE.Vector3(1, 1, 1), []);
  const Y = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const cnt = useMemo(() => ({ face: [0, 0, 0, 0], box: 0, rod: 0, glow: 0 }), []);

  function addSign(x: number, z: number, y: number, d: number, ceil: number) {
    if (cnt.box >= SIGN_CAP) return;
    M.makeTranslation(x, y, z);
    res.housing.setMatrixAt(cnt.box++, M);
    // thanh treo lên trần (2 thanh)
    for (const o of [-0.22, 0.22]) {
      V.set(x + o, y + BOX.h / 2, z);
      S.set(1, Math.max(0.05, ceil - V.y), 1);
      M.compose(V, Q.identity(), S);
      res.rods.setMatrixAt(cnt.rod++, M);
    }
    S.set(1, 1, 1);
    // 4 mặt: mặt quay về hướng k; người nhìn mặt đó đang nhìn về (k + 2)
    for (let k = 0; k < 4; k++) {
      const look = (k + 2) % 4;
      const v: Variant = d === look ? 0 : d === (look + 3) % 4 ? 1 : d === (look + 1) % 4 ? 2 : 3;
      V.set(x + DIR_X[k] * (BOX.w / 2 + 0.003), y, z + DIR_Z[k] * (BOX.w / 2 + 0.003));
      Q.setFromAxisAngle(Y, DIR_ROT[(k + 2) % 4]);
      M.compose(V, Q, S);
      res.faces[v].setMatrixAt(cnt.face[v]++, M);
    }
    M.makeTranslation(x, 0.016, z);
    res.glow.setMatrixAt(cnt.glow++, M);
  }

  function rebuild(ci: number, cj: number, floor: number) {
    const r = routeFor(ci, cj, floor);
    let na = 0;
    cnt.face.fill(0);
    cnt.box = cnt.rod = cnt.glow = 0;
    for (let j = cj - WIN; j <= cj + WIN; j++)
      for (let i = ci - WIN; i <= ci + WIN; i++) {
        if (!routeNode(i, j, floor)) continue;
        const d = routeDir(r, i, j);
        if (d < 0) continue;
        if (na < ARROW_CAP) {
          // mũi tên vẽ hướng −z cục bộ → xoay về hướng d
          M.makeRotationY(DIR_ROT[d]).setPosition(i * CELL, 0.012, j * CELL);
          res.arrows.setMatrixAt(na++, M);
        }
        // hộp đèn ở ngã tư hành lang (và ô cửa sảnh)
        if (isCorridor(i, j) && ((i % 3) + 3) % 3 === 0 && ((j % 3) + 3) % 3 === 0) addSign(i * CELL, j * CELL, BOX.y, d, CEIL);
      }
    if (floor === 0) {
      // trong sảnh: mũi tên dọc giữa sảnh về ô cửa trăng + hai hộp đèn
      for (let z = -4.5; z > EXIT.z + 2; z -= 4)
        if (na < ARROW_CAP) {
          M.makeRotationY(DIR_ROT[0]).setPosition(0, 0.012, z);
          res.arrows.setMatrixAt(na++, M);
        }
      for (const [x, z] of HALL_SIGNS) addSign(x, z, HALL_SIGN_Y, 0, HALL.ceil);
    }
    res.arrows.count = na;
    res.arrows.instanceMatrix.needsUpdate = true;
    res.faces.forEach((f, v) => {
      f.count = cnt.face[v];
      f.instanceMatrix.needsUpdate = true;
    });
    for (const im of [res.housing, res.rods, res.glow]) im.instanceMatrix.needsUpdate = true;
    res.housing.count = cnt.box;
    res.rods.count = cnt.rod;
    res.glow.count = cnt.glow;
    res.moon.visible = floor === 0;
  }

  const t = useRef(0);
  useFrame((_, dt) => {
    t.current += dt;
    (res.moon.material as THREE.ShaderMaterial).uniforms.uT.value = t.current;
    const p = useWorld.getState().player;
    const ci = Math.round(p.x / CELL);
    const cj = Math.round(p.z / CELL);
    const f = archiveFloor();
    if (ci === st.ci && cj === st.cj && f === st.floor) return;
    st.ci = ci;
    st.cj = cj;
    st.floor = f;
    rebuild(ci, cj, f);
  });

  return (
    <group name="perf:ar_egress">
      <primitive object={res.arrows} />
      {res.faces.map((f, k) => (
        <primitive key={k} object={f} />
      ))}
      <primitive object={res.housing} />
      <primitive object={res.rods} />
      <primitive object={res.glow} />
      <primitive object={res.moon} />
    </group>
  );
}
