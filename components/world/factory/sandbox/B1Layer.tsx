"use client";
/**
 * Lớp cảnh B1 · Thế giới phản ứng (gắn trong SandboxLayer) — hình THỦ TỤC rẻ, instancing, không model Blender:
 *  • Vân Rỗng: Thoi Rỗng = bát diện, Lăng Trụ = lăng trụ tam giác, Diều Vệt = tứ diện; vật liệu phát sáng nhẹ, trong suốt theo ổn định
 *    còn lại. Nội suy giữa hai lần số liệu (4 Hz). Giảm chuyển động: không xoay / không nhấp nhô; tan rã = vòng tĩnh thay mảnh bay.
 *  • Tháp ổn định: tinh thể xanh ngọc trên đỉnh cột + vòng tầm 6 ô (khi có điện); Bộ lọc nhiễu: đĩa xanh lá.
 *  • Cột đổ (chờ sửa): cọc gãy nghiêng màu cam; máy khoan bị nhiễu: vòng tím trên máy.
 *  • Ngập bãi thấp: tấm nước mờ trên ô bậc 0 khi đang ngập; mưa (khi Bão, tắt khi giảm chuyển động).
 *  • Nhiễu trên mặt đất (tuỳ chọn ở bảng Nhiễu): tấm màu theo chunk.
 * Không có chớp: mọi độ sáng / độ mờ đổi liên tục, chậm.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { live } from "../factoryState";
import { cellElev } from "../factoryLook";
import { reduceMotion } from "../../fx/fxClock";
import { useSandbox } from "./sandboxState";
import { useB1 } from "./B1Hud";

const MAXU = 128;
const Q = 256;
// chàm / tím / lam — tương phản với sàn sáng; bóng tròn mờ dưới mỗi mây giúp đọc vị trí trên mặt đất
const UNIT_COL = [new THREE.Color("#6f5cff"), new THREE.Color("#a35cff"), new THREE.Color("#2fb8e0")];

export function B1Layer() {
  const v = useSandbox((s) => s.stats?.b1);
  const showNoise = useB1((s) => s.showNoise);
  if (!v) return null;
  return (
    <group>
      <Clouds />
      <Markers />
      <Flood />
      <Rain />
      {showNoise && <NoiseGround />}
    </group>
  );
}

/** toạ độ ô thế giới → toạ độ cảnh của khung hiện tại */
function toScene(wx: number, wy: number, f: number[]): [number, number, number] {
  const x = wx - f[0];
  const y = wy - f[1];
  return [x + 0.5 - f[2] / 2, cellElev(Math.floor(x), Math.floor(y)), y + 0.5 - f[3] / 2];
}

function Clouds() {
  const geos = useMemo(() => [new THREE.OctahedronGeometry(0.42, 0), new THREE.CylinderGeometry(0.34, 0.34, 0.9, 3, 1), new THREE.TetrahedronGeometry(0.55, 0)], []);
  const mats = useMemo(
    () =>
      UNIT_COL.map(
        (c) =>
          new THREE.MeshLambertMaterial({
            color: c,
            emissive: c.clone().multiplyScalar(0.45),
            transparent: true,
            opacity: 0.82,
            depthWrite: false,
          }),
      ),
    [],
  );
  const puffGeo = useMemo(() => new THREE.TetrahedronGeometry(0.16, 0), []);
  const shGeo = useMemo(() => new THREE.CircleGeometry(0.45, 16).rotateX(-Math.PI / 2), []);
  const shMat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#1a1440", transparent: true, opacity: 0.28, depthWrite: false }), []);
  const puffMat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#e8ecff", transparent: true, opacity: 0.55, depthWrite: false }), []);
  useEffect(
    () => () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      puffGeo.dispose();
      puffMat.dispose();
      shGeo.dispose();
      shMat.dispose();
    },
    [geos, mats, puffGeo, puffMat, shGeo, shMat],
  );
  const r0 = useRef<THREE.InstancedMesh>(null);
  const r1 = useRef<THREE.InstancedMesh>(null);
  const r2 = useRef<THREE.InstancedMesh>(null);
  const puffs = useRef<THREE.InstancedMesh>(null);
  const shadows = useRef<THREE.InstancedMesh>(null);
  // nội suy: vị trí trước / sau theo id
  const snap = useRef({ at: 0, prev: new Map<number, [number, number]>(), cur: new Map<number, [number, number, number, number]>(), sig: "" });
  const m = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const e = useMemo(() => new THREE.Euler(), []);
  const p = useMemo(() => new THREE.Vector3(), []);
  const s = useMemo(() => new THREE.Vector3(), []);
  const rm = useMemo(() => reduceMotion(), []);
  const puffT = useRef(new Map<string, number>());
  useFrame((st) => {
    const v = useSandbox.getState().stats?.b1;
    if (!v) return;
    const now = st.clock.elapsedTime;
    const S = snap.current;
    const u = v.swarm.units;
    const sig = `${v.t}`;
    if (sig !== S.sig) {
      S.sig = sig;
      S.prev = new Map([...S.cur].map(([id, c]) => [id, [c[0], c[1]] as [number, number]]));
      S.cur = new Map();
      for (let k = 0; k < u.length; k += 6) S.cur.set(u[k], [u[k + 2] / Q, u[k + 3] / Q, u[k + 1], u[k + 4]]);
      S.at = now;
    }
    const a = Math.min(1, (now - S.at) / 0.25);
    const refs = [r0, r1, r2];
    const n = [0, 0, 0];
    let ns = 0;
    const sh = shadows.current;
    for (const [id, c] of S.cur) {
      const t = c[2];
      if (n[t] >= MAXU) continue;
      const pv = S.prev.get(id) ?? [c[0], c[1]];
      const wx = pv[0] + (c[0] - pv[0]) * a;
      const wy = pv[1] + (c[1] - pv[1]) * a;
      const [sx, sy, sz] = toScene(wx, wy, v.frame);
      const bob = rm ? 0 : Math.sin(now * 1.6 + id) * 0.12;
      p.set(sx, sy + 1.3 + t * 0.25 + bob, sz);
      e.set(rm ? 0.3 : now * 0.7 + id, rm ? 0.6 : now * 0.9 + id * 0.3, 0);
      q.setFromEuler(e);
      const k = 0.7 + 0.3 * (c[3] / 100);
      s.set(k, k, k);
      m.compose(p, q, s);
      refs[t].current?.setMatrixAt(n[t]++, m);
      if (sh && ns < MAXU) sh.setMatrixAt(ns++, m.makeTranslation(sx, sy + 0.04, sz));
    }
    if (sh) {
      sh.count = ns;
      sh.instanceMatrix.needsUpdate = true;
    }
    refs.forEach((r, i) => {
      if (!r.current) return;
      r.current.count = n[i];
      r.current.instanceMatrix.needsUpdate = true;
    });
    // tan rã: mảnh hình học mờ dần (giảm chuyển động: vòng tĩnh nhỏ)
    const P = puffs.current;
    if (P) {
      let c = 0;
      for (const pf of v.swarm.puffs) {
        const key = `${pf[0]},${pf[1]}`;
        if (!puffT.current.has(key)) puffT.current.set(key, now);
      }
      for (const [key, t0] of puffT.current) {
        const age = now - t0;
        if (age > 2.5) {
          puffT.current.delete(key);
          continue;
        }
        const [px, py] = key.split(",").map(Number);
        const [sx, sy, sz] = toScene(px / Q, py / Q, v.frame);
        for (let j = 0; j < 6 && c < MAXU; j++) {
          const ang = (j / 6) * Math.PI * 2;
          const r = rm ? 0.5 : 0.2 + age * 0.9;
          p.set(sx + Math.cos(ang) * r, sy + 1.3 + (rm ? 0 : age * 0.4), sz + Math.sin(ang) * r);
          const k = rm ? 0.8 : Math.max(0, 1 - age / 2.5);
          s.set(k, k, k);
          e.set(j, rm ? 0 : age * 2, 0);
          q.setFromEuler(e);
          m.compose(p, q, s);
          P.setMatrixAt(c++, m);
        }
      }
      P.count = c;
      P.instanceMatrix.needsUpdate = true;
    }
  });
  return (
    <group>
      <instancedMesh ref={r0} args={[geos[0], mats[0], MAXU]} frustumCulled={false} renderOrder={4} />
      <instancedMesh ref={r1} args={[geos[1], mats[1], MAXU]} frustumCulled={false} renderOrder={4} />
      <instancedMesh ref={r2} args={[geos[2], mats[2], MAXU]} frustumCulled={false} renderOrder={4} />
      <instancedMesh ref={puffs} args={[puffGeo, puffMat, MAXU]} frustumCulled={false} renderOrder={4} />
      <instancedMesh ref={shadows} args={[shGeo, shMat, MAXU]} frustumCulled={false} renderOrder={3} />
    </group>
  );
}

function Markers() {
  const geo = useMemo(
    () => ({
      crystal: new THREE.OctahedronGeometry(0.22, 0),
      dish: new THREE.CylinderGeometry(0.3, 0.18, 0.08, 10),
      ring: new THREE.RingGeometry(5.9, 6, 48).rotateX(-Math.PI / 2),
      stub: new THREE.BoxGeometry(0.12, 0.6, 0.12),
      jam: new THREE.TorusGeometry(0.42, 0.05, 6, 20).rotateX(-Math.PI / 2),
    }),
    [],
  );
  const mat = useMemo(
    () => ({
      crystal: new THREE.MeshLambertMaterial({ color: "#5ce0e0", emissive: "#1d6f6f" }),
      dish: new THREE.MeshLambertMaterial({ color: "#a6f0c6", emissive: "#2b5a40" }),
      ring: new THREE.MeshBasicMaterial({ color: "#5ce0e0", transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
      stub: new THREE.MeshLambertMaterial({ color: "#ff9f7a" }),
      jam: new THREE.MeshBasicMaterial({ color: "#b48cff", transparent: true, opacity: 0.75, depthWrite: false }),
    }),
    [],
  );
  useEffect(
    () => () => {
      Object.values(geo).forEach((g) => g.dispose());
      Object.values(mat).forEach((x) => x.dispose());
    },
    [geo, mat],
  );
  const rCrystal = useRef<THREE.InstancedMesh>(null);
  const rDish = useRef<THREE.InstancedMesh>(null);
  const rRing = useRef<THREE.InstancedMesh>(null);
  const rStub = useRef<THREE.InstancedMesh>(null);
  const rJam = useRef<THREE.InstancedMesh>(null);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const rot = useMemo(() => new THREE.Matrix4().makeRotationZ(0.6), []);
  const last = useRef("");
  useFrame(() => {
    const v = useSandbox.getState().stats?.b1;
    const R = { crystal: rCrystal, dish: rDish, ring: rRing, stub: rStub, jam: rJam };
    if (!v || !R.crystal.current) return;
    const sig = `${v.t >> 4}:${v.frame.join()}`;
    if (sig === last.current) return;
    last.current = sig;
    const n = { crystal: 0, dish: 0, ring: 0, stub: 0, jam: 0 };
    const put = (k: keyof typeof n, mx: THREE.Matrix4) => {
      const r = R[k].current;
      if (r && n[k] < 256) r.setMatrixAt(n[k]++, mx);
    };
    for (const t of v.swarm.towers) {
      const [x, y, z] = toScene(t.x, t.y, v.frame);
      if (t.kind === 1) {
        put("crystal", m.makeTranslation(x, y + 1.55, z));
        if (t.on) put("ring", m.makeTranslation(x, y + 0.06, z));
      } else put("dish", m.makeTranslation(x, y + 1.45, z));
    }
    for (const r of v.swarm.ruins) {
      const [x, y, z] = toScene(r.x, r.y, v.frame);
      put("stub", m.makeTranslation(x, y + 0.25, z).multiply(rot));
    }
    for (const d of v.swarm.damaged) {
      if (!(d.off & 4)) continue;
      const [x, y, z] = toScene(d.x, d.y, v.frame);
      put("jam", m.makeTranslation(x, y + 0.9, z));
    }
    (Object.keys(n) as (keyof typeof n)[]).forEach((k) => {
      const r = R[k].current;
      if (!r) return;
      r.count = n[k];
      r.instanceMatrix.needsUpdate = true;
    });
  });
  return (
    <group>
      <instancedMesh ref={rCrystal} args={[geo.crystal, mat.crystal, 256]} frustumCulled={false} renderOrder={2} />
      <instancedMesh ref={rDish} args={[geo.dish, mat.dish, 256]} frustumCulled={false} renderOrder={2} />
      <instancedMesh ref={rRing} args={[geo.ring, mat.ring, 256]} frustumCulled={false} renderOrder={3} />
      <instancedMesh ref={rStub} args={[geo.stub, mat.stub, 256]} frustumCulled={false} renderOrder={2} />
      <instancedMesh ref={rJam} args={[geo.jam, mat.jam, 256]} frustumCulled={false} renderOrder={2} />
    </group>
  );
}

function Flood() {
  const flood = useSandbox((s) => !!s.stats?.b1.wx.applied.flood);
  const frame = useSandbox((s) => s.stats?.b1.frame.join() ?? "");
  const cells = useMemo(() => {
    const L = live.layout;
    const out: number[] = [];
    if (!flood || !L?.height) return out;
    for (let c = 0; c < L.W * L.H; c++) if (L.land[c] && L.height[c] === 0) out.push(c);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- khung đổi → bố cục mới
  }, [flood, frame]);
  const geo = useMemo(() => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), []);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#4aa8e0", transparent: true, opacity: 0.38, depthWrite: false }), []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const r = ref.current;
    const L = live.layout;
    if (!r || !L) return;
    const m = new THREE.Matrix4();
    cells.forEach((c, i) => {
      const x = c % L.W;
      const y = Math.floor(c / L.W);
      m.makeTranslation(x + 0.5 - L.W / 2, cellElev(x, y) + 0.09, y + 0.5 - L.H / 2);
      r.setMatrixAt(i, m);
    });
    r.count = cells.length;
    r.instanceMatrix.needsUpdate = true;
  }, [cells]);
  if (!cells.length) return null;
  return <instancedMesh key={cells.length} ref={ref} args={[geo, mat, cells.length]} frustumCulled={false} renderOrder={3} />;
}

function Rain() {
  const storm = useSandbox((s) => s.stats?.b1.wx.state === 2);
  const rm = useMemo(() => reduceMotion(), []);
  const N = 420;
  const geo = useMemo(() => new THREE.BoxGeometry(0.025, 0.7, 0.025), []);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#bfe4ff", transparent: true, opacity: 0.32, depthWrite: false }), []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  const ref = useRef<THREE.InstancedMesh>(null);
  const seeds = useMemo(() => Array.from({ length: N }, (_, i) => [((i * 7919) % 997) / 997, ((i * 104729) % 991) / 991, ((i * 1299709) % 983) / 983]), []);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const rot = useMemo(() => new THREE.Matrix4().makeRotationZ(0.18), []);
  useFrame((st) => {
    const r = ref.current;
    if (!r) return;
    const cx = st.camera.position.x;
    const cz = st.camera.position.z;
    const t = st.clock.elapsedTime;
    for (let i = 0; i < N; i++) {
      const [a, b, c] = seeds[i];
      const y = 14 - ((t * 9 + c * 14) % 14);
      m.makeTranslation(cx + (a - 0.5) * 40, y, cz + (b - 0.5) * 40 - 8).multiply(rot);
      r.setMatrixAt(i, m);
    }
    r.instanceMatrix.needsUpdate = true;
  });
  if (!storm || rm) return null;
  return <instancedMesh ref={ref} args={[geo, mat, N]} frustumCulled={false} renderOrder={5} />;
}

function NoiseGround() {
  const geo = useMemo(() => new THREE.PlaneGeometry(31.6, 31.6).rotateX(-Math.PI / 2), []);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.3, depthWrite: false, vertexColors: false }), []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  const ref = useRef<THREE.InstancedMesh>(null);
  const col = useMemo(() => new THREE.Color(), []);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const last = useRef(-1);
  useFrame(() => {
    const v = useSandbox.getState().stats?.b1;
    const r = ref.current;
    if (!v || !r || v.t === last.current) return;
    last.current = v.t;
    const n = v.noise;
    const [fx, fy, fw, fh] = v.frame;
    const max = Math.max(64, ...n.C);
    let k = 0;
    for (let j = 0; j < n.h; j++)
      for (let i = 0; i < n.w; i++) {
        const cx = (n.cx0 + i) * 32;
        const cy = (n.cy0 + j) * 32;
        if (cx < fx || cy < fy || cx >= fx + fw || cy >= fy + fh || k >= 256) continue;
        const c = n.C[j * n.w + i];
        const a = Math.min(1, Math.sqrt(c / max));
        col.setRGB(0.24 + 0.76 * a, 0.16 + 0.66 * a * a, 0.47 + 0.23 * (1 - a));
        const [x, y, z] = toScene(cx + 16, cy + 16, v.frame);
        m.makeTranslation(x - 0.5, y + 0.14, z - 0.5);
        r.setMatrixAt(k, m);
        r.setColorAt(k, col);
        k++;
      }
    r.count = k;
    r.instanceMatrix.needsUpdate = true;
    if (r.instanceColor) r.instanceColor.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geo, mat, 256]} frustumCulled={false} renderOrder={2} />;
}
