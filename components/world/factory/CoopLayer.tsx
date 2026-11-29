"use client";
/**
 * Lớp cảnh của giai đoạn 1 — co-op, lưu, blueprint (tách khỏi FactoryScene / factoryRender / overlays của agent hiển thị):
 *  • FactoryView: khung nhìn của máy quay (4 tia góc màn hình ∩ mặt đất, + lề) → `live.link.setView` — Worker chỉ xuất món trong
 *    khung (AOI); ô đang trỏ của mình → con trỏ co-op (≤ 5 lần / s).
 *  • Co-op: con trỏ bạn cùng phòng (vòng màu ghế + tên), BÓNG MA các ý định của mình đang chờ biên nhận, viền màu ghế dưới công
 *    trình do từng người đặt (theo các bản ghi đã nhận).
 *  • Bản thiết kế: kéo chọn vùng (chuột trái / một ngón), bóng ma dán theo từng ô (xanh = lõi nhận, đỏ = bị chặn), chạm để dán.
 * Gắn trong Canvas khi cảnh là nhà máy (WorldClient.tsx, cạnh FactoryOverlays).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { live, useFactory, bpPasteAt, bpPlacement, bpProbe, bpProbeKey, bpSetSel } from "./factoryState";
import { COOP_COLORS, coopCursor, coopLive, pendingCells, useCoop } from "./coop";
import { cellElev } from "./factoryLook";

const wx = (gx: number) => gx - live.W / 2;
const wz = (gy: number) => gy - live.H / 2;
const elev = (x: number, y: number) => {
  try {
    return Math.max(0, cellElev(x, y));
  } catch {
    return 0;
  }
};
const tmpM = new THREE.Matrix4();
const tmpC = new THREE.Color();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hit = new THREE.Vector3();
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();

/** ô dưới điểm màn hình (mặt đất y = 0) */
function cellAtScreen(camera: THREE.Camera, el: HTMLElement, cx: number, cy: number): { x: number; y: number } | null {
  const r = el.getBoundingClientRect();
  ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  if (!ray.ray.intersectPlane(ground, hit)) return null;
  return { x: Math.floor(hit.x + live.W / 2), y: Math.floor(hit.z + live.H / 2) };
}
const inGrid = (c: { x: number; y: number } | null): c is { x: number; y: number } => !!c && c.x >= 0 && c.y >= 0 && c.x < live.W && c.y < live.H;

export function CoopLayer() {
  return (
    <group>
      <FactoryView />
      <Owners />
      <Pending />
      <Cursors />
      <BlueprintLayer />
    </group>
  );
}

// ───────────── khung nhìn (AOI) + con trỏ của mình ─────────────

function FactoryView() {
  const { camera, gl } = useThree();
  const n = useRef(0);
  const corners = useMemo(() => [new THREE.Vector2(-1, -1), new THREE.Vector2(1, -1), new THREE.Vector2(1, 1), new THREE.Vector2(-1, 1)], []);
  useFrame(() => {
    if (++n.current % 6 || !live.link) return;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const c of corners) {
      ray.setFromCamera(c, camera);
      // góc nhìn lên trời (không cắt mặt đất) → xuất cả bản đồ
      if (!ray.ray.intersectPlane(ground, hit) || hit.distanceTo(camera.position) > 2000) {
        live.link.setView(null);
        return;
      }
      const gx = hit.x + live.W / 2;
      const gy = hit.z + live.H / 2;
      x0 = Math.min(x0, gx);
      y0 = Math.min(y0, gy);
      x1 = Math.max(x1, gx);
      y1 = Math.max(y1, gy);
    }
    // lề 3 ô (món nhô qua mép, máy cao); khung phủ cả bản đồ → null
    x0 = Math.max(0, Math.floor(x0) - 3);
    y0 = Math.max(0, Math.floor(y0) - 3);
    x1 = Math.min(live.W, Math.ceil(x1) + 3);
    y1 = Math.min(live.H, Math.ceil(y1) + 3);
    live.link.setView(x0 <= 0 && y0 <= 0 && x1 >= live.W && y1 >= live.H ? null : { x0, y0, x1, y1 });
  });
  // con trỏ co-op: ô dưới chuột
  useEffect(() => {
    const el = gl.domElement;
    const move = (e: PointerEvent) => {
      if (useCoop.getState().status !== "on") return;
      const c = cellAtScreen(camera, el, e.clientX, e.clientY);
      coopCursor(inGrid(c) ? c.x : null, inGrid(c) ? c.y : null);
    };
    const leave = () => coopCursor(null, null);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
    };
  }, [camera, gl]);
  return null;
}

// ───────────── co-op: viền chủ ô, bóng ma chờ, con trỏ bạn ─────────────

const OWN_MAX = 4096;
function Owners() {
  const on = useCoop((s) => s.status !== "off");
  const mesh = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => {
    const g = new THREE.RingGeometry(0.62, 0.7, 4, 1, Math.PI / 4);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthTest: false, toneMapped: false }), []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  const n = useRef(0);
  useFrame(() => {
    const m = mesh.current;
    if (!m || ++n.current % 10) return;
    let k = 0;
    const W = live.W;
    for (const [c, slot] of coopLive.owner) {
      if (k >= OWN_MAX) break;
      const e = live.grid.get(c);
      if (!e || e.locked) continue;
      const x = c % W;
      const y = (c / W) | 0;
      tmpM.makeTranslation(wx(x + 0.5), elev(x, y) + 0.03, wz(y + 0.5));
      m.setMatrixAt(k, tmpM);
      m.setColorAt(k, tmpC.set(COOP_COLORS[slot % COOP_COLORS.length]));
      k++;
    }
    m.count = k;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  if (!on) return null;
  return <instancedMesh ref={mesh} args={[geo, mat, OWN_MAX]} frustumCulled={false} renderOrder={20} />;
}

const PEND_MAX = 2048;
function Pending() {
  const on = useCoop((s) => s.status !== "off");
  const mesh = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => new THREE.BoxGeometry(0.86, 0.42, 0.86).translate(0, 0.21, 0), []);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42, depthWrite: false, toneMapped: false }), []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    const mine = COOP_COLORS[Math.max(0, coopLive.slot) % COOP_COLORS.length];
    let k = 0;
    const pulse = 0.92 + 0.08 * Math.sin(clock.elapsedTime * 8);
    for (const p of pendingCells()) {
      if (k >= PEND_MAX) break;
      tmpM.makeScale(pulse, p.rm ? 0.3 : 1, pulse).setPosition(wx(p.x + 0.5), elev(p.x, p.y), wz(p.y + 0.5));
      m.setMatrixAt(k, tmpM);
      m.setColorAt(k, tmpC.set(p.rm ? "#ff5d5d" : mine));
      k++;
    }
    m.count = k;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  if (!on) return null;
  return <instancedMesh ref={mesh} args={[geo, mat, PEND_MAX]} frustumCulled={false} renderOrder={21} />;
}

function Cursors() {
  const on = useCoop((s) => s.status === "on");
  const members = useCoop((s) => s.members);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = window.setInterval(() => setTick((v) => v + 1), 200);
    return () => window.clearInterval(t);
  }, [on]);
  if (!on) return null;
  const list = [...coopLive.cursors.entries()];
  return (
    <group>
      {list.map(([slot, c]) => (
        <Cursor key={slot} slot={slot} x={c.x} y={c.y} name={members.find((m) => m.slot === slot)?.name ?? ""} />
      ))}
    </group>
  );
}
function Cursor({ slot, x, y, name }: { slot: number; x: number; y: number; name: string }) {
  const g = useRef<THREE.Group>(null);
  const col = COOP_COLORS[slot % COOP_COLORS.length];
  useFrame((_, dt) => {
    const o = g.current;
    if (!o) return;
    // trượt mượt tới ô mới (tin con trỏ 5 Hz)
    const k = 1 - Math.exp(-dt * 14);
    o.position.x += (wx(x + 0.5) - o.position.x) * k;
    o.position.z += (wz(y + 0.5) - o.position.z) * k;
    o.position.y = elev(x, y);
  });
  return (
    <group ref={g} position={[wx(x + 0.5), elev(x, y), wz(y + 0.5)]}>
      <mesh rotation={[-Math.PI / 2, 0, Math.PI / 4]} position={[0, 0.06, 0]} renderOrder={22}>
        <ringGeometry args={[0.5, 0.64, 4]} />
        <meshBasicMaterial color={col} transparent opacity={0.95} depthTest={false} toneMapped={false} />
      </mesh>
      <Html position={[0, 0.9, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
        <div style={{ background: col, color: "#10131a", font: "600 11px/1.2 system-ui, sans-serif", padding: "2px 6px", borderRadius: 8, whiteSpace: "nowrap", boxShadow: "0 1px 3px #0006" }}>{name || `#${slot + 1}`}</div>
      </Html>
    </group>
  );
}

// ───────────── bản thiết kế: chọn vùng + bóng ma dán ─────────────

const BP_MAX = 2048;
function BlueprintLayer() {
  const mode = useFactory((s) => s.bp);
  const sel = useFactory((s) => s.bpSel);
  const { camera, gl } = useThree();
  const drag = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const hover = useRef<{ x: number; y: number } | null>(null);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const rect = useRef<THREE.Mesh>(null);
  const geo = useMemo(() => new THREE.BoxGeometry(0.84, 0.3, 0.84).translate(0, 0.15, 0), []);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false }), []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );

  // chuột trái / một ngón ở chế độ bản thiết kế: chặn trước bộ điều khiển cảnh (không xoay máy quay, không chọn công trình)
  useEffect(() => {
    if (!mode) return;
    const el = gl.domElement;
    const host = el.parentElement ?? el;
    let down: { x: number; y: number; sx: number; sy: number; id: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.target !== el || e.button !== 0 || down) return;
      const c = cellAtScreen(camera, el, e.clientX, e.clientY);
      if (!inGrid(c)) return;
      e.stopPropagation();
      down = { ...c, sx: e.clientX, sy: e.clientY, id: e.pointerId };
      if (useFactory.getState().bp === "sel") drag.current = { x0: c.x, y0: c.y, x1: c.x, y1: c.y };
    };
    const onMove = (e: PointerEvent) => {
      const c = cellAtScreen(camera, el, e.clientX, e.clientY);
      if (inGrid(c)) hover.current = c;
      if (!down || e.pointerId !== down.id || !drag.current || !c) return;
      drag.current = { ...drag.current, x1: Math.max(0, Math.min(live.W - 1, c.x)), y1: Math.max(0, Math.min(live.H - 1, c.y)) };
    };
    const onUp = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      const d = down;
      down = null;
      const s = useFactory.getState();
      if (s.bp === "sel" && drag.current) {
        const r = drag.current;
        drag.current = null;
        bpSetSel({ x0: Math.min(r.x0, r.x1), y0: Math.min(r.y0, r.y1), x1: Math.max(r.x0, r.x1), y1: Math.max(r.y0, r.y1) });
      } else if (s.bp === "paste" && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 12) {
        const c = cellAtScreen(camera, el, e.clientX, e.clientY);
        if (inGrid(c)) bpPasteAt(c.x, c.y);
      }
    };
    host.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      host.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      drag.current = null;
    };
  }, [mode, camera, gl]);

  useFrame(() => {
    const s = useFactory.getState();
    // khung chọn
    const r = drag.current ?? (s.bp === "sel" ? s.bpSel : null);
    const q = rect.current;
    if (q) {
      q.visible = !!r;
      if (r) {
        const x0 = Math.min(r.x0, r.x1);
        const y0 = Math.min(r.y0, r.y1);
        const w = Math.abs(r.x1 - r.x0) + 1;
        const h = Math.abs(r.y1 - r.y0) + 1;
        q.position.set(wx(x0 + w / 2), 0.05, wz(y0 + h / 2));
        q.scale.set(w, h, 1);
      }
    }
    // bóng ma dán
    const m = mesh.current;
    if (!m) return;
    const hv = hover.current ?? live.hover;
    const p = s.bp === "paste" && hv ? bpPlacement(hv.x, hv.y) : null;
    if (!p || !hv) {
      m.count = 0;
      return;
    }
    bpProbe(hv.x, hv.y);
    const key = bpProbeKey(hv.x, hv.y);
    const ok = live.bpProbe?.key === key ? live.bpProbe.ok : null;
    let k = 0;
    p.cmds.forEach((c, i) => {
      if (k >= BP_MAX || c.k === "batch") return;
      const x = c.x;
      const y = c.y;
      tmpM.makeTranslation(wx(x + 0.5), elev(x, y), wz(y + 0.5));
      m.setMatrixAt(k, tmpM);
      m.setColorAt(k, tmpC.set(!ok ? "#9fb3c8" : ok[i] ? "#5fe08a" : "#ff5d5d"));
      k++;
    });
    m.count = k;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  if (!mode) return null;
  return (
    <group>
      <instancedMesh ref={mesh} args={[geo, mat, BP_MAX]} frustumCulled={false} renderOrder={23} />
      <mesh ref={rect} rotation={[-Math.PI / 2, 0, 0]} visible={!!sel} renderOrder={23}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial color="#7cc8ff" transparent opacity={0.22} depthTest={false} toneMapped={false} />
      </mesh>
    </group>
  );
}
