"use client";
/**
 * Cảnh 3D sống động sau màn chọn (PLAN-do-hoa-moi GĐ 3b): đúng thế giới của bản đồ đang chọn, ba người hùng đứng quanh Pha
 * Lê trước lâu đài, phía sau có một trận đánh thử tự chạy. Không nhận thao tác; chỉ để ngắm.
 */
import { PerspectiveCamera, useGLTF } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { TowerKind } from "@/lib/phao-dai/config";
import { mapById } from "@/lib/phao-dai/map";
import { build, startWave, upgrade } from "@/lib/phao-dai/sim";
import { charUrl, type CharFile } from "./chars";
import { Controller } from "./controller";
import { castleSpot } from "./decor";
import { addOutline } from "./outline";
import { Fight, World, type TowerView } from "./Scene";
import { softTexture } from "./textures";
import type { Tier } from "./storage";

/** Góc máy: bệ Pha Lê ở giữa, lâu đài phía sau */
function stage(mapId: string) {
  const map = mapById(mapId);
  const c = new THREE.Vector3(map.core.x, 0, map.core.z);
  const k = castleSpot(map);
  const toCam = new THREE.Vector3(c.x - k.x, 0, c.z - k.z).normalize();
  // lệch về phía đường đi để thấy quái kéo tới
  toCam.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.12);
  const right = new THREE.Vector3(toCam.z, 0, -toCam.x);
  /** Dải đất giữa máy quay và Pha Lê: bỏ cây / nhà để không che ba người hùng */
  const hide = (x: number, z: number) => {
    const dx = x - c.x;
    const dz = z - c.z;
    const ahead = dx * toCam.x + dz * toCam.z;
    const side = Math.abs(dx * right.x + dz * right.z);
    return ahead > -0.5 && side < 5.5;
  };
  return { c, toCam, right, hide };
}

const HEROES: { file: CharFile; idle: string; height: number; side: number; ahead: number; turn: number }[] = [
  { file: "barbarian", idle: "2H_Melee_Idle", height: 2.15, side: -1.65, ahead: 1.7, turn: 0.25 },
  { file: "mage", idle: "Idle", height: 1.95, side: 1.55, ahead: 1.7, turn: -0.25 },
  { file: "rogue", idle: "1H_Ranged_Aiming", height: 1.9, side: 2.75, ahead: 0.5, turn: -0.4 },
];

function Hero({ file, idle, height, x, z, yaw, delay, cheerKey }: { file: CharFile; idle: string; height: number; x: number; z: number; yaw: number; delay: number; cheerKey: string }) {
  const gltf = useGLTF(charUrl(file));
  const { root, mixer, idleA, cheerA, scale } = useMemo(() => {
    const r = cloneSkinned(gltf.scene);
    r.traverse((o) => {
      o.castShadow = true;
      o.frustumCulled = false;
    });
    const box = new THREE.Box3().setFromObject(r);
    const k = height / Math.max(0.01, box.max.y - box.min.y);
    addOutline(r, 0.028, k);
    const mx = new THREE.AnimationMixer(r);
    const get = (n: string) => mx.clipAction(gltf.animations.find((a) => a.name === n) ?? gltf.animations[0]);
    const ch = get("Cheer");
    ch.setLoop(THREE.LoopOnce, 1);
    const id = get(idle);
    id.time = delay;
    return { root: r, mixer: mx, idleA: id, cheerA: ch, scale: k };
  }, [gltf, idle, height, delay]);
  const back = useRef(Infinity);
  useEffect(() => {
    idleA.play();
    return () => void mixer.stopAllAction();
  }, [idleA, mixer]);
  // đổi bản đồ / độ khó → cả đội giơ vũ khí hò reo
  useEffect(() => {
    const id = setTimeout(() => {
      cheerA.reset().fadeIn(0.15).play();
      idleA.fadeOut(0.15);
      back.current = mixer.time + cheerA.getClip().duration - 0.25;
    }, 350 + delay * 250);
    return () => clearTimeout(id);
  }, [cheerKey, cheerA, idleA, mixer, delay]);
  useFrame((_, d) => {
    mixer.update(Math.min(d, 0.1));
    if (mixer.time > back.current) {
      back.current = Infinity;
      idleA.reset().fadeIn(0.25).play();
      cheerA.fadeOut(0.25);
    }
  });
  return (
    <group position={[x, 0.02, z]} rotation={[0, yaw, 0]}>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[height * 0.95, height * 0.95]} />
        <meshBasicMaterial map={softTexture()} color="#10202a" transparent opacity={0.5} depthWrite={false} />
      </mesh>
      <primitive object={root} scale={scale} />
    </group>
  );
}

/** Máy quay phối cảnh: hơi đung đưa, dời khung để chừa chỗ cho bảng chọn (trái ở màn ngang, dưới ở màn dọc) */
function HeroCamera({ mapId }: { mapId: string }) {
  const cam = useRef<THREE.PerspectiveCamera>(null);
  const size = useThree((s) => s.size);
  const st = useMemo(() => stage(mapId), [mapId]);
  const wide = size.width >= 900;
  const flatPhone = !wide && size.width > size.height;
  useLayoutEffect(() => {
    const c = cam.current;
    if (!c) return;
    if (wide) c.setViewOffset(size.width, size.height, -size.width * 0.17, size.height * 0.02, size.width, size.height);
    else if (flatPhone) c.setViewOffset(size.width, size.height, 0, size.height * 0.1, size.width, size.height);
    else c.setViewOffset(size.width, size.height, 0, size.height * 0.19, size.width, size.height);
  }, [size, wide, flatPhone]);
  useFrame((s) => {
    const c = cam.current;
    if (!c) return;
    const t = s.clock.elapsedTime;
    const a = Math.sin(t * 0.22) * 0.07;
    const dist = wide ? 10 : flatPhone ? 13 : 16;
    const dir = st.toCam.clone().applyAxisAngle(c.up, a);
    c.position.copy(st.c).addScaledVector(dir, dist).addScaledVector(st.right, wide ? 0.5 : 0.35);
    c.position.y = (wide ? 2.5 : 3.6) + Math.sin(t * 0.31) * 0.12;
    c.lookAt(st.c.x + st.right.x * 0.4, 1.75, st.c.z + st.right.z * 0.4);
  });
  return <PerspectiveCamera ref={cam} makeDefault fov={wide ? 40 : 42} near={0.5} far={120} />;
}

/** Trận đánh thử: dựng sẵn tháp, hết đợt thì ra đợt kế, hết trận thì làm lại từ đầu */
function newDemo(mapId: string) {
  const ctrl = new Controller("easy", mapId);
  const g = ctrl.game;
  g.gold = 9999;
  g.crystals = 99;
  const kinds: TowerKind[] = ["cannon", "tesla", "frost"];
  // bỏ các bệ sát Pha Lê: tháp ở đó che mất ba người hùng
  g.map.pads.forEach((p, i) => {
    if (Math.hypot(p.x - g.map.core.x, p.z - g.map.core.z) > 5) build(g, i, kinds[i % 3]);
  });
  for (const t of g.towers) for (let k = 0; k < 2; k++) upgrade(g, t.id);
  const towers: TowerView[] = g.towers.map((t) => ({ id: t.id, pad: t.pad, kind: t.kind, level: t.level }));
  return { ctrl, towers };
}

function Demo({ mapId, tier, cheerKey, onReady, onSlow }: { mapId: string; tier: Tier; cheerKey: string; onReady: () => void; onSlow: () => void }) {
  const [{ ctrl, towers }, setDemo] = useState(() => newDemo(mapId));
  const st = useMemo(() => stage(mapId), [mapId]);
  const frames = useRef(0);
  useFrame((_, d) => {
    ctrl.tick(d);
    if (++frames.current === 3) onReady();
    // máy yếu (sau 4 giây vẫn dưới 24 hình/giây): chuyển nền sang mức Thấp
    if (tier !== "low" && ctrl.clock > 4 && ctrl.fps < 24) onSlow();
    const ph = ctrl.game.phase;
    if (ph === "build") startWave(ctrl.game);
    else if (ph !== "wave") setDemo(newDemo(mapId));
  }, -1);
  const face = Math.atan2(st.toCam.x, st.toCam.z);
  return (
    <>
      <World ctrl={ctrl} tier={tier} fog={[14, 20]} hide={st.hide} />
      <Fight ctrl={ctrl} tier={tier} towers={towers} onSelectPad={() => {}} emptyPads={false} />
      {HEROES.map((h, i) => {
        const p = st.c.clone().addScaledVector(st.right, h.side).addScaledVector(st.toCam, h.ahead);
        return <Hero key={h.file} file={h.file} idle={h.idle} height={h.height} x={p.x} z={p.z} yaw={face + h.turn} delay={i * 0.4} cheerKey={cheerKey} />;
      })}
    </>
  );
}

export default function HeroScene({ mapId, tier, cheerKey, onSlow }: { mapId: string; tier: Tier; cheerKey: string; onSlow: () => void }) {
  const [ready, setReady] = useState("");
  return (
    <div className={`absolute inset-0 transition-opacity duration-500 ${ready === mapId ? "opacity-100" : "opacity-0"}`} data-testid="phao-dai-hero" data-ready={ready === mapId || undefined} aria-hidden>
      <Canvas flat shadows="soft" dpr={tier === "low" ? 1 : [1, 1.5]} gl={{ antialias: true, alpha: true }} style={{ pointerEvents: "none" }}>
        <HeroCamera mapId={mapId} />
        <Suspense fallback={null}>
          <Demo key={mapId} mapId={mapId} tier={tier === "high" ? "mid" : tier} cheerKey={cheerKey} onReady={() => setReady(mapId)} onSlow={onSlow} />
        </Suspense>
      </Canvas>
    </div>
  );
}
