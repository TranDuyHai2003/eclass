"use client";
/**
 * Cảnh 3D "Pháo Đài Pha Lê": camera trực giao nhìn chéo (kiểu isometric), mô hình low-poly dựng bằng code.
 * Chỉ ĐỌC trạng thái engine (Controller) mỗi khung hình; thao tác của người chơi đi qua callback lên GameView.
 */
import { useFrame, useThree } from "@react-three/fiber";
import { OrthographicCamera } from "@react-three/drei";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { ENEMIES, TOWERS, type EnemyKind, type TowerKind } from "@/lib/phao-dai/config";
import { distanceToPath } from "@/lib/phao-dai/map";
import type { GameEvent } from "@/lib/phao-dai/sim";
import { createRng } from "@/lib/world/rng";
import type { Controller } from "./controller";
import { BAT_Y, HP_BAR_Y, PALETTE, enemyGeometry, rockGeometry, treeGeometry } from "./models";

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
}

const ENEMY_KINDS: EnemyKind[] = ["wolf", "golem", "bat", "boss"];
const MAX_ENEMIES: Record<EnemyKind, number> = { wolf: 64, golem: 32, bat: 48, boss: 2 };
const TOWER_TOP: Record<TowerKind, number> = { cannon: 1.15, tesla: 2.0, frost: 1.65 };

export function Scene(p: SceneProps) {
  return (
    <>
      <CameraRig ctrl={p.ctrl} insetTop={p.insetTop} insetBottom={p.insetBottom} />
      <Loop ctrl={p.ctrl} onEvents={p.onEvents} onFrame={p.onFrame} />
      <hemisphereLight args={["#dff1ff", "#5a7a4a", 1.4]} />
      <directionalLight
        position={[-8, 16, 10]}
        intensity={2.2}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-16}
        shadow-camera-right={16}
        shadow-camera-top={14}
        shadow-camera-bottom={-14}
        shadow-bias={-0.0008}
      />
      <Board ctrl={p.ctrl} />
      <PathTiles ctrl={p.ctrl} />
      <Decor ctrl={p.ctrl} />
      <Portal ctrl={p.ctrl} />
      <Castle ctrl={p.ctrl} />
      {p.ctrl.game.map.pads.map((pad, i) => (
        <Pad key={i} index={i} x={pad.x} z={pad.z} selected={p.selectedPad === i} hasTower={p.towers.some((t) => t.pad === i)} onSelect={p.onSelectPad} />
      ))}
      {p.towers.map((t) => (
        <TowerModel key={t.id} ctrl={p.ctrl} tower={t} onSelect={p.onSelectPad} />
      ))}
      <RangeRing ctrl={p.ctrl} towers={p.towers} selectedPad={p.selectedPad} />
      <Enemies ctrl={p.ctrl} />
      <Shots ctrl={p.ctrl} />
      <Effects ctrl={p.ctrl} />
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

/** Camera trực giao: dọc màn hình thì xoay để đường đi chạy từ trên xuống; thu phóng vừa khít bản đồ */
function CameraRig({ ctrl, insetTop, insetBottom }: { ctrl: Controller; insetTop: number; insetBottom: number }) {
  const cam = useRef<THREE.OrthographicCamera>(null);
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
    c.zoom = zoom;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    ctrl.setProjector((x, y, z) => {
      // toạ độ điểm ảnh trên trang (cộng vị trí canvas)
      const v = new THREE.Vector3(x, y, z).project(c);
      const r = dom.getBoundingClientRect();
      return { x: r.left + ((v.x + 1) / 2) * size.width, y: r.top + ((1 - v.y) / 2) * size.height };
    });
  }, [size, ctrl, insetTop, insetBottom, dom]);
  return <OrthographicCamera ref={cam} makeDefault near={0.1} far={200} />;
}

// ───────────── Bản đồ tĩnh ─────────────

function Board({ ctrl }: { ctrl: Controller }) {
  const { width: W, depth: D } = ctrl.game.map;
  const mats = useMemo(() => {
    const cliff = new THREE.MeshStandardMaterial({ color: PALETTE.cliff, flatShading: true });
    const grass = new THREE.MeshStandardMaterial({ color: PALETTE.grass, flatShading: true });
    const dark = new THREE.MeshStandardMaterial({ color: PALETTE.cliffDark, flatShading: true });
    return [cliff, cliff, grass, dark, cliff, cliff];
  }, []);
  return (
    <group>
      <mesh position={[0, -0.6, 0]} material={mats} receiveShadow>
        <boxGeometry args={[W, 1.2, D]} />
      </mesh>
      <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[W - 0.6, D - 0.6]} />
        <meshStandardMaterial color={PALETTE.grassDark} transparent opacity={0.25} />
      </mesh>
      <mesh position={[0, -1.6, 0]}>
        <boxGeometry args={[W - 1.2, 0.8, D - 1.2]} />
        <meshStandardMaterial color={PALETTE.cliffDark} flatShading />
      </mesh>
    </group>
  );
}

function PathTiles({ ctrl }: { ctrl: Controller }) {
  const pts = ctrl.game.map.path;
  const segs = useMemo(
    () =>
      pts.slice(1).map((b, i) => {
        const a = pts[i];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, len, rot: Math.atan2(b.x - a.x, b.z - a.z) };
      }),
    [pts],
  );
  return (
    <group>
      {segs.map((s, i) => (
        <group key={i} position={[s.x, 0, s.z]} rotation={[0, s.rot, 0]}>
          <mesh position={[0, 0.02, 0]} receiveShadow>
            <boxGeometry args={[1.75, 0.04, s.len + 1.75]} />
            <meshStandardMaterial color={PALETTE.pathEdge} />
          </mesh>
          <mesh position={[0, 0.045, 0]} receiveShadow>
            <boxGeometry args={[1.4, 0.04, s.len + 1.4]} />
            <meshStandardMaterial color={PALETTE.path} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Cây + đá đặt ngẫu nhiên cố định (seed), tránh đường, bệ, lâu đài */
function Decor({ ctrl }: { ctrl: Controller }) {
  const map = ctrl.game.map;
  const geos = useMemo(() => ({ pine: treeGeometry(false), round: treeGeometry(true), rock: rockGeometry() }), []);
  const items = useMemo(() => {
    const r = createRng(20261213);
    const out: { kind: "pine" | "round" | "rock"; x: number; z: number; s: number; rot: number }[] = [];
    for (let guard = 0; out.length < 46 && guard < 2000; guard++) {
      const x = (r.next() - 0.5) * (map.width - 1.4);
      const z = (r.next() - 0.5) * (map.depth - 1.4);
      const p = { x, z };
      if (distanceToPath(map.path, p) < 1.5) continue;
      if (map.pads.some((q) => Math.hypot(q.x - x, q.z - z) < 1.4)) continue;
      if (Math.hypot(map.core.x - x, map.core.z - z) < 2.6) continue;
      if (Math.hypot(map.path[0].x - x, map.path[0].z - z) < 1.8) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 0.9)) continue;
      const k = r.next();
      out.push({ kind: k < 0.45 ? "pine" : k < 0.8 ? "round" : "rock", x, z, s: 0.8 + r.next() * 0.5, rot: r.next() * Math.PI * 2 });
    }
    return out;
  }, [map]);
  return (
    <group>
      {items.map((it, i) => (
        <mesh key={i} geometry={geos[it.kind]} position={[it.x, 0, it.z]} rotation={[0, it.rot, 0]} scale={it.s} castShadow>
          <meshStandardMaterial vertexColors flatShading />
        </mesh>
      ))}
    </group>
  );
}

/** Cổng quái (đầu đường): vòm đá + xoáy tím */
function Portal({ ctrl }: { ctrl: Controller }) {
  const a = ctrl.game.map.path[0];
  const b = ctrl.game.map.path[1];
  const rot = Math.atan2(b.x - a.x, b.z - a.z);
  const swirl = useRef<THREE.Mesh>(null);
  useFrame((_, d) => {
    if (swirl.current) swirl.current.rotation.z += d * 2;
  });
  return (
    <group position={[a.x + 0.4, 0, a.z]} rotation={[0, rot, 0]}>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.95, 0.9, 0]} castShadow>
          <boxGeometry args={[0.4, 1.8, 0.5]} />
          <meshStandardMaterial color="#4b4a5e" flatShading />
        </mesh>
      ))}
      <mesh position={[0, 1.9, 0]} castShadow>
        <boxGeometry args={[2.4, 0.4, 0.6]} />
        <meshStandardMaterial color="#3b3a4c" flatShading />
      </mesh>
      <mesh ref={swirl} position={[0, 0.9, 0]}>
        <circleGeometry args={[0.8, 7]} />
        <meshBasicMaterial color="#7b3fd4" side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

/** Lâu đài + Pha Lê (cuối đường); loé đỏ khi quái lọt vào */
function Castle({ ctrl }: { ctrl: Controller }) {
  const c = ctrl.game.map.core;
  const gem = useRef<THREE.Mesh>(null);
  const gemMat = useRef<THREE.MeshStandardMaterial>(null);
  const red = useMemo(() => new THREE.Color("#ff3344"), []);
  const cyan = useMemo(() => new THREE.Color(PALETTE.crystal), []);
  useFrame(() => {
    const t = ctrl.clock;
    if (gem.current) {
      gem.current.rotation.y = t * 0.8;
      gem.current.position.y = 2.6 + Math.sin(t * 2) * 0.12;
    }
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
        <meshStandardMaterial color={PALETTE.stone} flatShading />
      </mesh>
      <mesh position={[0, 0.72, 0]}>
        <cylinderGeometry args={[1.58, 1.58, 0.06, 8]} />
        <meshStandardMaterial color={PALETTE.gold} metalness={0.5} roughness={0.35} />
      </mesh>
      {turrets.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 1.0, 0]} castShadow>
            <cylinderGeometry args={[0.32, 0.36, 1.3, 6]} />
            <meshStandardMaterial color={PALETTE.stoneLight} flatShading />
          </mesh>
          <mesh position={[0, 1.95, 0]} castShadow>
            <coneGeometry args={[0.45, 0.7, 6]} />
            <meshStandardMaterial color={PALETTE.stoneDark} flatShading />
          </mesh>
          <mesh position={[0, 2.38, 0]}>
            <octahedronGeometry args={[0.09, 0]} />
            <meshStandardMaterial color={PALETTE.gold} metalness={0.6} roughness={0.3} />
          </mesh>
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
      <pointLight position={[0, 2.6, 0]} color={PALETTE.crystal} intensity={6} distance={6} />
    </group>
  );
}

function Pad({ index, x, z, selected, hasTower, onSelect }: { index: number; x: number; z: number; selected: boolean; hasTower: boolean; onSelect: (pad: number) => void }) {
  const [hover, setHover] = useState(false);
  const glow = selected || hover;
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
        <meshStandardMaterial color={glow ? "#c9dbf5" : PALETTE.stoneLight} flatShading />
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
    <mesh position={[pad.x, 0.09, pad.z]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[r - 0.07, r, 48]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={0.75} />
    </mesh>
  );
}

// ───────────── Tháp ─────────────

function TowerModel({ ctrl, tower, onSelect }: { ctrl: Controller; tower: TowerView; onSelect: (pad: number) => void }) {
  const pad = ctrl.game.map.pads[tower.pad];
  const head = useRef<THREE.Group>(null);
  const top = useRef<THREE.Mesh>(null);
  const lv = tower.level;
  useFrame((_, d) => {
    const t = ctrl.game.towers.find((x) => x.id === tower.id);
    if (head.current && t) {
      // xoay nòng về hướng mục tiêu (đường ngắn nhất)
      let diff = t.aim - head.current.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      head.current.rotation.y += diff * Math.min(1, d * 12);
    }
    if (top.current) {
      top.current.rotation.y += d * 1.6;
      top.current.position.y = TOWER_TOP[tower.kind] - 0.05 + Math.sin(ctrl.clock * 3 + tower.id) * 0.06;
    }
  });
  const trim = <meshStandardMaterial color={PALETTE.gold} metalness={0.55} roughness={0.3} />;
  return (
    <group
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
      {tower.kind === "cannon" && (
        <>
          <mesh position={[0, 0.32, 0]} castShadow>
            <cylinderGeometry args={[0.5, 0.58, 0.64, 8]} />
            <meshStandardMaterial color={lv >= 2 ? "#5d7fb3" : PALETTE.stone} flatShading />
          </mesh>
          {lv >= 1 && (
            <mesh position={[0, 0.66, 0]}>
              <cylinderGeometry args={[0.52, 0.52, 0.06, 8]} />
              {trim}
            </mesh>
          )}
          <group ref={head} position={[0, 0.9, 0]}>
            <mesh castShadow>
              <sphereGeometry args={[0.3 + lv * 0.04, 10, 8]} />
              <meshStandardMaterial color="#3a3f4f" flatShading />
            </mesh>
            <mesh position={[0, 0.02, 0.36]} rotation={[Math.PI / 2 - 0.15, 0, 0]} castShadow>
              <cylinderGeometry args={[0.11 + lv * 0.02, 0.13 + lv * 0.02, 0.6, 8]} />
              <meshStandardMaterial color="#2c303d" flatShading />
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
          <mesh position={[0, 0.7, 0]} castShadow>
            <cylinderGeometry args={[0.26, 0.42, 1.4, 6]} />
            <meshStandardMaterial color={PALETTE.stoneDark} flatShading />
          </mesh>
          {Array.from({ length: lv + 1 }, (_, i) => (
            <mesh key={i} position={[0, 0.5 + i * 0.35, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.36 - i * 0.04, 0.04, 6, 12]} />
              {trim}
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
          <mesh position={[0, 0.5, 0]} castShadow>
            <cylinderGeometry args={[0.36, 0.48, 1.0, 6]} />
            <meshStandardMaterial color="#bfe6ff" flatShading />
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
        </>
      )}
    </group>
  );
}

// ───────────── Quái + thanh máu ─────────────

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _yAxis = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _right = new THREE.Vector3();
const WHITE = new THREE.Color("#ffffff");
const ICY = new THREE.Color("#8fd4ff");

function Enemies({ ctrl }: { ctrl: Controller }) {
  const geos = useMemo(() => Object.fromEntries(ENEMY_KINDS.map((k) => [k, enemyGeometry(k)])) as Record<EnemyKind, THREE.BufferGeometry>, []);
  const refs = useRef<Partial<Record<EnemyKind, THREE.InstancedMesh | null>>>({});
  const barBg = useRef<THREE.InstancedMesh>(null);
  const barFg = useRef<THREE.InstancedMesh>(null);
  const camera = useThree((s) => s.camera);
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
    if (barBg.current) barBg.current.count = 0;
  }, []);

  useFrame(() => {
    const g = ctrl.game;
    const n: Record<EnemyKind, number> = { wolf: 0, golem: 0, bat: 0, boss: 0 };
    let bars = 0;
    const right = _right.setFromMatrixColumn(camera.matrixWorld, 0);
    for (const e of g.enemies) {
      const mesh = refs.current[e.kind];
      if (!mesh || n[e.kind] >= MAX_ENEMIES[e.kind]) continue;
      const i = n[e.kind]++;
      const def = ENEMIES[e.kind];
      const bob = def.flying ? BAT_Y + Math.sin(ctrl.clock * 7 + e.id) * 0.12 : Math.abs(Math.sin(ctrl.clock * (e.kind === "wolf" ? 12 : 5) + e.id)) * 0.06;
      _q.setFromAxisAngle(_yAxis, e.angle);
      _m.compose(_p.set(e.x, bob, e.z), _q, _s.set(1, 1, 1));
      mesh.setMatrixAt(i, _m);
      mesh.setColorAt(i, e.slowUntil > g.t ? ICY : WHITE);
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
    for (const b of [barBg.current, barFg.current]) {
      if (!b) continue;
      b.count = bars;
      b.instanceMatrix.needsUpdate = true;
      if (b.instanceColor) b.instanceColor.needsUpdate = true;
    }
  });

  return (
    <group>
      {ENEMY_KINDS.map((k) => (
        <instancedMesh
          key={k}
          ref={(m) => {
            refs.current[k] = m;
          }}
          args={[geos[k], undefined, MAX_ENEMIES[k]]}
          frustumCulled={false}
          castShadow
        >
          <meshStandardMaterial vertexColors flatShading />
        </instancedMesh>
      ))}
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
    <instancedMesh ref={ref} args={[undefined, undefined, MAX]} frustumCulled={false} castShadow>
      <sphereGeometry args={[0.15, 8, 6]} />
      <meshStandardMaterial color="#2b2f3a" />
    </instancedMesh>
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
  const MAX = 96;

  useFrame(() => {
    const now = ctrl.clock;
    let nb = 0;
    let ni = 0;
    let nc = 0;
    let nz = 0;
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
    for (const f of ctrl.fx) {
      const age = now - f.at;
      const e = f.ev;
      if (e.type === "boom" && age < 0.4 && booms.current && nb < MAX) {
        const k = age / 0.4;
        const s = e.r * (0.35 + 0.75 * Math.sqrt(k)) * (1 - k * 0.5);
        booms.current.setMatrixAt(nb++, _m.compose(_p.set(e.x, 0.35, e.z), _q.identity(), _s.set(s, s * 0.6, s)));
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
      }
    }
    for (const [m, n] of [
      [booms.current, nb],
      [ices.current, ni],
      [coins.current, nc],
      [bolts.current, nz],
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
        <meshBasicMaterial color="#ffae42" transparent opacity={0.6} depthWrite={false} />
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
        <meshBasicMaterial color="#fff59a" />
      </instancedMesh>
    </group>
  );
}
