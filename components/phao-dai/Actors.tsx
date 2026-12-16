"use client";
/**
 * Mọi nhân vật cử động của trận: quái, trùm, xác ngã, lính, người canh tháp, cùng bóng chân, khối băng và thanh máu.
 * Một vòng lặp duy nhất đọc engine rồi xếp từng con vào đàn của nó (actors.ts). Chỉ đọc Controller, không đổi luật chơi.
 */
import { useGLTF } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { Suspense, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { ENEMIES, isBoss, type EnemyKind } from "@/lib/phao-dai/config";
import { isStunned, soldierMaxHp, statsOf } from "@/lib/phao-dai/sim";
import { ActorSet, newAnim, type Anim } from "./actors";
import { charUrl, CREW, crewAt, ENEMY_LOOK, FLY_Y, hpBarY, SOLDIER_FILES, SOLDIER_HEIGHT } from "./chars";
import type { Controller } from "./controller";
import { softTexture } from "./textures";
import { BASE, tierOf, TOWER_TOP } from "./tower-spec";

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _right = new THREE.Vector3();
const _y = new THREE.Vector3(0, 1, 0);
const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const NORMAL = new THREE.Color(1.18, 1.18, 1.18);
/** Sắc riêng từng con: đứng sát nhau vẫn tách được từng con */
const HERD = [NORMAL, new THREE.Color(1.42, 1.34, 1.26), new THREE.Color(0.98, 1.02, 1.14), new THREE.Color(1.3, 1.16, 1.34)];
const ICY = new THREE.Color("#8fd4ff");
const FROZEN = new THREE.Color("#d8f6ff");
const TOXIC = new THREE.Color("#b6ff6a");
/** Loé trắng khi trúng đòn (màu nhân > 1 → sáng gần trắng) */
const FLASH = new THREE.Color(2.4, 2.4, 2.4);
const SOOT = new THREE.Color(0.42, 0.36, 0.36);
const FLASH_SEC = 0.09;
const HIT_SEC = 0.2;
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
  const camera = useThree((s) => s.camera);
  const track = useRef(new Map<number, Track>());
  const people = useRef(new Map<number, Person>());
  const corpses = useRef<Corpse[]>([]);
  const seq = useRef(ctrl.fxSeq);

  // chỉ tải nhân vật đang cần: đàn quái của bản đồ, người canh / lính của tháp đã xây
  const troops = useMemo(() => {
    const list = (map.core2 ? [] : Object.values(map.roster)).map((k) => ({ file: ENEMY_LOOK[k].file, height: ENEMY_LOOK[k].height, cap: isBoss(k) ? 4 : 96 }));
    for (const t of towers) {
      const c = CREW[t.kind as keyof typeof CREW];
      const want = t.kind === "barracks" ? { file: SOLDIER_FILES[tierOf(t.level, t.branch)], height: SOLDIER_HEIGHT, cap: 48 } : c ? { file: c.file, height: c.height, cap: 16 } : null;
      if (want && !list.some((x) => x.file === want.file)) list.push(want);
    }
    return list;
  }, [map, towers]);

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
    const right = _right.setFromMatrixColumn(camera.matrixWorld, 0);

    const blob = (x: number, z: number, r: number) => {
      if (shadows.current && ns < MAX_BARS) shadows.current.setMatrixAt(ns++, _m.compose(_p.set(x, 0.03, z), FLAT, _s.set(r, r, 1)));
    };
    const bar = (x: number, y: number, z: number, w: number, h: number, ratio: number, ally: boolean) => {
      const b = bars.current;
      if (!b || nb + 2 > MAX_BARS * 2) return;
      b.setMatrixAt(nb, _m.compose(_p.set(x, y, z), camera.quaternion, _s.set(w + 0.09, h + 0.09, 1)));
      b.setColorAt(nb++, _c.set("#1b1f2e"));
      _p.set(x, y, z).addScaledVector(right, (-(1 - ratio) * w) / 2);
      b.setMatrixAt(nb, _m.compose(_p, camera.quaternion, _s.set(Math.max(0.001, w * ratio), h, 1)));
      b.setColorAt(nb++, ally ? _c.set("#59c8ff") : _c.setHSL(ratio * 0.33, 0.85, 0.5));
    };

    // ── quái ──
    const tr = track.current;
    for (const e of g.enemies) {
      const look = ENEMY_LOOK[e.kind];
      const set = all.get(look.file);
      const def = ENEMIES[e.kind];
      const boss = def.role === "boss";
      const frozen = e.frozenUntil > g.t;
      // đi so le hai hàng cho khỏi dính vào nhau; qua khúc cua thì trượt dần sang, không nhảy
      const lane = look.lane * (e.id % 2 ? 1 : -1);
      let t = tr.get(e.id);
      if (!t) {
        t = { kind: e.kind, anim: newAnim("walk", (e.id * 0.618) % 1), hp: e.hp, flash: 0, hitAt: -9, struck: e.hitAt, x: e.x, z: e.z, y: 0, angle: e.angle, seen: now, ox: Math.cos(e.angle) * lane, oz: -Math.sin(e.angle) * lane };
        tr.set(e.id, t);
      }
      const turn = Math.min(1, Math.max(0, now - t.seen) * 5);
      t.ox += (Math.cos(e.angle) * lane - t.ox) * turn;
      t.oz += (-Math.sin(e.angle) * lane - t.oz) * turn;
      const x = e.x + t.ox;
      const z = e.z + t.oz;
      const y = def.flying ? FLY_Y + (frozen ? 0 : Math.sin(now * 4 + e.id) * 0.12) : 0;
      if (e.hp < t.hp - 0.5) {
        t.flash = now + FLASH_SEC;
        if (now - t.hitAt > HIT_SEC) t.hitAt = now;
      }
      const hk = (now - t.hitAt) / HIT_SEC;
      const jolt = hk < 1 ? Math.sin(hk * Math.PI) * (boss ? 0.25 : 1) : 0;
      const roar = boss && ctrl.cine?.kind === "boss";
      // lúc gầm thì quay mặt ra phía người xem
      const face = roar ? Math.atan2(camera.matrixWorld.elements[8], camera.matrixWorld.elements[10]) + 0.22 : e.angle;
      const angle = turnTo(t.angle, face, dt * 9);
      if (set) {
        const slow = e.slowUntil > g.t ? e.slow * (1 - (def.slowResist ?? 0)) : 0;
        if (roar) set.play(t.anim, "roar");
        else if (e.hitAt !== t.struck && set.has("attack")) {
          t.struck = e.hitAt;
          set.play(t.anim, "attack", true);
        } else if (t.anim.clip === "roar" || (t.anim.clip === "attack" && (t.anim.k >= 1 || !e.held))) set.play(t.anim, "walk");
        if (roar) set.advance(t.anim, dt);
        else if (!frozen) {
          const rate = t.anim.clip === "attack" ? Math.max(1, set.sec("attack") * def.hitRate) : look.rate * (e.held ? 0.35 : 1 - slow);
          set.advance(t.anim, gdt, rate);
        }
        const poisoned = g.puddles.length > 0 && !def.flying && g.puddles.some((p) => Math.hypot(p.x - e.x, p.z - e.z) <= p.r);
        const col = now < t.flash ? FLASH : frozen ? FROZEN : poisoned ? TOXIC : slow > 0 ? ICY : HERD[boss ? 0 : e.id % HERD.length];
        const back = jolt * 0.16;
        set.put(t.anim, x - Math.sin(angle) * back, y, z - Math.cos(angle) * back, angle, col, 1, jolt);
      }
      Object.assign(t, { hp: e.hp, x, z, y, angle, seen: now });
      blob(x, z, look.shadow);
      // khối băng bao quanh khi bị Đóng Băng
      if (frozen && ice.current && ni < 100) {
        const r = Math.max(1.1, look.height * 0.92);
        ice.current.setMatrixAt(ni++, _m.compose(_p.set(x, y + r * 0.45, z), _q.setFromAxisAngle(_y, e.id), _s.set(r, r * 1.05, r)));
      }
      // thanh máu chỉ hiện khi đã mất máu; trùm có thanh lớn riêng ở đầu màn hình
      const ratio = Math.max(0, e.hp / e.maxHp);
      if (ratio < 0.999 && !boss) bar(x, hpBarY(e.kind) + (def.flying ? y - FLY_Y : 0), z, 1, 0.13, ratio, false);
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
        corpses.current.push({ file: look.file, height: look.height, anim, x: t?.x ?? ev.x, z: t?.z ?? ev.z, y: t?.y ?? 0, angle: t?.angle ?? 0, at: f.at });
        tr.delete(best);
      } else if (ev.type === "soldierDown") {
        const file = people.current.get(ev.id)?.file || SOLDIER_FILES[ev.level];
        const anim = people.current.get(ev.id)?.anim ?? newAnim("idle");
        all.get(file)?.play(anim, "death");
        corpses.current.push({ file, height: SOLDIER_HEIGHT, anim, x: ev.x, z: ev.z, y: 0, angle: ev.angle, at: f.at });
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
      set.put(c.anim, c.x, c.y * (1 - fall) - sink * c.height * 0.6, c.z, c.angle, _c.setScalar(0.95 - 0.35 * Math.min(1, el / (sec + 0.4))));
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
      if (ratio < 0.999) bar(s.x, SOLDIER_HEIGHT + 0.3, s.z, 0.6, 0.09, ratio, true);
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
    for (const [m, n] of [[bars.current, nb], [shadows.current, ns], [ice.current, ni]] as const) {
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
      {/* nền tối và phần máu nằm xen kẽ trong cùng một lưới: vẽ theo đúng thứ tự xếp vào */}
      <instancedMesh ref={bars} args={[undefined, undefined, MAX_BARS * 2]} count={0} frustumCulled={false} renderOrder={10}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial depthTest={false} transparent opacity={0.92} />
      </instancedMesh>
    </group>
  );
}
