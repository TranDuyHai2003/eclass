"use client";
/**
 * Cảnh 3D sống động sau màn chọn (PLAN-do-hoa-moi GĐ 3b): đúng thế giới của bản đồ đang chọn, ba người hùng đứng quanh Pha
 * Lê trước lâu đài, phía sau có một trận đánh thử tự chạy. Không nhận thao tác; chỉ để ngắm.
 */
import { PerspectiveCamera, useGLTF } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { TowerKind } from "@/lib/phao-dai/config";
import { mapById } from "@/lib/phao-dai/map";
import { build, startWave, upgrade } from "@/lib/phao-dai/sim";
import { ActorSet, newAnim } from "./actors";
import { charUrl } from "./chars";
import { Controller } from "./controller";
import { castleSpot } from "./decor";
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

/** Ba người hùng đứng trước Pha Lê: hiệp sĩ, pháp sư sét, xạ thủ */
const HEROES: { file: string; height: number; side: number; ahead: number; turn: number }[] = [
  { file: "linh-3", height: 2.1, side: -1.65, ahead: 1.7, turn: 0.25 },
  { file: "phap-su-set", height: 2, side: 1.55, ahead: 1.7, turn: -0.25 },
  { file: "xa-thu", height: 1.9, side: 2.75, ahead: 0.5, turn: -0.4 },
];
const LIGHT = new THREE.Color(1.12, 1.12, 1.12);

function Hero({ file, height, x, z, yaw, delay, cheerKey, high }: { file: string; height: number; x: number; z: number; yaw: number; delay: number; cheerKey: string; high: boolean }) {
  const { scene } = useGLTF(charUrl(file));
  const root = useRef<THREE.Group>(null);
  const set = useRef<ActorSet | null>(null);
  const anim = useRef(newAnim("idle", delay));
  /** Giây còn lại tới lúc hò reo / hết hò reo */
  const cheer = useRef({ wait: Infinity, left: 0 });
  useLayoutEffect(() => {
    const s = new ActorSet(scene, height, 1, high, 0.028);
    set.current = s;
    root.current?.add(s.group);
    return () => {
      set.current = null;
      s.dispose();
    };
  }, [scene, height, high]);
  // đổi bản đồ / độ khó → cả đội giơ vũ khí hò reo
  useEffect(() => {
    cheer.current = { wait: 0.35 + delay * 0.25, left: 0 };
  }, [cheerKey, delay]);
  useFrame((_, d) => {
    const s = set.current;
    if (!s) return;
    const dt = Math.min(d, 0.1);
    const c = cheer.current;
    c.wait -= dt;
    if (c.wait <= 0) {
      cheer.current = { wait: Infinity, left: s.sec("cheer") * 2 };
      s.play(anim.current, "cheer", true);
    } else if (c.left > 0 && (c.left -= dt) <= 0) s.play(anim.current, "idle");
    s.advance(anim.current, dt);
    s.begin();
    s.put(anim.current, 0, 0, 0, 0, LIGHT);
    s.end();
  });
  return (
    <group ref={root} position={[x, 0.02, z]} rotation={[0, yaw, 0]}>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[height * 0.95, height * 0.95]} />
        <meshBasicMaterial map={softTexture()} color="#10202a" transparent opacity={0.5} depthWrite={false} />
      </mesh>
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
  const kinds: TowerKind[] = ["cannon", "archer", "tesla", "barracks", "frost", "alchemy"];
  // bỏ các bệ sát Pha Lê: tháp ở đó che mất ba người hùng
  g.map.pads.forEach((p, i) => {
    if (Math.hypot(p.x - g.map.core.x, p.z - g.map.core.z) > 5) build(g, i, kinds[i % kinds.length]);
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
      <World ctrl={ctrl} tier={tier} fog={[17, 60]} hide={st.hide} />
      <Fight ctrl={ctrl} tier={tier} towers={towers} onSelectPad={() => {}} emptyPads={false} />
      {HEROES.map((h, i) => {
        const p = st.c.clone().addScaledVector(st.right, h.side).addScaledVector(st.toCam, h.ahead);
        return <Hero key={h.file} file={h.file} high={tier !== "low"} height={h.height} x={p.x} z={p.z} yaw={face + h.turn} delay={i * 0.4} cheerKey={cheerKey} />;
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
