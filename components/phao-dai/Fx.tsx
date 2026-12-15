"use client";
/**
 * Hiệu ứng trận đánh (PLAN-do-hoa-moi GĐ 3c): đạn đá vòng cung, nổ, tia sét, gai băng, thiên thạch, mảnh vỡ, khói, vết cháy, cột sáng
 * nâng cấp, pháo hoa. Chỉ đọc Controller (g.shots, g.meteors, ctrl.fx); không ảnh hưởng luật chơi.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { isBoss, SKILLS, type EnemyKind } from "@/lib/phao-dai/config";
import { createRng } from "@/lib/world/rng";
import type { MapDef } from "@/lib/phao-dai/map";
import type { Controller } from "./controller";
import { decorPlacements, torchSpots } from "./decor";
import { towerMuzzle } from "./tower-spec";
import { outlineMaterial, smoothNormals } from "./outline";
import { CELL, SpriteLayer, type Cell } from "./sprites";

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _e = new THREE.Euler();
const _up = new THREE.Vector3(0, 1, 0);

const C = (h: string) => new THREE.Color(h);
const COL = {
  white: C("#ffffff"),
  yellow: C("#ffe27a"),
  orange: C("#ff9a2e"),
  fire: C("#ff5a1a"),
  red: C("#ff3344"),
  violet: C("#b06bff"),
  lilac: C("#e3c8ff"),
  deep: C("#6d28d9"),
  ice: C("#9fe8ff"),
  iceWhite: C("#e8fbff"),
  gold: C("#ffd34d"),
  dust: C("#e8d3a6"),
  dirt: C("#a87b4f"),
  smoke: C("#d9dbe4"),
  dark: C("#5b5468"),
  scorch: C("#3a2418"),
  cyan: C("#6fe6ff"),
};

/** Khói + mảnh văng khi hạ từng loại quái */
const KILL: Record<EnemyKind, { puff: THREE.Color; rock?: THREE.Color }> = {
  wolf: { puff: C("#9a8cf0") },
  golem: { puff: COL.smoke, rock: C("#8f9bab") },
  bat: { puff: C("#d77ad0") },
  boar: { puff: C("#b58a6a"), rock: C("#8a6a4a") },
  shroom: { puff: C("#b9f07a") },
  treant: { puff: C("#a9c18a"), rock: C("#7a5a3c") },
  wisp: { puff: C("#8ff5ff") },
  stag: { puff: C("#bfe9ff"), rock: C("#8fd9ff") },
  imp: { puff: C("#ff8a4a") },
  beetle: { puff: COL.dark, rock: C("#4d4048") },
  crow: { puff: C("#ff9a5a") },
  lavaGolem: { puff: COL.dark, rock: C("#6b5f5a") },
};
/** Tàn bay quanh trùm */
const AURA: Partial<Record<EnemyKind, [THREE.Color, THREE.Color]>> = {
  boar: [C("#e8c07a"), C("#b8e07a")],
  stag: [C("#9ff3ff"), C("#e4fbff")],
  lavaGolem: [COL.orange, COL.fire],
};
const POISON = [C("#8dff4a"), C("#c8ff7a"), C("#4fbf3a")];

/** Lửa đuốc và khói núi lửa: cố định theo bản đồ */
function ambient(map: MapDef, high: boolean) {
  const place = decorPlacements(map);
  return {
    torches: torchSpots(map),
    smoke: [
      ...(place.get("volcano") ?? []).map((m) => ({ ...m, top: 2.3 * m.s, size: 1.5, col: C("#c99aa0") })),
      ...(high ? (place.get("vent") ?? []).slice(0, 4) : []).map((m) => ({ ...m, top: 0.4 * m.s, size: 0.5, col: C("#f0b8a0") })),
    ],
    gates: map.paths.map((p) => p[0]),
  };
}

/** Một tấm khói / chớp đang bay */
interface Bit {
  live: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  grav: number;
  drag: number;
  age: number;
  life: number;
  from: number;
  to: number;
  alpha: number;
  rot: number;
  vr: number;
  add: number;
  cell: number;
  stretch: number;
  col: THREE.Color;
  flat: boolean;
}

/** Mảnh vỡ là khối thật: nảy trên đất */
type SolidKind = "rock" | "coin" | "ice";
const SOLIDS: SolidKind[] = ["rock", "coin", "ice"];
interface Solid {
  live: boolean;
  kind: SolidKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  spin: number;
  ax: number;
  col: THREE.Color;
}

/** Nhiễu cố định theo (hạt giống, chỉ số) cho tia sét gấp khúc */
const jitter = (a: number, i: number) => {
  const s = Math.sin(a * 912.7 + i * 78.233) * 43758.5453;
  return s - Math.floor(s) - 0.5;
};

const MAX_SOLID = 90;
const MAX_BOLT = 220;

export function Fx({ ctrl, high }: { ctrl: Controller; high: boolean }) {
  const rng = useMemo(() => createRng(99), []);
  /** máy yếu: ít hạt hơn, không bớt loại hiệu ứng nào */
  const dense = high ? 1 : 0.5;
  const sky = useMemo(() => new SpriteLayer(high ? 520 : 240), [high]);
  const floor = useMemo(() => new SpriteLayer(high ? 120 : 70, true), [high]);
  useEffect(
    () => () => {
      sky.dispose();
      floor.dispose();
    },
    [sky, floor],
  );
  const pools = useRef<{ bits: Bit[]; next: number; solids: Solid[]; nextSolid: number } | null>(null);
  const seen = useRef(ctrl.fxSeq);
  /** điểm bắn của từng viên đạn (để vẽ vòng cung) */
  const shots = useRef(new Map<number, { sx: number; sz: number; sy: number; trail: number; seen: number }>());
  const trail = useRef(0);
  const gateGlow = useMemo(() => C({ mist: "#7ff5e6", lava: "#ff8a3a" }[ctrl.game.map.id] ?? "#c58aff"), [ctrl]);
  const still = useMemo(() => ambient(ctrl.game.map, high), [ctrl, high]);
  const arrows = useRef<THREE.InstancedMesh>(null);
  const flasks = useRef<THREE.InstancedMesh>(null);
  const glare = useRef({ until: 0, n: 0 });
  const party = useRef({ until: 0, next: 0 });
  const solidRefs = useRef<Partial<Record<SolidKind, THREE.InstancedMesh | null>>>({});
  const ball = useRef<THREE.InstancedMesh>(null);
  const ballLine = useRef<THREE.InstancedMesh>(null);
  const spikes = useRef<THREE.InstancedMesh>(null);
  const core = useRef<THREE.InstancedMesh>(null);
  const halo = useRef<THREE.InstancedMesh>(null);

  const geos = useMemo(() => {
    const rock = new THREE.DodecahedronGeometry(1, 0);
    return {
      rock,
      rockLine: smoothNormals(rock),
      solid: { rock: new THREE.DodecahedronGeometry(1, 0), coin: new THREE.CylinderGeometry(1, 1, 0.3, 12), ice: new THREE.OctahedronGeometry(1, 0) } as Record<SolidKind, THREE.BufferGeometry>,
      spike: new THREE.ConeGeometry(0.16, 1, 5).translate(0, 0.5, 0),
      bolt: new THREE.CylinderGeometry(1, 1, 1, 5, 1, true),
      // mũi tên dọc trục +z: thân gỗ, đầu nhọn, đuôi lông
      arrow: mergeGeometries([new THREE.CylinderGeometry(0.022, 0.022, 0.56, 5).rotateX(Math.PI / 2), new THREE.ConeGeometry(0.07, 0.2, 5).rotateX(Math.PI / 2).translate(0, 0, 0.36), new THREE.BoxGeometry(0.16, 0.012, 0.16).translate(0, 0, -0.24), new THREE.BoxGeometry(0.012, 0.16, 0.16).translate(0, 0, -0.24)]),
      flask: mergeGeometries([new THREE.SphereGeometry(0.15, 9, 7), new THREE.CylinderGeometry(0.05, 0.06, 0.14, 7).translate(0, 0.18, 0), new THREE.CylinderGeometry(0.075, 0.075, 0.04, 7).translate(0, 0.26, 0)]),
    };
  }, []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const now = ctrl.clock;
    const g = ctrl.game;
    const rnd = () => rng.next();
    const P = (pools.current ??= {
      bits: Array.from({ length: 600 }, () => ({ live: false, col: new THREE.Color() }) as Bit),
      next: 0,
      solids: Array.from({ length: MAX_SOLID }, () => ({ live: false, col: new THREE.Color() }) as Solid),
      nextSolid: 0,
    });

    const bit = (cell: Cell, x: number, y: number, z: number, col: THREE.Color, o: Partial<Omit<Bit, "col" | "cell" | "x" | "y" | "z">> & { life: number; from: number; to: number }) => {
      const b = P.bits[P.next];
      P.next = (P.next + 1) % P.bits.length;
      Object.assign(b, { live: true, x, y, z, vx: 0, vy: 0, vz: 0, grav: 0, drag: 0, age: 0, alpha: 1, rot: 0, vr: 0, add: 0, stretch: 1, flat: false }, o);
      b.cell = CELL[cell];
      b.col.copy(col);
    };
    /** Chùm khói toả ra rồi chậm lại */
    const puffs = (x: number, y: number, z: number, n: number, col: THREE.Color, speed: number, size: number, life: number, up = 0.6) => {
      for (let i = 0, c = Math.max(1, Math.round(n * dense)); i < c; i++) {
        const a = rnd() * 6.283;
        const v = speed * (0.4 + rnd() * 0.8);
        bit("puff", x + Math.cos(a) * 0.1, y, z + Math.sin(a) * 0.1, col, { vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: up * (0.5 + rnd()), drag: 3.2, life: life * (0.7 + rnd() * 0.6), from: size * (0.45 + rnd() * 0.3), to: size * (0.9 + rnd() * 0.5), alpha: 0.92, rot: rnd() * 6.283, vr: (rnd() - 0.5) * 1.5 });
      }
    };
    const sparks = (x: number, y: number, z: number, n: number, cols: THREE.Color[], speed: number, size: number, life: number, grav = -7) => {
      for (let i = 0, c = Math.max(1, Math.round(n * dense)); i < c; i++) {
        const a = rnd() * 6.283;
        const v = speed * (0.4 + rnd() * 0.8);
        bit("spark", x, y, z, cols[Math.floor(rnd() * cols.length)], { vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: speed * (0.4 + rnd() * 0.9), grav, life: life * (0.6 + rnd() * 0.6), from: size * (0.7 + rnd() * 0.6), to: 0, add: 0.85, rot: rnd() * 3, vr: (rnd() - 0.5) * 8 });
      }
    };
    const flash = (x: number, y: number, z: number, size: number, col: THREE.Color, life = 0.2) => {
      // nhiều chớp chồng nhau (trận đông, ×2) cộng sáng thành trắng xoá: chỉ giữ vài chớp cùng lúc
      if (now > glare.current.until) glare.current = { until: now + 0.15, n: 0 };
      if (++glare.current.n > 7) return;
      bit("glow", x, y, z, col, { life, from: size * 1.2, to: size * 1.7, add: 1, alpha: 0.9 });
      bit("star", x, y, z, COL.white, { life: life * 0.75, from: size * 0.55, to: size * 1.05, add: 0.6, rot: rnd() * 3 });
    };
    const ring = (x: number, z: number, r: number, col: THREE.Color, life = 0.35, add = 0.7) => bit("ring", x, 0.09, z, col, { flat: true, life, from: r * 0.5, to: r * 2.3, add, alpha: 0.95 });
    const mark = (cell: Cell, x: number, z: number, size: number, col: THREE.Color, life: number, alpha: number, add = 0) => bit(cell, x, 0.045 + rnd() * 0.02, z, col, { flat: true, life, from: size, to: size, alpha, rot: rnd() * 6.283, add });
    const solid = (kind: SolidKind, x: number, y: number, z: number, n: number, speed: number, size: number, col: THREE.Color, life = 0.9) => {
      for (let i = 0, c = Math.max(1, Math.round(n * (high ? 1 : 0.6))); i < c; i++) {
        const o = P.solids[P.nextSolid];
        P.nextSolid = (P.nextSolid + 1) % MAX_SOLID;
        const a = rnd() * 6.283;
        const v = speed * (0.35 + rnd() * 0.8);
        Object.assign(o, { live: true, kind, x, y, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: speed * (0.8 + rnd() * 0.8), age: 0, life: life * (0.8 + rnd() * 0.5), size: size * (0.65 + rnd() * 0.7), spin: (rnd() - 0.5) * 18, ax: rnd() * 6.283 });
        o.col.copy(col).multiplyScalar(0.85 + rnd() * 0.3);
      }
    };
    const burst = (x: number, y: number, z: number, n: number, col: THREE.Color) => {
      for (let i = 0, c = Math.round(n * dense); i < c; i++) {
        const u = rnd() * 2 - 1;
        const a = rnd() * 6.283;
        const k = Math.sqrt(1 - u * u);
        const v = 6.4 * (i % 3 ? 0.9 + rnd() * 0.2 : 0.5);
        bit("spark", x, y, z, rnd() < 0.2 ? COL.white : col, { vx: Math.cos(a) * k * v, vy: u * v + 0.6, vz: Math.sin(a) * k * v, drag: 2, grav: -2.2, life: 1.3 + rnd() * 0.6, from: 0.95, to: 0.34, add: 0.75, rot: a, vr: 3 });
      }
      flash(x, y, z, 2.4, col, 0.22);
      bit("glow", x, y, z, col, { life: 0.8, from: 2, to: 6.5, alpha: 0.5, add: 0.8 });
    };

    const tower = (id: number) => g.towers.find((t) => t.id === id);
    const topOf = (id: number) => {
      const t = tower(id);
      const p = t ? g.map.pads[t.pad] : g.map.core;
      return { x: p.x, y: (t ? towerMuzzle(t.kind, t.level) : 2) + 0.35, z: p.z, aim: t?.aim ?? 0, level: t?.level ?? 0 };
    };

    // ── sự kiện mới ──
    // dồn quá nhiều sự kiện vào một khung hình (thẻ trình duyệt ngủ dậy, test tua nhanh): chỉ vẽ phần cuối, khỏi trắng màn hình
    const from = Math.max(seen.current, ctrl.fxSeq - 30);
    for (const f of ctrl.fx) {
      if (f.seq <= from) continue;
      const e = f.ev;
      switch (e.type) {
        case "fire": {
          const t = topOf(e.tower);
          if (e.kind === "cannon") {
            const x = t.x + Math.sin(t.aim) * 0.45;
            const z = t.z + Math.cos(t.aim) * 0.45;
            puffs(x, t.y, z, 4, COL.smoke, 1.1, 0.62, 0.5, 0.5);
            bit("glow", x, t.y, z, COL.orange, { life: 0.12, from: 1.1, to: 1.4, add: 1, alpha: 0.8 });
          } else if (e.kind === "archer") {
            const x = t.x + Math.sin(t.aim) * 0.6;
            const z = t.z + Math.cos(t.aim) * 0.6;
            bit("star", x, t.y - 0.2, z, COL.gold, { life: 0.1, from: 0.35, to: 0.6, add: 0.5, rot: rnd() * 3 });
          } else if (e.kind === "alchemy") {
            puffs(t.x, t.y - 0.2, t.z, 3, POISON[1], 0.7, 0.5, 0.6, 1.2);
          } else {
            const col = e.kind === "tesla" ? COL.violet : COL.ice;
            bit("glow", t.x, t.y, t.z, col, { life: 0.2, from: 1.1, to: 1.9, add: 1, alpha: 0.85 });
            bit("ring", t.x, t.y, t.z, col, { life: 0.22, from: 0.3, to: 1.2, add: 0.8 });
          }
          break;
        }
        case "boom":
          flash(e.x, 0.5, e.z, e.r * 1.9, COL.orange);
          ring(e.x, e.z, e.r, COL.yellow);
          puffs(e.x, 0.25, e.z, 7, COL.dust, 2.6, 0.95, 0.65, 1.1);
          puffs(e.x, 0.5, e.z, 2, COL.dark, 0.5, 0.9, 0.7, 1.6);
          solid("rock", e.x, 0.3, e.z, 6, 3.2, 0.1, COL.dirt);
          sparks(e.x, 0.4, e.z, 5, [COL.yellow, COL.orange], 3.4, 0.4, 0.45);
          mark("scorch", e.x, e.z, e.r * 1.7, COL.scorch, 3.2, 0.5);
          break;
        case "splat": {
          // bình vỡ: tia nước xanh toé lên, vũng độc do g.puddles vẽ
          ring(e.x, e.z, e.r, POISON[0], 0.35);
          puffs(e.x, 0.25, e.z, 6, POISON[1], 1.8, 0.75, 0.7, 1.2);
          sparks(e.x, 0.3, e.z, 8, POISON, 2.6, 0.34, 0.5);
          break;
        }
        case "slash":
          if (e.by === "enemy" && e.boss) {
            ring(e.x, e.z, 0.9, COL.yellow, 0.3);
            puffs(e.x, 0.15, e.z, 5, COL.dust, 2, 0.8, 0.5, 0.8);
            solid("rock", e.x, 0.2, e.z, 3, 2.6, 0.09, COL.dirt);
          }
          bit("star", e.x + (rnd() - 0.5) * 0.3, 0.6 + rnd() * 0.3, e.z + (rnd() - 0.5) * 0.3, e.by === "soldier" ? COL.white : COL.orange, { life: 0.13, from: 0.3, to: 0.7, add: 0.5, rot: rnd() * 3 });
          break;
        case "soldierDown":
          puffs(e.x, 0.3, e.z, 5, COL.smoke, 1.3, 0.7, 0.6, 0.9);
          break;
        case "zap":
          for (const p of e.points.slice(1)) {
            flash(p.x, 0.75, p.z, 0.95, COL.violet, 0.16);
            sparks(p.x, 0.7, p.z, 4, [COL.lilac, COL.yellow, COL.white], 3, 0.36, 0.3);
            ring(p.x, p.z, 0.5, COL.violet, 0.25);
          }
          break;
        case "frost":
          ring(e.x, e.z, 0.7, COL.ice, 0.35);
          puffs(e.x, 0.4, e.z, 4, COL.iceWhite, 1.4, 0.6, 0.55, 0.5);
          solid("ice", e.x, 0.5, e.z, 4, 2.4, 0.08, COL.ice, 0.6);
          mark("frost", e.x, e.z, 1.5, COL.iceWhite, 1.7, 0.75);
          break;
        case "kill": {
          const boss = isBoss(e.kind);
          flash(e.x, boss ? 1.4 : 0.7, e.z, boss ? 4 : 1.1, boss ? (AURA[e.kind]?.[1] ?? COL.fire) : COL.white, boss ? 0.4 : 0.16);
          puffs(e.x, 0.5, e.z, boss ? 18 : 5, KILL[e.kind].puff, boss ? 3 : 1.5, boss ? 1.5 : 0.7, boss ? 1 : 0.55, 1);
          // golem vỡ đá, sói và dơi tan thành khói tím lấp lánh
          if (KILL[e.kind].rock) solid("rock", e.x, 0.7, e.z, boss ? 16 : 6, boss ? 5 : 3, boss ? 0.28 : 0.15, KILL[e.kind].rock!, boss ? 1.6 : 1);
          else sparks(e.x, 0.6, e.z, 6, [COL.lilac, KILL[e.kind].puff, COL.white], 2.6, 0.34, 0.5);
          solid("coin", e.x, 0.6, e.z, boss ? 14 : 2, boss ? 4.4 : 2.2, 0.13, COL.gold, boss ? 1.5 : 0.9);
          if (boss) {
            ring(e.x, e.z, 3, COL.orange, 0.6);
            ring(e.x, e.z, 1.8, COL.yellow, 0.45);
            mark("scorch", e.x, e.z, 3.4, COL.scorch, 6, 0.6);
          }
          break;
        }
        case "meteor":
          flash(e.x, 0.8, e.z, e.r * 2.6, COL.orange, 0.32);
          ring(e.x, e.z, e.r * 1.5, COL.yellow, 0.45);
          ring(e.x, e.z, e.r, COL.fire, 0.6);
          puffs(e.x, 0.3, e.z, 12, COL.dust, 4, 1.5, 0.9, 1.3);
          puffs(e.x, 0.7, e.z, 6, COL.dark, 1.2, 1.7, 1.2, 2.2);
          solid("rock", e.x, 0.4, e.z, 12, 5, 0.17, COL.dirt, 1.2);
          sparks(e.x, 0.6, e.z, 12, [COL.yellow, COL.orange, COL.fire], 5.5, 0.5, 0.7);
          mark("scorch", e.x, e.z, e.r * 2.3, COL.scorch, 6.5, 0.72);
          mark("glow", e.x, e.z, e.r * 1.5, COL.fire, 2.6, 0.85, 1);
          for (let i = 0; i < Math.round(8 * dense); i++) {
            const a = rnd() * 6.283;
            const r = rnd() * e.r * 0.8;
            bit("flame", e.x + Math.cos(a) * r, 0.35, e.z + Math.sin(a) * r, rnd() < 0.5 ? COL.orange : COL.fire, { life: 0.8 + rnd() * 0.9, from: 0.65, to: 0.15, vy: 0.35, add: 0.5 });
          }
          break;
        case "freeze": {
          const c = g.map.core;
          ring(c.x, c.z, 4, COL.ice, 0.4);
          // sóng sương lạnh quét từ lâu đài ra tới mép đảo rồi tắt (không tràn ra ngoài trời)
          for (let i = 0, n = high ? 64 : 36; i < n; i++) {
            const a = ((i + rnd() * 0.6) / n) * 6.283;
            const [dx, dz] = [Math.cos(a), Math.sin(a)];
            const toEdge = Math.min((g.map.width / 2 - 0.5 - Math.sign(dx) * c.x) / Math.max(0.001, Math.abs(dx)), (g.map.depth / 2 - 0.5 - Math.sign(dz) * c.z) / Math.max(0.001, Math.abs(dz)));
            if (toEdge < 1.5) continue;
            const v = 24 * (0.9 + rnd() * 0.2);
            bit("puff", c.x, 0.35, c.z, i % 3 ? COL.iceWhite : COL.ice, { vx: dx * v, vz: dz * v, life: toEdge / v, from: 0.7, to: 1.1 + toEdge * 0.1, alpha: 0.8, rot: rnd() * 6 });
            mark("frost", c.x + dx * toEdge * (0.15 + rnd() * 0.75), c.z + dz * toEdge * (0.15 + rnd() * 0.75), 1.1 + rnd() * 0.8, COL.iceWhite, 2.4, 0.6);
          }
          flash(c.x, 2, c.z, 4, COL.ice, 0.4);
          for (const en of g.enemies) {
            puffs(en.x, 0.5, en.z, 3, COL.iceWhite, 1.5, 0.75, 0.7, 0.6);
            sparks(en.x, 0.9, en.z, 3, [COL.white, COL.ice], 2, 0.4, 0.8, -1);
            mark("frost", en.x, en.z, 1.8, COL.iceWhite, 3, 0.8);
          }
          break;
        }
        case "build":
          for (let i = 0; i < Math.round(14 * (high ? 1 : 0.6)); i++) {
            const a = (i / 14) * 6.283;
            bit("puff", e.x + Math.cos(a) * 0.7, 0.2, e.z + Math.sin(a) * 0.7, COL.dust, { vx: Math.cos(a) * 2.4, vz: Math.sin(a) * 2.4, vy: 0.5, drag: 3.5, life: 0.6 + rnd() * 0.25, from: 0.5, to: 1.05, alpha: 0.95, rot: rnd() * 6 });
          }
          ring(e.x, e.z, 1.3, COL.white, 0.4);
          sparks(e.x, 1.2, e.z, 8, [COL.gold, COL.white], 2.6, 0.45, 0.6);
          break;
        case "upgrade":
          ring(e.x, e.z, 1.5, COL.gold, 0.5);
          ring(e.x, e.z, 1, COL.white, 0.7);
          flash(e.x, 1.6, e.z, 2.6, COL.gold, 0.3);
          for (let i = 0; i < Math.round(22 * dense); i++) {
            const a = rnd() * 6.283;
            const r = 0.45 + rnd() * 0.55;
            bit("spark", e.x + Math.cos(a) * r, 0.2 + rnd() * 0.8, e.z + Math.sin(a) * r, i % 3 ? COL.gold : COL.white, { vy: 1.8 + rnd() * 2, life: 0.8 + rnd() * 0.6, from: 0.45, to: 0.05, add: 0.8, rot: rnd() * 3, vr: 4 });
          }
          break;
        case "waveStart": {
          for (const a of still.gates) {
            flash(a.x + 0.5, 1, a.z, 2.6, COL.violet, 0.4);
            puffs(a.x + 0.6, 0.6, a.z, 9, COL.deep, 2.2, 1.1, 0.8, 0.8);
            sparks(a.x + 0.5, 1, a.z, 12, [COL.violet, COL.lilac], 3, 0.45, 0.8, -2);
          }
          break;
        }
        case "leak": {
          const c = g.map.core;
          flash(c.x, 2.1, c.z, 2.8, COL.red, 0.35);
          solid("ice", c.x, 2.1, c.z, 8, 3.2, 0.12, COL.cyan, 1);
          sparks(c.x, 2.1, c.z, 8, [COL.red, COL.cyan], 3.4, 0.45, 0.6);
          break;
        }
        case "won":
          party.current = { until: now + 7, next: now };
          break;
        case "lost": {
          const c = g.map.core;
          flash(c.x, 2.1, c.z, 6, COL.cyan, 0.6);
          ring(c.x, c.z, 4, COL.cyan, 0.8);
          solid("ice", c.x, 2.1, c.z, 34, 5.5, 0.26, COL.cyan, 2);
          puffs(c.x, 1, c.z, 14, COL.dark, 2.4, 1.6, 1.4, 1.4);
          break;
        }
      }
    }
    seen.current = ctrl.fxSeq;

    // ── pháo hoa khi thắng ──
    if (now < party.current.until && now >= party.current.next) {
      const c = g.map.core;
      const cols = [COL.gold, COL.cyan, COL.red, COL.violet, COL.orange, C("#8dff7a")];
      burst(c.x - 9 + rnd() * 16, 3.5 + rnd() * 5, c.z - 8 + rnd() * 14, 40, cols[Math.floor(rnd() * cols.length)]);
      party.current.next = now + 0.28 + rnd() * 0.25;
    }

    // ── vệt khói theo đạn / thiên thạch / trùm (nhịp cố định, không theo số khung hình) ──
    trail.current += dt;
    const puffNow = trail.current > (high ? 0.035 : 0.07);
    if (puffNow) trail.current = 0;

    // ── đạn: đá bay vòng cung, mũi tên bay thẳng, bình độc ném cao ──
    let nb = 0;
    let na = 0;
    let nf = 0;
    for (const s of g.shots) {
      let o = shots.current.get(s.id);
      if (!o) {
        const t = g.towers.find((x) => x.id === s.tower);
        o = { sx: s.sx, sz: s.sz, sy: t ? towerMuzzle(t.kind, t.level) + 0.3 : 2, trail: 0, seen: now };
        shots.current.set(s.id, o);
      }
      o.seen = now;
      const done = Math.hypot(s.x - o.sx, s.z - o.sz);
      const left = Math.hypot(s.tx - s.x, s.tz - s.z);
      const k = Math.min(1, done / Math.max(0.01, done + left));
      const arc = s.kind === "ball" ? 3 : s.kind === "flask" ? 5 : 0.7;
      const end = s.kind === "flask" ? 0.1 : 0.55;
      const y = o.sy + (end - o.sy) * k + arc * k * (1 - k);
      if (s.kind === "arrow") {
        if (na < 64 && arrows.current) {
          const slope = (end - o.sy + arc * (1 - 2 * k)) / Math.max(0.5, done + left);
          _q.setFromEuler(_e.set(-Math.atan(slope), Math.atan2(s.tx - o.sx, s.tz - o.sz), 0, "YXZ"));
          arrows.current.setMatrixAt(na++, _m.compose(_p.set(s.x, y, s.z), _q, _s.setScalar(1.25)));
        }
        if (puffNow) bit("glow", s.x, y, s.z, COL.white, { life: 0.16, from: 0.26, to: 0.05, alpha: 0.5, add: 0.6 });
        continue;
      }
      if (s.kind === "flask") {
        if (nf < 32 && flasks.current) flasks.current.setMatrixAt(nf++, _m.compose(_p.set(s.x, y, s.z), _q.setFromEuler(_e.set(now * 9 + s.id, 0, now * 5)), _s.setScalar(1.2)));
        if (puffNow) bit("puff", s.x, y, s.z, POISON[1], { life: 0.4, from: 0.26, to: 0.1, alpha: 0.7, rot: rnd() * 6 });
        continue;
      }
      if (nb < 64 && ball.current && ballLine.current) {
        _m.compose(_p.set(s.x, y, s.z), _q.setFromEuler(_e.set(now * 11 + s.id, now * 7, 0)), _s.setScalar(0.2));
        ball.current.setMatrixAt(nb, _m);
        ballLine.current.setMatrixAt(nb++, _m);
      }
      if (puffNow) bit("puff", s.x, y, s.z, COL.smoke, { life: 0.38, from: 0.34, to: 0.12, alpha: 0.8, rot: rnd() * 6 });
    }
    for (const [id, o] of shots.current) if (now - o.seen > 0.5) shots.current.delete(id);

    // ── thiên thạch: vòng báo trên đất, rồi khối đá cháy lao xuống ──
    sky.begin();
    floor.begin();
    // ── lửa đuốc, quầng cổng quái, khói núi lửa ──
    still.torches.forEach((s, i) => {
      const t = now * 9 + i * 2.1;
      const k = 1 + Math.sin(t) * 0.12 + Math.sin(t * 2.3) * 0.08;
      sky.put(s.x, 1.08, s.z, 1.1 * k, COL.orange, 0.5, CELL.glow, 0, 1);
      sky.put(s.x, 1.1, s.z, 0.46 * k, COL.orange, 0.95, CELL.flame, Math.sin(t * 0.7) * 0.12, 0.35, 1.25 + Math.sin(t * 1.7) * 0.12);
      sky.put(s.x, 1.05, s.z, 0.26 * k, COL.yellow, 1, CELL.flame, 0, 0.5, 1.2);
    });
    for (const a of still.gates) {
      floor.put(a.x + 0.9, 0.06, a.z, 3.2, gateGlow, 0.55, CELL.glow, 0, 0.6);
      sky.put(a.x + 0.5, 0.95, a.z, 3 + Math.sin(now * 2) * 0.2, gateGlow, 0.3, CELL.glow, 0, 1);
    }
    for (const s of still.smoke)
      for (let i = 0; i < 4; i++) {
        const k = (now * 0.14 + i / 4 + s.tone) % 1;
        sky.put(s.x + k * k * s.size * 1.2, s.top + k * s.size * 2.4, s.z - k * s.size * 0.5, s.size * (0.4 + k), s.col, Math.min(1, k * 6) * (1 - k) * 0.6, CELL.puff, i * 2 + k);
      }
    // ── vũng độc: mặt nước xanh sủi bọt ──
    for (const p of g.puddles) {
      const left = p.until - g.t;
      const k = Math.min(1, left / 0.5);
      floor.put(p.x, 0.05, p.z, p.r * 2.5 * (0.9 + k * 0.1), POISON[2], 0.85 * k, CELL.scorch, p.id, 0);
      floor.put(p.x, 0.06, p.z, p.r * 2.05, POISON[0], 0.8 * k, CELL.scorch, p.id * 2 + now * 0.15, 0.15);
      floor.put(p.x, 0.065, p.z, p.r * 2.2, POISON[1], (0.3 + Math.sin(now * 5 + p.id) * 0.1) * k, CELL.glow, 0, 0.8);
      if (puffNow && rnd() < 0.5) {
        const a = rnd() * 6.283;
        const d = Math.sqrt(rnd()) * p.r * 0.85;
        bit("ring", p.x + Math.cos(a) * d, 0.12, p.z + Math.sin(a) * d, POISON[1], { life: 0.5, from: 0.08, to: 0.3, vy: 0.5, add: 0.3 });
      }
    }
    const FALL = 0.5;
    for (const m of g.meteors) {
      const left = m.at - g.t;
      const pulse = 1 + Math.sin(now * 14) * 0.07;
      const R = SKILLS.meteor.radius * 2;
      floor.put(m.x, 0.08, m.z, R * pulse * 1.08, COL.fire, 0.95, CELL.ring, 0, 0.5);
      floor.put(m.x, 0.07, m.z, R * 0.9, COL.orange, 0.4, CELL.glow, 0, 1);
      if (left < FALL) {
        const k = 1 - left / FALL;
        const x = m.x - 4 * (1 - k);
        const y = 0.4 + 11 * (1 - k);
        const z = m.z - 3 * (1 - k);
        if (nb < 64 && ball.current && ballLine.current) {
          _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(now * 9, now * 6, 0)), _s.setScalar(0.5));
          ball.current.setMatrixAt(nb, _m);
          ballLine.current.setMatrixAt(nb++, _m);
        }
        sky.put(x, y, z, 3.2, COL.fire, 0.95, CELL.glow, 0, 1);
        sky.put(x, y, z, 1.9, COL.yellow, 0.8, CELL.glow, 0, 1);
        for (let i = 0; i < 2; i++) bit("flame", x - 0.2 * i, y + 0.3 * i, z, i ? COL.orange : COL.yellow, { life: 0.34, from: 1.2, to: 0.2, add: 0.6, rot: rnd() - 0.5 });
        if (puffNow) puffs(x, y + 0.3, z, 2, COL.dark, 0.4, 1, 0.7, 0.4);
      }
    }
    // trùm: tàn bay quanh người + bụi theo bước chân
    for (const en of g.enemies) {
      const aura = puffNow && AURA[en.kind];
      if (!aura) continue;
      if (rnd() < 0.55) bit("spark", en.x + (rnd() - 0.5) * 1.6, 0.4 + rnd() * 2.2, en.z + (rnd() - 0.5) * 1.6, aura[rnd() < 0.5 ? 0 : 1], { vy: 1.2 + rnd(), life: 0.9, from: 0.34, to: 0, add: 0.9 });
      if (rnd() < 0.2 && en.frozenUntil <= g.t && !en.held) puffs(en.x, 0.15, en.z, 1, COL.dust, 1, 0.8, 0.6, 0.4);
    }

    // ── tia sét, mũi băng, gai băng, cột sáng: tính thẳng theo tuổi của sự kiện ──
    let nz = 0;
    let ns = 0;
    const seg = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, w: number) => {
      if (nz >= MAX_BOLT || !core.current || !halo.current) return;
      _a.set(x1, y1, z1);
      _b.set(x2, y2, z2);
      const len = _a.distanceTo(_b);
      if (len < 1e-3) return;
      _q.setFromUnitVectors(_up, _d.subVectors(_b, _a).divideScalar(len));
      _a.add(_b).multiplyScalar(0.5);
      core.current.setMatrixAt(nz, _m.compose(_a, _q, _s.set(0.035 * w, len * 1.04, 0.035 * w)));
      halo.current.setMatrixAt(nz++, _m.compose(_a, _q, _s.set(0.11 * w, len * 1.04, 0.11 * w)));
    };
    const spike = (x: number, y: number, z: number, h: number, w: number, tilt: number, yaw: number) => {
      if (ns < 160 && spikes.current) spikes.current.setMatrixAt(ns++, _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(tilt, yaw, 0, "YXZ")), _s.set(w, h, w)));
    };
    let bolts = 0;
    for (const f of ctrl.fx) {
      const age = now - f.at;
      const e = f.ev;
      if (e.type === "zap" && age < 0.2 && ++bolts <= 24) {
        const t = topOf(e.from);
        const flick = f.at + Math.floor(age / 0.045) * 1.7;
        const w = (1 - age / 0.2) * (1 + t.level * 0.3);
        for (let i = 1; i < e.points.length; i++) {
          const a = i === 1 ? t : { x: e.points[i - 1].x, y: 0.75, z: e.points[i - 1].z };
          const b = e.points[i];
          const N = 6;
          let px = a.x;
          let py = a.y;
          let pz = a.z;
          for (let s = 1; s <= N; s++) {
            const k = s / N;
            const j = s < N ? 0.55 : 0;
            const nx = a.x + (b.x - a.x) * k + jitter(flick, i * 7 + s) * j;
            const ny = a.y + (0.75 - a.y) * k + jitter(flick, i * 11 + s) * j;
            const nzz = a.z + (b.z - a.z) * k + jitter(flick, i * 13 + s) * j;
            seg(px, py, pz, nx, ny, nzz, w);
            // nhánh phụ
            if (s === 2 || s === 4) seg(nx, ny, nzz, nx + jitter(flick, s * 17 + i) * 1.1, ny - 0.15 + jitter(flick, s * 19 + i) * 0.5, nzz + jitter(flick, s * 23 + i) * 1.1, w * 0.5);
            px = nx;
            py = ny;
            pz = nzz;
          }
        }
      } else if (e.type === "frost" && age < 0.75) {
        const t = topOf(e.from);
        if (age < 0.14) {
          // ba mũi băng phóng từ đỉnh tháp
          for (let i = 0; i < 3; i++) {
            const k = Math.min(1, age / 0.14 + i * 0.1 - 0.1);
            if (k < 0) continue;
            const x = t.x + (e.x - t.x) * k;
            const y = t.y + (0.5 - t.y) * k;
            const z = t.z + (e.z - t.z) * k;
            _d.set(e.x - t.x, 0.5 - t.y, e.z - t.z).normalize();
            if (ns < 160 && spikes.current) spikes.current.setMatrixAt(ns++, _m.compose(_p.set(x, y, z), _q.setFromUnitVectors(_up, _d), _s.set(0.8, 0.65, 0.8)));
            sky.put(x, y, z, 0.8, COL.ice, 0.7, CELL.glow, 0, 1);
          }
        } else {
          // gai băng mọc vòng quanh chân quái rồi rút xuống
          const k = (age - 0.14) / 0.61;
          const grow = Math.min(1, k / 0.15) * (k > 0.65 ? 1 - (k - 0.65) / 0.35 : 1);
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * 6.283 + f.at * 5;
            spike(e.x + Math.sin(a) * 0.42, 0, e.z + Math.cos(a) * 0.42, (0.55 + (i % 2) * 0.3) * grow, 1, 0.45, a);
          }
        }
      } else if (e.type === "upgrade" && age < 0.8) {
        const k = age / 0.8;
        const w = Math.sin(Math.min(1, k * 1.15) * Math.PI);
        sky.put(e.x, 2.6, e.z, 1.7 * w, COL.gold, 0.75 * (1 - k * 0.4), CELL.glow, 0, 1, 4.4);
        sky.put(e.x, 2.6, e.z, 0.7 * w, COL.white, 0.8, CELL.glow, 0, 1, 9);
      }
    }
    // quái đang bị Đóng Băng: gai băng quanh chân
    if (g.enemies.length && g.enemies[0].frozenUntil > 0)
      for (const en of g.enemies) {
        if (en.frozenUntil <= g.t) continue;
        const R = isBoss(en.kind) ? 1.1 : 0.5;
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * 6.283 + en.id;
          spike(en.x + Math.sin(a) * R, 0, en.z + Math.cos(a) * R, (0.5 + (i % 2) * 0.35) * (R + 0.5), 1.1, 0.4, a);
        }
      }

    // ── chạy các tấm khói / chớp ──
    for (const b of P.bits) {
      if (!b.live) continue;
      b.age += dt;
      if (b.age >= b.life) {
        b.live = false;
        continue;
      }
      const k = b.age / b.life;
      const slow = Math.exp(-b.drag * dt);
      b.vx *= slow;
      b.vz *= slow;
      b.vy = b.vy * slow + b.grav * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.rot += b.vr * dt;
      if (!b.flat && b.y < 0.08) b.y = 0.08;
      const ease = 1 - (1 - k) * (1 - k);
      const fade = b.flat && b.cell !== CELL.ring ? Math.min(1, (1 - k) * 2.2) : 1 - k * k;
      (b.flat ? floor : sky).put(b.x, b.y, b.z, b.from + (b.to - b.from) * ease, b.col, b.alpha * fade, b.cell, b.rot, b.add, b.stretch);
    }
    // ── mảnh vỡ ──
    const count: Record<SolidKind, number> = { rock: 0, coin: 0, ice: 0 };
    for (const o of P.solids) {
      if (!o.live) continue;
      o.age += dt;
      if (o.age >= o.life) {
        o.live = false;
        continue;
      }
      o.vy -= 13 * dt;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.z += o.vz * dt;
      if (o.y < o.size * 0.6) {
        o.y = o.size * 0.6;
        o.vy = Math.abs(o.vy) > 0.8 ? o.vy * -0.42 : 0;
        o.vx *= 0.62;
        o.vz *= 0.62;
        o.spin *= 0.6;
      }
      const m = solidRefs.current[o.kind];
      if (!m) continue;
      o.ax += o.spin * dt;
      const k = o.age / o.life;
      const s = o.size * (k > 0.75 ? (1 - k) * 4 : 1);
      const i = count[o.kind]++;
      m.setMatrixAt(i, _m.compose(_p.set(o.x, o.y, o.z), _q.setFromEuler(_e.set(o.ax, o.ax * 0.7, 0, "XYZ")), _s.setScalar(Math.max(0.001, s))));
      m.setColorAt(i, o.col);
    }
    for (const k of SOLIDS) {
      const m = solidRefs.current[k];
      if (!m) continue;
      m.count = count[k];
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    for (const [m, n] of [
      [ball.current, nb],
      [ballLine.current, nb],
      [arrows.current, na],
      [flasks.current, nf],
      [spikes.current, ns],
      [core.current, nz],
      [halo.current, nz],
    ] as const) {
      if (!m) continue;
      m.count = n;
      m.visible = n > 0;
      m.instanceMatrix.needsUpdate = true;
    }
    sky.end();
    floor.end();
  });

  return (
    <group>
      <primitive object={floor.mesh} />
      <primitive object={sky.mesh} />
      <instancedMesh ref={ball} args={[geos.rock, undefined, 64]} count={0} frustumCulled={false} castShadow={high}>
        <meshLambertMaterial color="#8d8595" emissive="#ff6a1a" emissiveIntensity={0.18} flatShading />
      </instancedMesh>
      <instancedMesh ref={ballLine} args={[geos.rockLine, outlineMaterial(0.17), 64]} count={0} frustumCulled={false} />
      <instancedMesh ref={arrows} args={[geos.arrow, undefined, 64]} count={0} frustumCulled={false}>
        <meshLambertMaterial color="#f3dcae" emissive="#8a5a20" emissiveIntensity={0.5} flatShading />
      </instancedMesh>
      <instancedMesh ref={flasks} args={[geos.flask, undefined, 32]} count={0} frustumCulled={false}>
        <meshLambertMaterial color="#a8ff5a" emissive="#4fbf2a" emissiveIntensity={0.7} />
      </instancedMesh>
      {SOLIDS.map((k) => (
        <instancedMesh
          key={k}
          ref={(m) => {
            solidRefs.current[k] = m;
          }}
          args={[geos.solid[k], undefined, MAX_SOLID]}
          count={0}
          frustumCulled={false}
        >
          <meshLambertMaterial flatShading emissive={k === "ice" ? "#2aa7e0" : k === "coin" ? "#a86a00" : "#000000"} emissiveIntensity={k === "rock" ? 0 : 0.5} />
        </instancedMesh>
      ))}
      <instancedMesh ref={spikes} args={[geos.spike, undefined, 160]} count={0} frustumCulled={false}>
        <meshLambertMaterial color="#c9f4ff" emissive="#3fb8f0" emissiveIntensity={0.45} flatShading />
      </instancedMesh>
      <instancedMesh ref={halo} args={[geos.bolt, undefined, MAX_BOLT]} count={0} frustumCulled={false} renderOrder={5}>
        <meshBasicMaterial color="#a05cff" transparent opacity={0.5} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={core} args={[geos.bolt, undefined, MAX_BOLT]} count={0} frustumCulled={false} renderOrder={6}>
        <meshBasicMaterial color="#fff8d8" toneMapped={false} />
      </instancedMesh>
    </group>
  );
}
