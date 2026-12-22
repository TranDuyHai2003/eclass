"use client";
/**
 * Mọi nhân vật cử động của trận: quái, trùm, xác ngã, lính, người canh tháp, cùng bóng chân, khối băng và thanh máu.
 * Một vòng lặp duy nhất đọc engine rồi xếp từng con vào đàn của nó (actors.ts). Chỉ đọc Controller, không đổi luật chơi.
 */
import { useGLTF } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { bossSkill, ELITE, ENEMIES, isBoss, type EnemyKind } from "@/lib/phao-dai/config";
import { isStunned, soldierMaxHp, statsOf } from "@/lib/phao-dai/sim";
import { ActorSet, newAnim, type Anim } from "./actors";
import { glowMaterial } from "./creatures";
import { charUrl, CREW, crewAt, ELITE_SIZE, ENEMY_LOOK, FLY_Y, hpBarY, SOLDIER_FILES, SOLDIER_HEIGHT } from "./chars";
import type { Controller } from "./controller";
import { lump } from "./batch";
import { outlineMaterial, smoothNormals } from "./outline";
import { softTexture } from "./textures";
import { BASE, tierOf, TOWER_TOP } from "./tower-spec";

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _right = new THREE.Vector3();
const _v = new THREE.Vector3();
const _y = new THREE.Vector3(0, 1, 0);
const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const NORMAL = new THREE.Color(1.18, 1.18, 1.18);
/** Sắc riêng từng con: đứng sát nhau vẫn tách được từng con */
const HERD = [NORMAL, new THREE.Color(1.42, 1.34, 1.26), new THREE.Color(0.98, 1.02, 1.14), new THREE.Color(1.3, 1.16, 1.34), new THREE.Color(1.36, 1.24, 1.02), new THREE.Color(1.04, 1.2, 1.2)];
const ICY = new THREE.Color("#8fd4ff");
const FROZEN = new THREE.Color("#d8f6ff");
const TOXIC = new THREE.Color("#b6ff6a");
/** Đứng trong lửa / vũng vàng; dính axit; đang choáng; trùm đang gồng */
const BURNT = new THREE.Color(1.75, 0.86, 0.5);
const GILDED = new THREE.Color(1.7, 1.35, 0.45);
const MELTED = new THREE.Color(1.5, 1.6, 0.28);
const STUNNED = new THREE.Color(1.75, 1.6, 0.95);
const CASTING = { charge: new THREE.Color(2, 0.75, 0.6), heal: new THREE.Color(0.9, 1.9, 1.2), hurl: new THREE.Color(2.1, 1.05, 0.5) };
/** Số mảng khiên quanh Tinh Anh trâu, mỗi mảng chặn một phát */
const MAX_PLATES = 60;
/** Loé trắng khi trúng đòn (màu nhân > 1 → sáng gần trắng) */
const FLASH = new THREE.Color(2.4, 2.4, 2.4);
const SOOT = new THREE.Color(0.42, 0.36, 0.36);
const FLASH_SEC = 0.09;
const HIT_SEC = 0.26;
/** Xác ngã: động tác ngã rồi nằm, sau đó lún xuống đất */
const CORPSE_HOLD = 0.7;
const CORPSE_SINK = 0.6;
const MAX_CORPSES = 40;
const MAX_BARS = 180;

interface Track {
  kind: EnemyKind;
  anim: Anim;
  hp: number;
  flash: number;
  hitAt: number;
  /** Lần ra đòn gần nhất đã diễn (so với hitAt của engine) */
  struck: number;
  x: number;
  z: number;
  y: number;
  angle: number;
  seen: number;
  ox: number;
  oz: number;
  /** Độ mạnh của cú giật đang diễn (0–1), theo phần máu vừa mất */
  kick: number;
  /** Nhịp chân theo tốc độ đi thật (1 = tốc độ gốc của loài): chậm, hăng, húc đều khớp bước chân */
  pace: number;
  dist: number;
  /** Con vừa tách ra từ Tinh Anh bay: nở dần từ lúc này */
  born: number;
  ward: number;
  /** Choáng (Thiên Lôi) tới thời điểm này của trận: khác đóng băng, không có khối băng */
  shock: number;
  size: number;
  /** Trùm vừa ném đá: để động tác ném chạy hết */
  lob: boolean;
}
interface Corpse {
  file: string;
  height: number;
  anim: Anim;
  x: number;
  z: number;
  y: number;
  angle: number;
  at: number;
  size: number;
  tri: boolean;
  /** Cú đánh cuối hất xác văng ra sau và lệch sang bên bấy nhiêu ô */
  fling: number;
  side: number;
}
/** Lính, người canh: động tác + hướng đang quay */
interface Person {
  anim: Anim;
  /** Mô hình đang dùng (lính lên cấp thì đổi) */
  file: string;
  yaw: number;
  struck: number;
  hp: number;
  flash: number;
  seen: number;
}

const turnTo = (from: number, to: number, k: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * Math.min(1, k);

type Sets = Map<string, ActorSet>;

/** Vương miện: vành, năm mũi nhọn gắn ngọc; gốc toạ độ ở đáy vành */
function crownGeometry() {
  const parts: [THREE.BufferGeometry, string, number][] = [
    [new THREE.CylinderGeometry(0.2, 0.17, 0.1, 10, 1), "#f5a916", 0.15],
    [new THREE.CylinderGeometry(0.215, 0.215, 0.03, 10, 1).translate(0, -0.04, 0), "#ffdf5e", 0.25],
  ];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    parts.push([new THREE.ConeGeometry(0.072, 0.2, 4).translate(0, 0.13, 0.17).rotateY(a), "#ffc928", 0.2]);
    parts.push([new THREE.OctahedronGeometry(0.04, 0).translate(0, 0.25, 0.17).rotateY(a), "#ff3b6b", 0.5]);
  }
  return lump(parts);
}
/** Một mảng khiên đá: phiến sáu cạnh, gờ sáng, lõi pha lê */
function plateGeometry() {
  const slab = (r: number, d: number) => new THREE.CylinderGeometry(r, r * 1.08, d, 6, 1).rotateX(Math.PI / 2).scale(0.82, 1.15, 1);
  return lump([
    [slab(0.3, 0.09), "#e0a63a", 0.1],
    [slab(0.235, 0.14), "#eef6ff", 0.2],
    [new THREE.OctahedronGeometry(0.13, 0).scale(0.8, 1.25, 0.8).translate(0, 0, 0.08), "#2fb8ff", 0.75],
  ]);
}

/** Tải một mô hình rồi đăng ký vào bảng đàn; chưa tải xong thì con đó chưa hiện, trận vẫn chạy */
function Troop({ file, height, cap, high, sets }: { file: string; height: number; cap: number; high: boolean; sets: React.RefObject<Sets> }) {
  const { scene } = useGLTF(charUrl(file));
  useLayoutEffect(() => {
    const map = sets.current;
    const s = new ActorSet(scene, height, cap, high);
    map.set(file, s);
    return () => {
      map.delete(file);
      s.dispose();
    };
  }, [scene, file, height, cap, high, sets]);
  return null;
}

export function Actors({ ctrl, high, towers }: { ctrl: Controller; high: boolean; towers: { kind: string; level: number; branch?: 0 | 1 | null }[] }) {
  const map = ctrl.game.map;
  const root = useRef<THREE.Group>(null);
  const sets = useRef<Sets>(new Map());
  const bars = useRef<THREE.InstancedMesh>(null);
  const shadows = useRef<THREE.InstancedMesh>(null);
  const ice = useRef<THREE.InstancedMesh>(null);
  const crowns = useRef<THREE.InstancedMesh>(null);
  const crownLines = useRef<THREE.InstancedMesh>(null);
  const plates = useRef<THREE.InstancedMesh>(null);
  const plateLines = useRef<THREE.InstancedMesh>(null);
  const extra = useMemo(() => {
    const [crown, plate] = [crownGeometry(), plateGeometry()];
    return { crown, crownLine: smoothNormals(crown), plate, plateLine: smoothNormals(plate) };
  }, []);
  const camera = useThree((s) => s.camera);
  const track = useRef(new Map<number, Track>());
  const people = useRef(new Map<number, Person>());
  const corpses = useRef<Corpse[]>([]);
  const seq = useRef(ctrl.fxSeq);
  /** Lùi phần dựng sẵn người canh ra sau khung hình đầu: vào trận không chậm thêm */
  const [early, setEarly] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setEarly(true), 1500);
    return () => clearTimeout(id);
  }, []);

  // chỉ tải nhân vật đang cần: đàn quái của bản đồ, người canh / lính của tháp đã xây
  const troops = useMemo(() => {
    const list = (map.core2 ? [] : Object.values(map.roster)).map((k) => ({ file: ENEMY_LOOK[k].file, height: ENEMY_LOOK[k].height, cap: isBoss(k) ? 4 : 96 }));
    // người canh và lính cấp 1 dựng sẵn ngay sau lúc vào trận (đã tải ở màn chọn): xây tháp đầu tiên không phải chờ dựng đàn, dựng chương trình vẽ
    if (!map.core2 && early) {
      for (const c of Object.values(CREW)) list.push({ file: c!.file, height: c!.height, cap: 16 });
      list.push({ file: SOLDIER_FILES[0], height: SOLDIER_HEIGHT, cap: 48 });
    }
    for (const t of towers) {
      const c = CREW[t.kind as keyof typeof CREW];
      const want = t.kind === "barracks" ? { file: SOLDIER_FILES[tierOf(t.level, t.branch)], height: SOLDIER_HEIGHT, cap: 48 } : c ? { file: c.file, height: c.height, cap: 16 } : null;
      if (want && !list.some((x) => x.file === want.file)) list.push(want);
    }
    return list;
  }, [map, towers, early]);

  useFrame((_, delta) => {
    const g = ctrl.game;
    const now = ctrl.clock;
    const dt = Math.min(delta, 0.1);
    /** Thời gian của trận: đứng khi tạm dừng / đang trả lời, gấp đôi khi ×2 */
    const gdt = ctrl.running ? dt * ctrl.speed : 0;
    const all = sets.current;
    for (const s of all.values()) {
      // gắn ở đây chứ không gắn lúc tạo: mô hình tải sẵn được tạo trước khi nhóm cha có mặt
      if (!s.group.parent) root.current?.add(s.group);
      s.begin();
    }
    let nb = 0;
    let ns = 0;
    let ni = 0;
    let nc = 0;
    let np = 0;
    const right = _right.setFromMatrixColumn(camera.matrixWorld, 0);

    const blob = (x: number, z: number, r: number) => {
      if (shadows.current && ns < MAX_BARS) shadows.current.setMatrixAt(ns++, _m.compose(_p.set(x, 0.03, z), FLAT, _s.set(r, r, 1)));
    };
    const quad = (x: number, y: number, z: number, w: number, h: number, col: THREE.Color) => {
      const b = bars.current;
      if (!b || nb >= MAX_BARS * 2) return;
      b.setMatrixAt(nb, _m.compose(_p.set(x, y, z), camera.quaternion, _s.set(w, h, 1)));
      b.setColorAt(nb++, col);
    };
    const bar = (x: number, y: number, z: number, w: number, h: number, ratio: number, look: "foe" | "ally" | "ward") => {
      quad(x, y, z, w + 0.09, h + 0.09, _c.set("#1b1f2e"));
      const k = ((1 - ratio) * w) / -2;
      quad(x + right.x * k, y + right.y * k, z + right.z * k, Math.max(0.001, w * ratio), h, look === "ally" ? _c.set("#59c8ff") : look === "ward" ? _c.set("#c4d4f2") : _c.setHSL(ratio * 0.33, 0.85, 0.5));
    };

    // ── quái ──
    const tr = track.current;
    for (let i = ctrl.fx.length - 1; i >= 0 && ctrl.fx[i].seq > seq.current; i--) {
      const ev = ctrl.fx[i].ev;
      if (ev.type !== "stun" && ev.type !== "hurl") continue;
      const t = tr.get(ev.id);
      if (!t) continue;
      if (ev.type === "stun") t.shock = ev.until;
      else {
        t.lob = true;
        all.get(ENEMY_LOOK[t.kind].file)?.play(t.anim, "attack", true);
      }
    }
    for (const e of g.enemies) {
      const look = ENEMY_LOOK[e.kind];
      const set = all.get(look.file);
      const def = ENEMIES[e.kind];
      const boss = def.role === "boss";
      const still = e.frozenUntil > g.t;
      // mỗi con một vóc, một lối đi riêng (cố định theo số hiệu) cho bầy đỡ đều tăm tắp
      const odd = (e.id * 0.7548777) % 1;
      const size = e.elite ? ELITE_SIZE : boss ? 1 : 0.92 + odd * 0.17;
      // đi so le hai hàng cho khỏi dính vào nhau; qua khúc cua thì trượt dần sang, không nhảy
      const lane = look.lane * (e.id % 2 ? 1 : -1) * (0.7 + ((odd * 7) % 1) * 0.55);
      let t = tr.get(e.id);
      if (!t) {
        t = { kind: e.kind, anim: newAnim("walk", (e.id * 0.618) % 1), hp: e.hp, flash: 0, hitAt: -9, struck: e.hitAt, x: e.x, z: e.z, y: 0, angle: e.angle, seen: now, ox: Math.cos(e.angle) * lane, oz: -Math.sin(e.angle) * lane, born: e.dist > 0.5 && !e.elite ? now : -9, ward: e.ward, size, shock: 0, lob: false, kick: 0, pace: 1, dist: e.dist };
        tr.set(e.id, t);
      }
      const turn = Math.min(1, Math.max(0, now - t.seen) * 5);
      t.ox += (Math.cos(e.angle) * lane - t.ox) * turn;
      t.oz += (-Math.sin(e.angle) * lane - t.oz) * turn;
      const x = e.x + t.ox;
      const z = e.z + t.oz;
      const shocked = still && Math.abs(t.shock - e.frozenUntil) < 0.01;
      const frozen = still && !shocked;
      const grown = Math.min(1, (now - t.born) / 0.35);
      const y = def.flying ? FLY_Y + (still ? 0 : Math.sin(now * 4 + e.id) * 0.12) + (grown < 1 ? Math.sin(grown * Math.PI) * 0.7 : 0) : 0;
      if (e.hp < t.hp - 0.5 || e.ward < t.ward) {
        t.flash = now + FLASH_SEC;
        // cháy, độc rút máu từng chút thì chỉ loé; đòn thật mới giật người
        const kick = e.ward < t.ward ? 0.5 : Math.min(1, ((t.hp - e.hp) / e.maxHp) * 4);
        if (kick > 0.04 && now - t.hitAt > HIT_SEC) {
          t.hitAt = now;
          t.kick = Math.max(0.3, kick);
        }
      }
      const hk = (now - t.hitAt) / HIT_SEC;
      // giật mạnh ngay lúc trúng rồi hồi dần
      const jolt = hk < 1 ? Math.sin(Math.sqrt(hk) * Math.PI) * t.kick * (boss ? 0.3 : def.role === "tank" ? 0.7 : 1) : 0;
      if (gdt > 0) t.pace += ((e.dist - t.dist) / gdt / def.speed - t.pace) * Math.min(1, gdt * 8);
      const roar = boss && ctrl.cine?.kind === "boss";
      // trùm gồng chiêu: phồng người, rung, loé màu của chiêu; đang húc thì chúi đầu lao tới
      const skill = e.castUntil > g.t ? bossSkill(e.kind) : undefined;
      const wind = skill ? Math.min(1, 1 - (e.castUntil - g.t) / skill.windup) : 0;
      const charging = e.chargeUntil > g.t;
      // lúc gầm thì quay mặt ra phía người xem
      const face = roar ? Math.atan2(camera.matrixWorld.elements[8], camera.matrixWorld.elements[10]) + 0.22 : e.angle;
      const angle = turnTo(t.angle, face, dt * 9);
      if (set) {
        const slow = e.slowUntil > g.t ? e.slow * (1 - (def.slowResist ?? 0)) : 0;
        if (roar || skill) set.play(t.anim, "roar");
        else if (e.hitAt !== t.struck && set.has("attack")) {
          t.struck = e.hitAt;
          set.play(t.anim, "attack", true);
        } else if (t.anim.clip === "roar" || (t.anim.clip === "attack" && (t.anim.k >= 1 || (!e.held && !t.lob)))) {
          set.play(t.anim, "walk");
          t.lob = false;
        }
        if (roar) set.advance(t.anim, dt);
        else if (!still) {
          const rate = skill ? set.sec("roar") / skill.windup : t.anim.clip === "attack" ? Math.max(1, set.sec("attack") * def.hitRate) : look.rate * (e.held ? 0.35 : Math.min(3.2, Math.max(0.15, t.pace))) / size;
          set.advance(t.anim, gdt, rate);
        }
        let pool: (typeof g.puddles)[number] | undefined;
        if (!def.flying) for (const p of g.puddles) if (Math.hypot(p.x - e.x, p.z - e.z) <= p.r) pool = p;
        const pulse = skill && Math.sin(now * 26) > 0.1 - wind;
        const col = now < t.flash ? FLASH : frozen ? FROZEN : shocked ? (Math.sin(now * 40 + e.id) > 0 ? STUNNED : NORMAL) : pulse ? CASTING[skill.cast] : e.weakUntil > g.t ? MELTED : pool ? (pool.fire ? BURNT : pool.loot ? GILDED : TOXIC) : slow > 0 ? ICY : HERD[boss || e.elite ? 0 : e.id % HERD.length];
        // ra đòn: rướn người vào mục tiêu đúng nhịp đánh rồi lùi về
        const a = t.anim.clip === "attack" ? Math.min(1, t.anim.k) : 0;
        const lunge = a ? (a < 0.35 ? -0.4 * Math.sin((a / 0.35) * Math.PI) : Math.sin(((a - 0.35) / 0.65) ** 0.6 * Math.PI)) : 0;
        const back = jolt * 0.34 - lunge * (boss ? 0.2 : 0.26) * size;
        // quái bay và quái chạy nghiêng mình khi ôm cua
        const lean = boss ? 0 : Math.max(-0.4, Math.min(0.4, Math.atan2(Math.sin(e.angle - angle), Math.cos(e.angle - angle)) * (def.flying ? 0.9 : 0.35)));
        const shake = wind * Math.sin(now * 61) * 0.06 + (shocked ? Math.sin(now * 70 + e.id) * 0.035 : 0);
        const px = x - Math.sin(angle) * back + Math.cos(angle) * shake;
        const pz = z - Math.cos(angle) * back - Math.sin(angle) * shake;
        const big = size * (1 + wind * 0.16) * (grown < 1 ? 0.35 + 0.65 * grown : 1);
        const tri = e.elite && def.flying;
        const pitch = (charging ? 0.2 : skill ? -0.16 * wind : 0) - jolt * 0.42 + lunge * 0.12;
        set.put(t.anim, px, y, pz, angle, col, big, jolt, pitch, -lean, tri);
        if (e.elite && crowns.current && crownLines.current && nc < 16) {
          set.crown(t.anim, px, y, pz, angle, big, _v);
          _m.compose(_p.set(_v.x, _v.y + 0.06 + Math.abs(Math.sin(now * 3 + e.id)) * 0.05, _v.z), _q.setFromAxisAngle(_y, angle), _s.setScalar(1.25 + look.height * 0.2));
          crowns.current.setMatrixAt(nc, _m);
          crownLines.current.setMatrixAt(nc++, _m);
        }
        // khiên đá: mỗi phát chặn được làm vỡ một mảng
        for (let i = 0; i < e.ward && np < MAX_PLATES && plates.current && plateLines.current; i++) {
          const a = (i / ELITE.ward) * Math.PI * 2 + now * 0.9;
          const r = look.shadow * 0.5 * size + 0.42 + jolt * 0.12;
          _m.compose(_p.set(px + Math.sin(a) * r, y + look.height * size * 0.48 + Math.sin(now * 2.4 + i * 1.9) * 0.07, pz + Math.cos(a) * r), _q.setFromAxisAngle(_y, a), _s.setScalar(1.25 + jolt * 0.15));
          plates.current.setMatrixAt(np, _m);
          plateLines.current.setMatrixAt(np++, _m);
        }
      }
      Object.assign(t, { hp: e.hp, x, z, y, angle, seen: now, ward: e.ward, dist: e.dist, size });
      blob(x, z, look.shadow * size);
      // khối băng bao quanh khi bị Đóng Băng
      if (frozen && ice.current && ni < 100) {
        const r = Math.max(1.1, look.height * 0.92) * size;
        ice.current.setMatrixAt(ni++, _m.compose(_p.set(x, y + r * 0.45, z), _q.setFromAxisAngle(_y, e.id), _s.set(r, r * 1.05, r)));
      }
      // thanh máu chỉ hiện khi đã mất máu; trùm có thanh lớn riêng ở đầu màn hình
      const ratio = Math.max(0, e.hp / e.maxHp);
      if (e.elite) {
        // Tinh Anh: thanh to viền vàng, luôn hiện; còn khiên thì có thêm vạch khiên ngay trên
        const by = y + (look.top ?? look.height) * size + 0.95;
        quad(x, by, z, 1.78, 0.36, _c.set("#ffc62e"));
        bar(x, by, z, 1.6, 0.18, ratio, "foe");
        if (e.ward > 0) bar(x, by + 0.3, z, 1.6, 0.1, e.ward / ELITE.ward, "ward");
      } else if (ratio < 0.999 && !boss) bar(x, hpBarY(e.kind) + (def.flying ? y - FLY_Y : 0), z, 1, 0.13, ratio, "foe");
    }

    // ── sự kiện mới: quái bị hạ, lính ngã → xác ──
    for (const f of ctrl.fx) {
      if (f.seq <= seq.current) continue;
      const ev = f.ev;
      if (ev.type === "kill") {
        // sự kiện chỉ có toạ độ: lấy con gần nhất cùng loại đã biến mất
        let best = -1;
        let bd = 1.5;
        for (const [id, t] of tr) {
          if (t.kind !== ev.kind || t.seen === now) continue;
          const d = Math.hypot(t.x - ev.x, t.z - ev.z);
          if (d < bd) {
            bd = d;
            best = id;
          }
        }
        const t = tr.get(best);
        const look = ENEMY_LOOK[ev.kind];
        const anim = t?.anim ?? newAnim("walk");
        all.get(look.file)?.play(anim, "death");
        corpses.current.push({ file: look.file, height: look.height, anim, x: t?.x ?? ev.x, z: t?.z ?? ev.z, y: t?.y ?? 0, angle: t?.angle ?? 0, at: f.at, size: t?.size ?? 1, tri: !!ev.elite && ENEMIES[ev.kind].flying, fling: isBoss(ev.kind) ? 0.15 : ENEMIES[ev.kind].role === "tank" ? 0.35 : 0.8, side: (((best * 0.618) % 1) - 0.5) * 1.1 });
        tr.delete(best);
      } else if (ev.type === "soldierDown") {
        const file = people.current.get(ev.id)?.file || SOLDIER_FILES[ev.level];
        const anim = people.current.get(ev.id)?.anim ?? newAnim("idle");
        all.get(file)?.play(anim, "death");
        corpses.current.push({ file, height: SOLDIER_HEIGHT, anim, x: ev.x, z: ev.z, y: 0, angle: ev.angle, at: f.at, size: 1, tri: false, fling: 0, side: 0 });
        people.current.delete(ev.id);
      }
    }
    seq.current = ctrl.fxSeq;
    if (corpses.current.length > MAX_CORPSES) corpses.current.splice(0, corpses.current.length - MAX_CORPSES);
    for (const [id, t] of tr) if (now - t.seen > 1) tr.delete(id);

    // ── xác ──
    let alive = 0;
    for (const c of corpses.current) {
      const set = all.get(c.file);
      const sec = set?.sec("death") ?? 1;
      const el = now - c.at;
      if (el > sec + CORPSE_HOLD + CORPSE_SINK) continue;
      corpses.current[alive++] = c;
      if (!set) continue;
      set.advance(c.anim, dt);
      const fall = Math.min(1, el / Math.max(0.01, sec * 0.6));
      const sink = Math.max(0, el - sec - CORPSE_HOLD) / CORPSE_SINK;
      // vết sáng trên người tắt dần
      // bị hất văng: bay vồng ra sau, vừa bay vừa xoay, chạm đất thì trượt thêm một chút
      const out = 1 - (1 - fall) * (1 - fall);
      const [s, k] = [Math.sin(c.angle), Math.cos(c.angle)];
      const hop = Math.sin(fall * Math.PI) * c.fling * 0.55;
      set.put(c.anim, c.x + (k * c.side - s) * c.fling * out, c.y * (1 - fall * fall) + hop - sink * c.height * 0.6, c.z - (s * c.side + k) * c.fling * out, c.angle + c.side * c.fling * out, _c.setScalar(0.95 - 0.35 * Math.min(1, el / (sec + 0.4))), c.size, 0, 0, 0, c.tri);
    }
    corpses.current.length = alive;

    const person = (id: number, clip: string, yaw: number) => {
      let p = people.current.get(id);
      if (!p) {
        p = { anim: newAnim(clip, (id * 0.37) % 1), file: "", yaw, struck: -9, hp: Infinity, flash: 0, seen: now };
        people.current.set(id, p);
      }
      p.seen = now;
      return p;
    };
    const won = g.phase === "won";

    // ── lính ──
    for (const s of g.soldiers) {
      if (s.respawnAt) continue;
      const t = g.towers.find((x) => x.id === s.tower);
      const file = t ? SOLDIER_FILES[tierOf(t.level, t.branch)] : "";
      const set = all.get(file);
      if (!t || !set) continue;
      const p = person(s.id, "idle", s.angle);
      p.file = file;
      p.yaw = turnTo(p.yaw, s.angle, dt * 10);
      if (s.hp < p.hp - 0.5 && p.hp !== Infinity) p.flash = now + FLASH_SEC;
      p.hp = s.hp;
      const rate = statsOf(g, t).rate;
      if (s.hitAt !== p.struck && s.hitAt > 0) {
        p.struck = s.hitAt;
        set.play(p.anim, "attack", true);
      } else if (p.anim.clip !== "attack" || p.anim.k >= 1 || !s.fighting) set.play(p.anim, won ? "cheer" : s.moving ? "walk" : "idle");
      set.advance(p.anim, g.phase === "build" || won ? dt : gdt, p.anim.clip === "attack" ? Math.max(1, set.sec("attack") * rate) : 1);
      set.put(p.anim, s.x, 0, s.z, p.yaw, now < p.flash ? FLASH : NORMAL);
      blob(s.x, s.z, 0.85);
      const ratio = Math.max(0, s.hp / soldierMaxHp(g, t));
      if (ratio < 0.999) bar(s.x, SOLDIER_HEIGHT + 0.3, s.z, 0.6, 0.09, ratio, "ally");
    }

    // ── người canh tháp ──
    for (const t of g.towers) {
      const burning = isStunned(g, t);
      const had = ctrl.towerYaw.get(t.id) ?? t.aim;
      const yaw = burning ? had : turnTo(had, t.aim, dt * 9);
      ctrl.towerYaw.set(t.id, yaw);
      const c = CREW[t.kind];
      const set = c && all.get(c.file);
      if (!c || !set) continue;
      const p = person(t.id, "idle", yaw);
      for (let i = ctrl.fx.length - 1; i >= 0; i--) {
        const f = ctrl.fx[i];
        if (f.at <= p.struck) break;
        if (f.ev.type === "fire" && f.ev.tower === t.id) {
          p.struck = f.at;
          set.play(p.anim, "attack", true);
          break;
        }
      }
      if (won) set.play(p.anim, "cheer");
      else if (p.anim.clip !== "attack" || p.anim.k >= 1) set.play(p.anim, "idle");
      // tháp cháy: người canh ám muội, cuống lên
      set.advance(p.anim, burning ? dt * 3 : dt, p.anim.clip === "attack" ? c.attack : 1);
      const at = map.pads[t.pad];
      const tier = tierOf(t.level, t.branch);
      const spot = crewAt(t.kind, tier);
      const hit = now - p.struck;
      // bắn: chồm theo phát bắn rồi về chỗ, thân bẹp một nhịp
      const kick = hit < 0.3 && !burning ? Math.sin((hit / 0.3) * Math.PI) : 0;
      const z = spot.z - kick * (t.kind === "cannon" ? 0.1 : -0.05);
      set.put(p.anim, at.x + Math.sin(yaw) * z, BASE + TOWER_TOP[t.kind][tier] + spot.y, at.z + Math.cos(yaw) * z, yaw, burning ? SOOT : NORMAL, 1, kick * 0.8);
    }
    for (const [id, p] of people.current) if (now - p.seen > 1) people.current.delete(id);

    for (const s of all.values()) s.end();
    for (const [m, n] of [[bars.current, nb], [shadows.current, ns], [ice.current, ni], [crowns.current, nc], [crownLines.current, nc], [plates.current, np], [plateLines.current, np]] as const) {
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
      <instancedMesh ref={shadows} args={[undefined, undefined, MAX_BARS]} count={0} frustumCulled={false} renderOrder={1}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={softTexture()} color="#000000" transparent opacity={0.32} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={ice} args={[undefined, undefined, 100]} count={0} frustumCulled={false}>
        <dodecahedronGeometry args={[0.6, 0]} />
        <meshLambertMaterial color="#cdf3ff" emissive="#5fd0ff" emissiveIntensity={0.35} transparent opacity={0.45} flatShading depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={crowns} args={[extra.crown, glowMaterial(high), 16]} count={0} visible={false} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={crownLines} args={[extra.crownLine, outlineMaterial(0.02), 16]} count={0} visible={false} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={plates} args={[extra.plate, glowMaterial(high), MAX_PLATES]} count={0} visible={false} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={plateLines} args={[extra.plateLine, outlineMaterial(0.022), MAX_PLATES]} count={0} visible={false} frustumCulled={false} raycast={() => null} />
      {/* nền tối và phần máu nằm xen kẽ trong cùng một lưới: vẽ theo đúng thứ tự xếp vào */}
      <instancedMesh ref={bars} args={[undefined, undefined, MAX_BARS * 2]} count={0} frustumCulled={false} renderOrder={10}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial depthTest={false} transparent opacity={0.92} />
      </instancedMesh>
    </group>
  );
}
