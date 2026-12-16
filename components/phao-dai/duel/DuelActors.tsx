"use client";
/**
 * Hai đạo quân của chế độ đối kháng: mỗi loại quân một đàn (actors.ts), hai phe dùng chung mô hình, khác nhau ở sắc áo, vòng sáng dưới chân
 * và màu thanh máu. Lúc chưa đánh thì vài người lính đứng gác trước mỗi lâu đài. Chỉ đọc DuelController.
 */
import { useGLTF } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { Suspense, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { CORES, ROAD_LENGTH, roadAt } from "@/lib/phao-dai/duel/field";
import { TROOPS } from "@/lib/phao-dai/duel/rules";
import type { CallKind, Side, TroopKind } from "@/lib/phao-dai/duel/types";
import { ActorSet, newAnim, type Anim } from "../actors";
import { charUrl, FLY_Y, SOLDIER_FILES } from "../chars";
import { softTexture } from "../textures";
import type { DuelController } from "./DuelController";

interface Look {
  height: number;
  /** Nhịp động tác đi */
  rate: number;
  shadow: number;
}
const LOOK: Record<TroopKind, Look> = {
  guard: { height: 1.12, rate: 1.25, shadow: 0.95 },
  wolf: { height: 1.15, rate: 1.5, shadow: 1.15 },
  archer: { height: 1.05, rate: 1.2, shadow: 0.85 },
  bat: { height: 0.95, rate: 1.2, shadow: 0.85 },
  golem: { height: 1.75, rate: 0.85, shadow: 1.7 },
};
/** Mô hình của từng loại; Lính Gác đổi giáp theo cấp quân 1…5 */
const fileOf = (kind: TroopKind, army: number) => (kind === "guard" ? SOLDIER_FILES[army >= 5 ? 2 : army >= 3 ? 1 : 0] : kind === "archer" ? "xa-thu" : kind === "golem" ? "golem-da" : kind);

/** Sắc áo hai phe (nhân vào màu mô hình), màu vòng chân */
const TINT = [new THREE.Color(0.98, 1.06, 1.2), new THREE.Color(1.42, 1.0, 0.9)];
const RING = [new THREE.Color("#1f8dff"), new THREE.Color("#ff3a26")];
/** Viền quanh người: xanh đậm, đỏ đậm thay cho mực đen, nhìn xa vẫn biết phe */
const EDGE = [new THREE.Color("#0b3fb0"), new THREE.Color("#b0121c")];
/** Vòng chân đổi màu khi đang Xung Phong, Thủ Thế */
const BUFF = { charge: new THREE.Color("#ffd21f"), guard: new THREE.Color("#8ff4ff") };
const BAR = [new THREE.Color("#52c3ff"), new THREE.Color("#ff6a52")];
const FLASH = new THREE.Color(2.5, 2.5, 2.5);
const ICY = new THREE.Color("#d8f6ff");
const DARK = new THREE.Color("#1b1f2e");

/** Quân đứng chồng lên nhau trong luật thì lúc vẽ đẩy nhau ra: nửa bề ngang mỗi con, lệch tối đa khỏi chỗ thật (đi bộ, bay) */
const ROOM: Record<TroopKind, number> = { guard: 0.4, wolf: 0.46, archer: 0.38, bat: 0.5, golem: 0.68 };
const STRAY = [0.62, 1.1];
/** Chữ "Khắc chế!" nổi lên trong bấy lâu */
const POP_SEC = 0.95;
const POPS = 8;

const CORPSE = { hold: 0.6, sink: 0.6 };
const MAX = 64;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _right = new THREE.Vector3();
const _y = new THREE.Vector3(0, 1, 0);
const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);

const turnTo = (from: number, to: number, k: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * Math.min(1, k);

interface Track {
  side: Side;
  kind: TroopKind;
  anim: Anim;
  x: number;
  z: number;
  y: number;
  yaw: number;
  /** Lệch khỏi chỗ thật để không chồng lên bạn bên cạnh */
  ox: number;
  oz: number;
  struck: number;
  seen: number;
  /** Đã ngã lúc (theo clock), 0 = còn đứng */
  down: number;
}

/** Lính gác trước nhà lúc chưa đánh: đứng thành hai hàng chắn đầu đường */
const GUARDS = ([0, 1] as Side[]).flatMap((side) =>
  ([["guard", 2.1, 0.5], ["guard", 2.1, -0.5], ["archer", 1, 0.62], ["archer", 1, -0.62]] as [TroopKind, number, number][]).map(([kind, at, off], i) => {
    const p = roadAt(side ? ROAD_LENGTH - at : at);
    const dir = side ? -1 : 1;
    return { side, kind, id: -1 - i - side * 10, x: p.x + p.dz * off * dir, z: p.z - p.dx * off * dir, yaw: Math.atan2(p.dx * dir, p.dz * dir) };
  }),
);

/** Đẩy các con đứng sát nhau ra xa dần; bay chỉ tránh bay. Chỉ là phần nhìn, luật không biết */
function spread(list: Track[], dt: number) {
  const ease = Math.exp(-dt * 1.4);
  const push = Math.min(0.5, dt * 5);
  for (const t of list) {
    t.ox *= ease;
    t.oz *= ease;
  }
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (!!TROOPS[a.kind].flying !== !!TROOPS[b.kind].flying) continue;
      const r = ROOM[a.kind] + ROOM[b.kind];
      let dx = a.x - b.x;
      let dz = a.z - b.z;
      let d = Math.sqrt(dx * dx + dz * dz);
      if (d >= r) continue;
      if (d < 0.02) {
        dx = Math.sin(i * 2.4) * 0.02;
        dz = Math.cos(i * 2.4) * 0.02;
        d = 0.02;
      }
      // con to đứng yên hơn con nhỏ
      const k = ((r - d) / d) * push;
      const w = ROOM[b.kind] / r;
      a.ox += dx * k * w;
      a.oz += dz * k * w;
      b.ox -= dx * k * (1 - w);
      b.oz -= dz * k * (1 - w);
    }
  for (const t of list) {
    const max = STRAY[TROOPS[t.kind].flying ? 1 : 0];
    const d = Math.sqrt(t.ox * t.ox + t.oz * t.oz);
    if (d > max) {
      t.ox *= max / d;
      t.oz *= max / d;
    }
  }
}

let popTexture: THREE.CanvasTexture | null = null;
function strongText() {
  if (popTexture) return popTexture;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.font = "900 44px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  g.lineWidth = 11;
  g.strokeStyle = "#1a1530";
  g.strokeText("Khắc chế!", 128, 34);
  g.fillStyle = "#ffffff";
  g.fillText("Khắc chế!", 128, 34);
  popTexture = new THREE.CanvasTexture(c);
  popTexture.colorSpace = THREE.SRGBColorSpace;
  return popTexture;
}
const POP = [new THREE.Color("#b6ff5a"), new THREE.Color("#ff9a7a")];

type Sets = Map<string, ActorSet>;
function Troop({ file, height, high, sets }: { file: string; height: number; high: boolean; sets: React.RefObject<Sets> }) {
  const { scene } = useGLTF(charUrl(file));
  useLayoutEffect(() => {
    const map = sets.current;
    const s = new ActorSet(scene, height, 48, high, 0.034, true);
    map.set(file, s);
    return () => {
      map.delete(file);
      s.dispose();
    };
  }, [scene, file, height, high, sets]);
  return null;
}

export function DuelActors({ ctrl, high, army, guards }: { ctrl: DuelController; high: boolean; army: [number, number]; /** Nhà nào có lính gác lúc chưa đánh */ guards: [boolean, boolean] }) {
  const root = useRef<THREE.Group>(null);
  const sets = useRef<Sets>(new Map());
  const shadows = useRef<THREE.InstancedMesh>(null);
  const rings = useRef<THREE.InstancedMesh>(null);
  const bars = useRef<THREE.InstancedMesh>(null);
  const ice = useRef<THREE.InstancedMesh>(null);
  const pops = useRef<THREE.InstancedMesh>(null);
  const standing = useRef<Track[]>([]);
  const tracks = useRef(new Map<number, Track>());
  const round = useRef<unknown>(null);
  const camera = useThree((s) => s.camera);

  const [a, b] = army;
  const troops = useMemo(() => {
    const out = new Map<string, number>();
    for (const n of [a, b]) for (const k of Object.keys(LOOK) as TroopKind[]) out.set(fileOf(k, n), LOOK[k].height);
    return [...out].map(([file, height]) => ({ file, height }));
  }, [a, b]);

  useFrame((_, delta) => {
    const now = ctrl.clock;
    const dt = Math.min(delta, 0.1);
    const f = ctrl.fight;
    const gdt = ctrl.running ? dt * ctrl.speed : 0;
    const all = sets.current;
    const tr = tracks.current;
    if (round.current !== f) {
      round.current = f;
      tr.clear();
    }
    for (const s of all.values()) {
      if (!s.group.parent) root.current?.add(s.group);
      s.begin();
    }
    let ns = 0;
    let nb = 0;
    let ni = 0;
    const right = _right.setFromMatrixColumn(camera.matrixWorld, 0);
    const foot = (x: number, z: number, side: Side, r: number, buff: CallKind | null = null) => {
      if (!shadows.current || !rings.current || ns >= MAX) return;
      shadows.current.setMatrixAt(ns, _m.compose(_p.set(x, 0.05, z), FLAT, _s.set(r * 1.1, r * 1.1, 1)));
      const wide = buff ? r * (1.18 + Math.sin(now * 12) * 0.08) : r;
      rings.current.setMatrixAt(ns, _m.compose(_p.set(x, 0.06, z), FLAT, _s.set(wide, wide, 1)));
      rings.current.setColorAt(ns++, buff ? BUFF[buff] : RING[side]);
    };
    const bar = (x: number, y: number, z: number, w: number, ratio: number, side: Side) => {
      const m = bars.current;
      if (!m || nb + 2 > MAX * 2) return;
      m.setMatrixAt(nb, _m.compose(_p.set(x, y, z), camera.quaternion, _s.set(w + 0.07, 0.15, 1)));
      m.setColorAt(nb++, DARK);
      _p.set(x, y, z).addScaledVector(right, (-(1 - ratio) * w) / 2);
      m.setMatrixAt(nb, _m.compose(_p, camera.quaternion, _s.set(Math.max(0.001, w * ratio), 0.085, 1)));
      m.setColorAt(nb++, BAR[side]);
    };

    // ── lính gác đứng chờ ──
    if (!f)
      for (const g of GUARDS) {
        if (!guards[g.side]) continue;
        const set = all.get(fileOf(g.kind, army[g.side]));
        if (!set) continue;
        let t = tr.get(g.id);
        if (!t) tr.set(g.id, (t = { side: g.side, kind: g.kind, anim: newAnim("idle", (-g.id * 0.37) % 1), x: g.x, z: g.z, y: 0, yaw: g.yaw, ox: 0, oz: 0, struck: 0, seen: now, down: 0 }));
        set.advance(t.anim, dt);
        set.put(t.anim, g.x, 0, g.z, g.yaw, TINT[g.side], 1, 0, 0, 0, false, EDGE[g.side]);
        foot(g.x, g.z, g.side, LOOK[g.kind].shadow);
      }

    // ── quân đang đánh ──
    if (f) {
      const list = standing.current;
      list.length = 0;
      for (const u of f.units) {
        const t = tr.get(u.id);
        if (t) list.push(t);
      }
      spread(list, dt * Math.max(1, ctrl.speed * 0.6));
      for (const u of f.units) {
        const look = LOOK[u.kind];
        const set = all.get(fileOf(u.kind, army[u.side]));
        let t = tr.get(u.id);
        if (!t) {
          t = { side: u.side, kind: u.kind, anim: newAnim("walk", (u.id * 0.618) % 1), x: u.x, z: u.z, y: 0, yaw: 0, ox: 0, oz: 0, struck: u.hitAt, seen: 0, down: 0 };
          const p = roadAt(u.dist);
          t.yaw = Math.atan2(u.side ? -p.dx : p.dx, u.side ? -p.dz : p.dz);
          tr.set(u.id, t);
        }
        // bước mô phỏng thưa hơn khung hình: trượt mềm tới chỗ thật
        const k = 1 - Math.exp(-dt * 20 * Math.max(1, ctrl.speed));
        t.x += (u.x + t.ox - t.x) * k;
        t.z += (u.z + t.oz - t.z) * k;
        t.seen = now;
        const frozen = u.frozenUntil > f.t;
        t.y = TROOPS[u.kind].flying ? FLY_Y * 0.85 + ((u.id % 3) - 1) * 0.28 + (frozen ? 0 : Math.sin(now * 4 + u.id) * 0.12) : 0;
        const foe = u.target ? tr.get(u.target) : undefined;
        const at = foe ?? (u.siege ? CORES[1 - u.side] : null);
        let want: number;
        if (at) want = Math.atan2(at.x - t.x, at.z - t.z);
        else {
          const p = roadAt(u.dist);
          want = Math.atan2(u.side ? -p.dx : p.dx, u.side ? -p.dz : p.dz);
        }
        t.yaw = turnTo(t.yaw, want, dt * 9 * ctrl.speed);
        const hurt = f.t - u.hurtAt;
        let lunge = 0;
        if (set) {
          if (u.hitAt !== t.struck) {
            t.struck = u.hitAt;
            set.play(t.anim, "attack", true);
          } else if (t.anim.clip !== "attack" || t.anim.k >= 1) set.play(t.anim, f.over ? (set.has("cheer") ? "cheer" : "walk") : u.moving || TROOPS[u.kind].flying || !set.has("idle") ? "walk" : "idle");
          const rate = t.anim.clip === "attack" ? Math.max(1, set.sec("attack") * TROOPS[u.kind].rate) : t.anim.clip === "walk" ? (u.moving ? look.rate : 0.5) * (u.slowUntil > f.t ? 1 - u.slow : 1) : 1;
          if (!frozen) set.advance(t.anim, f.over ? dt : gdt, rate);
          // cận chiến chồm tới khi ra đòn
          if (t.anim.clip === "attack" && TROOPS[u.kind].range < 2) lunge = Math.sin(Math.min(1, t.anim.k * 1.6) * Math.PI) * 0.16;
          const squash = hurt >= 0 && hurt < 0.18 ? Math.sin((hurt / 0.18) * Math.PI) * 0.8 : 0;
          set.put(t.anim, t.x + Math.sin(t.yaw) * lunge, t.y, t.z + Math.cos(t.yaw) * lunge, t.yaw, hurt >= 0 && hurt < 0.08 ? FLASH : frozen ? ICY : TINT[u.side], 1, squash, 0, 0, false, EDGE[u.side]);
        }
        const c = f.callers[u.side];
        foot(t.x, t.z, u.side, look.shadow, c.until > f.t ? c.kind : null);
        if (frozen && ice.current && ni < MAX) {
          const r = Math.max(1, look.height * 0.95);
          ice.current.setMatrixAt(ni++, _m.compose(_p.set(t.x, t.y + r * 0.45, t.z), _q.setFromAxisAngle(_y, u.id), _s.set(r, r * 1.05, r)));
        }
        const ratio = Math.max(0, u.hp / u.maxHp);
        if (ratio < 0.999) bar(t.x, t.y + look.height + 0.32, t.z, u.kind === "golem" ? 1.1 : 0.7, ratio, u.side);
      }
      // ── quân đã ngã ──
      for (const [id, t] of tr) {
        if (t.seen === now || id < 0) continue;
        const set = all.get(fileOf(t.kind, army[t.side]));
        if (!t.down) {
          t.down = now;
          set?.play(t.anim, "death");
        }
        const sec = set?.sec("death") ?? 1;
        const el = now - t.down;
        if (!set || el > sec + CORPSE.hold + CORPSE.sink) {
          tr.delete(id);
          continue;
        }
        set.advance(t.anim, dt * Math.max(1, ctrl.speed * 0.7));
        const fall = Math.min(1, el / Math.max(0.01, sec * 0.6));
        const sink = Math.max(0, el - sec - CORPSE.hold) / CORPSE.sink;
        set.put(t.anim, t.x, t.y * (1 - fall) - sink * LOOK[t.kind].height * 0.6, t.z, t.yaw, _c.copy(TINT[t.side]).multiplyScalar(0.95 - 0.4 * Math.min(1, el / (sec + 0.4))), 1, 0, 0, 0, false, DARK);
      }
    }

    let np = 0;
    if (f && pops.current)
      for (const h of ctrl.hits) {
        const k = (now - h.at) / POP_SEC;
        if (k >= 1 || np >= POPS) continue;
        const grow = (k < 0.18 ? 0.5 + (k / 0.18) * 0.7 : k < 0.3 ? 1.2 - ((k - 0.18) / 0.12) * 0.2 : k > 0.8 ? (1 - k) / 0.2 : 1) * 2.6;
        pops.current.setMatrixAt(np, _m.compose(_p.set(h.x, 1.7 + k * 0.8, h.z), camera.quaternion, _s.set(Math.max(0.001, grow), Math.max(0.001, grow / 4), 1)));
        pops.current.setColorAt(np++, POP[h.side]);
      }

    for (const s of all.values()) s.end();
    for (const [m, n] of [[shadows.current, ns], [rings.current, ns], [bars.current, nb], [ice.current, ni], [pops.current, np]] as const) {
      if (!m) continue;
      m.visible = n > 0;
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  });

  return (
    <group ref={root}>
      {troops.map((t) => (
        <Suspense key={t.file} fallback={null}>
          <Troop {...t} high={high} sets={sets} />
        </Suspense>
      ))}
      <instancedMesh ref={shadows} args={[undefined, undefined, MAX]} count={0} frustumCulled={false} renderOrder={1} raycast={() => null}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={softTexture()} color="#000000" transparent opacity={0.34} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={rings} args={[undefined, undefined, MAX]} count={0} frustumCulled={false} renderOrder={2} raycast={() => null}>
        <ringGeometry args={[0.37, 0.5, 20]} />
        <meshBasicMaterial transparent opacity={0.85} depthWrite={false} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={ice} args={[undefined, undefined, MAX]} count={0} frustumCulled={false} raycast={() => null}>
        <dodecahedronGeometry args={[0.6, 0]} />
        <meshLambertMaterial color="#cdf3ff" emissive="#5fd0ff" emissiveIntensity={0.35} transparent opacity={0.45} flatShading depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={bars} args={[undefined, undefined, MAX * 2]} count={0} frustumCulled={false} renderOrder={10} raycast={() => null}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial depthTest={false} transparent opacity={0.94} />
      </instancedMesh>
      <instancedMesh ref={pops} args={[undefined, undefined, POPS]} count={0} frustumCulled={false} renderOrder={11} raycast={() => null}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={strongText()} depthTest={false} transparent toneMapped={false} />
      </instancedMesh>
    </group>
  );
}
