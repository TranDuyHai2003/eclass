"use client";
/**
 * Lớp đọc HƯỚNG + "vì sao tắc" (chơi thử mù C):
 *  • dấu CỔNG trên máy / kho / bộ chia / nguồn / miệng vượt: mũi tên trắng = mặt xuất, chấm ngọc = mặt nhận — cả bóng ma đang đặt
 *    (cổng theo hướng đặt đang nhớ) để thấy mặt nào vào / ra TRƯỚC khi đặt;
 *  • thanh đỏ nhấp nháy ở mép ra của đầu băng / miệng ra / kho / nguồn không đổ vào đâu (`diag.deadEnds`, cùng luật cổng với lõi).
 * Dấu tĩnh dựng lại khi bố cục đổi (rev), bóng ma mỗi khung (≤ 8 dấu); vẽ đè lên hàng trên băng (depthTest tắt).
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { DX, DY, KIND, opposite } from "@/lib/world/factory/defs";
import { describePorts } from "@/lib/world/factory/ports";
import { deadEnds, unfedStubs } from "@/lib/world/factory/diag";
import { isBeltTool, toolCmd, type ToolId } from "@/lib/world/factory/levels";
import { fxReducedMotion } from "../../fx/fxClock";
import { live, mirrorMap, useFactory } from "../factoryState";
import { cellElev } from "../factoryLook";

const wx = (gx: number) => gx - live.W / 2;
const wz = (gy: number) => gy - live.H / 2;
const yawOf = (d: number) => (-d * Math.PI) / 2;
const MAX = 640;
const tM = new THREE.Matrix4();
const tQ = new THREE.Quaternion();
const tP = new THREE.Vector3();
const tS = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

/** công trình có cổng đáng vẽ (băng thì mũi tên của chính nó đã đủ) */
const PORTED = new Set<number>([KIND.MACHINE, KIND.CHEST, KIND.SPLIT, KIND.SOURCE, KIND.TUNNEL, KIND.BRIDGE]);

type Port = { x: number; y: number; d: number; out: boolean };
/** cổng của một công trình (theo loại / hướng / tham số) — mặt xuất + mặt nhận */
function portsOf(kind: number, dir: number, x: number, y: number, p0 = 0, p1 = 0, p2 = 0): Port[] {
  const p = describePorts(kind, dir, x, y, p0, p1, p2);
  const out: Port[] = p.outs.map((o) => ({ x, y, d: o.dir, out: true }));
  // món đi theo hướng t vào ô → nằm ở mặt phía opposite(t)
  for (const t of p.inDirs) out.push({ x, y, d: opposite(t), out: false });
  return out;
}

/** một dấu ở mép ô (x, y) phía hướng d */
function put(m: THREE.InstancedMesh, n: number, x: number, y: number, d: number, edge: number, lift: number) {
  tQ.setFromAxisAngle(UP, yawOf(d));
  tP.set(wx(x + 0.5 + DX[d] * edge), cellElev(x, y) + lift, wz(y + 0.5 + DY[d] * edge));
  tM.compose(tP, tQ, tS);
  m.setMatrixAt(n, tM);
}

export function DiagLayer() {
  const rev = useFactory((s) => s.rev);
  const phase = useFactory((s) => s.phase);
  const outGeo = useMemo(() => {
    const sh = new THREE.Shape();
    sh.moveTo(0.13, 0);
    sh.lineTo(-0.07, 0.13);
    sh.lineTo(-0.07, -0.13);
    sh.closePath();
    return new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2);
  }, []);
  const inGeo = useMemo(() => new THREE.CircleGeometry(0.07, 12).rotateX(-Math.PI / 2), []);
  const deadGeo = useMemo(() => new THREE.PlaneGeometry(0.16, 0.86).rotateX(-Math.PI / 2), []);
  const stubGeo = useMemo(() => new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2), []);
  const mats = useMemo(
    () => ({
      out: new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.92, depthTest: false, depthWrite: false, toneMapped: false }),
      in: new THREE.MeshBasicMaterial({ color: "#5de0c8", transparent: true, opacity: 0.92, depthTest: false, depthWrite: false, toneMapped: false }),
      dead: new THREE.MeshBasicMaterial({ color: "#ff4d5e", transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, toneMapped: false }),
      stub: new THREE.MeshBasicMaterial({ color: "#ffc857", transparent: true, opacity: 0.6, depthTest: false, depthWrite: false, toneMapped: false }),
      gOut: new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.75, depthTest: false, depthWrite: false, toneMapped: false }),
      gIn: new THREE.MeshBasicMaterial({ color: "#7dffb2", transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, toneMapped: false }),
    }),
    [],
  );
  useEffect(
    () => () => {
      [outGeo, inGeo, deadGeo, stubGeo].forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => m.dispose());
    },
    [outGeo, inGeo, deadGeo, stubGeo, mats],
  );
  const outs = useRef<THREE.InstancedMesh>(null);
  const ins = useRef<THREE.InstancedMesh>(null);
  const dead = useRef<THREE.InstancedMesh>(null);
  const stubs = useRef<THREE.InstancedMesh>(null);
  const gOuts = useRef<THREE.InstancedMesh>(null);
  const gIns = useRef<THREE.InstancedMesh>(null);

  // dấu tĩnh: dựng lại khi bố cục đổi
  useEffect(() => {
    const o = outs.current;
    const i = ins.current;
    const r = dead.current;
    if (!o || !i || !r) return;
    let no = 0;
    let ni = 0;
    let nr = 0;
    const many = live.grid.size > 3000;
    for (const e of live.grid.values()) {
      if (many || !PORTED.has(e.kind)) continue;
      for (const p of portsOf(e.kind, e.dir, e.x, e.y, e.p0, e.p1, e.p2 ?? 0)) {
        if (p.out && no < MAX) put(o, no++, p.x, p.y, p.d, 0.36, 0.62);
        else if (!p.out && ni < MAX) put(i, ni++, p.x, p.y, p.d, 0.4, 0.62);
      }
    }
    if (!many)
      for (const d of deadEnds(mirrorMap(), live.grid.values())) {
        if (nr >= MAX) break;
        put(r, nr++, d.x, d.y, d.dir, 0.46, 0.3);
      }
    // cuống bến chưa ai đổ vào: ô vàng nhấp nháy (chơi thử B)
    const sm = stubs.current;
    let ns = 0;
    if (sm && !many)
      for (const e of unfedStubs(mirrorMap(), live.grid.values())) {
        if (ns >= 16) break;
        tM.makeTranslation(wx(e.x + 0.5), cellElev(e.x, e.y) + 0.08, wz(e.y + 0.5));
        sm.setMatrixAt(ns++, tM);
      }
    if (sm) {
      sm.count = ns;
      sm.instanceMatrix.needsUpdate = true;
    }
    o.count = no;
    i.count = ni;
    r.count = nr;
    for (const m of [o, i, r]) m.instanceMatrix.needsUpdate = true;
  }, [rev]);

  useFrame((st) => {
    const s = useFactory.getState();
    const vis = phase !== "measure";
    if (outs.current) outs.current.visible = vis;
    if (ins.current) ins.current.visible = vis;
    if (dead.current) dead.current.visible = vis;
    if (stubs.current) stubs.current.visible = vis;
    mats.stub.opacity = fxReducedMotion() ? 0.55 : 0.35 + 0.3 * (0.5 + 0.5 * Math.sin(st.clock.elapsedTime * 4));
    mats.dead.opacity = fxReducedMotion() ? 0.85 : 0.55 + 0.35 * (0.5 + 0.5 * Math.sin(st.clock.elapsedTime * 5));
    // bóng ma: cổng của công cụ đang cầm theo hướng đặt đang nhớ
    const go = gOuts.current;
    const gi = gIns.current;
    if (!go || !gi) return;
    let no = 0;
    let ni = 0;
    const h = live.hover;
    if (vis && h && h.x >= 0 && h.y >= 0 && h.x < live.W && h.y < live.H && s.tool !== "view" && s.tool !== "remove" && !isBeltTool(s.tool)) {
      const c = toolCmd(s.tool as ToolId, h.x, h.y, s.dir);
      if (c && c.k === "place" && PORTED.has(c.kind))
        for (const p of portsOf(c.kind, c.dir, h.x, h.y, c.p0 ?? 0, c.p1 ?? 0, c.p2 ?? 0)) {
          if (p.out && no < 8) put(go, no++, p.x, p.y, p.d, 0.42, 0.95);
          else if (!p.out && ni < 8) put(gi, ni++, p.x, p.y, p.d, 0.44, 0.95);
        }
    }
    go.count = no;
    gi.count = ni;
    go.instanceMatrix.needsUpdate = true;
    gi.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={outs} args={[outGeo, mats.out, MAX]} frustumCulled={false} renderOrder={7} />
      <instancedMesh ref={ins} args={[inGeo, mats.in, MAX]} frustumCulled={false} renderOrder={7} />
      <instancedMesh ref={dead} args={[deadGeo, mats.dead, MAX]} frustumCulled={false} renderOrder={7} />
      <instancedMesh ref={stubs} args={[stubGeo, mats.stub, 16]} frustumCulled={false} renderOrder={7} />
      <instancedMesh ref={gOuts} args={[outGeo, mats.gOut, 8]} frustumCulled={false} renderOrder={8} />
      <instancedMesh ref={gIns} args={[inGeo, mats.gIn, 8]} frustumCulled={false} renderOrder={8} />
    </group>
  );
}
