"use client";
/**
 * Lớp phủ cảnh cho màn 4–12 (giai đoạn 1), gắn trong nhóm gốc của FactoryScene ngay sau lô vẽ. Gồm:
 *  • (TerrainLayer — chế độ phủ phẳng cũ; nay FactoryScene.Island vẽ bậc thật bằng terrainMesh elevate + vật liệu sàn, không gắn nữa.)
 *  • FallbackEnts — hình dự phòng cho loại công trình mới (tay gắp có cần quay theo tiến độ lõi + món trên tay, miệng hầm, đầu cầu +
 *    mặt cầu, cột sứ, Trạm Gió (rô-to quay), Guồng Máng) — CHỈ cho loại mà factoryRender.famOf chưa nhận (tự tắt khi họ GLB có).
 *  • PowerLayer — lớp Quan sát Điện: dây giữa cột cùng mạng (màu theo mạng), viền đúng tập ô được cấp (Manhattan ≤ 2 theo ô, cùng bậc), nhãn "S / D W · %" từng mạng,
 *    dấu ✕ ở máy chưa trong vùng cột nào.
 *  • PlacementGhost — đặt hầm / cầu hai đầu: ô ra hợp lệ (xanh) / không (đỏ) theo 4 hướng + lý do của lõi tại ô đang trỏ; tay gắp:
 *    ô lấy (xanh dương) / ô thả (xanh lá) theo hướng + tầm, cả cho tay đang chọn.
 * Mọi chuyển động bám tick mô phỏng; giảm chuyển động (fxReducedMotion) → rô-to đứng yên, cần tay nhảy thẳng tới tư thế.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { DX, DY, INS, INS_REACH, ITEM, ITEMS, KIND, POLE_LINK, POLE_SUPPLY, isRs3Kind, opposite } from "@/lib/world/factory/defs";
import { lastDevice } from "@/lib/world/prefs";
import { fxReducedMotion } from "../../fx/fxClock";
import { Label3D } from "../../ui/Labels";
import { useWorld } from "../../store";
import { POW_STRIDE } from "@/lib/world/factory/host";
import { errText, insVariantOf, live, pairExits, useFactory, type MirrorEnt } from "../factoryState";
import { buildTerrainChunks, terrainMaterial, terrainNeeded, toonGradient } from "./terrainMesh";
import { famOf, modelFamKeys, rs3HasModel } from "../factoryRender";
import { cellElev, pickGround } from "../factoryLook";
import { DiagLayer } from "./DiagLayer";
import { pairTimeHidden } from "@/lib/world/factory/levels2";

const wx = (gx: number) => gx - live.W / 2;
const wz = (gy: number) => gy - live.H / 2;
const toon = (c: string) => new THREE.MeshToonMaterial({ color: c, gradientMap: toonGradient() });
/** màu theo mạng điện */
const NET = ["#b48cf0", "#5ce0a4", "#ffb35c", "#6fc3ff", "#ff7a9a", "#d8e05c"];

export { TerrainLayer };
export function FactoryOverlays() {
  return (
    <group>
      {/* địa hình bậc thật do FactoryScene.Island vẽ (terrainMesh elevate) — TerrainLayer (phủ phẳng) giữ lại cho so sánh */}
      <FallbackEnts />
      <PowerLayer />
      <PlacementGhost />
      <DiagLayer />
      <HoverTracker />
    </group>
  );
}

// ───────────── địa hình ─────────────

function TerrainLayer() {
  const rev = useFactory((s) => s.rev);
  const mat = useMemo(() => terrainMaterial(), []);
  useEffect(() => () => mat.dispose(), [mat]);
  // chữ ký địa hình: chỉ dựng lại khi bản đồ đổi (xây không đổi địa hình)
  const L = live.layout;
  const sig = L ? `${L.W}x${L.H}:${sum(L.land)}:${L.height ? sum(L.height) : 0}:${L.tflags ? sum(L.tflags) : 0}:${L.ramp ? sum(L.ramp) : 0}` : "";
  const chunks = useMemo(() => {
    const L2 = live.layout;
    if (!L2 || L2.ruleset !== 2) return [];
    const src = { W: L2.W, H: L2.H, land: L2.land, height: L2.height, tflags: L2.tflags, ramp: L2.ramp };
    if (!terrainNeeded(src)) return [];
    return buildTerrainChunks(src, { elevate: false }).filter((c) => c.geo);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sig đại diện cho địa hình của live.layout
  }, [sig]);
  useEffect(() => () => chunks.forEach((c) => c.geo?.dispose()), [chunks]);
  void rev;
  return (
    <group>
      {chunks.map((c) => (
        <mesh key={c.key} geometry={c.geo!} material={mat} renderOrder={1} />
      ))}
    </group>
  );
}
function sum(a: ArrayLike<number>) {
  let h = 0;
  for (let i = 0; i < a.length; i++) h = (h * 31 + a[i] * (i + 7)) | 0;
  return h;
}

// ───────────── công trình dự phòng ─────────────

const MAT = {
  base: toon("#414957"),
  arm: [toon("#e9b85d"), toon("#6fc3ff"), toon("#ff9d5c")],
  stone: toon("#84929e"),
  dark: toon("#2a2f3a"),
  stripe: toon("#e9b85d"),
  deck: toon("#80604a"),
  pole: toon("#e8e0d2"),
  insul: toon("#cfe7ff"),
  gen: toon("#526574"),
  rotor: toon("#f2efe6"),
  wheel: toon("#80604a"),
};
const GEO = {
  insBase: new THREE.CylinderGeometry(0.3, 0.34, 0.14, 12).translate(0, 0.07, 0),
  insArm: new THREE.BoxGeometry(0.14, 0.12, 1).translate(0, 0, 0.5),
  hand: new THREE.BoxGeometry(0.22, 0.22, 0.22),
  mouth: new THREE.BoxGeometry(0.92, 0.5, 0.92).translate(0, 0.25, 0),
  hole: new THREE.BoxGeometry(0.56, 0.36, 0.08).translate(0, 0.2, 0),
  arrow: new THREE.ConeGeometry(0.16, 0.3, 3).rotateX(Math.PI / 2).translate(0, 0.56, 0),
  plank: new THREE.BoxGeometry(1, 0.1, 0.7),
  pole: new THREE.CylinderGeometry(0.06, 0.08, 1.6, 6).translate(0, 0.8, 0),
  cap: new THREE.CylinderGeometry(0.16, 0.16, 0.08, 8).translate(0, 1.55, 0),
  tower: new THREE.CylinderGeometry(0.16, 0.3, 1.9, 8).translate(0, 0.95, 0),
  blade: new THREE.BoxGeometry(0.08, 0.7, 0.03).translate(0, 0.35, 0),
  wheel: new THREE.TorusGeometry(0.42, 0.07, 6, 16),
  flume: new THREE.BoxGeometry(0.9, 0.3, 0.5).translate(0, 0.15, 0),
};
const yawOf = (d: number) => -Math.atan2(DY[d], DX[d]) + Math.PI / 2; // +z của lưới (Nam) → hướng d

function FallbackEnts() {
  const rev = useFactory((s) => s.rev);
  // họ mẫu Blender nạp xong / bật tắt → lọc lại (A1d: lưu chất / mạch có mẫu thì lô vẽ của cảnh lo)
  const [mrev, setMrev] = useState(modelFamKeys.rev);
  useFrame(() => {
    if (modelFamKeys.rev !== mrev) setMrev(modelFamKeys.rev);
  });
  const ents = useMemo(() => {
    const out: MirrorEnt[] = [];
    // chỉ vẽ loại mà bộ vẽ lô của cảnh CHƯA có họ hình (famOf → null; bộ luật 3: họ chưa có mẫu GLB) — tránh vẽ chồng
    for (const e of live.grid.values()) {
      if (isRs3Kind(e.kind) ? !rs3HasModel(e) : (e.kind === KIND.INSERTER || e.kind === KIND.TUNNEL || e.kind === KIND.BRIDGE || e.kind === KIND.POLE || e.kind === KIND.GEN) && !famOf(e)) out.push(e);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- live.grid đổi tại chỗ theo rev
  }, [rev, mrev]);
  return (
    <group>
      {ents.map((e) => (
        <Ent key={`${e.kind}:${e.x},${e.y}:${e.id}`} e={e} />
      ))}
    </group>
  );
}

function Ent({ e }: { e: MirrorEnt }) {
  const x = wx(e.x + 0.5);
  const z = wz(e.y + 0.5);
  return (
    <group position={[0, cellElev(e.x, e.y), 0]}>
      <EntBody e={e} x={x} z={z} />
    </group>
  );
}
function EntBody({ e, x, z }: { e: MirrorEnt; x: number; z: number }) {
  if (e.kind === KIND.INSERTER) return <Inserter e={e} x={x} z={z} />;
  if (isRs3Kind(e.kind)) return <Rs3Body e={e} x={x} z={z} />;
  if (e.kind === KIND.TUNNEL || e.kind === KIND.BRIDGE) {
    const exit = e.p0 === 1;
    const len = e.p2 ?? 0;
    return (
      <group position={[x, 0, z]}>
        <group rotation={[0, yawOf(e.dir), 0]}>
          <mesh geometry={GEO.mouth} material={e.kind === KIND.TUNNEL ? MAT.stone : MAT.gen} />
          <mesh geometry={GEO.hole} material={MAT.dark} position={[0, 0, exit ? 0.47 : -0.47]} />
          <mesh geometry={GEO.arrow} material={exit ? MAT.arm[1] : MAT.stripe} />
        </group>
        {e.kind === KIND.BRIDGE && !exit &&
          Array.from({ length: Math.max(0, len - 1) }, (_, j) => (
            <mesh key={j} geometry={GEO.plank} material={MAT.deck} position={[DX[e.dir] * (j + 1), 0.42, DY[e.dir] * (j + 1)]} rotation={[0, e.dir & 1 ? Math.PI / 2 : 0, 0]} />
          ))}
      </group>
    );
  }
  if (e.kind === KIND.POLE)
    return (
      <group position={[x, 0, z]}>
        <mesh geometry={GEO.pole} material={MAT.pole} />
        <mesh geometry={GEO.cap} material={MAT.insul} />
      </group>
    );
  return <Gen e={e} x={x} z={z} />;
}

function Inserter({ e, x, z }: { e: MirrorEnt; x: number; z: number }) {
  const arm = useRef<THREE.Group>(null);
  const hand = useRef<THREE.Mesh>(null);
  const reach = INS_REACH[e.p0] ?? 1;
  const handMat = useMemo(() => toon("#ffffff"), []);
  useEffect(() => () => handMat.dispose(), [handMat]);
  useFrame(() => {
    const ix = live.entIx.get(e.id);
    const f = live.frame;
    let p = 0;
    let held = 0;
    if (ix !== undefined && f) {
      p = f.ents[ix + 2];
      held = f.ents[ix + 3];
      if (f.ents[ix + 1] === 2) p = 0.5;
    }
    // p: 0 = ở phía lấy (sau), 0,5 = ở phía thả (trước), 1 = về lại sau
    const t = p <= 0.5 ? p * 2 : 2 - p * 2;
    const th = fxReducedMotion() ? (t < 0.5 ? Math.PI : 0) : Math.PI * (1 - t);
    if (arm.current) arm.current.rotation.y = th;
    if (hand.current) {
      hand.current.visible = held > 0;
      if (held > 0) handMat.color.set(ITEMS[held]?.color ?? "#ffffff");
    }
  });
  return (
    <group position={[x, 0, z]} rotation={[0, yawOf(e.dir), 0]}>
      <mesh geometry={GEO.insBase} material={MAT.base} />
      <group ref={arm} position={[0, 0.32, 0]}>
        <mesh geometry={GEO.insArm} material={MAT.arm[e.p0] ?? MAT.arm[0]} scale={[1, 1, reach * 0.92]} />
        <mesh ref={hand} geometry={GEO.hand} material={handMat} position={[0, -0.08, reach * 0.92]} />
      </group>
      {e.p0 === INS.FILTER && <mesh geometry={GEO.hand} material={toonCache(ITEMS[e.p1]?.color ?? "#fff")} position={[0, 0.2, 0]} scale={0.7} />}
    </group>
  );
}
const tcache = new Map<string, THREE.MeshToonMaterial>();
function toonCache(c: string) {
  let m = tcache.get(c);
  if (!m) tcache.set(c, (m = toon(c)));
  return m;
}

// ───────────── B3 · bộ luật 3: hình thủ tục DỰ PHÒNG (A1d: mẫu Blender trong factoryRender; chỉ vẽ khi GLB chưa có họ đó) ─────────────

const FLUID_COL: Record<number, string> = { [ITEM.WATER]: "#4aa8ff", [ITEM.HEAT]: "#ff8a4a" };
const R3MAT = {
  pipe: toon("#9aa7b4"),
  tankWall: new THREE.MeshToonMaterial({ color: "#c9d3dc", gradientMap: toonGradient(), transparent: true, opacity: 0.55 }),
  pump: toon("#4f6f7f"),
  valve: toon("#c0563f"),
  logic: toon("#2f3442"),
};
const R3GEO = {
  node: new THREE.CylinderGeometry(0.17, 0.17, 0.34, 10).translate(0, 0.28, 0),
  stub: new THREE.CylinderGeometry(0.11, 0.11, 0.5, 8).rotateZ(Math.PI / 2).translate(0.25, 0.28, 0),
  tank: new THREE.CylinderGeometry(0.42, 0.42, 0.9, 16).translate(0, 0.45, 0),
  fill: new THREE.CylinderGeometry(0.38, 0.38, 1, 16).translate(0, 0.5, 0),
  pumpBody: new THREE.BoxGeometry(0.6, 0.42, 0.7).translate(0, 0.21, 0),
  valveWheel: new THREE.TorusGeometry(0.2, 0.05, 6, 14).rotateX(Math.PI / 2).translate(0, 0.62, 0),
  chip: new THREE.BoxGeometry(0.66, 0.16, 0.66).translate(0, 0.08, 0),
  lamp: new THREE.SphereGeometry(0.13, 10, 8).translate(0, 0.3, 0),
};
/** ô kề có nối lưu chất (ống / bể / bơm / van / máy / bến lưu chất) — vẽ nhánh ống */
function pipeLinks(e: MirrorEnt): number[] {
  const out: number[] = [];
  for (let d = 0; d < 4; d++) {
    const n = live.grid.get((e.y + DY[d]) * live.W + e.x + DX[d]);
    if (!n || e.x + DX[d] < 0 || e.x + DX[d] >= live.W) continue;
    if (n.kind === KIND.PIPE || n.kind === KIND.TANK || n.kind === KIND.MACHINE || n.kind === KIND.SINK) out.push(d);
    else if ((n.kind === KIND.PUMP || n.kind === KIND.VALVE) && (n.dir === d || ((n.dir + 2) & 3) === d)) out.push(d);
  }
  return out;
}
/** [a, b, c] số liệu rs3 của thực thể (stats của Worker) */
function r3(e: MirrorEnt): number[] | null {
  const r = live.stats?.rs3?.ent;
  if (!r) return null;
  for (let i = 0; i < r.length; i += 4) if (r[i] === e.id) return [r[i + 1], r[i + 2], r[i + 3]];
  return null;
}
function Rs3Body({ e, x, z }: { e: MirrorEnt; x: number; z: number }) {
  const fill = useRef<THREE.Mesh>(null);
  const lamp = useRef<THREE.Mesh>(null);
  const fillMat = useMemo(() => toon("#4aa8ff"), []);
  const lampMat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#3a3f4c" }), []);
  useEffect(
    () => () => {
      fillMat.dispose();
      lampMat.dispose();
    },
    [fillMat, lampMat],
  );
  useFrame(() => {
    const s = r3(e);
    if (fill.current && s) {
      // mức mạng (thể tích / sức chứa) → chiều cao cột lưu chất trong bể / ống; màu theo lưu chất
      const lv = s[1] > 0 ? s[0] / s[1] : 0;
      fill.current.scale.y = Math.max(0.02, lv) * (e.kind === KIND.TANK ? 0.86 : 0.3);
      fill.current.visible = lv > 0.005;
      fillMat.color.set(FLUID_COL[s[2]] ?? "#4aa8ff");
    }
    if (lamp.current && s) {
      // logic: đèn 1 = xanh, 0 = tối; bơm / van: chảy = xanh, tắt bởi mạch = đỏ, chờ = tối (đèn đứng, không nháy)
      const on = e.kind === KIND.PUMP || e.kind === KIND.VALVE ? (s[1] === 0 ? -1 : s[0] > 0 ? 1 : 0) : s[0] ? 1 : 0;
      lampMat.color.set(on > 0 ? "#5cf08f" : on < 0 ? "#ff5d5d" : "#3a3f4c");
    }
  });
  if (e.kind === KIND.PIPE)
    return (
      <group position={[x, 0, z]}>
        <mesh geometry={R3GEO.node} material={R3MAT.pipe} />
        {pipeLinks(e).map((d) => (
          <mesh key={d} geometry={R3GEO.stub} material={R3MAT.pipe} rotation={[0, -Math.atan2(DY[d], DX[d]), 0]} />
        ))}
        <mesh ref={fill} geometry={R3GEO.fill} material={fillMat} position={[0, 0.12, 0]} scale={[0.4, 0.02, 0.4]} />
      </group>
    );
  if (e.kind === KIND.TANK)
    return (
      <group position={[x, 0, z]}>
        <mesh ref={fill} geometry={R3GEO.fill} material={fillMat} scale={[1, 0.02, 1]} />
        <mesh geometry={R3GEO.tank} material={R3MAT.tankWall} />
      </group>
    );
  if (e.kind === KIND.PUMP || e.kind === KIND.VALVE)
    return (
      <group position={[x, 0, z]}>
        <group rotation={[0, yawOf(e.dir), 0]}>
          <mesh geometry={e.kind === KIND.PUMP ? R3GEO.pumpBody : R3GEO.node} material={e.kind === KIND.PUMP ? R3MAT.pump : R3MAT.pipe} />
          {e.kind === KIND.VALVE && <mesh geometry={R3GEO.valveWheel} material={R3MAT.valve} />}
          <mesh geometry={GEO.arrow} material={MAT.stripe} />
        </group>
        <mesh ref={lamp} geometry={R3GEO.lamp} material={lampMat} position={[0, 0.3, 0]} />
      </group>
    );
  // cảm biến / cổng: tấm mạch + đèn trạng thái + mũi tên đầu ra
  return (
    <group position={[x, 0, z]}>
      <group rotation={[0, yawOf(e.dir), 0]}>
        <mesh geometry={R3GEO.chip} material={R3MAT.logic} />
        <mesh geometry={GEO.arrow} material={e.kind === KIND.SENSOR ? MAT.arm[1] : MAT.stripe} position={[0, -0.3, 0]} />
      </group>
      <mesh ref={lamp} geometry={R3GEO.lamp} material={lampMat} />
    </group>
  );
}

function Gen({ e, x, z }: { e: MirrorEnt; x: number; z: number }) {
  const rot = useRef<THREE.Group>(null);
  const wind = e.p0 > 40;
  useFrame((_, dt) => {
    if (!rot.current || fxReducedMotion()) return;
    // nhanh hơn khi mạng có tải (đọc tỷ lệ cấp — không dùng rô-to để giả thông báo lỗi)
    rot.current.rotation[wind ? "z" : "x"] += dt * (wind ? 1.6 : 1.1);
  });
  return (
    <group position={[x, 0, z]}>
      {wind ? (
        <>
          <mesh geometry={GEO.tower} material={MAT.gen} />
          <group ref={rot} position={[0, 1.9, 0.22]}>
            {[0, 1, 2].map((i) => (
              <mesh key={i} geometry={GEO.blade} material={MAT.rotor} rotation={[0, 0, (i * Math.PI * 2) / 3]} />
            ))}
          </group>
        </>
      ) : (
        <>
          <mesh geometry={GEO.flume} material={MAT.gen} />
          <group ref={rot} position={[0, 0.5, 0]} rotation={[0, Math.PI / 2, 0]}>
            <mesh geometry={GEO.wheel} material={MAT.wheel} />
          </group>
        </>
      )}
    </group>
  );
}

// ───────────── lớp Điện ─────────────

function PowerLayer() {
  const power = useFactory((s) => s.power);
  const rev = useFactory((s) => s.rev);
  useFactory((s) => s.statsAt);
  const geo = useMemo(() => {
    if (!power) return null;
    const L = live.layout;
    const H = L?.height;
    const poles = [...live.grid.values()].filter((e) => e.kind === KIND.POLE);
    const pos: number[] = [];
    const col: number[] = [];
    const c = new THREE.Color();
    const hOf = (e: MirrorEnt) => (H ? H[e.y * live.W + e.x] : 0);
    for (let i = 0; i < poles.length; i++) {
      const a = poles[i];
      c.set(NET[(a.comp ?? 0) % NET.length]);
      if ((a.comp ?? -1) < 0) c.set("#8a8fa8");
      // dây tới cột khác trong tầm (mỗi cặp một lần)
      for (let j = i + 1; j < poles.length; j++) {
        const b = poles[j];
        if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > POLE_LINK || Math.abs(hOf(a) - hOf(b)) > 1) continue;
        pos.push(wx(a.x + 0.5), 1.5 + cellElev(a.x, a.y), wz(a.y + 0.5), wx(b.x + 0.5), 1.5 + cellElev(b.x, b.y), wz(b.y + 0.5));
        col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      }
      // vùng cấp = ĐÚNG tập ô được cấp (Manhattan ≤ 2 tính theo ô, cùng cao độ với cột): viền bậc thang quanh các ô đó.
      // Trước: hình thoi bán kính 2,5 chạm cả ô cách 3 → máy "nằm trong hình thoi mà vẫn chưa nối" (chơi thử C)
      const R = POLE_SUPPLY;
      const covered = (dx: number, dy: number) => {
        if (Math.abs(dx) + Math.abs(dy) > R) return false;
        const x = a.x + dx;
        const y = a.y + dy;
        if (x < 0 || y < 0 || x >= live.W || y >= live.H) return false;
        return !H || H[y * live.W + x] === hOf(a);
      };
      for (let dy = -R; dy <= R; dy++)
        for (let dx = -R; dx <= R; dx++) {
          if (!covered(dx, dy)) continue;
          const x = a.x + dx;
          const y = a.y + dy;
          const ya = cellElev(x, y) + 0.06;
          // cạnh: [x0, z0, x1, z1] theo ô; chỉ vẽ cạnh giáp ô không được cấp
          const edges: [number, number, number, number, number, number][] = [
            [1, 0, x + 1, y, x + 1, y + 1],
            [-1, 0, x, y, x, y + 1],
            [0, 1, x, y + 1, x + 1, y + 1],
            [0, -1, x, y, x + 1, y],
          ];
          for (const [ex, ey, x0, z0, x1, z1] of edges) {
            if (covered(dx + ex, dy + ey)) continue;
            pos.push(wx(x0), ya, wz(z0), wx(x1), ya, wz(z1));
            col.push(c.r, c.g, c.b, c.r, c.g, c.b);
          }
        }
    }
    if (!pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    return g;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- live.grid đổi tại chỗ theo rev
  }, [power, rev]);
  const mat = useMemo(() => new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthTest: false }), []);
  useEffect(() => () => geo?.dispose(), [geo]);
  useEffect(() => () => mat.dispose(), [mat]);
  if (!power) return null;
  // nhãn: một nhãn / mạng ở cột đầu tiên; máy không trong vùng cột → ✕
  const labels: { k: string; t: string; p: [number, number, number]; v: "small" | "warn" }[] = [];
  const pw = live.stats?.power;
  const seen = new Set<number>();
  const vi = useWorld.getState().lang === "vi";
  for (const e of live.grid.values()) {
    if (e.kind === KIND.POLE && (e.comp ?? -1) >= 0 && !seen.has(e.comp!)) {
      seen.add(e.comp!);
      const i = e.comp! * POW_STRIDE;
      if (pw && i + 2 < pw.length) {
        const S = pw[i];
        const D = pw[i + 1];
        const pct = Math.round(Math.min(1, pw[i + 2]) * 1000) / 10;
        labels.push({ k: `n${e.comp}`, t: D ? `${S} / ${D} W · ${String(pct).replace(".", vi ? "," : ".")}%` : `${S} W · ${vi ? "0 W tải" : "0 W load"}`, p: [wx(e.x + 0.5), 2.1 + cellElev(e.x, e.y), wz(e.y + 0.5)], v: D && S < D ? "warn" : "small" });
      }
    }
    if ((e.kind === KIND.MACHINE || e.kind === KIND.GEN) && (e.comp ?? -1) < 0 && live.layout?.ruleset === 2) labels.push({ k: `m${e.x},${e.y}`, t: vi ? "⚡✕ chưa nối — cần cột ≤ 2 ô, cùng bậc" : "⚡✕ unlinked — needs a pole ≤ 2 tiles, same step", p: [wx(e.x + 0.5), 1.4 + cellElev(e.x, e.y), wz(e.y + 0.5)], v: "warn" });
  }
  return (
    <group>
      {geo && <lineSegments geometry={geo} material={mat} renderOrder={5} />}
      {labels.slice(0, 10).map((l) => (
        <Label3D key={l.k} text={l.t} short={l.v === "warn" && l.k.startsWith("m") ? (vi ? "⚡✕ chưa nối" : "⚡✕ unlinked") : undefined} position={l.p} variant={l.v === "warn" ? "tagWarn" : "tag"} fit prio={l.v === "warn" ? 3 : 1} />
      ))}
    </group>
  );
}

// ───────────── bóng ma đặt: hầm / cầu hai đầu, tay gắp ─────────────

const plane = new THREE.PlaneGeometry(0.86, 0.86).rotateX(-Math.PI / 2);
function PlacementGhost() {
  const tool = useFactory((s) => s.tool);
  const pairStart = useFactory((s) => s.pairStart);
  const selected = useFactory((s) => s.selected);
  const dir = useFactory((s) => s.dir);
  const rev = useFactory((s) => s.rev);
  const pk = tool === "tunnel" ? KIND.TUNNEL : tool === "bridge" ? KIND.BRIDGE : 0;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- rev: gương lưới đổi tại chỗ (ô chiếm / cặp mới đổi lời giải của lõi)
  const exits = useMemo(() => (pk && pairStart ? pairExits(pk, pairStart.x, pairStart.y) : []), [pk, pairStart, rev]);
  const mats = useMemo(
    () => ({
      ok: new THREE.MeshBasicMaterial({ color: "#5cf08f", transparent: true, opacity: 0.55, depthTest: false }),
      no: new THREE.MeshBasicMaterial({ color: "#ff6f8a", transparent: true, opacity: 0.22, depthTest: false }),
      start: new THREE.MeshBasicMaterial({ color: "#ffd27a", transparent: true, opacity: 0.7, depthTest: false }),
      pick: new THREE.MeshBasicMaterial({ color: "#6fc3ff", transparent: true, opacity: 0.55, depthTest: false }),
      drop: new THREE.MeshBasicMaterial({ color: "#5cf08f", transparent: true, opacity: 0.55, depthTest: false }),
    }),
    [],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  const hoverRef = useRef<THREE.Group>(null);
  const pickRef = useRef<THREE.Mesh>(null);
  const dropRef = useRef<THREE.Mesh>(null);
  const reasonEl = useRef<HTMLDivElement | null>(null);
  const insV = insVariantOf(tool);
  const sel = selected !== null ? live.byId.get(selected) : undefined;
  useFrame(() => {
    const h = live.hover;
    // tay gắp: ô lấy / thả theo hướng đặt (hoặc tay đang chọn)
    let src: { x: number; y: number; d: number; r: number } | null = null;
    if (insV >= 0 && h) src = { x: h.x, y: h.y, d: dir, r: (INS_REACH as readonly number[])[insV] ?? 1 };
    else if (sel && sel.kind === KIND.INSERTER) src = { x: sel.x, y: sel.y, d: sel.dir, r: INS_REACH[sel.p0] ?? 1 };
    if (pickRef.current && dropRef.current) {
      pickRef.current.visible = dropRef.current.visible = !!src;
      if (src) {
        const b = opposite(src.d);
        const px = src.x + DX[b] * src.r;
        const py = src.y + DY[b] * src.r;
        const qx = src.x + DX[src.d] * src.r;
        const qy = src.y + DY[src.d] * src.r;
        pickRef.current.position.set(wx(px + 0.5), cellElev(px, py) + 0.07, wz(py + 0.5));
        dropRef.current.position.set(wx(qx + 0.5), cellElev(qx, qy) + 0.07, wz(qy + 0.5));
      }
    }
    // lý do của lõi ở ô ra đang trỏ
    if (reasonEl.current) {
      const ex = h && pairStart ? exits.find((q) => q.x === h.x && q.y === h.y) : undefined;
      const vi = useWorld.getState().lang === "vi";
      if (ex) {
        // màn hỏi dự đoán chính số giây qua cặp: chưa khoá dự đoán thì không in đáp án (chơi thử C · B10)
        const st = useFactory.getState();
        const hide = pairTimeHidden(st.level, st.mode, st.predict, !!st.bench || !!st.progress[st.level]?.firstPredict);
        reasonEl.current.textContent = ex.ok
          ? hide
            ? vi
              ? `✓ tâm cách ${ex.len} · thời gian qua cặp: hiện sau khi chạy bàn thử / chấm`
              : `✓ centres ${ex.len} apart · time through: shown after the bench / grading`
            : vi
              ? `✓ tâm cách ${ex.len} · ${ex.len + 1} ô logic = ${ex.len + 1} s`
              : `✓ centres ${ex.len} apart · ${ex.len + 1} logical = ${ex.len + 1} s`
          : `✕ ${errText(ex.err ?? "range")}`;
        reasonEl.current.style.display = "";
      } else reasonEl.current.style.display = "none";
    }
    if (hoverRef.current && h) hoverRef.current.position.set(wx(h.x + 0.5), cellElev(h.x, h.y), wz(h.y + 0.5));
  });
  return (
    <group renderOrder={6}>
      {pk !== 0 && pairStart && (
        <>
          <mesh geometry={plane} material={mats.start} position={[wx(pairStart.x + 0.5), cellElev(pairStart.x, pairStart.y) + 0.07, wz(pairStart.y + 0.5)]} />
          {exits.map((q) =>
            q.x >= 0 && q.y >= 0 && q.x < live.W && q.y < live.H ? <mesh key={`${q.x},${q.y}`} geometry={plane} material={q.ok ? mats.ok : mats.no} position={[wx(q.x + 0.5), cellElev(q.x, q.y) + 0.07, wz(q.y + 0.5)]} /> : null,
          )}
        </>
      )}
      <mesh ref={pickRef} geometry={plane} material={mats.pick} visible={false}>
        {/* chú thích màu (chơi thử B: xanh dương / xanh lá không có chú giải) */}
        {(insV >= 0 || sel?.kind === KIND.INSERTER) && <Label3D position={[0, 0.55, 0]} variant="small" text={useWorld.getState().lang === "vi" ? "LẤY" : "PICK"} />}
      </mesh>
      <mesh ref={dropRef} geometry={plane} material={mats.drop} visible={false}>
        {(insV >= 0 || sel?.kind === KIND.INSERTER) && <Label3D position={[0, 0.55, 0]} variant="small" text={useWorld.getState().lang === "vi" ? "THẢ" : "DROP"} />}
      </mesh>
      <group ref={hoverRef}>{pk !== 0 && pairStart && <Label3D position={[0, 1.1, 0]} variant="small" onEl={(el) => (reasonEl.current = el)} />}</group>
    </group>
  );
}

/** ô đang trỏ (chuột / tay cầm) — tia giao mặt bậc cao nhất trước (factoryLook.pickGround, cùng hàm với bộ điều khiển của cảnh) */
function HoverTracker() {
  const { camera, gl } = useThree();
  useEffect(() => {
    const ray = new THREE.Raycaster();
    const el = gl.domElement;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const g = pickGround(ray.ray, live.W, live.H);
      if (g) live.hover = { x: g.x, y: g.y };
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerdown", move);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerdown", move);
    };
  }, [camera, gl]);
  useFrame(() => {
    if (lastDevice() !== "pad") return;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(0, 0), camera);
    const g = pickGround(ray.ray, live.W, live.H);
    if (g) live.hover = { x: g.x, y: g.y };
  });
  return null;
}
