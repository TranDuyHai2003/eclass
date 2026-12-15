"use client";
/**
 * Cảnh 3D sống động sau màn chọn (PLAN-do-hoa-moi GĐ 3b): đúng thế giới của bản đồ đang chọn, ba người hùng đứng quanh Pha
 * Lê trước lâu đài, phía sau có một trận đánh thử tự chạy. Không nhận thao tác; chỉ để ngắm.
 */
import { PerspectiveCamera } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { TowerKind } from "@/lib/phao-dai/config";
import { mapById } from "@/lib/phao-dai/map";
import { build, startWave, upgrade } from "@/lib/phao-dai/sim";
import { Controller } from "./controller";
import { castleSpot } from "./decor";
import { Hero, type HeroSpec } from "./Hero";
import { Fight, World, type TowerView } from "./Scene";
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

/** Ba người hùng đứng quanh Pha Lê: hiệp sĩ, pháp sư sấm, cung thủ rừng */
const HEROES: HeroSpec[] = [
  { file: "hiep-si", height: 2.85, side: -1.95, ahead: 1.7, glow: [0.56, 0.2, 1.1, "#4ab4ff"] },
  { file: "phap-su", height: 2.85, side: 1.75, ahead: 1.6, glow: [0.08, 0.76, 1.3, "#c77dff"] },
  { file: "xa-thu", height: 2.6, side: 3.3, ahead: 0.9 },
];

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
  // màn dọc hẹp: ba người đứng sát vào, nhỏ lại cho lọt khung
  const narrow = useThree((s) => s.size.height > s.size.width);
  return (
    <>
      <World ctrl={ctrl} tier={tier} fog={[17, 60]} hide={st.hide} face={face} />
      <Fight ctrl={ctrl} tier={tier} towers={towers} onSelectPad={() => {}} emptyPads={false} />
      {HEROES.map((h, i) => {
        const p = st.c.clone().addScaledVector(st.right, h.side * (narrow ? 0.8 : 1)).addScaledVector(st.toCam, h.ahead);
        return <Hero key={h.file} spec={narrow ? { ...h, height: h.height * 0.8 } : h} mapId={mapId} x={p.x} z={p.z} yaw={face} delay={i * 0.4} cheerKey={cheerKey} />;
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
