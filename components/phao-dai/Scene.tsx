"use client";
/**
 * Cảnh 3D "Pháo Đài Pha Lê": camera trực giao nhìn chéo (kiểu isometric), mô hình low-poly + texture vẽ bằng code.
 * Chỉ ĐỌC trạng thái engine (Controller) mỗi khung hình; thao tác của người chơi đi qua callback lên GameView.
 * GĐ 2: nền vẽ tay theo bản đồ (textures.ts), sông dung nham + cầu, sương, mây, đuốc, hạt hiệu ứng, thiên thạch,
 * rung màn hình, chế độ ngắm kỹ năng; `high = false` tắt bóng đổ, bớt trang trí / hạt cho máy yếu.
 */
import { useFrame, useThree } from "@react-three/fiber";
import { OrthographicCamera } from "@react-three/drei";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { ENEMIES, SKILLS, TOWERS, type EnemyKind, type TowerKind } from "@/lib/phao-dai/config";
import { distanceToPath, type MapDef } from "@/lib/phao-dai/map";
import type { GameEvent } from "@/lib/phao-dai/sim";
import { createRng } from "@/lib/world/rng";
import type { Controller } from "./controller";
import { BAT_Y, HP_BAR_Y, PALETTE, crystalClusterGeometry, deadTreeGeometry, enemyGeometry, rockGeometry, torchGeometry, treeGeometry } from "./models";
import { brickTexture, cliffTexture, cloudTexture, groundTexture, lavaTexture, plankTexture, softTexture } from "./textures";

export interface TowerView {
  id: number;
  pad: number;
  kind: TowerKind;
  level: number;
}

interface SceneProps {
  ctrl: Controller;
  towers: TowerView[];
  selectedPad: number | null;
  onSelectPad: (pad: number) => void;
  onEvents: (ev: GameEvent[]) => void;
  onFrame: () => void;
  /** Khoảng trống (px) dành cho thanh trên / dưới của giao diện */
  insetTop: number;
  insetBottom: number;
  /** Đồ hoạ cao (bóng đổ, nhiều trang trí / hạt) */
  high: boolean;
  /** Đang chọn chỗ thả Mưa Thiên Thạch */
  targeting: boolean;
  onTarget: (x: number, z: number) => void;
}

const ENEMY_KINDS: EnemyKind[] = ["wolf", "golem", "bat", "boss"];
const MAX_ENEMIES: Record<EnemyKind, number> = { wolf: 64, golem: 32, bat: 48, boss: 2 };
const TOWER_TOP: Record<TowerKind, number> = { cannon: 1.15, tesla: 2.0, frost: 1.65 };

export function Scene(p: SceneProps) {
  const map = p.ctrl.game.map;
  const th = map.theme;
  const lava = !!th.river;
  return (
    <>
      <CameraRig ctrl={p.ctrl} insetTop={p.insetTop} insetBottom={p.insetBottom} />
      <Loop ctrl={p.ctrl} onEvents={p.onEvents} onFrame={p.onFrame} />
      {th.mist > 0 && <fog attach="fog" args={[th.skyBottom, 48, 48 + 22 / (th.mist * 0.75)]} />}
      <hemisphereLight args={[lava ? "#ffe2c4" : "#dff1ff", lava ? "#6a3a2a" : "#5a7a4a", lava ? 1.2 : 1.4]} />
      <directionalLight
        position={[-8, 16, 10]}
        intensity={lava ? 1.9 : th.mist ? 1.8 : 2.2}
        color={lava ? "#ffd6a8" : "#ffffff"}
        castShadow={p.high}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-16}
        shadow-camera-right={16}
        shadow-camera-top={14}
        shadow-camera-bottom={-14}
        shadow-bias={-0.0008}
      />
      <Board map={map} high={p.high} />
      {th.river && <River ctrl={p.ctrl} map={map} />}
      <Decor map={map} high={p.high} />
      <Clouds map={map} high={p.high} />
      <Torches ctrl={p.ctrl} map={map} />
      <Portal ctrl={p.ctrl} />
      <Castle ctrl={p.ctrl} />
      {map.pads.map((pad, i) => (
        <Pad key={i} index={i} x={pad.x} z={pad.z} selected={p.selectedPad === i} hasTower={p.towers.some((t) => t.pad === i)} onSelect={p.onSelectPad} />
      ))}
      {p.towers.map((t) => (
        <TowerModel key={t.id} ctrl={p.ctrl} tower={t} onSelect={p.onSelectPad} high={p.high} />
      ))}
      <RangeRing ctrl={p.ctrl} towers={p.towers} selectedPad={p.selectedPad} />
      <Enemies ctrl={p.ctrl} high={p.high} />
      <Shots ctrl={p.ctrl} />
      <Meteors ctrl={p.ctrl} />
      <Effects ctrl={p.ctrl} />
      <Particles ctrl={p.ctrl} high={p.high} />
      {p.targeting && <TargetPlane map={map} onTarget={p.onTarget} />}
    </>
  );
}

// ───────────── Vòng lặp + camera ─────────────

function Loop({ ctrl, onEvents, onFrame }: { ctrl: Controller; onEvents: (ev: GameEvent[]) => void; onFrame: () => void }) {
  useFrame((_, delta) => {
    const ev = ctrl.tick(delta);
    if (ev.length) onEvents(ev);
    onFrame();
  }, -1);
  return null;
}

/** Biên độ rung màn hình (đơn vị thế giới) theo hiệu ứng gần đây */
function shakeAmount(ctrl: Controller) {
  let a = 0;
  for (let i = ctrl.fx.length - 1; i >= 0; i--) {
    const f = ctrl.fx[i];
    const age = ctrl.clock - f.at;
    if (age > 0.5) break;
    const t = f.ev.type;
    if (t === "meteor") a = Math.max(a, 0.28 * (1 - age / 0.5));
    else if (t === "leak") a = Math.max(a, 0.16 * Math.max(0, 1 - age / 0.35));
    else if (t === "boom") a = Math.max(a, 0.035 * Math.max(0, 1 - age / 0.15));
  }
  return a;
}

/** Camera trực giao: dọc màn hình thì xoay để đường đi chạy từ trên xuống; thu phóng vừa khít bản đồ; rung khi nổ lớn */
function CameraRig({ ctrl, insetTop, insetBottom }: { ctrl: Controller; insetTop: number; insetBottom: number }) {
  const cam = useRef<THREE.OrthographicCamera>(null);
  const base = useRef(new THREE.Vector3());
  const size = useThree((s) => s.size);
  const dom = useThree((s) => s.gl.domElement);
  useLayoutEffect(() => {
    const c = cam.current;
    if (!c) return;
    const { width: W, depth: D } = ctrl.game.map;
    const portrait = size.height > size.width * 1.05;
    const az = portrait ? Math.PI / 2 + 0.22 : 0.32;
    const el = portrait ? 1.05 : 0.92;
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    c.position.copy(dir.clone().multiplyScalar(60));
    c.up.set(0, 1, 0);
    c.lookAt(0, 0, 0);
    c.updateMatrixWorld();
    // khung bao bản đồ trong không gian camera
    const inv = c.matrixWorldInverse;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const x of [-W / 2, W / 2])
      for (const z of [-D / 2, D / 2])
        for (const y of [-1.8, 1.5]) {
          const v = new THREE.Vector3(x, y, z).applyMatrix4(inv);
          minX = Math.min(minX, v.x);
          maxX = Math.max(maxX, v.x);
          minY = Math.min(minY, v.y);
          maxY = Math.max(maxY, v.y);
        }
    const availH = Math.max(120, size.height - insetTop - insetBottom);
    const zoom = Math.min(size.width / (maxX - minX), availH / (maxY - minY)) * 0.97;
    // dời tâm: khung bao vào giữa vùng còn trống giữa hai thanh giao diện
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2 + (insetBottom - insetTop) / 2 / zoom;
    const right = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1);
    c.position.addScaledVector(right, cx).addScaledVector(up, cy);
    base.current.copy(c.position);
    c.zoom = zoom;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    // chụp ma trận lúc đứng yên: phần rung màn hình không làm lệch điểm bấm (test e2e, chữ sát thương)
    const view = c.matrixWorldInverse.clone();
    const proj = c.projectionMatrix.clone();
    ctrl.setProjector((x, y, z) => {
      // toạ độ điểm ảnh trên trang (cộng vị trí canvas)
      const v = new THREE.Vector3(x, y, z).applyMatrix4(view).applyMatrix4(proj);
      const r = dom.getBoundingClientRect();
      return { x: r.left + ((v.x + 1) / 2) * size.width, y: r.top + ((1 - v.y) / 2) * size.height };
    });
  }, [size, ctrl, insetTop, insetBottom, dom]);
  useFrame(() => {
    const c = cam.current;
    if (!c) return;
    const a = shakeAmount(ctrl);
    c.position.copy(base.current);
    if (a > 0.001) {
      const t = ctrl.clock;
      c.position.x += Math.sin(t * 97) * a;
      c.position.y += Math.sin(t * 83 + 1.3) * a * 0.6;
      c.position.z += Math.cos(t * 89) * a;
    }
  });
  return <OrthographicCamera ref={cam} makeDefault near={0.1} far={200} />;
}

// ───────────── Bản đồ tĩnh ─────────────

/** Đảo nổi: mặt vẽ tay (cỏ + đường + sông), vách đá xếp lớp, rễ đá treo bên dưới */
function Board({ map, high }: { map: MapDef; high: boolean }) {
  const { width: W, depth: D, theme: th } = map;
  const ground = useMemo(() => groundTexture(map, high), [map, high]);
  const mats = useMemo(() => {
    const side = (len: number) => {
      const t = cliffTexture(th.cliff).clone();
      t.repeat.set(len / 4, 0.5);
      return new THREE.MeshStandardMaterial({ map: t, color: "#ffffff", flatShading: true });
    };
    const top = new THREE.MeshStandardMaterial({ color: th.grassDark });
    const bottom = new THREE.MeshStandardMaterial({ color: th.cliff });
    return [side(D), side(D), top, bottom, side(W), side(W)];
  }, [W, D, th.cliff, th.grassDark]);
  const roots = useMemo(() => {
    const r = createRng(4242);
    return Array.from({ length: 16 }, () => ({
      x: (r.next() - 0.5) * (W - 3),
      z: (r.next() - 0.5) * (D - 3),
      h: 1.4 + r.next() * 2.2,
      w: 0.9 + r.next() * 1.4,
    }));
  }, [W, D]);
  return (
    <group>
      <mesh position={[0, -0.6, 0]} material={mats} receiveShadow>
        <boxGeometry args={[W, 1.2, D]} />
      </mesh>
      <mesh position={[0, 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial map={ground} roughness={0.95} />
      </mesh>
      {/* mép cỏ phủ xuống vách */}
      <mesh position={[0, -0.09, 0]}>
        <boxGeometry args={[W + 0.08, 0.14, D + 0.08]} />
        <meshStandardMaterial color={th.grassDark} flatShading />
      </mesh>
      <mesh position={[0, -1.6, 0]}>
        <boxGeometry args={[W - 1.2, 0.8, D - 1.2]} />
        <meshStandardMaterial color={th.cliff} flatShading />
      </mesh>
      {roots.map((r, i) => (
        <mesh key={i} position={[r.x, -2 - r.h / 2, r.z]} rotation={[Math.PI, i, 0]}>
          <coneGeometry args={[r.w, r.h, 5]} />
          <meshStandardMaterial color={i % 2 ? th.cliff : new THREE.Color(th.cliff).multiplyScalar(0.8)} flatShading />
        </mesh>
      ))}
    </group>
  );
}

/** Sông dung nham chảy (texture dịch dần), thác dung nham hai đầu, cầu gỗ chỗ đường cắt qua */
function River({ ctrl, map }: { ctrl: Controller; map: MapDef }) {
  const rv = map.theme.river!;
  const D = map.depth;
  const tex = useMemo(() => {
    const t = lavaTexture().clone();
    t.repeat.set(1, D / 4);
    return t;
  }, [D]);
  const fall = useMemo(() => {
    const t = lavaTexture().clone();
    t.repeat.set(1, 1);
    return t;
  }, []);
  const plank = useMemo(() => {
    const t = plankTexture().clone();
    t.repeat.set(2, 1);
    return t;
  }, []);
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  const flow = useRef<THREE.MeshBasicMaterial>(null);
  const falls = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  useFrame((_, d) => {
    // dịch texture qua vật liệu (dung nham chảy dọc sông, đổ xuống vách)
    if (flow.current?.map) flow.current.map.offset.y -= d * 0.06;
    const f = falls.current[0]?.map;
    if (f) f.offset.y += d * 0.4;
    if (glow.current) glow.current.opacity = 0.35 + Math.sin(ctrl.clock * 2.4) * 0.12;
  });
  // chỗ đường cắt ngang sông
  const bridges = useMemo(() => {
    const out: number[] = [];
    const pts = map.path;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      if (Math.abs(a.z - b.z) < 1e-6 && Math.min(a.x, b.x) < rv.x && Math.max(a.x, b.x) > rv.x) out.push(a.z);
    }
    return out;
  }, [map.path, rv.x]);
  const soft = softTexture();
  return (
    <group>
      <mesh position={[rv.x, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[rv.width, D]} />
        <meshBasicMaterial ref={flow} map={tex} toneMapped={false} />
      </mesh>
      <mesh position={[rv.x, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[rv.width * 2.6, D]} />
        <meshBasicMaterial ref={glow} map={soft} color={rv.glow} transparent opacity={0.35} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[rv.x, -1.7, s * (D / 2 + 0.02)]} rotation={[0, s > 0 ? 0 : Math.PI, 0]}>
          <planeGeometry args={[rv.width, 3.4]} />
          <meshBasicMaterial
            ref={(m) => {
              falls.current[s > 0 ? 0 : 1] = m;
            }}
            map={fall}
            toneMapped={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
      <pointLight position={[rv.x, 1.2, 0]} color={rv.glow} intensity={10} distance={9} />
      {bridges.map((z, i) => (
        <group key={i} position={[rv.x, 0, z]}>
          <mesh position={[0, 0.08, 0]} castShadow receiveShadow>
            <boxGeometry args={[rv.width + 1.1, 0.1, 1.7]} />
            <meshStandardMaterial map={plank} color="#ffffff" />
          </mesh>
          {[-1, 1].map((s) => (
            <group key={s}>
              <mesh position={[0, 0.42, s * 0.86]} castShadow>
                <boxGeometry args={[rv.width + 1.1, 0.07, 0.07]} />
                <meshStandardMaterial color="#5b3a20" flatShading />
              </mesh>
              {[-1, 0, 1].map((k) => (
                <mesh key={k} position={[(k * (rv.width + 1)) / 2, 0.26, s * 0.86]} castShadow>
                  <boxGeometry args={[0.1, 0.36, 0.1]} />
                  <meshStandardMaterial color="#4a2e18" flatShading />
                </mesh>
              ))}
            </group>
          ))}
        </group>
      ))}
    </group>
  );
}

type DecorKind = "pine" | "round" | "rock" | "crystal" | "dead";

/** Cây, đá, cụm pha lê đặt ngẫu nhiên cố định (seed), tránh đường, bệ, lâu đài, sông; vẽ bằng InstancedMesh */
function Decor({ map, high }: { map: MapDef; high: boolean }) {
  const th = map.theme;
  const geos = useMemo(() => {
    const misty = th.mist > 0;
    return {
      pine: treeGeometry(false, misty ? "#3f7a5a" : PALETTE.leaf, misty ? "#5d9473" : PALETTE.leafLight),
      round: treeGeometry(true),
      rock: rockGeometry(th.river ? "#5a4a48" : th.mist ? "#8e96a3" : PALETTE.rock),
      crystal: crystalClusterGeometry(),
      dead: deadTreeGeometry(),
    } satisfies Record<DecorKind, THREE.BufferGeometry>;
  }, [th.mist, th.river]);
  const groups = useMemo(() => {
    const weights: [DecorKind, number][] = th.river
      ? [
          ["dead", 0.4],
          ["rock", 0.45],
          ["crystal", 0.15],
        ]
      : th.mist
        ? [
            ["pine", 0.55],
            ["rock", 0.3],
            ["crystal", 0.15],
          ]
        : [
            ["pine", 0.36],
            ["round", 0.34],
            ["rock", 0.15],
            ["crystal", 0.15],
          ];
    const r = createRng(20261213 + map.id.length);
    const want = Math.round(th.trees * (high ? 1 : 0.6));
    const out: { kind: DecorKind; x: number; z: number; s: number; rot: number }[] = [];
    for (let guard = 0; out.length < want && guard < 4000; guard++) {
      const x = (r.next() - 0.5) * (map.width - 1.2);
      const z = (r.next() - 0.5) * (map.depth - 1.2);
      if (distanceToPath(map.path, { x, z }) < 1.5) continue;
      if (map.pads.some((q) => Math.hypot(q.x - x, q.z - z) < 1.4)) continue;
      if (Math.hypot(map.core.x - x, map.core.z - z) < 2.6) continue;
      if (Math.hypot(map.path[0].x - x, map.path[0].z - z) < 1.8) continue;
      if (th.river && Math.abs(x - th.river.x) < th.river.width / 2 + 0.7) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 0.9)) continue;
      let k = r.next();
      let kind: DecorKind = weights[0][0];
      for (const [name, w] of weights) {
        if (k < w) {
          kind = name;
          break;
        }
        k -= w;
      }
      out.push({ kind, x, z, s: 0.8 + r.next() * 0.5, rot: r.next() * Math.PI * 2 });
    }
    const by: Partial<Record<DecorKind, typeof out>> = {};
    for (const o of out) (by[o.kind] ??= []).push(o);
    return Object.entries(by) as [DecorKind, typeof out][];
  }, [map, th, high]);
  return (
    <group>
      {groups.map(([kind, items]) => (
        <DecorBatch key={kind + items.length} geo={geos[kind]} items={items} glow={kind === "crystal"} shadow={high} />
      ))}
    </group>
  );
}

function DecorBatch({ geo, items, glow, shadow }: { geo: THREE.BufferGeometry; items: { x: number; z: number; s: number; rot: number }[]; glow: boolean; shadow: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    items.forEach((it, i) => m.setMatrixAt(i, _m.compose(_p.set(it.x, 0, it.z), _q.setFromAxisAngle(_yAxis, it.rot), _s.setScalar(it.s))));
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [items]);
  return (
    <instancedMesh ref={ref} args={[geo, undefined, items.length]} castShadow={shadow} receiveShadow={false}>
      <meshStandardMaterial vertexColors flatShading emissive={glow ? "#3aa6c8" : "#000000"} emissiveIntensity={glow ? 0.55 : 0} roughness={glow ? 0.3 : 0.9} />
    </instancedMesh>
  );
}

/** Mây trôi dưới đảo; bản đồ sương có thêm lớp sương trôi trên mặt */
function Clouds({ map, high }: { map: MapDef; high: boolean }) {
  const tex = cloudTexture();
  const refs = useRef<(THREE.Sprite | null)[]>([]);
  const items = useMemo(() => {
    const r = createRng(777);
    const list: { x: number; y: number; z: number; w: number; speed: number; opacity: number; over: boolean }[] = [];
    for (let i = 0; i < (high ? 8 : 4); i++) {
      const side = i % 2 ? 1 : -1;
      list.push({ x: (r.next() - 0.5) * map.width * 1.4, y: -3.5 - r.next() * 3, z: side * (map.depth / 2 + 1 + r.next() * 3), w: 6 + r.next() * 5, speed: 0.15 + r.next() * 0.2, opacity: 0.85, over: false });
    }
    const mist = map.theme.mist;
    if (mist > 0) {
      for (let i = 0; i < (high ? 10 : 5); i++) {
        list.push({ x: (r.next() - 0.5) * map.width, y: 1.6 + r.next() * 1.2, z: (r.next() - 0.5) * map.depth, w: 5 + r.next() * 4, speed: 0.25 + r.next() * 0.3, opacity: 0.32 * mist + 0.1, over: true });
      }
    }
    return list;
  }, [map, high]);
  useFrame((st) => {
    const t = st.clock.elapsedTime;
    const span = map.width * 1.6;
    items.forEach((it, i) => {
      const s = refs.current[i];
      if (!s) return;
      let x = it.x + t * it.speed;
      x = ((((x + span / 2) % span) + span) % span) - span / 2;
      s.position.set(x, it.y, it.z);
    });
  });
  return (
    <group>
      {items.map((it, i) => (
        <sprite
          key={i}
          ref={(s) => {
            refs.current[i] = s;
          }}
          position={[it.x, it.y, it.z]}
          scale={[it.w, it.w * 0.5, 1]}
          renderOrder={it.over ? 5 : -1}
        >
          <spriteMaterial map={tex} transparent opacity={it.opacity} depthWrite={false} fog={false} />
        </sprite>
      ))}
    </group>
  );
}

/** Đuốc hai bên cổng quái và cổng lâu đài: lửa nhấp nháy + quầng sáng */
function Torches({ ctrl, map }: { ctrl: Controller; map: MapDef }) {
  const geo = useMemo(() => torchGeometry(), []);
  const soft = softTexture();
  const spots = useMemo(() => {
    const a = map.path[0];
    const c = map.core;
    const last = map.path[map.path.length - 1];
    // vuông góc với hướng đường đi vào lâu đài
    const dx = c.x - last.x;
    const dz = c.z - last.z;
    const l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l;
    const nz = dx / l;
    return [
      { x: a.x + 1.1, z: a.z - 1.25 },
      { x: a.x + 1.1, z: a.z + 1.25 },
      { x: last.x - 0.3 + nx * 1.25, z: last.z + nz * 1.25 },
      { x: last.x - 0.3 - nx * 1.25, z: last.z - nz * 1.25 },
    ];
  }, [map]);
  const flames = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => {
    flames.current.forEach((f, i) => {
      if (!f) return;
      const t = ctrl.clock * 9 + i * 2.1;
      const k = 1 + Math.sin(t) * 0.12 + Math.sin(t * 2.3) * 0.08;
      f.scale.set(k, k * (1.05 + Math.sin(t * 1.7) * 0.1), k);
    });
  });
  return (
    <group>
      {spots.map((s, i) => (
        <group key={i} position={[s.x, 0, s.z]}>
          <mesh geometry={geo} castShadow>
            <meshStandardMaterial vertexColors flatShading />
          </mesh>
          <group
            ref={(g) => {
              flames.current[i] = g;
            }}
            position={[0, 0.98, 0]}
          >
            <mesh position={[0, 0.1, 0]}>
              <coneGeometry args={[0.1, 0.3, 6]} />
              <meshBasicMaterial color="#ffb347" toneMapped={false} />
            </mesh>
            <mesh position={[0, 0.07, 0]}>
              <coneGeometry args={[0.06, 0.18, 6]} />
              <meshBasicMaterial color="#fff3b0" toneMapped={false} />
            </mesh>
            <sprite scale={[0.9, 0.9, 1]} position={[0, 0.1, 0]}>
              <spriteMaterial map={soft} color="#ff9a3c" transparent opacity={0.55} depthWrite={false} blending={THREE.AdditiveBlending} />
            </sprite>
          </group>
        </group>
      ))}
    </group>
  );
}

/** Cổng quái (đầu đường): vòm đá gạch + xoáy tím + quầng sáng */
function Portal({ ctrl }: { ctrl: Controller }) {
  const a = ctrl.game.map.path[0];
  const b = ctrl.game.map.path[1];
  const rot = Math.atan2(b.x - a.x, b.z - a.z);
  const swirl = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const brick = brickTexture();
  const soft = softTexture();
  useFrame((_, d) => {
    if (swirl.current) swirl.current.rotation.z += d * 2;
    if (ring.current) ring.current.rotation.z -= d * 0.8;
  });
  return (
    <group position={[a.x + 0.4, 0, a.z]} rotation={[0, rot, 0]}>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.95, 0.9, 0]} castShadow>
          <boxGeometry args={[0.42, 1.8, 0.55]} />
          <meshStandardMaterial map={brick} color="#5d5c74" flatShading />
        </mesh>
      ))}
      <mesh position={[0, 1.9, 0]} castShadow>
        <boxGeometry args={[2.5, 0.42, 0.65]} />
        <meshStandardMaterial map={brick} color="#4b4a62" flatShading />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.95, 2.25, 0]}>
          <octahedronGeometry args={[0.16, 0]} />
          <meshStandardMaterial color="#b48cff" emissive="#7b3fd4" emissiveIntensity={1.2} flatShading />
        </mesh>
      ))}
      <mesh ref={swirl} position={[0, 0.9, 0]}>
        <circleGeometry args={[0.8, 7]} />
        <meshBasicMaterial color="#7b3fd4" side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      <mesh ref={ring} position={[0, 0.9, 0.01]}>
        <ringGeometry args={[0.35, 0.55, 5]} />
        <meshBasicMaterial color="#c9a2ff" side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      <sprite position={[0, 0.9, 0.2]} scale={[2.6, 2.6, 1]}>
        <spriteMaterial map={soft} color="#9b5cff" transparent opacity={0.5} depthWrite={false} blending={THREE.AdditiveBlending} />
      </sprite>
    </group>
  );
}

/** Lâu đài gạch + cờ + Pha Lê (cuối đường); loé đỏ khi quái lọt vào */
function Castle({ ctrl }: { ctrl: Controller }) {
  const map = ctrl.game.map;
  const c = map.core;
  const last = map.path[map.path.length - 1];
  const gateRot = Math.atan2(last.x - c.x, last.z - c.z);
  const gem = useRef<THREE.Mesh>(null);
  const gemMat = useRef<THREE.MeshStandardMaterial>(null);
  const flags = useRef<(THREE.Group | null)[]>([]);
  const red = useMemo(() => new THREE.Color("#ff3344"), []);
  const cyan = useMemo(() => new THREE.Color(PALETTE.crystal), []);
  const brick = brickTexture();
  const soft = softTexture();
  useFrame(() => {
    const t = ctrl.clock;
    if (gem.current) {
      gem.current.rotation.y = t * 0.8;
      gem.current.position.y = 2.6 + Math.sin(t * 2) * 0.12;
    }
    flags.current.forEach((f, i) => {
      if (f) f.rotation.y = Math.sin(t * 3 + i) * 0.35;
    });
    if (gemMat.current) {
      let flash = 0;
      for (let i = ctrl.fx.length - 1; i >= 0; i--) {
        const f = ctrl.fx[i];
        if (f.ev.type === "leak") {
          flash = Math.max(0, 1 - (t - f.at) / 0.6);
          break;
        }
      }
      gemMat.current.emissive.copy(cyan).lerp(red, flash);
      gemMat.current.emissiveIntensity = 0.7 + flash * 1.2;
    }
  });
  const turrets: [number, number][] = [
    [-1.1, -1.1],
    [1.1, -1.1],
    [-1.1, 1.1],
    [1.1, 1.1],
  ];
  return (
    <group position={[c.x, 0, c.z]}>
      <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.55, 1.75, 0.7, 8]} />
        <meshStandardMaterial map={brick} color={PALETTE.stone} flatShading />
      </mesh>
      {/* răng cưa trên tường */}
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        return (
          <mesh key={i} position={[Math.cos(a) * 1.45, 0.82, Math.sin(a) * 1.45]} rotation={[0, -a, 0]} castShadow>
            <boxGeometry args={[0.28, 0.2, 0.5]} />
            <meshStandardMaterial map={brick} color={PALETTE.stoneLight} flatShading />
          </mesh>
        );
      })}
      <mesh position={[0, 0.72, 0]}>
        <cylinderGeometry args={[1.58, 1.58, 0.06, 8]} />
        <meshStandardMaterial color={PALETTE.gold} metalness={0.5} roughness={0.35} />
      </mesh>
      {/* cổng */}
      <group rotation={[0, gateRot, 0]}>
        <mesh position={[0, 0.3, 1.62]}>
          <boxGeometry args={[0.7, 0.6, 0.12]} />
          <meshStandardMaterial color="#3b2414" flatShading />
        </mesh>
        <mesh position={[0, 0.64, 1.64]}>
          <boxGeometry args={[0.86, 0.1, 0.14]} />
          <meshStandardMaterial color={PALETTE.gold} metalness={0.5} roughness={0.35} />
        </mesh>
      </group>
      {turrets.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 1.0, 0]} castShadow>
            <cylinderGeometry args={[0.32, 0.36, 1.3, 6]} />
            <meshStandardMaterial map={brick} color={PALETTE.stoneLight} flatShading />
          </mesh>
          <mesh position={[0, 1.95, 0]} castShadow>
            <coneGeometry args={[0.45, 0.7, 6]} />
            <meshStandardMaterial color={i % 2 ? "#3d5a8c" : PALETTE.stoneDark} flatShading />
          </mesh>
          <mesh position={[0, 2.5, 0]}>
            <cylinderGeometry args={[0.015, 0.015, 0.4, 4]} />
            <meshStandardMaterial color="#3a2a1a" />
          </mesh>
          <group
            ref={(g) => {
              flags.current[i] = g;
            }}
            position={[0, 2.6, 0]}
          >
            <mesh position={[0.14, 0, 0]}>
              <planeGeometry args={[0.28, 0.16]} />
              <meshStandardMaterial color={i % 2 ? "#e0464e" : "#f2c14e"} side={THREE.DoubleSide} />
            </mesh>
          </group>
        </group>
      ))}
      <mesh position={[0, 1.0, 0]}>
        <cylinderGeometry args={[0.5, 0.7, 0.6, 8]} />
        <meshStandardMaterial color={PALETTE.gold} metalness={0.5} roughness={0.35} />
      </mesh>
      <mesh ref={gem} position={[0, 2.6, 0]} scale={[0.7, 1.25, 0.7]} castShadow>
        <octahedronGeometry args={[0.8, 0]} />
        <meshStandardMaterial ref={gemMat} color={PALETTE.crystal} emissive={PALETTE.crystal} emissiveIntensity={0.7} flatShading metalness={0.1} roughness={0.15} />
      </mesh>
      <sprite position={[0, 2.6, 0]} scale={[3.2, 3.2, 1]}>
        <spriteMaterial map={soft} color="#7fe9ff" transparent opacity={0.4} depthWrite={false} blending={THREE.AdditiveBlending} />
      </sprite>
      <pointLight position={[0, 2.6, 0]} color={PALETTE.crystal} intensity={6} distance={6} />
    </group>
  );
}

function Pad({ index, x, z, selected, hasTower, onSelect }: { index: number; x: number; z: number; selected: boolean; hasTower: boolean; onSelect: (pad: number) => void }) {
  const [hover, setHover] = useState(false);
  const glow = selected || hover;
  const brick = brickTexture();
  return (
    <group
      position={[x, 0, z]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(index);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHover(true);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        setHover(false);
        document.body.style.cursor = "";
      }}
    >
      <mesh position={[0, 0.1, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[0.72, 0.82, 0.2, 8]} />
        <meshStandardMaterial map={brick} color={glow ? "#c9dbf5" : PALETTE.stoneLight} flatShading />
      </mesh>
      <mesh position={[0, 0.205, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.55, 0.66, 8]} />
        <meshStandardMaterial color={PALETTE.gold} emissive={PALETTE.gold} emissiveIntensity={glow ? 0.9 : 0.15} metalness={0.4} />
      </mesh>
      {!hasTower && (
        <mesh position={[0, 0.22, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.18, 4]} />
          <meshBasicMaterial color={glow ? "#fff6c9" : "#e8d7a2"} />
        </mesh>
      )}
    </group>
  );
}

function RangeRing({ ctrl, towers, selectedPad }: { ctrl: Controller; towers: TowerView[]; selectedPad: number | null }) {
  const t = selectedPad == null ? undefined : towers.find((x) => x.pad === selectedPad);
  if (!t) return null;
  const pad = ctrl.game.map.pads[t.pad];
  const r = TOWERS[t.kind].levels[t.level].range;
  return (
    <group position={[pad.x, 0.09, pad.z]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh>
        <circleGeometry args={[r, 48]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.12} depthWrite={false} />
      </mesh>
      <mesh>
        <ringGeometry args={[r - 0.07, r, 48]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.75} />
      </mesh>
    </group>
  );
}

/** Vùng bấm khi ngắm Mưa Thiên Thạch: phủ cả bản đồ, vòng đỏ theo con trỏ */
function TargetPlane({ map, onTarget }: { map: MapDef; onTarget: (x: number, z: number) => void }) {
  const ring = useRef<THREE.Group>(null);
  const r = SKILLS.meteor.radius + SKILLS.meteor.spread;
  useFrame((st) => {
    if (ring.current) ring.current.scale.setScalar(1 + Math.sin(st.clock.elapsedTime * 6) * 0.05);
  });
  return (
    <group>
      <mesh
        position={[0, 0.6, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerMove={(e) => {
          e.stopPropagation();
          if (ring.current) ring.current.position.set(e.point.x, 0.12, e.point.z);
        }}
        onClick={(e) => {
          e.stopPropagation();
          onTarget(e.point.x, e.point.z);
        }}
      >
        <planeGeometry args={[map.width + 2, map.depth + 2]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <group ref={ring} position={[0, -10, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <mesh>
          <circleGeometry args={[r, 40]} />
          <meshBasicMaterial color="#ff5a1a" transparent opacity={0.18} depthWrite={false} />
        </mesh>
        <mesh>
          <ringGeometry args={[r - 0.1, r, 40]} />
          <meshBasicMaterial color="#ffb347" transparent opacity={0.9} />
        </mesh>
      </group>
    </group>
  );
}

// ───────────── Tháp ─────────────

function TowerModel({ ctrl, tower, onSelect, high }: { ctrl: Controller; tower: TowerView; onSelect: (pad: number) => void; high: boolean }) {
  const pad = ctrl.game.map.pads[tower.pad];
  const root = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const top = useRef<THREE.Mesh>(null);
  const shards = useRef<THREE.Group>(null);
  const pop = useRef({ level: -1, at: 0 });
  const lv = tower.level;
  const brick = brickTexture();
  useFrame((_, d) => {
    const t = ctrl.game.towers.find((x) => x.id === tower.id);
    // nảy lên khi vừa xây / nâng cấp
    if (pop.current.level !== lv) pop.current = { level: lv, at: ctrl.clock };
    const k = ctrl.clock - pop.current.at;
    if (root.current) {
      const s = k < 0.4 ? 1 + Math.sin((k / 0.4) * Math.PI) * 0.22 : 1;
      root.current.scale.set(s, s, s);
    }
    if (head.current && t) {
      // xoay nòng về hướng mục tiêu (đường ngắn nhất) + giật lùi khi bắn
      let diff = t.aim - head.current.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      head.current.rotation.y += diff * Math.min(1, d * 12);
      let recoil = 0;
      for (let i = ctrl.fx.length - 1; i >= 0; i--) {
        const f = ctrl.fx[i];
        if (ctrl.clock - f.at > 0.15) break;
        if (f.ev.type === "fire" && f.ev.tower === tower.id) {
          recoil = 1 - (ctrl.clock - f.at) / 0.15;
          break;
        }
      }
      head.current.position.z = -Math.cos(head.current.rotation.y) * recoil * 0.08;
      head.current.position.x = -Math.sin(head.current.rotation.y) * recoil * 0.08;
    }
    if (top.current) {
      top.current.rotation.y += d * 1.6;
      top.current.position.y = TOWER_TOP[tower.kind] - 0.05 + Math.sin(ctrl.clock * 3 + tower.id) * 0.06;
    }
    if (shards.current) shards.current.rotation.y -= d * 1.2;
  });
  const trim = <meshStandardMaterial color={PALETTE.gold} metalness={0.55} roughness={0.3} />;
  return (
    <group
      ref={root}
      position={[pad.x, 0.2, pad.z]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(tower.pad);
      }}
    >
      {/* bậc cấp: vạch vàng trên đế */}
      {Array.from({ length: lv + 1 }, (_, i) => (
        <mesh key={i} position={[-0.2 + i * 0.2, 0.06, 0.62]}>
          <boxGeometry args={[0.12, 0.08, 0.08]} />
          {trim}
        </mesh>
      ))}
      {/* cờ đuôi nheo từ cấp 2 */}
      {lv >= 1 && (
        <group position={[-0.5, 0, -0.35]}>
          <mesh position={[0, 0.7, 0]}>
            <cylinderGeometry args={[0.02, 0.02, 1.4, 4]} />
            <meshStandardMaterial color="#3a2a1a" />
          </mesh>
          <mesh position={[0.16, 1.25, 0]}>
            <planeGeometry args={[0.32, 0.2]} />
            <meshStandardMaterial color={lv >= 2 ? "#8b6cff" : "#e0464e"} side={THREE.DoubleSide} />
          </mesh>
        </group>
      )}
      {tower.kind === "cannon" && (
        <>
          <mesh position={[0, 0.32, 0]} castShadow={high}>
            <cylinderGeometry args={[0.5, 0.58, 0.64, 8]} />
            <meshStandardMaterial map={brick} color={lv >= 2 ? "#7d9cd0" : PALETTE.stone} flatShading />
          </mesh>
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2;
            return (
              <mesh key={i} position={[Math.cos(a) * 0.46, 0.7, Math.sin(a) * 0.46]} rotation={[0, -a, 0]}>
                <boxGeometry args={[0.12, 0.14, 0.18]} />
                <meshStandardMaterial map={brick} color={PALETTE.stoneLight} flatShading />
              </mesh>
            );
          })}
          {lv >= 1 && (
            <mesh position={[0, 0.66, 0]}>
              <cylinderGeometry args={[0.52, 0.52, 0.06, 8]} />
              {trim}
            </mesh>
          )}
          <group ref={head} position={[0, 0.9, 0]}>
            <mesh castShadow={high}>
              <sphereGeometry args={[0.3 + lv * 0.04, 10, 8]} />
              <meshStandardMaterial color="#3a3f4f" flatShading metalness={0.3} roughness={0.5} />
            </mesh>
            <mesh position={[0, 0.02, 0.36]} rotation={[Math.PI / 2 - 0.15, 0, 0]} castShadow={high}>
              <cylinderGeometry args={[0.11 + lv * 0.02, 0.13 + lv * 0.02, 0.6, 8]} />
              <meshStandardMaterial color="#2c303d" flatShading metalness={0.3} roughness={0.5} />
            </mesh>
            {lv >= 2 && (
              <mesh position={[0, 0.07, 0.6]} rotation={[Math.PI / 2 - 0.15, 0, 0]}>
                <torusGeometry args={[0.16, 0.035, 6, 10]} />
                {trim}
              </mesh>
            )}
          </group>
        </>
      )}
      {tower.kind === "tesla" && (
        <>
          <mesh position={[0, 0.7, 0]} castShadow={high}>
            <cylinderGeometry args={[0.26, 0.42, 1.4, 6]} />
            <meshStandardMaterial map={brick} color={PALETTE.stoneDark} flatShading />
          </mesh>
          {Array.from({ length: lv + 1 }, (_, i) => (
            <mesh key={i} position={[0, 0.5 + i * 0.35, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.36 - i * 0.04, 0.04, 6, 12]} />
              {trim}
            </mesh>
          ))}
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.3, 1.45, 0]} rotation={[0, 0, -s * 0.5]}>
              <cylinderGeometry args={[0.025, 0.04, 0.45, 5]} />
              <meshStandardMaterial color="#b6bcc9" metalness={0.6} roughness={0.3} />
            </mesh>
          ))}
          <mesh ref={top} position={[0, TOWER_TOP.tesla, 0]}>
            <icosahedronGeometry args={[0.24 + lv * 0.04, 0]} />
            <meshStandardMaterial color="#f7e36a" emissive="#c77dff" emissiveIntensity={1.1} flatShading />
          </mesh>
        </>
      )}
      {tower.kind === "frost" && (
        <>
          <mesh position={[0, 0.5, 0]} castShadow={high}>
            <cylinderGeometry args={[0.36, 0.48, 1.0, 6]} />
            <meshStandardMaterial map={brick} color="#cfeeff" flatShading />
          </mesh>
          {lv >= 1 && (
            <mesh position={[0, 1.02, 0]}>
              <cylinderGeometry args={[0.4, 0.4, 0.06, 6]} />
              {trim}
            </mesh>
          )}
          <mesh ref={top} position={[0, TOWER_TOP.frost, 0]} scale={[1, 1.5, 1]}>
            <octahedronGeometry args={[0.26 + lv * 0.05, 0]} />
            <meshStandardMaterial color="#e6fbff" emissive="#5fd0ff" emissiveIntensity={0.9} flatShading transparent opacity={0.92} />
          </mesh>
          <group ref={shards} position={[0, TOWER_TOP.frost - 0.05, 0]}>
            {Array.from({ length: 2 + lv }, (_, i) => {
              const a = (i / (2 + lv)) * Math.PI * 2;
              return (
                <mesh key={i} position={[Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5]} scale={[0.6, 1.4, 0.6]}>
                  <octahedronGeometry args={[0.08, 0]} />
                  <meshStandardMaterial color="#e6fbff" emissive="#5fd0ff" emissiveIntensity={0.8} flatShading />
                </mesh>
              );
            })}
          </group>
        </>
      )}
    </group>
  );
}

// ───────────── Quái + thanh máu + bóng ─────────────

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _yAxis = new THREE.Vector3(0, 1, 0);
const _xAxis = new THREE.Vector3(1, 0, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _right = new THREE.Vector3();
const _e = new THREE.Euler();
const WHITE = new THREE.Color("#ffffff");
const ICY = new THREE.Color("#8fd4ff");
const FROZEN = new THREE.Color("#d8f6ff");
const FLAT = new THREE.Quaternion().setFromAxisAngle(_xAxis, -Math.PI / 2);

function Enemies({ ctrl, high }: { ctrl: Controller; high: boolean }) {
  const geos = useMemo(() => Object.fromEntries(ENEMY_KINDS.map((k) => [k, enemyGeometry(k)])) as Record<EnemyKind, THREE.BufferGeometry>, []);
  const refs = useRef<Partial<Record<EnemyKind, THREE.InstancedMesh | null>>>({});
  const barBg = useRef<THREE.InstancedMesh>(null);
  const barFg = useRef<THREE.InstancedMesh>(null);
  const shadows = useRef<THREE.InstancedMesh>(null);
  const ice = useRef<THREE.InstancedMesh>(null);
  const camera = useThree((s) => s.camera);
  const soft = softTexture();
  const MAX_BARS = 160;

  useLayoutEffect(() => {
    for (const k of ENEMY_KINDS) {
      const m = refs.current[k];
      if (!m) continue;
      for (let i = 0; i < MAX_ENEMIES[k]; i++) m.setColorAt(i, WHITE);
      m.count = 0;
    }
    if (barFg.current) {
      for (let i = 0; i < MAX_BARS; i++) barFg.current.setColorAt(i, WHITE);
      barFg.current.count = 0;
    }
    for (const m of [barBg.current, shadows.current, ice.current]) if (m) m.count = 0;
  }, []);

  useFrame(() => {
    const g = ctrl.game;
    const n: Record<EnemyKind, number> = { wolf: 0, golem: 0, bat: 0, boss: 0 };
    let bars = 0;
    let ns = 0;
    let ni = 0;
    const right = _right.setFromMatrixColumn(camera.matrixWorld, 0);
    for (const e of g.enemies) {
      const mesh = refs.current[e.kind];
      if (!mesh || n[e.kind] >= MAX_ENEMIES[e.kind]) continue;
      const i = n[e.kind]++;
      const def = ENEMIES[e.kind];
      const frozen = e.frozenUntil > g.t;
      const tt = frozen ? 0 : ctrl.clock;
      const bob = def.flying ? BAT_Y + Math.sin(tt * 7 + e.id) * 0.12 : Math.abs(Math.sin(tt * (e.kind === "wolf" ? 12 : 5) + e.id)) * 0.06;
      // nghiêng nhẹ khi chạy (sói lắc, golem lảo đảo)
      const tilt = frozen || def.flying ? 0 : Math.sin(tt * (e.kind === "wolf" ? 12 : 5) + e.id) * (e.kind === "wolf" ? 0.08 : 0.05);
      _q.setFromEuler(_e.set(0, e.angle, tilt, "YXZ"));
      _m.compose(_p.set(e.x, bob, e.z), _q, _s.set(1, 1, 1));
      mesh.setMatrixAt(i, _m);
      mesh.setColorAt(i, frozen ? FROZEN : e.slowUntil > g.t ? ICY : WHITE);
      // bóng tròn dưới chân
      if (shadows.current && ns < MAX_BARS) {
        const r = e.kind === "boss" ? 2.2 : e.kind === "golem" ? 1.3 : def.flying ? 0.7 : 1.0;
        shadows.current.setMatrixAt(ns++, _m.compose(_p.set(e.x, 0.03, e.z), FLAT, _s.set(r, r, 1)));
      }
      // khối băng bao quanh khi bị Đóng Băng
      if (frozen && ice.current && ni < MAX_BARS) {
        const sz = e.kind === "boss" ? 2.4 : e.kind === "golem" ? 1.3 : 0.9;
        ice.current.setMatrixAt(ni++, _m.compose(_p.set(e.x, bob + sz * 0.45, e.z), _q.setFromAxisAngle(_yAxis, e.id), _s.set(sz, sz * 1.05, sz)));
      }
      // thanh máu (chỉ khi đã mất máu)
      const ratio = Math.max(0, e.hp / e.maxHp);
      if (ratio < 1 && bars < MAX_BARS && barBg.current && barFg.current) {
        const w = e.kind === "boss" ? 1.8 : 0.8;
        const y = HP_BAR_Y[e.kind] + (def.flying ? bob - BAT_Y : 0);
        _m.compose(_p.set(e.x, y, e.z), camera.quaternion, _s.set(w + 0.06, 0.16, 1));
        barBg.current.setMatrixAt(bars, _m);
        _p.set(e.x, y, e.z).addScaledVector(right, (-(1 - ratio) * w) / 2);
        _m.compose(_p, camera.quaternion, _s.set(Math.max(0.001, w * ratio), 0.1, 1));
        barFg.current.setMatrixAt(bars, _m);
        barFg.current.setColorAt(bars, _c.setHSL(ratio * 0.33, 0.85, 0.5));
        bars++;
      }
    }
    for (const k of ENEMY_KINDS) {
      const m = refs.current[k];
      if (!m) continue;
      m.count = n[k];
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    for (const [b, c] of [
      [barBg.current, bars],
      [barFg.current, bars],
      [shadows.current, ns],
      [ice.current, ni],
    ] as const) {
      if (!b) continue;
      b.count = c;
      b.instanceMatrix.needsUpdate = true;
      if (b.instanceColor) b.instanceColor.needsUpdate = true;
    }
  });

  return (
    <group>
      <instancedMesh ref={shadows} args={[undefined, undefined, MAX_BARS]} frustumCulled={false} renderOrder={1}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={soft} color="#000000" transparent opacity={0.32} depthWrite={false} />
      </instancedMesh>
      {ENEMY_KINDS.map((k) => (
        <instancedMesh
          key={k}
          ref={(m) => {
            refs.current[k] = m;
          }}
          args={[geos[k], undefined, MAX_ENEMIES[k]]}
          frustumCulled={false}
          castShadow={high}
        >
          <meshStandardMaterial vertexColors flatShading />
        </instancedMesh>
      ))}
      <instancedMesh ref={ice} args={[undefined, undefined, MAX_BARS]} frustumCulled={false}>
        <dodecahedronGeometry args={[0.6, 0]} />
        <meshStandardMaterial color="#cdf3ff" emissive="#5fd0ff" emissiveIntensity={0.35} transparent opacity={0.45} flatShading depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={barBg} args={[undefined, undefined, MAX_BARS]} frustumCulled={false} renderOrder={10}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial color="#1b1f2e" depthTest={false} transparent opacity={0.85} />
      </instancedMesh>
      <instancedMesh ref={barFg} args={[undefined, undefined, MAX_BARS]} frustumCulled={false} renderOrder={11}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial depthTest={false} transparent />
      </instancedMesh>
    </group>
  );
}

function Shots({ ctrl }: { ctrl: Controller }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const MAX = 64;
  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    let i = 0;
    for (const s of ctrl.game.shots) {
      if (i >= MAX) break;
      m.setMatrixAt(i++, _m.compose(_p.set(s.x, 1.0, s.z), _q.identity(), _s.set(1, 1, 1)));
    }
    m.count = i;
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, MAX]} frustumCulled={false}>
      <sphereGeometry args={[0.15, 8, 6]} />
      <meshStandardMaterial color="#2b2f3a" emissive="#ff7a1a" emissiveIntensity={0.25} />
    </instancedMesh>
  );
}

/** Thiên thạch đang rơi (đọc g.meteors): vòng đánh dấu trên đất + khối đá cháy lao xuống */
function Meteors({ ctrl }: { ctrl: Controller }) {
  const rocks = useRef<THREE.InstancedMesh>(null);
  const glows = useRef<THREE.InstancedMesh>(null);
  const marks = useRef<THREE.InstancedMesh>(null);
  const camera = useThree((s) => s.camera);
  const soft = softTexture();
  const MAX = 12;
  const FALL = 0.5;
  useFrame(() => {
    const g = ctrl.game;
    let nr = 0;
    let nm = 0;
    for (const m of g.meteors) {
      if (nm >= MAX) break;
      const left = m.at - g.t;
      const pulse = 1 + Math.sin(ctrl.clock * 14) * 0.08;
      marks.current?.setMatrixAt(nm++, _m.compose(_p.set(m.x, 0.06, m.z), FLAT, _s.setScalar(SKILLS.meteor.radius * pulse)));
      if (left < FALL && rocks.current && glows.current) {
        const k = 1 - left / FALL;
        _p.set(m.x - 3 * (1 - k), 0.4 + 10 * (1 - k), m.z - 4 * (1 - k));
        rocks.current.setMatrixAt(nr, _m.compose(_p, _q.setFromAxisAngle(_yAxis, ctrl.clock * 8), _s.setScalar(1)));
        glows.current.setMatrixAt(nr, _m.compose(_p, camera.quaternion, _s.setScalar(2.4)));
        nr++;
      }
    }
    for (const [mesh, c] of [
      [rocks.current, nr],
      [glows.current, nr],
      [marks.current, nm],
    ] as const) {
      if (!mesh) continue;
      mesh.count = c;
      mesh.instanceMatrix.needsUpdate = true;
    }
  });
  return (
    <group>
      <instancedMesh ref={marks} args={[undefined, undefined, MAX]} frustumCulled={false}>
        <ringGeometry args={[0.88, 1, 32]} />
        <meshBasicMaterial color="#ff5a1a" transparent opacity={0.85} depthWrite={false} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={rocks} args={[undefined, undefined, MAX]} frustumCulled={false}>
        <dodecahedronGeometry args={[0.45, 0]} />
        <meshStandardMaterial color="#5a3a30" emissive="#ff6a1a" emissiveIntensity={1.4} flatShading />
      </instancedMesh>
      <instancedMesh ref={glows} args={[undefined, undefined, MAX]} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={soft} color="#ff8a3a" transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

// ───────────── Hiệu ứng ─────────────

/** Nhiễu cố định theo (thời điểm, chỉ số) cho tia sét gấp khúc */
const jitter = (a: number, i: number) => {
  const s = Math.sin(a * 912.7 + i * 78.233) * 43758.5453;
  return (s - Math.floor(s) - 0.5) * 0.5;
};

function Effects({ ctrl }: { ctrl: Controller }) {
  const booms = useRef<THREE.InstancedMesh>(null);
  const ices = useRef<THREE.InstancedMesh>(null);
  const coins = useRef<THREE.InstancedMesh>(null);
  const bolts = useRef<THREE.InstancedMesh>(null);
  const waves = useRef<THREE.InstancedMesh>(null);
  const MAX = 96;

  useFrame(() => {
    const now = ctrl.clock;
    let nb = 0;
    let ni = 0;
    let nc = 0;
    let nz = 0;
    let nw = 0;
    const towerTop = (id: number) => {
      const t = ctrl.game.towers.find((x) => x.id === id);
      return t ? TOWER_TOP[t.kind] + 0.2 : 2;
    };
    const bolt = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => {
      if (!bolts.current || nz >= MAX) return;
      _a.set(x1, y1, z1);
      _b.set(x2, y2, z2);
      const len = _a.distanceTo(_b);
      if (len < 1e-3) return;
      _q.setFromUnitVectors(_yAxis, _d.subVectors(_b, _a).normalize());
      bolts.current.setMatrixAt(nz++, _m.compose(_a.add(_b).multiplyScalar(0.5), _q, _s.set(1, len, 1)));
    };
    const shock = (x: number, z: number, r: number, k: number) => {
      if (!waves.current || nw >= MAX) return;
      waves.current.setMatrixAt(nw++, _m.compose(_p.set(x, 0.08, z), FLAT, _s.setScalar(r * (0.3 + k))));
    };
    for (const f of ctrl.fx) {
      const age = now - f.at;
      const e = f.ev;
      if ((e.type === "boom" && age < 0.4) || (e.type === "meteor" && age < 0.6)) {
        const life = e.type === "meteor" ? 0.6 : 0.4;
        const k = age / life;
        if (booms.current && nb < MAX) {
          const s = e.r * (0.35 + 0.75 * Math.sqrt(k)) * (1 - k * 0.5);
          booms.current.setMatrixAt(nb++, _m.compose(_p.set(e.x, 0.35, e.z), _q.identity(), _s.set(s, s * 0.6, s)));
        }
        shock(e.x, e.z, e.r * (e.type === "meteor" ? 1.5 : 1), k);
      } else if (e.type === "frost" && age < 0.35 && ices.current && ni < MAX) {
        const s = 0.5 * (1 - age / 0.35) + 0.1;
        ices.current.setMatrixAt(ni++, _m.compose(_p.set(e.x, 0.6, e.z), _q.setFromAxisAngle(_yAxis, age * 8), _s.set(s, s * 1.4, s)));
      } else if (e.type === "kill" && age < 0.8 && coins.current && nc < MAX) {
        const k = age / 0.8;
        coins.current.setMatrixAt(nc++, _m.compose(_p.set(e.x, 0.7 + k * 1.3, e.z), _q.setFromAxisAngle(_yAxis, age * 10), _s.setScalar(1 - k * 0.6)));
      } else if (e.type === "zap" && age < 0.16) {
        // gấp khúc mỗi đoạn thành 3 khúc nhỏ
        for (let i = 1; i < e.points.length; i++) {
          const p0 = e.points[i - 1];
          const p1 = e.points[i];
          const y0 = i === 1 ? towerTop(e.from) : 0.7;
          let px = p0.x;
          let py = y0;
          let pz = p0.z;
          for (let s = 1; s <= 3; s++) {
            const k = s / 3;
            const nx = p0.x + (p1.x - p0.x) * k + (s < 3 ? jitter(f.at, i * 7 + s) : 0);
            const ny = y0 + (0.7 - y0) * k + (s < 3 ? jitter(f.at, i * 11 + s) : 0);
            const nzz = p0.z + (p1.z - p0.z) * k + (s < 3 ? jitter(f.at, i * 13 + s) : 0);
            bolt(px, py, pz, nx, ny, nzz);
            px = nx;
            py = ny;
            pz = nzz;
          }
        }
      } else if (e.type === "build" && age < 0.5) {
        shock(e.x, e.z, 1.2, age / 0.5);
      }
    }
    for (const [m, n] of [
      [booms.current, nb],
      [ices.current, ni],
      [coins.current, nc],
      [bolts.current, nz],
      [waves.current, nw],
    ] as const) {
      if (!m) continue;
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      <instancedMesh ref={booms} args={[undefined, undefined, MAX]} frustumCulled={false}>
        <icosahedronGeometry args={[1, 1]} />
        <meshBasicMaterial color="#ffae42" transparent opacity={0.6} depthWrite={false} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={waves} args={[undefined, undefined, MAX]} frustumCulled={false}>
        <ringGeometry args={[0.8, 1, 32]} />
        <meshBasicMaterial color="#fff1c9" transparent opacity={0.55} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={ices} args={[undefined, undefined, MAX]} frustumCulled={false}>
        <octahedronGeometry args={[0.5, 0]} />
        <meshBasicMaterial color="#bdf0ff" transparent opacity={0.75} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={coins} args={[undefined, undefined, MAX]} frustumCulled={false}>
        <cylinderGeometry args={[0.16, 0.16, 0.05, 10]} />
        <meshStandardMaterial color={PALETTE.gold} emissive="#b8860b" emissiveIntensity={0.6} metalness={0.6} roughness={0.3} />
      </instancedMesh>
      <instancedMesh ref={bolts} args={[undefined, undefined, MAX]} frustumCulled={false}>
        <boxGeometry args={[0.07, 1, 0.07]} />
        <meshBasicMaterial color="#fff59a" toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

// ───────────── Hạt (tia lửa, mảnh vỡ, khói, băng, bụi) ─────────────

interface Pool {
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  vz: Float32Array;
  life: Float32Array;
  max: Float32Array;
  size: Float32Array;
  grav: Float32Array;
  /** > 0: to dần (khói); ≤ 0: nhỏ dần */
  grow: Float32Array;
  col: THREE.Color[];
  next: number;
}

function makePool(n: number): Pool {
  const f = () => new Float32Array(n);
  return { x: f(), y: f(), z: f(), vx: f(), vy: f(), vz: f(), life: f(), max: f(), size: f(), grav: f(), grow: f(), col: Array.from({ length: n }, () => new THREE.Color()), next: 0 };
}

const KILL_COLOR: Record<EnemyKind, string[]> = {
  wolf: ["#5c6182", "#3a3d55"],
  golem: ["#8d8577", "#7fe9ff"],
  bat: ["#6a3d8f", "#ff5d73"],
  boss: ["#ff7a1a", "#5a3a30", "#ffb347"],
};
const SPARK = ["#ffe08a", "#ffb347", "#ff7a1a"];
const SMOKE = ["#9aa0aa", "#7d838e", "#b8bcc4"];

function Particles({ ctrl, high }: { ctrl: Controller; high: boolean }) {
  const MAX = high ? 700 : 240;
  const ref = useRef<THREE.InstancedMesh>(null);
  const pool = useRef<Pool | null>(null);
  const seen = useRef(0);
  // seed riêng của phần vẽ hạt (không ảnh hưởng engine)
  const rng = useMemo(() => createRng(99), []);

  useLayoutEffect(() => {
    pool.current = makePool(MAX);
    seen.current = ctrl.fxSeq;
    if (ref.current) {
      for (let i = 0; i < MAX; i++) ref.current.setColorAt(i, WHITE);
      ref.current.count = 0;
    }
  }, [MAX, ctrl]);

  useFrame((_, delta) => {
    const P = pool.current;
    const mesh = ref.current;
    if (!P || !mesh) return;
    const rnd = () => rng.next();
    const scale = high ? 1 : 0.45;
    const emit = (x: number, y: number, z: number, count: number, o: { speed: number; up?: number; life: number; size: number; grav?: number; grow?: number; colors: string[] }) => {
      const n = Math.max(1, Math.round(count * scale));
      for (let k = 0; k < n; k++) {
        const i = P.next;
        P.next = (P.next + 1) % MAX;
        const a = rnd() * Math.PI * 2;
        const sp = o.speed * (0.4 + rnd() * 0.8);
        P.x[i] = x + (rnd() - 0.5) * 0.2;
        P.y[i] = y;
        P.z[i] = z + (rnd() - 0.5) * 0.2;
        P.vx[i] = Math.cos(a) * sp;
        P.vz[i] = Math.sin(a) * sp;
        P.vy[i] = (o.up ?? 1) * (0.5 + rnd()) * o.speed;
        P.max[i] = P.life[i] = o.life * (0.7 + rnd() * 0.6);
        P.size[i] = o.size * (0.6 + rnd() * 0.8);
        P.grav[i] = o.grav ?? -9;
        P.grow[i] = o.grow ?? 0;
        P.col[i].set(o.colors[Math.floor(rnd() * o.colors.length)]);
      }
    };
    // sự kiện mới từ lần vẽ trước
    for (const f of ctrl.fx) {
      if (f.seq <= seen.current) continue;
      const e = f.ev;
      switch (e.type) {
        case "boom":
          emit(e.x, 0.4, e.z, 10, { speed: 3, life: 0.5, size: 0.8, colors: SPARK });
          emit(e.x, 0.3, e.z, 4, { speed: 0.6, up: 1.2, life: 0.9, size: 1.4, grav: 0.5, grow: 1.5, colors: SMOKE });
          break;
        case "meteor":
          emit(e.x, 0.5, e.z, 30, { speed: 5, life: 0.7, size: 1, colors: SPARK });
          emit(e.x, 0.4, e.z, 14, { speed: 4, up: 1.4, life: 1.1, size: 1.6, grav: -14, colors: ["#5a3a30", "#3a2a24", "#7a5040"] });
          emit(e.x, 0.3, e.z, 10, { speed: 1, up: 1.4, life: 1.2, size: 2.4, grav: 0.6, grow: 1.4, colors: SMOKE });
          break;
        case "kill":
          emit(e.x, 0.6, e.z, e.kind === "boss" ? 40 : 7, { speed: e.kind === "boss" ? 4 : 2.4, life: 0.6, size: e.kind === "boss" ? 1.6 : 0.9, colors: KILL_COLOR[e.kind] });
          emit(e.x, 0.4, e.z, e.kind === "boss" ? 14 : 4, { speed: 0.6, up: 1, life: 0.7, size: 1.2, grav: 0.4, grow: 1.2, colors: ["#e9edf3", "#c9ced8"] });
          break;
        case "frost":
          emit(e.x, 0.7, e.z, 4, { speed: 1.8, life: 0.45, size: 0.7, colors: ["#e6fbff", "#9fe3ff"] });
          break;
        case "zap":
          for (const p of e.points.slice(1)) emit(p.x, 0.7, p.z, 3, { speed: 2.4, life: 0.25, size: 0.6, grav: -4, colors: ["#fff59a", "#c77dff"] });
          break;
        case "leak": {
          const c = ctrl.game.map.core;
          emit(c.x, 2.4, c.z, 14, { speed: 3, life: 0.6, size: 0.9, colors: ["#ff3344", "#ff7a8a", "#7fe9ff"] });
          break;
        }
        case "freeze":
          for (const en of ctrl.game.enemies) emit(en.x, 0.8, en.z, 5, { speed: 2, life: 0.6, size: 0.8, colors: ["#ffffff", "#d8f6ff", "#8fd4ff"] });
          break;
        case "build":
          emit(e.x, 0.25, e.z, 14, { speed: 1.6, up: 0.6, life: 0.6, size: 1, grav: -2, grow: 0.8, colors: ["#d9c7a0", "#bfae8a", "#efe3c4"] });
          break;
        case "waveStart": {
          const a = ctrl.game.map.path[0];
          emit(a.x + 0.4, 0.9, a.z, 18, { speed: 2.5, life: 0.7, size: 0.9, grav: -2, colors: ["#a36bff", "#c9a2ff", "#7b3fd4"] });
          break;
        }
        case "won": {
          const c = ctrl.game.map.core;
          emit(c.x, 2.6, c.z, 80, { speed: 5, up: 1.6, life: 1.6, size: 1, grav: -6, colors: ["#f2c14e", "#7fe9ff", "#ff5d73", "#8b6cff", "#ffffff"] });
          break;
        }
      }
    }
    seen.current = ctrl.fxSeq;

    const dt = Math.min(delta, 0.05);
    let n = 0;
    for (let i = 0; i < MAX; i++) {
      if (P.life[i] <= 0) continue;
      P.life[i] -= dt;
      if (P.life[i] <= 0) continue;
      P.vy[i] += P.grav[i] * dt;
      P.x[i] += P.vx[i] * dt;
      P.y[i] += P.vy[i] * dt;
      P.z[i] += P.vz[i] * dt;
      if (P.y[i] < 0.05) {
        P.y[i] = 0.05;
        P.vy[i] *= -0.3;
        P.vx[i] *= 0.6;
        P.vz[i] *= 0.6;
      }
      const k = P.life[i] / P.max[i];
      const s = 0.12 * P.size[i] * (P.grow[i] > 0 ? 1 + (1 - k) * P.grow[i] : k);
      mesh.setMatrixAt(n, _m.compose(_p.set(P.x[i], P.y[i], P.z[i]), _q.setFromAxisAngle(_yAxis, P.life[i] * 9 + i), _s.setScalar(s)));
      mesh.setColorAt(n, P.col[i]);
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh key={MAX} ref={ref} args={[undefined, undefined, MAX]} frustumCulled={false}>
      <octahedronGeometry args={[1, 0]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}
