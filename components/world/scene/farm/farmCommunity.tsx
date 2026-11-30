"use client";
/**
 * Làng Bến Mây · F2 cộng đồng (1/12) — phần NHÌN THẤY trong cảnh (model: scripts/farm-community.py trong farm_kit.glb):
 *  • Cầu Gom Gỗ dựng dần theo gỗ cả làng góp: khung (fk_gb_frame) → từng thanh ván (fk_gb_plank, đặt theo cung, thanh mới rơi
 *    xuống lắp vào) → lan can (fk_gb_rail) → cổng + đèn + cờ dây (fk_gb_roof, đèn sáng về đêm). Mố + cọc gãy (fk_gb_base) và bia đá
 *    nằm trong bộ kit tĩnh (farmPlaces).
 *  • Bó cành khô (fk_twigs) ở 5 chỗ của ngày hôm nay, mất đi khi nhặt.
 *  • Đèn Trôi Bến: đèn hoa sen thả từ đầu cầu tàu, trôi chậm thành vòng quanh ao (đèn đúng nhịp sáng theo màu, đèn sai tắt), quầng
 *    sáng in trên mặt nước. Instanced: 3 lệnh vẽ cho ≤ 40 đèn. Giảm chuyển động: trôi chậm hơn, không nhấp nhô.
 *  • Chợ Trải Khăn: khăn (fk_mat) + món bày trên khay ở chỗ có người trải; tên người bán nổi trên khăn.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useWorld } from "../../store";
import { GBRIDGE, GB_ARC, JETTY, MAT_SPOTS, POND, farmGround } from "@/lib/world/farm/farmLayout";
import { bridgeView, type StallItem } from "@/lib/world/farm/farmNet";
import { woodLeft } from "@/lib/world/farm/farmCommunity";
import { fxReducedMotion } from "../../fx/fxClock";
import { Label3D } from "../../ui/Labels";
import { mergePlaced, type Kit, type Placed } from "./farmKit";
import { farmGlow, farmToon, glowLevel } from "./farmFx";
import { LOOK, useFarm } from "./farmState";
import { CM, marketStep, useCommunity, type LanFloat } from "./farmCommunityClient";

/** ma trận thanh ván thứ i (hệ cầu: gốc = mép mố làng) */
export function plankMatrix(i: number): THREE.Matrix4 {
  const t = (i + 0.5) / GB_ARC.planks;
  const x = GB_ARC.x0 + (GB_ARC.x1 - GB_ARC.x0) * t;
  const y = GB_ARC.h * Math.sin(Math.PI * t);
  const slope = (GB_ARC.h * Math.PI * Math.cos(Math.PI * t)) / (GB_ARC.x1 - GB_ARC.x0);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.atan(slope)), new THREE.Vector3(1, 1, 1));
}
const AT0 = { x: 0, y: 0, z: 0 };

export function FarmCommunity({ kit, ramp, shadows }: { kit: Kit; ramp: THREE.Texture; shadows: boolean }) {
  const mats = useMemo(() => ({ toon: farmToon(ramp), still: farmToon(ramp, false), glow: farmGlow() }), [ramp]);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  const glowRev = useRef(-1);
  useFrame(() => {
    if (glowRev.current !== LOOK.rev) {
      glowRev.current = LOOK.rev;
      glowLevel(mats.glow, LOOK.L.glow);
    }
    marketStep();
  });
  return (
    <group name="perf:community">
      <Bridge kit={kit} mats={mats} shadows={shadows} />
      <Twigs kit={kit} mat={mats.toon} shadows={shadows} />
      <Lanterns kit={kit} ramp={ramp} />
      <Mats kit={kit} mats={mats} shadows={shadows} />
    </group>
  );
}
type Mats = { toon: THREE.Material; still: THREE.Material; glow: THREE.Material };

// ───────── Cầu Gom Gỗ ─────────
function Bridge({ kit, mats, shadows }: { kit: Kit; mats: Mats; shadows: boolean }) {
  const total = useCommunity((s) => s.total);
  const v = bridgeView(total);
  // ván: n − 1 thanh tĩnh + thanh mới nhất riêng (để diễn "rơi xuống lắp vào")
  const geo = useMemo(() => {
    const items: Placed[] = [];
    if (v.stage >= 1) items.push({ m: "fk_gb_frame", ...AT0 });
    if (v.stage >= 3) items.push({ m: "fk_gb_rail", ...AT0 });
    if (v.stage >= 4) items.push({ m: "fk_gb_roof", ...AT0 });
    for (let i = 0; i < v.planks - 1; i++) items.push({ m: "fk_gb_plank", ...AT0, M: plankMatrix(i) });
    return { paint: mergePlaced(kit, items, false), glow: mergePlaced(kit, items, true), last: v.planks > 0 ? mergePlaced(kit, [{ m: "fk_gb_plank", ...AT0, M: plankMatrix(v.planks - 1) }], false) : null };
  }, [kit, v.stage, v.planks]);
  useEffect(
    () => () => {
      geo.paint?.dispose();
      geo.glow?.dispose();
      geo.last?.dispose();
    },
    [geo],
  );
  const last = useRef<THREE.Mesh>(null);
  const anim = useRef({ planks: v.planks, t0: -1 });
  useEffect(() => {
    if (v.planks > anim.current.planks && !fxReducedMotion()) anim.current.t0 = performance.now();
    anim.current.planks = v.planks;
  }, [v.planks]);
  useFrame(() => {
    const m = last.current;
    if (!m) return;
    const a = anim.current;
    if (a.t0 < 0) {
      m.position.y = 0;
      return;
    }
    const k = Math.min(1, (performance.now() - a.t0) / 520);
    // rơi xuống + nảy nhẹ (lò xo tắt dần)
    m.position.y = k < 1 ? (1 - k) * (1 - k) * 0.9 - Math.sin(k * Math.PI * 2) * 0.04 * (1 - k) : 0;
    if (k >= 1) a.t0 = -1;
  });
  return (
    <group position={[GBRIDGE.x, 0, GBRIDGE.z]}>
      {geo.paint && <mesh geometry={geo.paint} material={mats.toon} castShadow={shadows} receiveShadow={shadows} />}
      {geo.glow && <mesh geometry={geo.glow} material={mats.glow} />}
      {geo.last && <mesh ref={last} geometry={geo.last} material={mats.still} castShadow={shadows} receiveShadow={shadows} />}
    </group>
  );
}

// ───────── bó cành khô của hôm nay ─────────
function Twigs({ kit, mat, shadows }: { kit: Kit; mat: THREE.Material; shadows: boolean }) {
  const day = useFarm((s) => s.hud.day);
  const rev = useCommunity((s) => s.woodRev);
  const geo = useMemo(() => {
    const items: Placed[] = woodLeft(CM.c, day).map((w) => ({ m: "fk_twigs", x: w.x, y: farmGround(w.x, w.z), z: w.z, r: w.i * 1.7, s: 1.1 }));
    return mergePlaced(kit, items, false);
  }, [kit, day, rev]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => geo?.dispose(), [geo]);
  return geo ? <mesh geometry={geo} material={mat} castShadow={shadows} receiveShadow={shadows} /> : null;
}

// ───────── Đèn Trôi Bến ─────────
export const LAN_RGB = ["#ff6b4d", "#ffd35c", "#6fa8ff", "#fff3e0"] as const;
const LAN_RELEASE = { x: JETTY.x - JETTY.len - 0.2, z: JETTY.z };
const MAXL = 40;
/** vị trí đèn theo tuổi (giây): từ đầu bến trôi ra, rồi theo vòng chậm quanh ao (mỗi đèn một bán kính) */
export function lanternPos(f: { id: number }, age: number, slow: number, out: THREE.Vector3) {
  const a = age * slow;
  const k = 0.3 + 0.5 * ((f.id * 0.618) % 1);
  const th = 0.25 + ((f.id * 0.37) % 0.5) + a * 0.011;
  const ox = POND.x + Math.cos(th) * POND.rx * k;
  const oz = POND.z + Math.sin(th) * POND.rz * k;
  const w = Math.min(1, a / 16);
  const e = w * w * (3 - 2 * w);
  out.set(LAN_RELEASE.x + (ox - LAN_RELEASE.x) * e, POND.water, LAN_RELEASE.z + (oz - LAN_RELEASE.z) * e);
  return out;
}
function haloTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,0.9)");
  gr.addColorStop(0.35, "rgba(255,255,255,0.35)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function Lanterns({ kit, ramp }: { kit: Kit; ramp: THREE.Texture }) {
  const res = useMemo(() => {
    const paper = mergePlaced(kit, [{ m: "fk_flantern", ...AT0 }], true);
    const base = mergePlaced(kit, [{ m: "fk_flantern", ...AT0 }], false);
    const halo = new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2);
    const tex = haloTexture();
    return {
      paper,
      base,
      halo,
      tex,
      mPaper: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      mBase: farmToon(ramp, false),
      mHalo: new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0.8 }),
    };
  }, [kit, ramp]);
  useEffect(
    () => () => {
      res.paper?.dispose();
      res.base?.dispose();
      res.halo.dispose();
      res.tex.dispose();
      res.mPaper.dispose();
      res.mBase.dispose();
      res.mHalo.dispose();
    },
    [res],
  );
  const ip = useRef<THREE.InstancedMesh>(null);
  const ib = useRef<THREE.InstancedMesh>(null);
  const ih = useRef<THREE.InstancedMesh>(null);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(), p: new THREE.Vector3(), c: new THREE.Color(), e: new THREE.Euler(), cols: LAN_RGB.map((h) => new THREE.Color(h)), dark: new THREE.Color("#3a4150") }), []);
  useFrame(() => {
    const floats = useCommunity.getState().floats;
    const reduced = fxReducedMotion();
    const now = performance.now();
    const glow = LOOK.L.glow;
    const slow = reduced ? 0.45 : 1;
    let n = 0;
    for (const f of floats) {
      if (n >= MAXL) break;
      const age = (now - f.t0) / 1000;
      if (age > 480) continue;
      lanternPos(f, age, slow, tmp.p);
      const pop = Math.min(1, age / 0.6);
      const fade = age > 450 ? Math.max(0, 1 - (age - 450) / 30) : 1;
      const sc = 1.45 * (reduced ? 1 : 0.6 + 0.4 * pop + Math.sin(pop * Math.PI) * 0.15) * fade;
      const bob = reduced ? 0 : Math.sin(now / 900 + f.id) * 0.02;
      // đèn sai nhịp: chìm dần nửa thân
      const sink = f.ok ? 0 : Math.min(0.06, age * 0.01);
      tmp.p.y += 0.01 + bob - sink;
      tmp.e.set(reduced ? 0 : Math.sin(now / 1300 + f.id) * 0.06, f.id * 0.9 + age * 0.05 * slow, reduced ? 0 : Math.cos(now / 1100 + f.id) * 0.06);
      tmp.q.setFromEuler(tmp.e);
      tmp.s.setScalar(Math.max(0.001, sc));
      tmp.m.compose(tmp.p, tmp.q, tmp.s);
      ip.current?.setMatrixAt(n, tmp.m);
      ib.current?.setMatrixAt(n, tmp.m);
      const base = f.ok ? tmp.cols[f.c] ?? tmp.cols[3] : tmp.dark;
      tmp.c.copy(base).multiplyScalar(f.ok ? 1.05 + 0.75 * glow : 0.7);
      ip.current?.setColorAt(n, tmp.c);
      // quầng trên mặt nước
      tmp.s.setScalar(f.ok ? (0.9 + 0.5 * glow) * sc : 0.001);
      tmp.q.identity();
      tmp.p.y = POND.water + 0.015;
      tmp.m.compose(tmp.p, tmp.q, tmp.s);
      ih.current?.setMatrixAt(n, tmp.m);
      tmp.c.copy(base).multiplyScalar(0.25 + 0.75 * glow);
      ih.current?.setColorAt(n, tmp.c);
      n++;
    }
    for (const r of [ip.current, ib.current, ih.current]) {
      if (!r) continue;
      r.count = n;
      r.instanceMatrix.needsUpdate = true;
      if (r.instanceColor) r.instanceColor.needsUpdate = true;
    }
  });
  if (!res.paper || !res.base) return null;
  return (
    <group name="perf:lanterns">
      <instancedMesh ref={ip} args={[res.paper, res.mPaper, MAXL]} frustumCulled={false} count={0} />
      <instancedMesh ref={ib} args={[res.base, res.mBase, MAXL]} frustumCulled={false} count={0} />
      <instancedMesh ref={ih} args={[res.halo, res.mHalo, MAXL]} frustumCulled={false} count={0} renderOrder={4} />
    </group>
  );
}

// ───────── Chợ Trải Khăn ─────────
const SLOT: [number, number, number][] = [
  [-0.55, 0.06, 0.05],
  [0, 0.06, 0.05],
  [0.55, 0.06, 0.05],
];
function goodsModel(k: string): { m: string; s: number } {
  const a = k.split(":")[0];
  if (a === "radish") return { m: "cr_radish_5", s: 0.72 };
  if (a === "cabbage") return { m: "cr_cabbage_5", s: 0.62 };
  if (a === "tomato") return { m: "cr_tomato_5", s: 0.42 };
  if (a === "wood") return { m: "fk_twigs", s: 0.5 };
  return { m: "fk_basket", s: 0.55 };
}
function Mats({ kit, mats, shadows }: { kit: Kit; mats: Mats; shadows: boolean }) {
  const stalls = useCommunity((s) => s.stalls);
  const mine = useCommunity((s) => s.mine);
  const vi = useWorld((s) => s.lang === "vi");
  const rows = useMemo(() => {
    const out: { spot: number; name: string; items: StallItem[]; mine: boolean }[] = stalls.map((r) => ({ spot: r.spot, name: r.name, items: r.items, mine: false }));
    if (mine) out.push({ spot: mine.spot, name: "", items: mine.items, mine: true });
    return out;
  }, [stalls, mine]);
  const geo = useMemo(() => {
    const items: Placed[] = [];
    for (const r of rows) {
      const sp = MAT_SPOTS[r.spot];
      const y = farmGround(sp.x, sp.z);
      items.push({ m: "fk_mat", x: sp.x, y, z: sp.z, r: sp.r });
      r.items.forEach((it, i) => {
        const g = goodsModel(it.k);
        const [lx, ly, lz] = SLOT[i] ?? SLOT[0];
        const c = Math.cos(sp.r);
        const s = Math.sin(sp.r);
        items.push({ m: g.m, x: sp.x + lx * c + lz * s, y: y + ly, z: sp.z - lx * s + lz * c, r: sp.r + i * 1.3, s: g.s });
      });
    }
    return { paint: mergePlaced(kit, items, false), glow: mergePlaced(kit, items, true) };
  }, [kit, rows]);
  useEffect(
    () => () => {
      geo.paint?.dispose();
      geo.glow?.dispose();
    },
    [geo],
  );
  return (
    <group name="perf:mats">
      {geo.paint && <mesh geometry={geo.paint} material={mats.toon} castShadow={shadows} receiveShadow={shadows} />}
      {geo.glow && <mesh geometry={geo.glow} material={mats.glow} />}
      {rows
        .filter((r) => !r.mine)
        .map((r) => {
          const sp = MAT_SPOTS[r.spot];
          return <Label3D key={`s${r.spot}`} text={vi ? `Khăn của ${r.name}` : `${r.name}'s cloth`} position={[sp.x, farmGround(sp.x, sp.z) + 2.5, sp.z]} maxDist={18} />;
        })}
    </group>
  );
}
