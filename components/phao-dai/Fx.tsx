"use client";
/**
 * Hiệu ứng trận đánh (PLAN-do-hoa-moi GĐ 3c): chớp nòng pháo, nổ có sóng đất, tia sét, tinh thể băng, vũng độc sủi bọt, thiên thạch, lên
 * cấp, pháo hoa. Chỉ đọc Controller (g.shots, g.meteors, ctrl.fx); không ảnh hưởng luật chơi. Kho hạt ở fx-pool.ts, bảng ảnh ở sprites.ts.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BOSS_SKILLS, bossSkill, ELITE, ENEMIES, isBoss, SKILLS, type EnemyKind } from "@/lib/phao-dai/config";
import { createRng } from "@/lib/world/rng";
import { pointAt, type MapDef } from "@/lib/phao-dai/map";
import { ELITE_SIZE, ENEMY_LOOK, FLY_Y } from "./chars";
import type { Controller } from "./controller";
import { decorPlacements, PONDS, torchSpots } from "./decor";
import { COL, FxPool, MAX_SOLID, SOLIDS, type SolidKind } from "./fx-pool";
import { FISH, fishSpot } from "./Island";
import { towerMuzzle } from "./tower-spec";
import { outlineMaterial, smoothNormals } from "./outline";
import { CELL, SpriteLayer } from "./sprites";
import { TURN } from "./turn";

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _e = new THREE.Euler();
const _up = new THREE.Vector3(0, 1, 0);
const _top = { x: 0, y: 0, z: 0, aim: 0, level: 0 };

const C = (h: string) => new THREE.Color(h);
const BLACK = C("#1c1430");
const C_ROCK = C("#6b5f5a");
const PARTY = [COL.gold, COL.cyan, COL.red, COL.violet, COL.orange, C("#8dff7a")];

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
  beetle: { puff: COL.soot, rock: C("#4d4048") },
  crow: { puff: C("#ff9a5a") },
  lavaGolem: { puff: COL.soot, rock: C("#6b5f5a") },
};
/** Tàn bay quanh trùm */
const AURA: Partial<Record<EnemyKind, [THREE.Color, THREE.Color]>> = {
  boar: [C("#e8c07a"), C("#b8e07a")],
  stag: [C("#9ff3ff"), C("#e4fbff")],
  lavaGolem: [COL.orange, COL.fire],
};
/** Bốn loại vũng, mỗi loại một sắc riêng: [tia toé, bọt / khói, mặt vũng, quầng] */
const POISON = [C("#7dff3a"), C("#c4ff6a"), C("#62d62c"), C("#7dff3a")];
const ACID = [C("#e6ff2e"), C("#f4ff9a"), C("#c9e014"), C("#d8ff1e")];
const FLAME = [C("#ff9a1f"), C("#ffd84a"), C("#e03a08"), C("#ff4d12")];
const GOLDEN = [C("#ffd23a"), C("#fff0a8"), C("#f0a512"), C("#ffb81f")];
const poolInk = (p: { fire?: boolean; loot?: number; weaken?: number }) => (p.fire ? FLAME : p.loot ? GOLDEN : p.weaken ? ACID : POISON);
/** Màu chiêu của trùm: húc đỏ, hồi máu xanh lá, ném đá cam */
const CAST = { charge: C("#ff2f2f"), heal: C("#3dff8e"), hurl: C("#ff7a1a") };
/** Ba màu của Tinh Anh "Tách Bầy", khớp dải màu trên thân (actors.ts) */
const TRIO = [C("#ff3d74"), C("#ffb52e"), C("#35a8ff")];
const WIND_INK = C("#d8f6ff");
const STONE = C("#c9d6ec");
/** Tảng đá lửa Golem ném bay tới tháp trong bấy nhiêu giây (giờ của trận) */
const HURL_FLY = BOSS_SKILLS.lavaGolem.fly;

const frac = (v: number) => v - Math.floor(v);
const HEARTH = C("#f3f0f4");
const FIREFLY = C("#c8ff8a");
const KOI = C("#ff8a2e");
/** Núi lửa phun một đợt mỗi bấy nhiêu giây, kéo dài bấy lâu */
const ERUPT = { every: 17, last: 3.2 };

/** Những thứ cử động sẵn có của cảnh (đuốc, khói, lá rơi, đom đóm): chỗ cố định theo bản đồ, vẽ chung lớp ảnh dán nên không tốn lệnh vẽ */
function ambient(map: MapDef, high: boolean) {
  const place = decorPlacements(map);
  return {
    torches: torchSpots(map),
    pond: PONDS[map.id],
    craters: (place.get("volcano") ?? []).map((m) => ({ ...m, top: 2.2 * m.s })),
    smoke: [
      ...(place.get("volcano") ?? []).map((m) => ({ ...m, top: 2.3 * m.s, size: 1.5, col: C("#c99aa0") })),
      ...(high ? (place.get("vent") ?? []).slice(0, 4) : []).map((m) => ({ ...m, top: 0.4 * m.s, size: 0.5, col: C("#f0b8a0") })),
    ],
    // khói bếp bay lên từ ống khói nhà tranh (hai kiểu nhà xen kẽ, ống khói hai bên khác nhau)
    hearths: (place.get("cottage") ?? []).map((m, i) => {
      const [x, z] = i % 2 ? [-0.47, -0.18] : [0.45, -0.2];
      return { x: m.x + (Math.cos(m.rot) * x + Math.sin(m.rot) * z) * m.s, z: m.z + (Math.cos(m.rot) * z - Math.sin(m.rot) * x) * m.s, top: 1.72 * m.s, tone: m.tone };
    }),
    // lá, cánh hoa rơi dưới những tán cây có màu
    leaves: (["puffPink", "puffGold", "oak", "gnarl"] as const).flatMap((k) => (place.get(k) ?? []).map((m) => ({ x: m.x, z: m.z, tone: m.tone, top: (k === "oak" ? 2.4 : 1.5) * m.s, r: (k === "oak" ? 1.1 : 0.6) * m.s, col: C(k === "puffPink" ? "#ffb3d0" : k === "gnarl" ? "#7fe0c8" : k === "oak" ? "#b4e455" : "#ffb83c") }))).slice(0, high ? 14 : 7),
    // đom đóm của rừng sương
    flies: map.theme.mist
      ? Array.from({ length: high ? 22 : 10 }, (_, i) => ({ x: (frac(i * 0.618 + 0.13) - 0.5) * map.width * 0.96, z: (frac(i * 0.755 + 0.4) - 0.5) * map.depth * 0.96, ph: i * 2.7 }))
      : [],
    // hai nhà đấu nhau thì không có cổng quái
    gates: map.core2 ? [] : map.paths.map((p) => p[0]),
  };
}

/** Nhiễu cố định theo (hạt giống, chỉ số) cho tia sét gấp khúc, tinh thể mọc lệch */
const jitter = (a: number, i: number) => {
  const s = Math.sin(a * 912.7 + i * 78.233) * 43758.5453;
  return s - Math.floor(s) - 0.5;
};
/** Vọt quá đà một chút rồi về 1 */
const pop = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2);

const MAX_BOLT = 260;
const MAX_SPIKE = 200;
/** Mũi băng bay bấy lâu thì tới nơi, tinh thể vỡ lúc SHATTER */
const FROST_FLY = 0.13;
const SHATTER = 0.82;

/** Tinh thể sáu cạnh, gốc đậm ngọn sáng */
function crystalGeometry() {
  const g = mergeGeometries([new THREE.CylinderGeometry(0.15, 0.1, 0.62, 5, 1, true).translate(0, 0.31, 0), new THREE.ConeGeometry(0.15, 0.38, 5, 1, true).translate(0, 0.81, 0)]).toNonIndexed();
  g.computeVertexNormals();
  const p = g.attributes.position;
  const lo = C("#2f9be8");
  const hi = C("#f2fdff");
  const c = new THREE.Color();
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.copy(lo).lerp(hi, Math.min(1, p.getY(i) * 1.05)).toArray(col, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

/** Số bản cần vẽ của một lưới trong khung này */
function show(m: THREE.InstancedMesh | null, n: number) {
  if (!m) return;
  m.count = n;
  m.visible = n > 0;
  if (n) m.instanceMatrix.needsUpdate = true;
  if (n && m.instanceColor) m.instanceColor.needsUpdate = true;
}

export function Fx({ ctrl, high }: { ctrl: Controller; high: boolean }) {
  const pools = useRef<FxPool | null>(null);
  const sky = useMemo(() => new SpriteLayer(high ? 620 : 300), [high]);
  const floor = useMemo(() => new SpriteLayer(high ? 150 : 90, true), [high]);
  useEffect(
    () => () => {
      sky.dispose();
      floor.dispose();
    },
    [sky, floor],
  );
  const seen = useRef(ctrl.fxSeq);
  /** điểm bắn của từng viên đạn (để vẽ vòng cung) */
  const shots = useRef(new Map<number, { sx: number; sz: number; sy: number; seen: number; ink: THREE.Color[]; size: number; x: number; y: number; z: number; big: boolean }>());
  /** Đá lửa đang bay (theo giờ của trận), quái đang choáng (id → tới lúc nào) */
  const hurls = useRef<{ x: number; z: number; tx: number; tz: number; ty: number; at: number }[]>([]);
  const shocks = useRef(new Map<number, number>());
  const trail = useRef(0);
  const gateGlow = useMemo(() => C({ mist: "#4fe0cf", lava: "#ff6a1f" }[ctrl.game.map.id] ?? "#a855ff"), [ctrl]);
  const still = useMemo(() => ambient(ctrl.game.map, high), [ctrl, high]);
  const arrows = useRef<THREE.InstancedMesh>(null);
  const flasks = useRef<THREE.InstancedMesh>(null);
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
      solid: { rock: new THREE.DodecahedronGeometry(1, 0), coin: new THREE.CylinderGeometry(1, 1, 0.3, 12), ice: new THREE.OctahedronGeometry(1, 0).scale(0.7, 1.4, 0.7) } as Record<SolidKind, THREE.BufferGeometry>,
      spike: crystalGeometry(),
      bolt: new THREE.CylinderGeometry(1, 1, 1, 5, 1, true),
      // mũi tên dọc trục +z: thân gỗ, đầu nhọn, đuôi lông
      arrow: mergeGeometries([new THREE.CylinderGeometry(0.022, 0.022, 0.56, 5).rotateX(Math.PI / 2), new THREE.ConeGeometry(0.07, 0.2, 5).rotateX(Math.PI / 2).translate(0, 0, 0.36), new THREE.BoxGeometry(0.16, 0.012, 0.16).translate(0, 0, -0.24), new THREE.BoxGeometry(0.012, 0.16, 0.16).translate(0, 0, -0.24)]),
      flask: mergeGeometries([new THREE.SphereGeometry(0.15, 9, 7), new THREE.CylinderGeometry(0.05, 0.06, 0.14, 7).translate(0, 0.18, 0), new THREE.CylinderGeometry(0.075, 0.075, 0.04, 7).translate(0, 0.26, 0)]),
    };
  }, []);

  useFrame(({ camera, clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const now = ctrl.clock;
    const g = ctrl.game;
    const P = (pools.current ??= new FxPool(createRng(99), high ? 1 : 0.5));
    const view = camera.matrixWorld;
    const ve = view.elements;

    /** Đỉnh tháp `id` (dùng chung một đối tượng: đọc xong ngay) */
    const topOf = (id: number) => {
      let t: (typeof g.towers)[number] | undefined;
      for (const x of g.towers) if (x.id === id) t = x;
      const p = t ? g.map.pads[t.pad] : g.map.core;
      _top.x = p.x;
      _top.z = p.z;
      _top.y = (t ? towerMuzzle(t.kind, t.level, t.branch) : 2) + 0.35;
      _top.aim = t?.aim ?? 0;
      _top.level = t?.level ?? 0;
      return _top;
    };

    // ── sự kiện mới ──
    // dồn quá nhiều sự kiện vào một khung hình (thẻ trình duyệt ngủ dậy, test tua nhanh): chỉ vẽ phần cuối, khỏi trắng màn hình
    const from = Math.max(seen.current, ctrl.fxSeq - 30);
    for (const f of ctrl.fx) {
      if (f.seq <= from) continue;
      const e = f.ev;
      P.wait = 0;
      switch (e.type) {
        case "fire": {
          const t = topOf(e.tower);
          const dx = Math.sin(t.aim);
          const dz = Math.cos(t.aim);
          if (e.kind === "cannon") {
            // lửa phụt dọc nòng, khói bị đẩy theo hướng bắn rồi cuộn lại
            const x = t.x + dx * 0.75;
            const z = t.z + dz * 0.75;
            const y = t.y - 0.08;
            const tongue = P.add("streak", x + dx * 0.35, y, z + dz * 0.35, COL.orange, 0.13, 0.75, 1.05);
            tongue.vx = dx * 2.4;
            tongue.vz = dz * 2.4;
            tongue.aim = true;
            tongue.stretch = 1.5;
            tongue.add = 0.3;
            const star = P.add("star", x, y, z, COL.yellow, 0.1, 0.8, 1.5);
            star.add = 0.3;
            star.rot = P.rnd() * 3;
            const glow = P.add("glow", x, y, z, COL.orange, 0.2, 1.8, 2.4);
            glow.add = 0.55;
            for (let i = 0, n = P.n(6); i < n; i++) {
              const v = 1 + P.rnd() * 3.2;
              const side = (P.rnd() - 0.5) * 1.1;
              const b = P.add("puff", x, y, z, i % 3 ? COL.smoke : COL.dust, 0.45 + P.rnd() * 0.35, 0.3, 0.6 + P.rnd() * 0.4);
              b.vx = dx * v + dz * side;
              b.vz = dz * v - dx * side;
              b.vy = 0.3 + P.rnd() * 0.5;
              b.drag = 4.5;
              b.rot = P.rnd() - 0.5;
            }
            for (let i = 0, n = P.n(4); i < n; i++) {
              const b = P.add("streak", x, y, z, COL.yellow, 0.16 + P.rnd() * 0.12, 0.22, 0.05);
              const v = 6 + P.rnd() * 4;
              const side = (P.rnd() - 0.5) * 5;
              b.vx = dx * v + dz * side;
              b.vz = dz * v - dx * side;
              b.vy = P.rnd() * 2.4;
              b.aim = true;
              b.stretch = 2.8;
              b.add = 0.4;
            }
          } else if (e.kind === "archer") {
            const x = t.x + dx * 0.6;
            const z = t.z + dz * 0.6;
            const b = P.add("slash", x, t.y - 0.2, z, COL.cream, 0.16, 0.4, 0.95);
            b.vx = dx * 1.5;
            b.vz = dz * 1.5;
            b.aim = true;
            b.add = 0.3;
            P.puffs(x, t.y - 0.25, z, 2, COL.dust, 0.5, 0.3, 0.3, 0.3);
          } else if (e.kind === "alchemy") {
            P.puffs(t.x, t.y - 0.2, t.z, 4, POISON[1], 0.8, 0.5, 0.65, 1.2);
            for (let i = 0, n = P.n(4); i < n; i++) {
              const b = P.add("bubble", t.x + (P.rnd() - 0.5) * 0.5, t.y - 0.1, t.z + (P.rnd() - 0.5) * 0.5, POISON[1], 0.5 + P.rnd() * 0.4, 0.1, 0.24);
              b.vy = 0.9 + P.rnd();
              b.add = 0.2;
            }
          } else {
            const col = e.kind === "tesla" ? COL.violet : COL.ice;
            const b = P.add("glow", t.x, t.y, t.z, col, 0.24, 1.6, 2.5);
            b.add = 0.5;
            const r = P.add("ring", t.x, t.y, t.z, col, 0.24, 0.3, 1.5);
            r.add = 0.3;
            if (e.kind === "tesla") {
              const a = P.add("arc", t.x, t.y, t.z, COL.lilac, 0.18, 1, 1.5);
              a.add = 0.4;
              a.rot = P.rnd() * 6;
              a.vr = 9;
            } else P.sparks(t.x, t.y, t.z, 3, [COL.iceWhite, COL.ice], 1.4, 0.26, 0.4, -2);
          }
          break;
        }
        case "boom":
          P.blast(now, e.x, e.z, e.r);
          break;
        case "splat": {
          // bình vỡ: nước độc toé lên thành tia và giọt, vũng độc do g.puddles vẽ
          if (e.fire) {
            // đạn Hoả Long: lửa bắn toé ra quanh chỗ nổ, vết cháy nằm lại lâu hơn ngọn lửa
            P.mark("scorch", e.x, e.z, e.r * 2.6, COL.scorch, Math.max(1, e.until - g.t) + 2, 0.75);
            P.streaks(e.x, 0.3, e.z, 8, FLAME[0], 4.4, 0.4, 0.5, -8, 1);
            break;
          }
          const axit = !e.gold && g.puddles.some((p) => p.weaken && p.x === e.x && p.z === e.z);
          const ink = e.gold ? GOLDEN : axit ? ACID : POISON;
          P.ring(e.x, e.z, e.r, ink[0], 0.35, 0.25);
          P.puffs(e.x, 0.25, e.z, 6, ink[1], 2, 0.75, 0.75, 1.2);
          P.streaks(e.x, 0.3, e.z, 9, ink[0], 3.6, 0.32, 0.5, -10, 1.1);
          if (e.gold) {
            P.solid("coin", e.x, 0.3, e.z, 4, 2.8, 0.11, COL.gold, 0.8);
            P.sparks(e.x, 0.4, e.z, 7, [COL.gold, COL.cream], 2.4, 0.42, 0.7, -3);
          } else P.solid("ice", e.x, 0.3, e.z, 3, 2.4, 0.06, ink[1], 0.6);
          break;
        }
        case "block":
          // khiên đá chặn: choang một cái, một mảng vỡ văng ra; mảng cuối thì cả vòng nổ tung
          P.streaks(e.x, 0.9, e.z, 4, STONE, 4.6, 0.26, 0.28, -6);
          P.solid("ice", e.x, 1, e.z, 3, 3, 0.12, STONE, 0.8);
          if (e.left) {
            const b = P.add("star", e.x, 1, e.z, COL.iceWhite, 0.12, 0.5, 1.05);
            b.add = 0.3;
            b.rot = P.rnd() * 3;
          } else {
            P.flash(now, e.x, 1, e.z, 1.5, COL.cyan, 0.28);
            P.ring(e.x, e.z, 1.5, STONE, 0.45);
            P.solid("rock", e.x, 1, e.z, 9, 4.2, 0.15, STONE, 1.2);
            P.solid("ice", e.x, 1, e.z, 6, 3.6, 0.13, COL.cyan, 1);
            P.puffs(e.x, 0.6, e.z, 6, COL.smoke, 2.6, 0.8, 0.6, 0.8);
          }
          break;
        case "split":
          // nổ ra ba màu, mỗi màu một tia bay về một phía: đúng ba con mới
          P.flash(now, e.x, FLY_Y + 0.4, e.z, 1.5, COL.white, 0.25);
          for (let i = 0; i < 3; i++) {
            const a = (i / 3) * 6.283 + 0.5;
            P.puffs(e.x + Math.cos(a) * 0.4, FLY_Y + 0.3, e.z + Math.sin(a) * 0.4, 4, TRIO[i], 1.8, 0.8, 0.7, 0.6);
            const b = P.add("streak", e.x, FLY_Y + 0.4, e.z, TRIO[i], 0.4, 0.9, 0.3);
            b.vx = Math.cos(a) * 5;
            b.vz = Math.sin(a) * 5;
            b.vy = 1.4;
            b.drag = 4;
            b.aim = true;
            b.stretch = 2.4;
            b.add = 0.35;
          }
          break;
        case "stun":
          shocks.current.set(e.id, e.until);
          P.flash(now, e.x, 0.9, e.z, 1.3, COL.yellow, 0.2);
          P.mark("arc", e.x, e.z, 2, COL.violet, 0.5, 0.9, 0.3);
          P.streaks(e.x, 0.8, e.z, 6, COL.lilac, 5, 0.3, 0.3, -8);
          break;
        case "chill": {
          // vòng băng lan ra đúng tầm ảnh hưởng, sương cuộn theo mép
          P.ring(e.x, e.z, e.r, COL.iceWhite, 0.42, 0.3);
          P.ring(e.x, e.z, e.r * 0.72, COL.ice, 0.5, 0.2);
          for (let i = 0, n = P.n(12); i < n; i++) {
            const a = ((i + P.rnd() * 0.6) / n) * 6.283;
            const v = e.r * 3;
            const b = P.add("puff", e.x + Math.cos(a) * 0.4, 0.22, e.z + Math.sin(a) * 0.4, i % 3 ? COL.iceWhite : COL.ice, 0.55, 0.35, 0.8);
            b.vx = Math.cos(a) * v;
            b.vz = Math.sin(a) * v;
            b.drag = 2.6;
            b.alpha = 0.7;
            b.rot = P.rnd() - 0.5;
          }
          for (let i = 0, n = P.n(5); i < n; i++) {
            const a = P.rnd() * 6.283;
            const d = e.r * (0.35 + P.rnd() * 0.6);
            P.mark("frost", e.x + Math.cos(a) * d, e.z + Math.sin(a) * d, 1 + P.rnd() * 0.6, COL.iceWhite, 1, 0.55);
          }
          break;
        }
        case "bossCast":
          P.wave(e.x, e.z, 1.3, COL.dust, 0.6);
          P.ring(e.x, e.z, 2.2, CAST[e.cast], 0.5);
          break;
        case "bossCharge":
          // đạp đất phóng đi: khói bụi phụt ngược lại, đất nứt chỗ chân trụ
          P.wave(e.x, e.z, 1.7, COL.dust, 0.6);
          P.ring(e.x, e.z, 2, CAST.charge, 0.35);
          P.mark("cracks", e.x, e.z, 3, COL.scorch, 3, 0.85);
          P.puffs(e.x, 0.3, e.z, 12, COL.dust, 3.6, 1.2, 0.9, 0.9);
          P.solid("rock", e.x, 0.3, e.z, 8, 4, 0.16, COL.dirt, 1);
          break;
        case "bossHeal":
          // Lời Ru Sương: vòng xanh lan hết tầm, đốm sáng bay tới đúng những con vừa được hồi, dấu cộng bốc lên
          P.flash(now, e.x, 1.7, e.z, 2, CAST.heal, 0.35);
          P.ring(e.x, e.z, e.r, CAST.heal, 0.7, 0.3);
          P.ring(e.x, e.z, e.r * 0.65, COL.iceWhite, 0.55, 0.3);
          e.healed.forEach((q, i) => {
            if (i > 14) return;
            for (let k = 0; k < (high ? 3 : 2); k++) {
              const life = 0.36 + k * 0.07;
              const b = P.add("spark", e.x, 2, e.z, k ? CAST.heal : COL.iceWhite, life, 0.6, 0.3);
              b.vx = (q.x - e.x) / life;
              b.vz = (q.z - e.z) / life;
              b.vy = (0.7 - 2) / life + 3.5 * life;
              b.grav = -7;
              b.add = 0.4;
              b.vr = 6;
            }
            P.wait = 0.36;
            for (let k = 0; k < 2; k++) {
              P.wait = 0.36 + k * 0.16;
              const b = P.add("plus", q.x + (k - 0.5) * 0.5, 0.9 + k * 0.3, q.z, CAST.heal, 0.8, 0.5, 0.4);
              b.vy = 1.5;
              b.drag = 1;
            }
            P.wait = 0.36;
            P.mark("glow", q.x, q.z, 1.9, CAST.heal, 0.8, 0.7, 0.4);
            P.wait = 0;
          });
          break;
        case "hurl": {
          const t = topOf(e.tower);
          hurls.current.push({ x: e.x, z: e.z, tx: e.tx, tz: e.tz, ty: t.y - 0.3, at: e.at });
          P.flash(now, e.x, 3, e.z, 1.6, COL.orange, 0.22);
          P.puffs(e.x, 2.8, e.z, 5, COL.soot, 1.6, 0.9, 0.7, 0.8);
          break;
        }
        case "towerStun": {
          const t = topOf(e.tower);
          const y = t.y - 0.4;
          P.flash(now, e.x, y, e.z, 2.6, COL.fire, 0.3);
          P.fireball(e.x, y, e.z, 8, 1.5, 2.6, 0.75);
          P.streaks(e.x, y, e.z, 12, COL.orange, 6.5, 0.45, 0.6);
          P.solid("rock", e.x, y, e.z, 10, 4.4, 0.17, C_ROCK, 1.3);
          P.puffs(e.x, y, e.z, 7, COL.soot, 2.2, 1.2, 1, 1.4);
          P.ring(e.x, e.z, 1.7, COL.fire, 0.45);
          break;
        }
        case "rescue": {
          // dập lửa: hơi nước phụt trắng xoá lên cao, giọt nước bắn quanh
          const t = topOf(e.tower);
          for (let i = 0, n = P.n(16); i < n; i++) {
            P.wait = i * 0.018;
            const a = P.rnd() * 6.283;
            const b = P.add("puff", e.x + Math.cos(a) * 0.35, t.y - 0.7 + P.rnd() * 0.3, e.z + Math.sin(a) * 0.35, i % 4 ? COL.white : COL.iceWhite, 0.8 + P.rnd() * 0.5, 0.5, 1.5);
            b.vx = Math.cos(a) * 1.3;
            b.vz = Math.sin(a) * 1.3;
            b.vy = 2.6 + P.rnd() * 1.6;
            b.drag = 1.8;
            b.rot = P.rnd() - 0.5;
          }
          P.wait = 0;
          P.streaks(e.x, t.y, e.z, 10, COL.cyan, 4, 0.34, 0.6, -11, 1.2);
          P.ring(e.x, e.z, 1.5, COL.cyan, 0.4);
          P.sparks(e.x, t.y, e.z, 6, [COL.white, COL.cyan], 2.4, 0.4, 0.7);
          break;
        }
        case "bossBreak":
          P.flash(now, e.x, 1.6, e.z, 2.6, COL.ice, 0.3);
          P.ring(e.x, e.z, 2.6, COL.iceWhite, 0.5);
          P.solid("ice", e.x, 1.5, e.z, 18, 5, 0.2, COL.ice, 1.3);
          P.streaks(e.x, 1.5, e.z, 12, COL.iceWhite, 6, 0.4, 0.45);
          P.puffs(e.x, 0.8, e.z, 7, COL.iceWhite, 2.6, 1, 0.8, 0.7);
          break;
        case "slash": {
          if (e.by === "enemy" && e.boss) {
            P.wave(e.x, e.z, 0.9, COL.dust, 0.4);
            P.mark("cracks", e.x, e.z, 1.7, COL.scorch, 1.6, 0.7);
            P.puffs(e.x, 0.15, e.z, 5, COL.dust, 2, 0.8, 0.5, 0.8);
            P.solid("rock", e.x, 0.2, e.z, 3, 2.6, 0.09, COL.dirt);
          }
          const col = e.by === "soldier" ? COL.iceWhite : COL.orange;
          const y = 0.65 + P.rnd() * 0.3;
          const b = P.add("slash", e.x, y, e.z, col, 0.17, 0.75, 1.15);
          b.rot = P.rnd() * 6.283;
          b.vr = 7;
          b.add = 0.25;
          P.streaks(e.x, y, e.z, 2, col, 2.4, 0.2, 0.2, -4);
          break;
        }
        case "soldierDown":
          P.puffs(e.x, 0.3, e.z, 5, COL.smoke, 1.4, 0.65, 0.6, 0.8);
          P.wave(e.x, e.z, 0.45, COL.dust, 0.4);
          P.sparks(e.x, 0.6, e.z, 4, [COL.ice, COL.white], 1.6, 0.3, 0.8, 0.6);
          break;
        case "zap":
          for (let i = 1; i < e.points.length; i++) {
            const p = e.points[i];
            P.flash(now, p.x, 0.75, p.z, 0.8, COL.violet, 0.18);
            const b = P.add("arc", p.x, 0.75, p.z, COL.violet, 0.26, 0.85, 1.35);
            b.rot = P.rnd() * 6;
            b.vr = 9;
            b.add = 0.25;
            P.streaks(p.x, 0.7, p.z, 4, COL.lilac, 4.2, 0.24, 0.26, -10);
            P.mark("glow", p.x, p.z, 2.2, COL.violet, 0.4, 0.6, 0.4);
            P.mark("arc", p.x, p.z, 1.3, COL.violet, 0.3, 0.8, 0.25);
          }
          break;
        case "frost":
          // mũi băng phải bay tới nơi đã (FROST_FLY), rồi tinh thể mọc lên (vẽ bên dưới), cuối cùng vỡ
          P.wait = FROST_FLY;
          P.flash(now, e.x, 0.5, e.z, 0.7, COL.ice, 0.16);
          P.ring(e.x, e.z, 0.7, COL.ice, 0.35);
          P.puffs(e.x, 0.25, e.z, 5, COL.iceWhite, 1.9, 0.6, 0.6, 0.35);
          P.mark("frost", e.x, e.z, 1.9, COL.iceWhite, 1.7, 0.85);
          P.wait = SHATTER;
          P.solid("ice", e.x, 0.45, e.z, 5, 2.6, 0.09, COL.ice, 0.6);
          for (let i = 0, n = P.n(6); i < n; i++) {
            const a = P.rnd() * 6.283;
            const b = P.add("shard", e.x + Math.cos(a) * 0.35, 0.4 + P.rnd() * 0.4, e.z + Math.sin(a) * 0.35, i % 2 ? COL.iceWhite : COL.ice, 0.35 + P.rnd() * 0.25, 0.26, 0.1);
            b.vx = Math.cos(a) * 2.4;
            b.vz = Math.sin(a) * 2.4;
            b.vy = 1.6 + P.rnd() * 1.4;
            b.grav = -9;
            b.rot = a;
            b.vr = 9;
            b.add = 0.15;
          }
          P.puffs(e.x, 0.35, e.z, 2, COL.iceWhite, 1, 0.45, 0.4, 0.3);
          break;
        case "kill": {
          const boss = isBoss(e.kind);
          const { puff, rock } = KILL[e.kind];
          if (boss) {
            // trùm ngã: ba nhịp nổ dồn dập rồi một cú lớn
            const glow = AURA[e.kind]?.[1] ?? COL.fire;
            for (let i = 0; i < 3; i++) {
              P.wait = i * 0.16;
              const a = i * 2.1;
              P.fireball(e.x + Math.cos(a) * 0.7, 0.8 + i * 0.4, e.z + Math.sin(a) * 0.7, 3, 1.1, 1.6, 0.5, COL.cream, puff);
            }
            P.wait = 0.45;
            P.flash(now, e.x, 1.4, e.z, 3.6, glow, 0.4);
            P.fireball(e.x, 1, e.z, 8, 2, 3.2, 0.9, COL.yellow, puff);
            P.puffs(e.x, 0.5, e.z, 14, puff, 4, 1.5, 1.1, 1);
            P.wave(e.x, e.z, 2, COL.dust, 0.8);
            P.ring(e.x, e.z, 2.6, COL.yellow, 0.5);
            P.streaks(e.x, 1, e.z, 14, COL.orange, 7, 0.5, 0.7);
            P.solid("rock", e.x, 0.9, e.z, 16, 5, 0.28, rock ?? puff, 1.6);
            P.solid("coin", e.x, 0.6, e.z, 16, 4.8, 0.14, COL.gold, 1.6);
            P.mark("scorch", e.x, e.z, 3.8, COL.scorch, 6, 0.6);
            P.mark("cracks", e.x, e.z, 4.6, COL.scorch, 5, 0.8);
          } else {
            if (e.elite) {
              // Tinh Anh gục: mưa xu, vòng vàng, sao bắn lên
              P.flash(now, e.x, 1, e.z, 2.1, COL.gold, 0.3);
              P.ring(e.x, e.z, 1.9, COL.gold, 0.5);
              P.wave(e.x, e.z, 1.1, COL.dust, 0.55);
              for (let i = 0; i < 4; i++) {
                P.wait = i * 0.09;
                P.solid("coin", e.x, 0.9, e.z, 5, 3.4, 0.17, COL.gold, 1.5);
              }
              P.wait = 0.05;
              P.sparks(e.x, 1, e.z, 14, [COL.gold, COL.cream, COL.yellow], 3.4, 0.6, 1, -4);
              P.wait = 0;
            }
            // quái thường: bụp một cái, khói màu của con đó, sao bay lên, đồng vàng nảy ra
            const up = ENEMIES[e.kind].flying ? FLY_Y : 0;
            const star = P.add("star", e.x, up + 0.65, e.z, COL.cream, 0.15, 0.7, 1.7);
            star.add = 0.25;
            star.rot = P.rnd() * 3;
            P.puffs(e.x, up + 0.45, e.z, 7, puff, 2.1, 0.72, 0.6, 0.7);
            if (!up) P.wave(e.x, e.z, 0.5, puff, 0.4);
            if (rock) P.solid("rock", e.x, up + 0.6, e.z, 6, 3, 0.14, rock, 1);
            else P.streaks(e.x, up + 0.6, e.z, 5, puff, 3.4, 0.26, 0.4);
            P.solid("coin", e.x, up + 0.6, e.z, 2, 2.2, 0.13, COL.gold, 0.9);
            P.sparks(e.x, up + 0.8, e.z, 4, [COL.gold, COL.cream], 1.3, 0.34, 0.7, 1.5);
          }
          break;
        }
        case "meteor":
          P.blast(now, e.x, e.z, e.r * 1.15, 1.6);
          P.wait = 0.16;
          P.puffs(e.x, 1, e.z, 3, COL.soot, 1.2, 1.15, 0.9, 2.6);
          P.wait = 0;
          P.ring(e.x, e.z, e.r * 1.4, COL.yellow, 0.45);
          P.streaks(e.x, 0.6, e.z, 8, COL.fire, 7.5, 0.45, 0.6);
          P.solid("rock", e.x, 0.4, e.z, 6, 5, 0.18, COL.dirt, 1.2);
          P.mark("scorch", e.x, e.z, e.r * 2.5, COL.scorch, 6.5, 0.7);
          P.mark("cracks", e.x, e.z, e.r * 2.7, COL.fire, 2.8, 0.95, 0.4);
          P.mark("glow", e.x, e.z, e.r * 1.9, COL.fire, 2.4, 0.7, 0.5);
          for (let i = 0, n = P.n(7); i < n; i++) {
            const a = P.rnd() * 6.283;
            const r = P.rnd() * e.r * 0.8;
            const b = P.add("flame", e.x + Math.cos(a) * r, 0.35, e.z + Math.sin(a) * r, COL.orange, 0.8 + P.rnd() * 0.9, 0.6, 0.15);
            b.vy = 0.35;
            b.add = 0.25;
            b.stretch = 1.25;
          }
          break;
        case "freeze": {
          const c = e.at ?? g.map.core;
          P.ring(c.x, c.z, 4, COL.ice, 0.4);
          // sóng sương lạnh quét từ lâu đài ra tới mép đảo rồi tắt (không tràn ra ngoài trời)
          for (let i = 0, n = high ? 64 : 36; i < n; i++) {
            const a = ((i + P.rnd() * 0.6) / n) * 6.283;
            const dx = Math.cos(a);
            const dz = Math.sin(a);
            const toEdge = Math.min((g.map.width / 2 - 0.5 - Math.sign(dx) * c.x) / Math.max(0.001, Math.abs(dx)), (g.map.depth / 2 - 0.5 - Math.sign(dz) * c.z) / Math.max(0.001, Math.abs(dz)));
            if (toEdge < 1.5) continue;
            const v = 24 * (0.9 + P.rnd() * 0.2);
            const b = P.add("puff", c.x, 0.35, c.z, i % 3 ? COL.iceWhite : COL.ice, toEdge / v, 0.7, 1.1 + toEdge * 0.1);
            b.vx = dx * v;
            b.vz = dz * v;
            b.alpha = 0.95;
            b.rot = P.rnd() - 0.5;
            P.mark("frost", c.x + dx * toEdge * (0.15 + P.rnd() * 0.75), c.z + dz * toEdge * (0.15 + P.rnd() * 0.75), 1.1 + P.rnd() * 0.8, COL.iceWhite, 2.4, 0.6);
          }
          P.flash(now, c.x, 2, c.z, 4, COL.ice, 0.4);
          for (const en of g.enemies) {
            P.puffs(en.x, 0.5, en.z, 3, COL.iceWhite, 1.5, 0.75, 0.7, 0.6);
            P.sparks(en.x, 0.9, en.z, 3, [COL.white, COL.ice], 2, 0.4, 0.8, -1);
            P.mark("frost", en.x, en.z, 1.8, COL.iceWhite, 3, 0.8);
          }
          break;
        }
        case "build":
          // tháp rơi xuống bệ (Towers.tsx nảy theo): sóng bụi, dăm gỗ đá văng, sao mừng
          P.wait = 0.1;
          P.wave(e.x, e.z, 1.3, COL.dust, 0.55);
          P.puffs(e.x, 0.25, e.z, 14, COL.dust, 3.4, 0.95, 0.7, 0.5);
          P.solid("rock", e.x, 0.4, e.z, 5, 3, 0.1, COL.wood, 0.9);
          P.wait = 0.22;
          P.ring(e.x, e.z, 1.2, COL.gold, 0.4);
          P.sparks(e.x, 1.4, e.z, 9, [COL.gold, COL.cream], 2.6, 0.46, 0.7);
          break;
        case "upgrade": {
          // cột sáng vẽ ở dưới; ở đây là vòng phép xoay, mũi tên bay lên, hạt vàng xoắn quanh tháp
          const rune = P.add("rune", e.x, 0.24, e.z, COL.gold, 1.1, 1.6, 3.5);
          rune.flat = true;
          rune.vr = 2.4;
          rune.add = 0.35;
          P.wave(e.x, e.z, 1, COL.cream, 0.5);
          for (let i = 0; i < 3; i++) {
            P.wait = 0.08 + i * 0.16;
            const b = P.add("chevron", e.x, 1.1, e.z, i % 2 ? COL.cream : COL.gold, 0.75, 0.75, 1.05);
            b.vy = 2.6;
            b.drag = 0.8;
            b.add = 0.15;
          }
          P.wait = 0;
          for (let i = 0, n = P.n(24); i < n; i++) {
            const a = (i / n) * 12.566;
            const b = P.add(i % 3 ? "spark" : "streak", e.x + Math.cos(a) * 0.95, 0.2 + (i / n) * 1.6, e.z + Math.sin(a) * 0.95, i % 2 ? COL.gold : COL.cream, 0.7 + P.rnd() * 0.5, 0.42, 0.06);
            b.vx = -Math.sin(a) * 1.5;
            b.vz = Math.cos(a) * 1.5;
            b.vy = 1.6 + P.rnd() * 1.6;
            b.add = 0.4;
            if (i % 3) b.vr = 4;
            else {
              b.aim = true;
              b.stretch = 2.2;
            }
          }
          break;
        }
        case "waveStart":
          for (const a of still.gates) {
            P.flash(now, a.x + 0.5, 1, a.z, 2.4, gateGlow, 0.4);
            P.puffs(a.x + 0.6, 0.6, a.z, 10, gateGlow, 2.6, 1.1, 0.85, 0.8);
            P.wave(a.x + 0.6, a.z, 1.1, gateGlow, 0.6);
            P.sparks(a.x + 0.5, 1, a.z, 12, [gateGlow, COL.lilac], 3, 0.45, 0.8, -2);
          }
          break;
        case "leak": {
          const c = g.map.core;
          P.flash(now, c.x, 2.1, c.z, 2, COL.red, 0.3);
          P.ring(c.x, c.z, 1.7, COL.red, 0.5);
          P.ring(c.x, c.z, 1.1, COL.fire, 0.35);
          const r = P.add("ring", c.x, 2.1, c.z, COL.red, 0.4, 1, 4);
          r.add = 0.3;
          P.solid("ice", c.x, 2.1, c.z, 8, 3.2, 0.12, COL.cyan, 1);
          P.streaks(c.x, 2.1, c.z, 9, COL.red, 5, 0.42, 0.45);
          break;
        }
        case "won":
          party.current.until = now + 7;
          party.current.next = now;
          break;
        case "lost": {
          const c = e.at ?? g.map.core;
          // Pha Lê nhà đỏ (đối kháng) vỡ ra mảnh đỏ
          const gem = g.map.core2 && c.x === g.map.core2.x ? COL.red : COL.cyan;
          P.flash(now, c.x, 2.1, c.z, 5, gem, 0.5);
          P.ring(c.x, c.z, 4, gem, 0.8);
          P.wave(c.x, c.z, 2.4, COL.iceWhite, 0.9);
          P.solid("ice", c.x, 2.1, c.z, 34, 5.5, 0.26, gem, 2);
          P.streaks(c.x, 2.1, c.z, 16, gem, 8, 0.5, 0.7);
          P.puffs(c.x, 1, c.z, 14, COL.soot, 2.6, 1.6, 1.4, 1.4);
          break;
        }
      }
    }
    P.wait = 0;
    seen.current = ctrl.fxSeq;

    // ── pháo hoa khi thắng ──
    if (now < party.current.until && now >= party.current.next) {
      const c = g.map.core;
      P.burst(now, c.x - 9 + P.rnd() * 16, 3.5 + P.rnd() * 5, c.z - 8 + P.rnd() * 14, 40, PARTY[Math.floor(P.rnd() * PARTY.length)]);
      party.current.next = now + 0.28 + P.rnd() * 0.25;
    }

    // ── vệt khói theo đạn / thiên thạch / trùm (nhịp cố định, không theo số khung hình) ──
    trail.current += dt;
    const puffNow = trail.current > (high ? 0.035 : 0.07);
    if (puffNow) trail.current = 0;

    sky.begin();
    floor.begin();
    // ── đạn: đá bay vòng cung có đuôi lửa, mũi tên kéo vệt sáng, bình độc ném cao nhỏ giọt ──
    let nb = 0;
    let na = 0;
    let nf = 0;
    for (const s of g.shots) {
      let o = shots.current.get(s.id);
      if (!o) {
        let sy = s.sy ?? 2;
        let branch: 0 | 1 | null = null;
        for (const t of g.towers) if (t.id === s.tower) {
          if (s.sy == null) sy = towerMuzzle(t.kind, t.level, t.branch) + 0.3;
          branch = t.branch;
        }
        // cấp 4: Hoả Long đạn to, Liên Thanh đạn nhỏ, Nỏ Công Thành tên như cây lao, bình mang màu vũng
        o = { sx: s.sx, sz: s.sz, sy, seen: now, x: s.x, y: sy, z: s.z, big: branch === 0, ink: s.kind === "flask" && branch != null ? [ACID, GOLDEN][branch] : POISON, size: branch == null ? 1 : { ball: [1.75, 0.8], arrow: [2.3, 0.95], flask: [1.2, 1.2] }[s.kind][branch] };
        shots.current.set(s.id, o);
      }
      o.seen = now;
      const done = Math.hypot(s.x - o.sx, s.z - o.sz);
      const left = Math.hypot(s.tx - s.x, s.tz - s.z);
      const all = Math.max(0.5, done + left);
      const k = Math.min(1, done / Math.max(0.01, done + left));
      const arc = s.kind === "ball" ? 3 : s.kind === "flask" ? 5 : 0.7;
      const end = s.kind === "flask" ? 0.1 : 0.55;
      const y = o.sy + (end - o.sy) * k + arc * k * (1 - k);
      // hướng bay (đơn vị) để kéo vệt và xoay mũi tên
      const slope = (end - o.sy + arc * (1 - 2 * k)) / all;
      const vl = Math.hypot(1, slope);
      const vx = (s.tx - o.sx) / all / vl;
      const vz = (s.tz - o.sz) / all / vl;
      const vy = slope / vl;
      o.x = s.x;
      o.y = y;
      o.z = s.z;
      const rot = Math.atan2(vx * ve[4] + vy * ve[5] + vz * ve[6], vx * ve[0] + vy * ve[1] + vz * ve[2]) - Math.PI / 2;
      // bóng trên đất: mắt đọc được đạn đang ở đâu
      floor.put(s.x, 0.05, s.z, (s.kind === "arrow" ? 0.34 : 0.6) * o.size, BLACK, 0.42 * (1 - Math.min(0.6, y * 0.12)), CELL.glow);
      if (s.kind === "arrow") {
        if (na < 64 && arrows.current) {
          _q.setFromEuler(_e.set(-Math.atan(slope), Math.atan2(s.tx - o.sx, s.tz - o.sz), 0, "YXZ"));
          arrows.current.setMatrixAt(na++, _m.compose(_p.set(s.x, y, s.z), _q, _s.setScalar(1.25 * o.size)));
        }
        const l = Math.min(0.62 * o.size, done * 0.5);
        sky.put(s.x - vx * l, y - vy * l, s.z - vz * l, 0.2 * o.size, o.big ? COL.yellow : COL.cream, 0.75, CELL.streak, rot, 0.35, (l * 8) / o.size);
        if (o.big && puffNow) {
          const b = P.add("ring", s.x, y, s.z, COL.cream, 0.28, 0.25, 0.95);
          b.alpha = 0.6;
          b.add = 0.3;
        }
        continue;
      }
      if (s.kind === "flask") {
        if (nf < 32 && flasks.current) {
          flasks.current.setColorAt(nf, o.ink[0]);
          flasks.current.setMatrixAt(nf++, _m.compose(_p.set(s.x, y, s.z), _q.setFromEuler(_e.set(now * 9 + s.id, 0, now * 5)), _s.setScalar(1.35 * o.size)));
        }
        sky.put(s.x, y, s.z, 0.95 * o.size, o.ink[0], 0.6, CELL.glow, 0, 0.35);
        if (puffNow) {
          const b = P.add(P.rnd() < 0.5 ? "bubble" : "puff", s.x, y, s.z, o.ink[1], 0.45, 0.24, 0.1);
          b.vy = -0.6;
          b.grav = -3;
        }
        continue;
      }
      if (nb < 64 && ball.current && ballLine.current) {
        _m.compose(_p.set(s.x, y, s.z), _q.setFromEuler(_e.set(now * 11 + s.id, now * 7, 0)), _s.setScalar(0.22 * o.size));
        ball.current.setMatrixAt(nb, _m);
        ballLine.current.setMatrixAt(nb++, _m);
      }
      sky.put(s.x - vx * 0.4 * o.size, y - vy * 0.4 * o.size, s.z - vz * 0.4 * o.size, 0.5 * o.size, o.big ? COL.fire : COL.orange, 0.85, CELL.streak, rot, 0.3, 2.3);
      if (o.big) {
        sky.put(s.x, y, s.z, 1.5, COL.orange, 0.65, CELL.glow, 0, 0.5);
        if (puffNow) {
          const b = P.add("flame", s.x - vx * 0.5, y - vy * 0.5, s.z - vz * 0.5, COL.orange, 0.4, 0.7, 0.2);
          b.rot = P.rnd() - 0.5;
          b.add = 0.3;
        }
      }
      if (puffNow) {
        const b = P.add("puff", s.x - vx * 0.3, y - vy * 0.3, s.z - vz * 0.3, COL.smoke, 0.5, 0.26, 0.44);
        b.rot = P.rnd() - 0.5;
        b.vy = 0.3;
      }
    }
    for (const [id, o] of shots.current) {
      if (o.seen === now) continue;
      // mũi tên công thành cắm tới nơi: nổ tia, vụn gỗ, vòng ép
      if (o.big && o.size > 2 && now - o.seen < 0.1) {
        P.flash(now, o.x, o.y, o.z, 1, COL.yellow, 0.16);
        P.ring(o.x, o.z, 0.8, COL.cream, 0.3);
        P.streaks(o.x, o.y, o.z, 7, COL.cream, 5.5, 0.34, 0.3, -6);
        P.solid("rock", o.x, o.y, o.z, 3, 3, 0.07, COL.wood, 0.7);
      }
      shots.current.delete(id);
    }
    // ── đá lửa của Golem: bay cầu vồng tới tháp, bóng và vòng ngắm đỏ báo tháp nào sắp trúng ──
    let nh = 0;
    for (const h of hurls.current) {
      const left = h.at - g.t;
      if (left <= 0 || left > HURL_FLY + 0.1) continue;
      hurls.current[nh++] = h;
      const k = 1 - left / HURL_FLY;
      const x = h.x + (h.tx - h.x) * k;
      const z = h.z + (h.tz - h.z) * k;
      const y = 2.9 + (h.ty - 2.9) * k + 10 * k * (1 - k);
      if (nb < 64 && ball.current && ballLine.current) {
        _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(now * 8, now * 5, 0)), _s.setScalar(0.5));
        ball.current.setMatrixAt(nb, _m);
        ballLine.current.setMatrixAt(nb++, _m);
      }
      // quầng lửa lùi ra sau tảng đá, không phủ lên nó
      const eye = camera.matrixWorld.elements;
      sky.put(x - eye[8] * 4, y - eye[9] * 4, z - eye[10] * 4, 3.8, COL.fire, 0.85, CELL.glow, 0, 0.5);
      floor.put(x, 0.06, z, 1.5, BLACK, 0.45, CELL.glow);
      floor.put(h.tx, 0.24, h.tz, 3.4 - k, CAST.charge, 0.6 + 0.35 * Math.sin(now * 30), CELL.warn, now * 2, 0.2);
      if (!puffNow) continue;
      const b = P.add("ball", x, y, z, COL.yellow, 0.55, 1, 0.5);
      b.rot = P.rnd() * 6;
      b.add = 0.3;
      b.fades = true;
      b.col2.copy(COL.soot);
      P.add("flame", x, y + 0.2, z, COL.orange, 0.4, 0.8, 0.2).add = 0.3;
    }
    hurls.current.length = nh;

    // ── lửa đuốc, quầng cổng quái, khói núi lửa ──
    for (let i = 0; i < still.torches.length; i++) {
      const s = still.torches[i];
      const t = now * 9 + i * 2.1;
      const k = 1 + Math.sin(t) * 0.12 + Math.sin(t * 2.3) * 0.08;
      sky.put(s.x, 1.08, s.z, 1.3 * k, COL.orange, 0.5, CELL.glow, 0, 0.8);
      sky.put(s.x, 1.1, s.z, 0.5 * k, COL.orange, 0.98, CELL.flame, Math.sin(t * 0.7) * 0.12, 0.3, 1.3 + Math.sin(t * 1.7) * 0.14);
      // tàn lửa bay lên
      const u = (now * 0.8 + i * 0.37) % 1;
      sky.put(s.x + Math.sin(i + now * 2) * 0.12, 1.2 + u * 0.9, s.z, 0.1 * (1 - u), COL.yellow, 1 - u, CELL.spark, now * 3, 0.5);
    }
    for (const a of still.gates) {
      floor.put(a.x + 0.9, 0.06, a.z, 3.6, gateGlow, 0.6, CELL.glow, 0, 0.35);
      sky.put(a.x + 0.5, 0.95, a.z, 3 + Math.sin(now * 2) * 0.2, gateGlow, 0.32, CELL.glow, 0, 0.8);
      // đốm sáng bị hút vào cổng
      for (let i = 0; i < 6; i++) {
        const u = (now * 0.45 + i / 6) % 1;
        const w = i * 2.4 + u * 3;
        const r = 1.7 * (1 - u);
        sky.put(a.x + 0.5 + Math.cos(w) * r, 1 + Math.sin(w) * r * 0.75, a.z + Math.sin(w * 0.7) * r * 0.6, 0.26 * Math.sin(u * 3.14), COL.lilac, 0.95, CELL.spark, w, 0.5);
      }
    }
    for (const s of still.smoke)
      for (let i = 0; i < 4; i++) {
        const k = (now * 0.14 + i / 4 + s.tone) % 1;
        sky.put(s.x + k * k * s.size * 1.2, s.top + k * s.size * 2.4, s.z - k * s.size * 0.5, s.size * (0.45 + k), s.col, Math.min(1, k * 6) * (1 - k * 0.85) * 0.9, CELL.puff, Math.sin(i * 2 + k) * 0.5);
      }
    for (const s of still.hearths)
      for (let i = 0; i < 4; i++) {
        const k = (now * 0.11 + i / 4 + s.tone) % 1;
        sky.put(s.x + k * k * 0.75 + Math.sin(now * 0.8 + k * 5) * 0.05, s.top + k * 1.5, s.z - k * 0.3, 0.2 + k * 0.5, HEARTH, Math.min(1, k * 7) * (1 - k) * 0.72, CELL.puff, i + k * 0.8);
      }
    for (const s of still.leaves)
      for (let i = 0; i < 2; i++) {
        const u = now * 0.13 + i * 0.5 + s.tone * 3;
        const [k, n] = [u % 1, Math.floor(u)];
        const a = n * 2.4 + i * 3 + s.tone * 9;
        sky.put(s.x + Math.cos(a) * s.r + Math.sin(k * 9 + a) * 0.22 + k * 0.5, 0.05 + s.top * 0.8 * (1 - k), s.z + Math.sin(a) * s.r * 0.8, 0.15, s.col, Math.min(1, k * 8, (1 - k) * 6), CELL.leaf, Math.sin(k * 11 + a) * 1.2 + a);
      }
    for (const s of still.flies) {
      const u = now * 0.35 + s.ph;
      const lit = Math.max(0, Math.sin(now * 1.3 + s.ph * 3)) ** 2;
      if (lit < 0.03) continue;
      const [x, y, z] = [s.x + Math.sin(u) * 0.8, 0.55 + Math.sin(u * 1.9) * 0.35, s.z + Math.cos(u * 0.8) * 0.7];
      sky.put(x, y, z, 0.75, FIREFLY, lit * 0.5, CELL.glow, 0, 0.9);
      sky.put(x, y, z, 0.17, COL.white, lit, CELL.glow, 0, 0.9);
    }
    // cá nhảy dưới ao: vọt lên, uốn mình, rơi tõm
    if (still.pond) {
      const p = still.pond;
      const t = clock.elapsedTime;
      const since = t % FISH.every;
      const at = fishSpot(Math.floor(t / FISH.every));
      const [x, z] = [p.x + at.x * p.rx, p.z + at.z * p.rz];
      const k = since / FISH.air;
      if (k < 1) {
        const rot = -Math.atan2(0.7 * TURN.value.y, 2 * Math.cos(k * Math.PI));
        const y = Math.sin(k * Math.PI) * 0.68 - 0.05;
        sky.put(x + (k - 0.5) * 0.7, y, z, 0.44, KOI, Math.min(1, (y + 0.05) * 9), CELL.streak, rot + Math.sin(t * 26) * 0.14, 0, 1.15);
      }
      for (const [at0, dx] of [[0, -0.35], [FISH.air, 0.35]]) {
        const u = (since - at0) / 0.55;
        if (u <= 0 || u >= 1) continue;
        for (let i = 0; i < 6; i++) {
          const a = i * 1.05;
          sky.put(x + dx + Math.cos(a) * u * 0.32, u * 1.1 - u * u * 1.15, z + Math.sin(a) * u * 0.32, 0.12 * (1 - u * 0.5), COL.white, 0.9 * (1 - u), CELL.glow);
        }
      }
    }
    // núi lửa phun: miệng rực lên, đá lửa bắn vòng cung, rơi xuống sườn
    for (const s of still.craters) {
      const u = (now + s.tone * ERUPT.every) % ERUPT.every;
      const warm = u < ERUPT.last ? Math.sin(Math.min(1, u / ERUPT.last) * Math.PI) : 0;
      sky.put(s.x, s.top, s.z, (1.5 + warm * 2.2) * s.s, COL.orange, 0.35 + warm * 0.5, CELL.glow, 0, 0.85);
      if (!warm) continue;
      for (let i = 0; i < (high ? 14 : 8); i++) {
        const k = (u - frac(i * 0.618) * (ERUPT.last - 1.1)) / 1.1;
        if (k <= 0 || k >= 1) continue;
        const a = i * 2.4;
        const r = (0.5 + frac(i * 0.37) * 1.1) * k;
        const y = s.top + k * (3.4 + frac(i * 0.71) * 1.4) - k * k * 4.6;
        sky.put(s.x + Math.cos(a) * r, y, s.z + Math.sin(a) * r, 0.42, COL.orange, 0.8 * (1 - k * 0.5), CELL.glow, 0, 0.8);
        sky.put(s.x + Math.cos(a) * r, y, s.z + Math.sin(a) * r, 0.22, COL.yellow, 1 - k * 0.6, CELL.ball, a + k * 5, 0.5);
      }
    }
    // ── vũng độc: nước xanh sánh mép lượn, bọt nổi lên rồi vỡ ──
    for (const p of g.puddles) {
      const left = p.until - g.t;
      const k = Math.min(1, left / 0.5);
      const ink = poolInk(p);
      const grow = 0.92 + k * 0.08 + Math.sin(now * 3 + p.id) * 0.012;
      floor.put(p.x, 0.05, p.z, p.r * 2.9 * grow, ink[3], (p.fire ? 0.75 : 0.5) * k, CELL.glow, 0, p.fire ? 0.5 : 0.3);
      floor.put(p.x, 0.055, p.z, p.r * 2.25 * grow, ink[2], 0.94 * k, CELL.pool, p.id + Math.sin(now * 0.5 + p.id) * 0.12, p.fire || p.loot ? 0.12 : 0);
      if (p.fire) {
        // lửa cháy trên mặt đường: lưỡi lửa cao thấp lệch nhịp, giữa cao hơn mép, tàn bay lên
        for (let i = 0, n = high ? 9 : 6; i < n; i++) {
          const a = i * 2.4 + p.id;
          const d = Math.sqrt((i + 0.4) / n) * p.r * 0.82;
          const w = now * 8 + i * 1.7;
          const size = (0.95 - (d / p.r) * 0.4) * (0.85 + 0.2 * Math.sin(w)) * k;
          sky.put(p.x + Math.cos(a) * d, size * 0.55, p.z + Math.sin(a) * d, size, i % 2 ? COL.orange : COL.fire, 0.95, CELL.flame, Math.sin(w * 0.6) * 0.16, 0.3, 1.35 + Math.sin(w * 1.4) * 0.15);
        }
        if (puffNow && P.rnd() < 0.3) {
          const b = P.add(P.rnd() < 0.7 ? "spark" : "puff", p.x + (P.rnd() - 0.5) * p.r, 0.7, p.z + (P.rnd() - 0.5) * p.r, P.rnd() < 0.5 ? COL.yellow : COL.orange, 0.9, 0.26, 0.05);
          b.vy = 1.8;
          b.add = 0.5;
        }
        continue;
      }
      if (p.loot)
        // vàng lỏng: chớp lấp lánh chỗ này chỗ kia
        for (let i = 0, n = high ? 6 : 4; i < n; i++) {
          const c = now * 1.1 + i * 0.29 + p.id * 0.7;
          const u = c % 1;
          const seed = Math.floor(c) * 5 + i * 17 + p.id;
          const a = jitter(seed, 3) * 6.283;
          const d = Math.sqrt(jitter(seed, 4) + 0.5) * p.r * 0.85;
          sky.put(p.x + Math.cos(a) * d, 0.16, p.z + Math.sin(a) * d, 0.75 * Math.sin(u * 3.14), COL.cream, 0.95 * k, CELL.spark, u * 1.5, 0.6);
        }
      // chỗ chứa bọt cố định theo vũng: mỗi bọt phồng lên, nổ rồi mọc chỗ khác
      for (let i = 0, n = (high ? 6 : 3) + (p.weaken ? 3 : 0); i < n; i++) {
        const c = now * (p.weaken ? 1.7 : 0.9) + i * 0.37 + p.id * 0.61;
        const u = c % 1;
        const seed = Math.floor(c) * 7 + i * 13 + p.id * 3;
        const a = jitter(seed, 1) * 6.283;
        const d = Math.sqrt(jitter(seed, 2) + 0.5) * p.r * 0.8;
        const x = p.x + Math.cos(a) * d;
        const z = p.z + Math.sin(a) * d;
        if (u < 0.8) sky.put(x, 0.1 + u * 0.12, z, 0.34 * Math.sqrt(u) * k, ink[1], 0.95 * k, CELL.bubble, 0, 0.05);
        else floor.put(x, 0.07, z, 0.3 + (u - 0.8) * 2, ink[1], (1 - u) * 4 * k, CELL.ring, 0, 0.2);
      }
      if (puffNow && P.rnd() < (p.weaken ? 0.4 : 0.14)) {
        const b = P.add("puff", p.x + (P.rnd() - 0.5) * p.r, 0.2, p.z + (P.rnd() - 0.5) * p.r, ink[1], 1, 0.3, 0.75);
        b.vy = 0.8;
        b.alpha = 0.6;
        b.rot = P.rnd() - 0.5;
      }
    }
    // ── thiên thạch: vòng phép đỏ báo trên đất, rồi khối đá cháy lao xuống kéo đuôi lửa ──
    const FALL = 0.5;
    for (const m of g.meteors) {
      const left = m.at - g.t;
      const pulse = 1 + Math.sin(now * 14) * 0.05;
      const R = SKILLS.meteor.radius * 2;
      floor.put(m.x, 0.08, m.z, R * pulse * 1.1, COL.fire, 0.95, CELL.rune, now * 1.6, 0.25);
      floor.put(m.x, 0.07, m.z, R, COL.orange, 0.5, CELL.glow, 0, 0.5);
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
        const vl = Math.hypot(4, 11, 3);
        const rot = Math.atan2((4 * ve[4] - 11 * ve[5] + 3 * ve[6]) / vl, (4 * ve[0] - 11 * ve[1] + 3 * ve[2]) / vl) - Math.PI / 2;
        sky.put(x, y, z, 3.4, COL.fire, 0.8, CELL.glow, 0, 0.5);
        sky.put(x - 0.45, y + 1.25, z - 0.34, 1.7, COL.fire, 0.95, CELL.streak, rot, 0.25, 2.4);
        sky.put(x - 0.25, y + 0.7, z - 0.2, 1.15, COL.yellow, 0.95, CELL.streak, rot, 0.3, 2);
        const b = P.add("ball", x, y + 0.4, z, COL.yellow, 0.5, 0.9, 0.5);
        b.rot = P.rnd() * 6;
        b.add = 0.3;
        b.fades = true;
        b.col2.copy(COL.soot);
      }
    }
    // trùm: tàn bay quanh người + bụi theo bước chân
    if (puffNow)
      for (const en of g.enemies) {
        const aura = AURA[en.kind];
        if (!aura) continue;
        if (P.rnd() < 0.55) {
          const b = P.add("spark", en.x + (P.rnd() - 0.5) * 1.6, 0.4 + P.rnd() * 2.2, en.z + (P.rnd() - 0.5) * 1.6, aura[P.rnd() < 0.5 ? 0 : 1], 0.9, 0.34, 0);
          b.vy = 1.2 + P.rnd();
          b.add = 0.5;
        }
        if (P.rnd() < 0.2 && en.frozenUntil <= g.t && !en.held) P.puffs(en.x, 0.15, en.z, 1, COL.dust, 1, 0.8, 0.6, 0.4);
      }

    // ── Tinh Anh và chiêu trùm: đọc thẳng trạng thái của quái nên tạm dừng vẫn còn nguyên ──
    for (const en of g.enemies) {
      const skill = en.castUntil > g.t ? bossSkill(en.kind) : undefined;
      if (skill) {
        const col = CAST[skill.cast];
        const k = Math.min(1, 1 - (en.castUntil - g.t) / skill.windup);
        const blink = 0.6 + 0.4 * Math.sin(now * (10 + 16 * k));
        // vòng cảnh báo khép dần quanh trùm
        floor.put(en.x, 0.08, en.z, 4.4, col, 0.75, CELL.warn, now * 1.2, 0.2);
        floor.put(en.x, 0.07, en.z, 4.4 * k, col, 0.6 * blink, CELL.glow, 0, 0.45);
        sky.put(en.x, 1.4, en.z, 3.4 + k * 1.4, col, 0.22 + 0.25 * k, CELL.glow, 0, 0.6);
        if (skill.cast === "charge") {
          // mũi tên đỏ chạy dọc đoạn đường sắp bị húc
          const len = ENEMIES[en.kind].speed * BOSS_SKILLS.boar.speed * BOSS_SKILLS.boar.dur;
          for (let d = 1; d < len + 1; d += 0.62) {
            const q = pointAt(g.lanes[en.lane], en.dist + d);
            floor.put(q.x, 0.085, q.z, 1.25, col, 0.35 + 0.6 * Math.max(0, Math.sin(now * 9 - d * 1.6)), CELL.chevron, q.angle + Math.PI, 0.2);
          }
        } else if (skill.cast === "heal") {
          floor.put(en.x, 0.075, en.z, skill.radius * 2.1, col, 0.5, CELL.rune, now * 0.8, 0.3);
        }
        // hạt sáng bị hút vào người trùm
        if (puffNow)
          for (let i = 0; i < (high ? 3 : 2); i++) {
            const a = P.rnd() * 6.283;
            const b = P.add("streak", en.x + Math.cos(a) * 2.4, 1.2 + P.rnd() * 1.4, en.z + Math.sin(a) * 2.4, col, 0.34, 0.34, 0.12);
            b.vx = -Math.cos(a) * 6.4;
            b.vz = -Math.sin(a) * 6.4;
            b.aim = true;
            b.stretch = 2.6;
            b.add = 0.4;
          }
      }
      if (en.chargeUntil > g.t) {
        const dx = Math.sin(en.angle);
        const dz = Math.cos(en.angle);
        floor.put(en.x + dx * 0.9, 0.08, en.z + dz * 0.9, 3, CAST.charge, 0.6, CELL.glow, 0, 0.5);
        if (puffNow) {
          P.puffs(en.x - dx * 1.1, 0.3, en.z - dz * 1.1, 4, COL.dust, 1.8, 1.5, 0.75, 0.9);
          P.mark("cracks", en.x, en.z, 1.8, COL.scorch, 1.8, 0.6);
          for (let i = 0; i < 4; i++) {
            const side = (P.rnd() - 0.5) * 2.4;
            const b = P.add("streak", en.x - dx * 0.6 + dz * side, 0.4 + P.rnd() * 2, en.z - dz * 0.6 - dx * side, i % 2 ? COL.white : COL.cream, 0.26, 0.4, 0.2);
            b.vx = dx * 3;
            b.vz = dz * 3;
            b.aim = true;
            b.stretch = 5;
            b.add = 0.35;
          }
        }
      }
      if (en.elite) {
        const role = ENEMIES[en.kind].role;
        const R = ENEMY_LOOK[en.kind].shadow;
        if (role === "runner") {
          // luồng gió rộng đúng tầm ảnh hưởng: con nào trong vòng thì chạy nhanh
          floor.put(en.x, 0.065, en.z, ELITE.hasteRadius * 2.2, WIND_INK, 0.5, CELL.swirl, -now * 2.6, 0.2);
          floor.put(en.x, 0.07, en.z, R * 2.1, COL.gold, 0.85, CELL.swirl, now * 3.4, 0.25);
          if (puffNow)
            for (const o of g.enemies) {
              if (ENEMIES[o.kind].role !== "runner" || P.rnd() > 0.3 || Math.hypot(o.x - en.x, o.z - en.z) > ELITE.hasteRadius || o.frozenUntil > g.t) continue;
              const [dx, dz] = [Math.sin(o.angle), Math.cos(o.angle)];
              const b = P.add("streak", o.x - dx * 0.75 + (P.rnd() - 0.5) * 0.7, 0.3 + P.rnd() * 0.8, o.z - dz * 0.75 + (P.rnd() - 0.5) * 0.7, WIND_INK, 0.3, 0.2, 0.1);
              b.vx = dx * 0.8;
              b.vz = dz * 0.8;
              b.aim = true;
              b.stretch = 5;
              b.add = 0.25;
            }
        } else if (role === "tank") {
          floor.put(en.x, 0.07, en.z, R * 1.95, en.ward > 0 ? COL.cyan : STONE, en.ward > 0 ? 0.75 : 0.3, CELL.rune, now * 0.7, 0.25);
          if (en.ward > 0) sky.put(en.x, 0.95, en.z, R * 2.2, COL.cyan, 0.16, CELL.glow, 0, 0.6);
        } else {
          // ba đốm ba màu quay quanh: báo trước sẽ tách ba
          for (let i = 0; i < 3; i++) {
            const a = now * 2.6 + i * 2.094;
            const [x, z] = [en.x + Math.cos(a) * R * 1.15, en.z + Math.sin(a) * R * 1.15];
            floor.put(x, 0.07, z, 1.1, TRIO[i], 0.8, CELL.glow, 0, 0.4);
            sky.put(x, FLY_Y + 0.5 + Math.sin(now * 3 + i) * 0.2, z, 0.42, TRIO[i], 1, CELL.bubble, 0, 0.25);
          }
        }
      }
      // choáng: ba ngôi sao quay trên đầu, tia điện chạy quanh người
      const shock = shocks.current.get(en.id);
      if (shock !== undefined) {
        if (shock <= g.t) shocks.current.delete(en.id);
        else {
          const top = (ENEMY_LOOK[en.kind].top ?? ENEMY_LOOK[en.kind].height) * (en.elite ? ELITE_SIZE : 1) + (ENEMIES[en.kind].flying ? FLY_Y : 0) + 0.1;
          for (let i = 0; i < 3; i++) {
            const a = now * 5 + i * 2.094;
            sky.put(en.x + Math.cos(a) * 0.5, top + Math.sin(a * 2) * 0.06, en.z + Math.sin(a) * 0.5, 0.42, COL.yellow, 1, CELL.dizzy, now * 3 + i, 0.15);
          }
          sky.put(en.x, top * 0.5, en.z, 1.7, COL.lilac, 0.8, CELL.arc, Math.floor(now * 14) * 1.3, 0.35);
        }
      }
      // dính axit: giọt vàng xanh chảy quanh người
      if (puffNow && en.weakUntil > g.t && P.rnd() < 0.3) {
        const b = P.add("bubble", en.x + (P.rnd() - 0.5) * 0.7, 0.5 + P.rnd() * 0.7, en.z + (P.rnd() - 0.5) * 0.7, ACID[1], 0.5, 0.08, 0.24);
        b.vy = 0.7;
      }
    }

    // ── tia sét, mũi băng, tinh thể, cột sáng: tính thẳng theo tuổi của sự kiện ──
    let nz = 0;
    let ns = 0;
    /** Một đốt tia sét: lõi trắng và vỏ tím */
    const seg = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, w: number) => {
      if (nz >= MAX_BOLT || !core.current || !halo.current) return;
      _a.set(x1, y1, z1);
      _b.set(x2, y2, z2);
      const len = _a.distanceTo(_b);
      if (len < 1e-3) return;
      _q.setFromUnitVectors(_up, _d.subVectors(_b, _a).divideScalar(len));
      _a.add(_b).multiplyScalar(0.5);
      core.current.setMatrixAt(nz, _m.compose(_a, _q, _s.set(0.034 * w, len * 1.03, 0.034 * w)));
      halo.current.setMatrixAt(nz++, _m.compose(_a, _q, _s.set(0.085 * w, len * 1.05, 0.085 * w)));
    };
    const spike = (x: number, y: number, z: number, h: number, w: number, tilt: number, yaw: number) => {
      if (ns < MAX_SPIKE && spikes.current && h > 0.01) spikes.current.setMatrixAt(ns++, _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(tilt, yaw, 0, "YXZ")), _s.set(w, h, w)));
    };
    let bolts = 0;
    for (const f of ctrl.fx) {
      const age = now - f.at;
      const e = f.ev;
      if (e.type === "zap" && age < 0.24 && ++bolts <= 24) {
        const t = topOf(e.from);
        // chớp ba nhịp: mỗi nhịp một dáng tia, nhịp sau mảnh hơn
        const beat = Math.floor(age / 0.05);
        const flick = f.at + beat * 1.7;
        const w = (1 - age / 0.24) * (1 + t.level * 0.25) * (beat === 1 ? 0.7 : 1);
        for (let i = 1; i < e.points.length; i++) {
          const first = i === 1;
          const ax = first ? t.x : e.points[i - 1].x;
          const ay = first ? t.y : 0.75;
          const az = first ? t.z : e.points[i - 1].z;
          const b = e.points[i];
          const N = high ? 7 : 5;
          let px = ax;
          let py = ay;
          let pz = az;
          for (let s = 1; s <= N; s++) {
            const k = s / N;
            const j = s < N ? 0.62 : 0;
            const nx = ax + (b.x - ax) * k + jitter(flick, i * 7 + s) * j;
            const ny = ay + (0.75 - ay) * k + jitter(flick, i * 11 + s) * j;
            const nzz = az + (b.z - az) * k + jitter(flick, i * 13 + s) * j;
            // tia chính to ở gốc, nhỏ dần về ngọn
            const wk = w * (1.25 - k * 0.45) * (first ? 1 : 0.75);
            seg(px, py, pz, nx, ny, nzz, wk);
            if (bolts <= 8) sky.put(nx, ny, nzz, 0.85 * wk + 0.2, COL.violet, 0.5 * w, CELL.glow, 0, 0.45);
            // nhánh phụ hai đốt, nhọn dần
            if (s % 2 === 0 && s < N) {
              const bx = nx + jitter(flick, s * 17 + i) * 1.1;
              const by = ny - 0.1 + jitter(flick, s * 19 + i) * 0.6;
              const bz = nzz + jitter(flick, s * 23 + i) * 1.1;
              seg(nx, ny, nzz, bx, by, bz, wk * 0.5);
              seg(bx, by, bz, bx + jitter(flick, s * 29 + i) * 0.8, by - 0.25, bz + jitter(flick, s * 31 + i) * 0.8, wk * 0.26);
            }
            px = nx;
            py = ny;
            pz = nzz;
          }
        }
      } else if (e.type === "frost" && age < SHATTER) {
        if (age < FROST_FLY) {
          // mũi băng phóng từ đỉnh tháp, kéo vệt sương
          const t = topOf(e.from);
          const k = age / FROST_FLY;
          _d.set(e.x - t.x, 0.5 - t.y, e.z - t.z);
          const x = t.x + _d.x * k;
          const y = t.y + _d.y * k;
          const z = t.z + _d.z * k;
          _d.normalize();
          const rot = Math.atan2(_d.x * ve[4] + _d.y * ve[5] + _d.z * ve[6], _d.x * ve[0] + _d.y * ve[1] + _d.z * ve[2]) - Math.PI / 2;
          if (ns < MAX_SPIKE && spikes.current) spikes.current.setMatrixAt(ns++, _m.compose(_p.set(x, y, z).addScaledVector(_d, -0.4), _q.setFromUnitVectors(_up, _d), _s.set(1.1, 0.8, 1.1)));
          sky.put(x - _d.x * 0.6, y - _d.y * 0.6, z - _d.z * 0.6, 0.55, COL.ice, 0.85, CELL.streak, rot, 0.3, 3);
          sky.put(x, y, z, 1.1, COL.ice, 0.7, CELL.glow, 0, 0.5);
          if (puffNow) P.add("puff", x, y, z, COL.iceWhite, 0.35, 0.3, 0.5);
        } else {
          // tinh thể đâm lên lệch nhịp nhau thành vòng quanh chân, ngả ra ngoài: không che mất con quái
          const k = age - FROST_FLY;
          const n = high ? 8 : 6;
          for (let i = 0; i < n; i++) {
            const a = (i / n) * 6.283 + f.at * 5 + jitter(f.at, i) * 0.5;
            const r = 0.46 + jitter(f.at, i + 9) * 0.16;
            const h = (i % 3 ? 0.48 : 0.74) + jitter(f.at, i + 20) * 0.24;
            spike(e.x + Math.sin(a) * r, -0.04, e.z + Math.cos(a) * r, h * pop((k - i * 0.012) / 0.16), 0.72 + h * 0.5, i % 3 ? 0.62 : 0.42, a);
          }
          sky.put(e.x, 0.4, e.z, 1.7, COL.ice, 0.34 * (1 - k / SHATTER), CELL.glow, 0, 0.6);
        }
      } else if (e.type === "upgrade" && age < 0.95) {
        const k = age / 0.95;
        const w = Math.min(1, k * 7) * (1 - k * k);
        sky.put(e.x, 2, e.z, 2.5 * (0.5 + w * 0.5), COL.gold, 0.8 * w, CELL.beam, 0, 0.4, 1.9);
        sky.put(e.x, 2.2, e.z, 1 * (0.4 + w * 0.6), COL.cream, 0.42 * w, CELL.beam, 0, 0.5, 4.2);
      }
    }
    // quái đang bị Đóng Băng: tinh thể quanh chân
    for (const en of g.enemies) {
      if (en.frozenUntil <= g.t || shocks.current.get(en.id) === en.frozenUntil) continue;
      const R = isBoss(en.kind) ? 1.1 : en.elite ? 0.72 : 0.5;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * 6.283 + en.id;
        spike(en.x + Math.sin(a) * R, 0, en.z + Math.cos(a) * R, (0.5 + (i % 2) * 0.35) * (R + 0.5), 1.1, 0.4, a);
      }
    }

    P.runBits(dt, sky, floor, view);
    P.runSolids(dt, solidRefs.current);
    show(ball.current, nb);
    show(ballLine.current, nb);
    show(arrows.current, na);
    show(flasks.current, nf);
    show(spikes.current, ns);
    show(core.current, nz);
    show(halo.current, nz);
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
        <meshLambertMaterial color="#ffffff" emissive="#5a6a3a" emissiveIntensity={0.7} />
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
      <instancedMesh ref={spikes} args={[geos.spike, undefined, MAX_SPIKE]} count={0} frustumCulled={false}>
        <meshLambertMaterial vertexColors emissive="#2f9fe6" emissiveIntensity={0.42} />
      </instancedMesh>
      <instancedMesh ref={halo} args={[geos.bolt, undefined, MAX_BOLT]} count={0} frustumCulled={false} renderOrder={5}>
        <meshBasicMaterial color="#8a35ff" transparent opacity={0.62} depthWrite={false} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={core} args={[geos.bolt, undefined, MAX_BOLT]} count={0} frustumCulled={false} renderOrder={6}>
        <meshBasicMaterial color="#fbf2ff" transparent depthWrite={false} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}
