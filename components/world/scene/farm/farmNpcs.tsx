"use client";
/**
 * Làng Bến Mây · F1.5 — người làng trong cảnh: 5 NPC VRM (mỗi người `instance` riêng — không cướp model người chơi) đi lại theo
 * lịch (lib/world/farm/farmNpc.ts), dừng lại + quay sang chào khi người chơi tới gần (độ trễ lịch riêng từng người), bong bóng
 * chào theo buổi, tên nổi; Bảng Việc Làng + Hộp Thư Lá (đạo cụ dựng thủ tục, 2 lệnh vẽ); nhạc làng + tiếng nước (farmAudio).
 * Ngân sách: chỉ hiện NPC trong tầm (≤ 30 m, bậc thấp ≤ 22 m) và tối đa 2 / 4 / 5 người gần nhất (thấp / vừa / cao) — mỗi VRM ≈
 * 8–12 lệnh vẽ. VRM ẩn vẫn giữ trong bộ nhớ (không tải lại khi quay lại).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useWorld } from "../../store";
import { Avatar } from "../../player/Avatar";
import { Label3D } from "../../ui/Labels";
import { BubbleAnchor } from "./farmBubbles";
import { worldAsset } from "@/lib/world/avatars";
import { BOARD, MAILBOX, POND, CHANNEL, farmGround } from "@/lib/world/farm/farmLayout";
import { blocksView, boardOccluder } from "@/lib/world/farm/farmCamera";
import { NPCS, NPC_IDS, npcPose, type NpcId } from "@/lib/world/farm/farmNpc";
import { GAME_MIN_PER_SEC } from "@/lib/world/farm/farmSim";
import { activeQuests } from "@/lib/world/farm/farmVillage";
import { SIM } from "./farmState";
import { NPC_LIVE, VIL, greetLine, loadVillage, sayBubble, useVillage } from "./farmTalk";
import { farmToon } from "./farmFx";
import { startFarmAmbience } from "./farmAudio";
import { useFarmNet } from "./farmNetClient";

/** cao đầu (m) để đặt tên / bong bóng */
const HEAD: Record<NpcId, number> = { lam: 1.95, thoc: 1.95, gao: 1.5, tung: 1.9, gio: 1.85 };
const TALK_R = 3.2;
const GREET_R = 4.6;

export function FarmNpcs({ ramp }: { ramp: THREE.Texture }) {
  useEffect(() => {
    if (!VIL.loaded) loadVillage();
    const stop = startFarmAmbience(() => {
      const m = SIM.s.min;
      const p = useWorld.getState().player;
      // gần ao / kênh: 0 ở 14 m → 1 sát mép
      const dPond = Math.max(0, Math.hypot((p.x - POND.x) / POND.rx, (p.z - POND.z) / POND.rz) - 1) * POND.rz;
      const dCh = p.z > CHANNEL.z0 - 2 && p.z < CHANNEL.z1 + 2 ? Math.abs(p.x - CHANNEL.x) : 99;
      const d = Math.min(dPond, dCh);
      return { night: m >= 19 * 60 + 30 || m < 5 * 60 + 30, water: Math.max(0, 1 - d / 14) };
    });
    return () => {
      stop();
      NPC_LIVE.clear();
    };
  }, []);
  return (
    <>
      {NPC_IDS.map((id) => (
        <FarmNpc key={id} id={id} />
      ))}
      <VillageProps ramp={ramp} />
    </>
  );
}

const _c = new THREE.Vector3();
/** bậc chất lượng → (tầm nhìn, số NPC hiện tối đa) */
const BUDGET: Record<string, [number, number]> = { low: [22, 2], mid: [30, 4], high: [34, 5] };
/** thứ hạng gần máy quay (cập nhật mỗi khung bởi NPC đầu tiên) */
const RANK = { frame: -1, order: [] as NpcId[] };

function FarmNpc({ id }: { id: NpcId }) {
  const def = NPCS[id];
  const g = useRef<THREE.Group>(null);
  const [walk, setWalk] = useState(false);
  const [shown, setShown] = useState(true);
  const st = useRef({ lag: 0, lastMin: -1, day: -1, yaw: 0, greetAt: -1e9, greetK: 0, near: false });
  const camera = useThree((s) => s.camera);
  const quality = useWorld((s) => s.quality);
  useFrame(({ clock }, rawDt) => {
    const gr = g.current;
    if (!gr) return;
    const s = SIM.s;
    const o = st.current;
    if (o.day !== s.day) {
      o.day = s.day;
      o.lag = 0;
      o.lastMin = s.min;
    }
    const dMin = s.min - o.lastMin;
    o.lastMin = s.min;
    const w = useWorld.getState();
    const p = w.player;
    const live = NPC_LIVE.get(id);
    const talking = useVillage.getState().talk?.npc === id;
    const dist = live ? Math.hypot(p.x - live.x, p.z - live.z) : 99;
    // người chơi đứng gần / đang nói chuyện → NPC dừng lại (lịch trễ theo đúng lượng thời gian game đã trôi)
    if ((dist < TALK_R || talking) && dMin > 0 && dMin < 30) o.lag = Math.min(240, o.lag + dMin);
    const pose = npcPose(id, s.day, s.min - o.lag);
    const y = farmGround(pose.x, pose.z);
    gr.position.set(pose.x, y, pose.z);
    // hướng: đi → theo đường; đứng gần người chơi → quay sang người chơi; còn lại → hướng điểm hẹn
    const want = (dist < GREET_R && !pose.moving) || talking ? Math.atan2(p.x - pose.x, p.z - pose.z) : pose.yaw;
    let dy = want - o.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    o.yaw += dy * Math.min(1, rawDt * (pose.moving ? 10 : 5));
    gr.rotation.y = o.yaw;
    // tầm nhìn + ngân sách
    const [far, maxN] = BUDGET[quality] ?? BUDGET.mid;
    if (RANK.frame !== clock.elapsedTime) {
      RANK.frame = clock.elapsedTime;
      RANK.order = [...NPC_IDS]
        .map((k) => [k, NPC_LIVE.get(k)] as const)
        .filter(([, l]) => l?.visible)
        .sort((a, b) => Math.hypot(a[1]!.x - camera.position.x, a[1]!.z - camera.position.z) - Math.hypot(b[1]!.x - camera.position.x, b[1]!.z - camera.position.z))
        .map(([k]) => k);
    }
    const dCam = camera.position.distanceTo(_c.set(pose.x, y + 1, pose.z));
    const vis = pose.visible && (dCam < far || talking) && (RANK.order.indexOf(id) < maxN || talking);
    if (vis !== shown) setShown(vis);
    gr.visible = vis;
    const moving = pose.moving && vis;
    if (moving !== walk) setWalk(moving);
    NPC_LIVE.set(id, { ...pose, y, shown: vis });
    // bong bóng chào khi đi ngang (mỗi người ≤ 1 lần / 75 s)
    const near = dist < GREET_R && vis;
    const now = performance.now();
    if (near && !o.near && now - o.greetAt > 75000 && !useVillage.getState().talk) {
      o.greetAt = now;
      o.greetK++;
      sayBubble(id, greetLine(id, s.min, o.greetK + s.day));
    }
    o.near = near;
  });
  return (
    <group ref={g}>
      <Avatar url={worldAsset(def.file)} instance={`npc-farm-${id}`} pose={walk ? "walk" : "idle"} speed={1} npc />
      <mesh rotation-x={-Math.PI / 2} position-y={0.03} renderOrder={1}>
        <circleGeometry args={[0.38, 20]} />
        <meshBasicMaterial color="#3a3550" transparent opacity={0.22} depthWrite={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-4} />
      </mesh>
      {shown && <NpcLabels id={id} />}
    </group>
  );
}

function NpcLabels({ id }: { id: NpcId }) {
  const vi = useWorld((s) => s.lang === "vi");
  const b = useVillage((s) => s.bubble[id]);
  const [gone, setGone] = useState(-1);
  // bong bóng tự ẩn sau 4,2 s
  useEffect(() => {
    if (!b) return;
    const t = window.setTimeout(() => setGone(b.at), 4200);
    return () => window.clearTimeout(t);
  }, [b]);
  const on = !!b && gone !== b.at;
  const h = HEAD[id];
  useVillage((s) => s.rev);
  const quest = VIL.loaded && activeQuests(VIL.v).some((q) => (q.kind === "talk" ? q.to === id : q.npc === id));
  return (
    <>
      <Label3D text={`${quest ? "❗ " : ""}${NPCS[id].name[vi ? "vi" : "en"]}`} position={[0, h + 0.2, 0]} variant="name" maxDist={16} />
      {/* bong bóng tự kẹp vào vùng an toàn + né nút HUD (farmBubbles.tsx — chơi thử mù 1/12) */}
      {on && <BubbleAnchor key={b!.at} text={b!.text[vi ? "vi" : "en"]} position={[0, h + 0.62, 0]} />}
    </>
  );
}

// ───────── Bảng Việc Làng + Hộp Thư Lá (dựng thủ tục, màu đỉnh = bảng màu làng) ─────────
type Part = { g: THREE.BufferGeometry; c: string };
function colored(parts: Part[]): THREE.BufferGeometry {
  const list = parts.map(({ g, c }) => {
    const gg = g.index ? g.toNonIndexed() : g;
    gg.deleteAttribute("uv");
    const n = gg.getAttribute("position").count;
    const col = new THREE.Color(c).convertSRGBToLinear();
    const a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b, 1], i * 4);
    gg.setAttribute("color", new THREE.BufferAttribute(a, 4));
    return gg;
  });
  const m = mergeGeometries(list, false)!;
  list.forEach((x) => x.dispose());
  return m;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
  const g = new THREE.BoxGeometry(w, h, d);
  g.rotateX(rx);
  g.rotateY(ry);
  g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
};
const WOOD = "#C8955B";
const BEAM = "#6B4A33";
const TILE = "#4E6A9E";
const PAPER = "#FBF5E6";

function boardGeo() {
  const P: Part[] = [];
  for (const s of [-1, 1]) P.push({ g: box(0.13, 2.05, 0.13, s * 0.78, 1.02, 0), c: BEAM });
  P.push({ g: box(1.72, 1.02, 0.08, 0, 1.3, 0.02), c: WOOD });
  P.push({ g: box(1.86, 0.08, 0.12, 0, 1.84, 0.02), c: BEAM });
  P.push({ g: box(1.86, 0.08, 0.12, 0, 0.76, 0.02), c: BEAM });
  // mái ngói chàm nhỏ hai mái
  for (const s of [-1, 1]) P.push({ g: box(2.1, 0.05, 0.42, 0, 2.08, s * 0.17, s * 0.5), c: TILE });
  P.push({ g: box(2.16, 0.07, 0.07, 0, 2.18, 0), c: "#3A4F7A" });
  return colored(P);
}
/** 3 tờ việc (mỗi tờ hiện / ẩn theo trạng thái — 1 lưới, đổi chỉ số vẽ) */
function noteGeo(i: number) {
  const x = (i - 1) * 0.52;
  const r = (i - 1) * 0.06;
  return colored([
    { g: box(0.38, 0.48, 0.012, x, 1.3, 0.07, 0, 0, r), c: PAPER },
    { g: box(0.06, 0.06, 0.03, x, 1.5, 0.08), c: "#D9483B" },
    { g: box(0.24, 0.03, 0.005, x, 1.36, 0.078, 0, 0, r), c: "#8A7A66" },
    { g: box(0.2, 0.03, 0.005, x, 1.28, 0.078, 0, 0, r), c: "#8A7A66" },
  ]);
}
function mailboxGeo() {
  const P: Part[] = [];
  P.push({ g: box(0.11, 1.05, 0.11, 0, 0.52, 0), c: BEAM });
  P.push({ g: box(0.44, 0.3, 0.56, 0, 1.18, 0), c: WOOD });
  const roof = new THREE.CylinderGeometry(0.24, 0.24, 0.6, 10, 1, false, 0, Math.PI);
  roof.rotateZ(Math.PI / 2);
  roof.rotateY(Math.PI / 2);
  roof.translate(0, 1.33, 0);
  P.push({ g: roof, c: TILE });
  P.push({ g: box(0.3, 0.05, 0.02, 0, 1.22, 0.285), c: "#3B2A20" });
  return colored(P);
}
function leafGeo() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(0.12, 0.1, 0, 0.3);
  s.quadraticCurveTo(-0.12, 0.1, 0, 0);
  const g = new THREE.ShapeGeometry(s, 6);
  const stick = box(0.025, 0.32, 0.025, 0, 0.16, 0);
  return colored([
    { g: stick, c: BEAM },
    { g: g.translate(0, 0.26, 0), c: "#6FBF4A" },
  ]);
}

function VillageProps({ ramp }: { ramp: THREE.Texture }) {
  const mat = useMemo(() => {
    const m = farmToon(ramp, false);
    m.side = THREE.DoubleSide;
    return m;
  }, [ramp]);
  // G7 (chơi thử mù 1/12): bảng chắn giữa máy quay và nhân vật → bảng (và tờ việc) mờ dần, máy quay giữ nguyên chỗ người chơi chọn
  const boardMat = useMemo(() => {
    const m = farmToon(ramp, false);
    m.side = THREE.DoubleSide;
    return m;
  }, [ramp]);
  const camera = useThree((s) => s.camera);
  const occ = useMemo(() => boardOccluder(farmGround), []);
  const fade = useRef(1);
  const geo = useMemo(() => ({ board: boardGeo(), notes: [0, 1, 2].map(noteGeo), mail: mailboxGeo(), leaf: leafGeo() }), []);
  useEffect(
    () => () => {
      mat.dispose();
      boardMat.dispose();
      geo.board.dispose();
      geo.notes.forEach((g) => g.dispose());
      geo.mail.dispose();
      geo.leaf.dispose();
    },
    [mat, boardMat, geo],
  );
  const notes = useRef<(THREE.Mesh | null)[]>([]);
  const flag = useRef<THREE.Group>(null);
  const unread = useFarmNet((s) => s.unread);
  const flagUp = useRef(0);
  useFrame((_, dt) => {
    // tờ việc: còn trên bảng = chưa nhận (đã nhận / đã xong thì gỡ xuống)
    const b = VIL.v.board;
    notes.current.forEach((m, i) => {
      if (!m) return;
      const q = b.q[i];
      m.visible = !!q && !b.taken.includes(q.id) && !b.done.includes(q.id);
    });
    // lá cờ hộp thư dựng lên khi có thư chưa đọc
    flagUp.current += ((unread > 0 ? 1 : 0) - flagUp.current) * Math.min(1, dt * 4);
    if (flag.current) flag.current.rotation.z = -Math.PI / 2 + flagUp.current * (Math.PI / 2);
    const p = useWorld.getState().player;
    const cp = camera.position;
    const hit = Math.hypot(p.x - BOARD.x, p.z - BOARD.z) < 9 && blocksView(occ, p.x, p.y + 1.3, p.z, cp.x, cp.y, cp.z);
    const want = hit ? 0.22 : 1;
    if (Math.abs(fade.current - want) > 0.002) {
      fade.current += (want - fade.current) * Math.min(1, dt * 8);
      if (Math.abs(fade.current - want) < 0.01) fade.current = want;
      boardMat.opacity = fade.current;
      const see = fade.current < 0.99;
      if (boardMat.transparent !== see) {
        boardMat.transparent = see;
        boardMat.depthWrite = !see;
        boardMat.needsUpdate = true;
      }
    }
  });
  const by = farmGround(BOARD.x, BOARD.z);
  const my = farmGround(MAILBOX.x, MAILBOX.z);
  return (
    <group name="perf:village-props">
      <group position={[BOARD.x, by, BOARD.z]} rotation-y={BOARD.r}>
        <mesh geometry={geo.board} material={boardMat} castShadow receiveShadow />
        {geo.notes.map((g, i) => (
          <mesh key={i} ref={(m) => void (notes.current[i] = m)} geometry={g} material={boardMat} />
        ))}
      </group>
      <group position={[MAILBOX.x, my, MAILBOX.z]} rotation-y={MAILBOX.r}>
        <mesh geometry={geo.mail} material={mat} castShadow receiveShadow />
        <group ref={flag} position={[0.24, 1.08, 0.12]}>
          <mesh geometry={geo.leaf} material={mat} />
        </group>
      </group>
    </group>
  );
}
