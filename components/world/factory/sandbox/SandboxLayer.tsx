"use client";
/**
 * Lớp cảnh của sandbox thế giới mở: VỆT QUẶNG (ô mang cờ ORE trong tflags của lõi) — cụm đá quặng nhỏ (instanced, 3 viên / ô theo
 * băm ô, màu theo loại: cát thạch anh vàng nhạt, bãi vỏ gốm đất nung) + viền ô quặng mờ để thấy chỗ đặt máy khoan.
 * Hình tạm bằng hình khối đơn giản — chờ model quặng của nhánh mỹ thuật (A1). Không đọc gì ngoài `live.layout`; chỉ dựng lại khi địa
 * hình đổi (vào thế giới / mở rộng vùng xây); cao độ ô đọc qua factoryLook.cellElev sau khi đảo đã dựng (trễ 2 khung).
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { ORE } from "@/lib/world/factory/world/gen";
import { WORLD_ID } from "@/lib/world/factory/world/runtime";
import { hash4 } from "@/lib/world/factory/world/hash";
import { live, useFactory } from "../factoryState";
import { cellElev } from "../factoryLook";
// B1 · Vân Rỗng / tháp / ngập / mưa / nhiễu mặt đất
import { B1Layer } from "./B1Layer";

const COL_SAND = new THREE.Color("#f3dc8c");
const COL_SHELL = new THREE.Color("#d9825f");
const PER = 3;

export function SandboxLayer() {
  const level = useFactory((s) => s.level);
  const rev = useFactory((s) => s.rev);
  if (level !== WORLD_ID) return null;
  return (
    <>
      <OrePatches rev={rev} />
      <B1Layer />
    </>
  );
}

function OrePatches({ rev }: { rev: number }) {
  const L = live.layout;
  const sig = L && L.tflags ? `${L.W}x${L.H}:${oreSig(L.tflags)}` : "";
  const cells = useMemo(() => {
    const out: number[] = [];
    const L2 = live.layout;
    if (!L2?.tflags) return out;
    for (let c = 0; c < L2.W * L2.H; c++) if (L2.tflags[c] & (ORE.SAND | ORE.SHELL)) out.push(c);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sig đại diện cho cờ quặng của live.layout
  }, [sig]);
  const geo = useMemo(() => new THREE.DodecahedronGeometry(0.13, 0), []);
  const mat = useMemo(() => new THREE.MeshLambertMaterial({ vertexColors: false }), []);
  const tile = useMemo(() => new THREE.PlaneGeometry(0.92, 0.92).rotateX(-Math.PI / 2), []);
  const tileMat = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22, depthWrite: false }), []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
      tile.dispose();
      tileMat.dispose();
    },
    [geo, mat, tile, tileMat],
  );
  const rocks = useRef<THREE.InstancedMesh>(null);
  const tiles = useRef<THREE.InstancedMesh>(null);
  const wait = useRef(2);
  useEffect(() => {
    wait.current = 2;
  }, [sig, rev]);
  useFrame(() => {
    if (wait.current <= 0) return;
    if (--wait.current > 0) return;
    const r = rocks.current;
    const t = tiles.current;
    const L2 = live.layout;
    if (!r || !t || !L2?.tflags) return;
    const W = L2.W;
    const H = L2.H;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    let k = 0;
    cells.forEach((c, i) => {
      const x = c % W;
      const y = Math.floor(c / W);
      const y0 = cellElev(x, y);
      const sand = !!(L2.tflags![c] & ORE.SAND);
      // ô có công trình: chỉ viền (đá lấp dưới máy khoan trông như mắc kẹt)
      const occupied = live.grid.has(c);
      m.makeTranslation(x + 0.5 - W / 2, y0 + 0.012, y + 0.5 - H / 2);
      t.setMatrixAt(i, m);
      t.setColorAt(i, sand ? COL_SAND : COL_SHELL);
      for (let j = 0; j < PER; j++) {
        const h = hash4(c, j, 7, 3);
        const ox = ((h & 255) / 255 - 0.5) * 0.7;
        const oz = (((h >>> 8) & 255) / 255 - 0.5) * 0.7;
        const sc = occupied ? 0 : 0.7 + ((h >>> 16) & 255) / 400;
        e.set(((h >>> 3) & 7) * 0.4, ((h >>> 6) & 15) * 0.4, 0);
        q.setFromEuler(e);
        p.set(x + 0.5 - W / 2 + ox, y0 + 0.06, y + 0.5 - H / 2 + oz);
        s.set(sc, sc * 0.7, sc);
        m.compose(p, q, s);
        r.setMatrixAt(k, m);
        r.setColorAt(k, sand ? COL_SAND : COL_SHELL);
        k++;
      }
    });
    r.count = k;
    t.count = cells.length;
    r.instanceMatrix.needsUpdate = true;
    t.instanceMatrix.needsUpdate = true;
    if (r.instanceColor) r.instanceColor.needsUpdate = true;
    if (t.instanceColor) t.instanceColor.needsUpdate = true;
    void H;
  });
  if (!cells.length) return null;
  return (
    <group>
      <instancedMesh key={`t${sig}`} ref={tiles} args={[tile, tileMat, cells.length]} renderOrder={2} frustumCulled={false} />
      <instancedMesh key={`r${sig}`} ref={rocks} args={[geo, mat, cells.length * PER]} castShadow={false} receiveShadow frustumCulled={false} />
    </group>
  );
}

function oreSig(a: Uint8Array) {
  let h = 0;
  for (let i = 0; i < a.length; i++) if (a[i] & (ORE.SAND | ORE.SHELL)) h = (h * 31 + i) | 0;
  return h;
}
