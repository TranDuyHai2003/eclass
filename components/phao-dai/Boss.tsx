"use client";
/**
 * Trùm (PLAN-do-hoa-moi GĐ 3c): bộ xương chiến binh KayKit có khung xương thật, tự gắn thêm sừng, vương miện, rìu lớn, mắt rực lửa.
 * Mỗi trận chỉ có một trùm nên vẽ riêng được, không cần nướng khung hình như quái thường. Bóng, thanh máu vẫn do Enemies vẽ.
 */
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { charUrl, ENEMY_CHAR } from "./chars";
import type { Controller } from "./controller";
import { addOutline } from "./outline";

/** Sừng cong: các khúc nón nối nhau, gốc ở (0,0,0), vươn ra +x rồi cong lên */
function hornGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const N = 6;
  const at = (k: number) => new THREE.Vector3(Math.sin(k * 1.5) * 0.62, (1 - Math.cos(k * 1.9)) * 0.46, -k * 0.06);
  for (let i = 0; i < N; i++) {
    const a = at(i / N);
    const b = at((i + 1) / N);
    const r = (k: number) => 0.15 * (1 - k) + 0.012;
    const g = new THREE.CylinderGeometry(r((i + 1) / N), r(i / N), a.distanceTo(b) * 1.08, 7).toNonIndexed();
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    const c = new THREE.Color("#5a2418").lerp(new THREE.Color("#ffdf9a"), i / (N - 1));
    g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
    parts.push(g);
  }
  return mergeGeometries(parts)!;
}

/** Bản soi gương qua trục x: đổi chiều từng tam giác, nếu không viền đậm sẽ phủ kín mặt ngoài */
function mirrorX(src: THREE.BufferGeometry) {
  const g = src.clone();
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name] as THREE.BufferAttribute;
    const n = a.itemSize;
    const arr = a.array as Float32Array;
    for (let i = 0; i + 3 * n <= arr.length; i += 3 * n) {
      for (let k = 0; k < n; k++) {
        const t = arr[i + n + k];
        arr[i + n + k] = arr[i + 2 * n + k];
        arr[i + 2 * n + k] = t;
      }
    }
    if (name === "position" || name === "normal") for (let i = 0; i < arr.length; i += 3) arr[i] *= -1;
  }
  return g;
}

/** Vương miện: vành hở + bảy mũi nhọn hơi xoè (nhìn từ trên xuống vẫn thấy mũ sắt bên trong, không thành cái nắp) */
function crownGeometry(r: number) {
  const parts: THREE.BufferGeometry[] = [
    new THREE.CylinderGeometry(r, r * 0.94, 0.2, 14, 1, true).toNonIndexed(),
    new THREE.CylinderGeometry(r * 0.86, r * 0.82, 0.2, 14, 1, true).toNonIndexed(),
    new THREE.RingGeometry(r * 0.86, r, 14).toNonIndexed().rotateX(-Math.PI / 2).translate(0, 0.1, 0),
  ];
  const N = 7;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    parts.push(new THREE.ConeGeometry(0.13, 0.42, 4).toNonIndexed().rotateX(0.22).translate(0, 0.29, r * 0.97).rotateY(a));
  }
  return mergeGeometries(parts)!;
}

const BODY = new THREE.Color(1.45, 0.66, 0.46);
const WHITE = new THREE.Color(2.4, 2.4, 2.4);
const FROZEN = new THREE.Color(0.75, 1.15, 1.35);
const ICY = new THREE.Color(0.75, 0.8, 1.1);

export function Boss({ ctrl, high }: { ctrl: Controller; high: boolean }) {
  const war = useGLTF(charUrl("warrior"));
  const barb = useGLTF(charUrl("barbarian"));
  const actor = useMemo(() => {
    const root = cloneSkinned(war.scene);
    const bodies: THREE.MeshStandardMaterial[] = [];
    root.traverse((o) => {
      o.frustumCulled = false;
      o.castShadow = high;
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = (m.material as THREE.MeshStandardMaterial).clone();
      if (mat.name === "Glow") {
        mat.color.set("#ffd23a");
        mat.emissive.set("#ff6a00");
        mat.emissiveIntensity = 2.2;
      } else {
        mat.color.copy(BODY);
        bodies.push(mat);
      }
      m.material = mat;
    });
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const unit = ENEMY_CHAR.boss.height / Math.max(0.01, box.max.y - box.min.y);
    // sừng + vương miện gắn vào xương đầu, vị trí theo hộp bao của mũ sắt
    const head = root.getObjectByName("head");
    const helmet = root.getObjectByName("Skeleton_Warrior_Helmet");
    if (head && helmet) {
      const hb = new THREE.Box3().setFromObject(helmet);
      const inv = head.matrixWorld.clone().invert();
      const mid = hb.getCenter(new THREE.Vector3());
      const half = hb.getSize(new THREE.Vector3()).multiplyScalar(0.5);
      const horn = hornGeometry();
      for (const side of [1, -1]) {
        const m = new THREE.Mesh(side > 0 ? horn : mirrorX(horn), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }));
        m.position.set(mid.x + side * half.x * 0.78, mid.y + half.y * 0.1, mid.z).applyMatrix4(inv);
        m.scale.setScalar(half.x * 1.35);
        m.castShadow = high;
        head.add(m);
      }
      const crown = new THREE.Mesh(crownGeometry(0.62), new THREE.MeshStandardMaterial({ color: "#ffd34d", emissive: "#c46a00", emissiveIntensity: 0.4, roughness: 0.35, flatShading: true, side: THREE.DoubleSide }));
      crown.position.set(mid.x, mid.y + half.y * 0.72, mid.z).applyMatrix4(inv);
      crown.scale.setScalar(half.x * 1.05);
      head.add(crown);
    }
    // rìu hai tay mượn của người canh tháp (cùng khung xương KayKit)
    const axe = barb.scene.getObjectByName("2H_Axe");
    const hand = root.getObjectByName("handslotr") ?? root.getObjectByName("handslot.r");
    if (axe && hand) {
      const a = axe.clone(true);
      a.scale.multiplyScalar(1.25);
      hand.add(a);
    }
    addOutline(root, 0.045, unit);
    const mixer = new THREE.AnimationMixer(root);
    const clip = (list: THREE.AnimationClip[], n: string) => mixer.clipAction(list.find((c) => c.name === n) ?? list[0]);
    const walk = clip(war.animations, ENEMY_CHAR.boss.walk);
    const death = clip(war.animations, "Death_A");
    const roar = clip(barb.animations, "Cheer");
    walk.setEffectiveTimeScale(ENEMY_CHAR.boss.rate);
    death.setLoop(THREE.LoopOnce, 1);
    death.clampWhenFinished = true;
    return { root, mixer, walk, death, roar, unit, bodies };
  }, [war, barb, high]);
  const holder = useRef<THREE.Group>(null);
  const st = useRef({ mode: "none" as "none" | "walk" | "roar" | "death", id: -1, hp: 0, flash: 0, diedAt: 0 });

  useEffect(() => () => void actor.mixer.stopAllAction(), [actor]);

  useFrame((_, d) => {
    const h = holder.current;
    if (!h) return;
    const s = st.current;
    const now = ctrl.clock;
    const e = ctrl.game.enemies.find((x) => x.kind === "boss");
    const go = (mode: typeof s.mode) => {
      if (s.mode === mode) return;
      const { walk, roar, death, mixer } = actor;
      if (s.mode === "none" || mode === "none") mixer.stopAllAction();
      const next = mode === "walk" ? walk : mode === "roar" ? roar : death;
      for (const a of [walk, roar, death]) if (a !== next) a.fadeOut(0.18);
      if (mode !== "none") next.reset().setEffectiveWeight(1).fadeIn(s.mode === "none" ? 0 : 0.18).play();
      s.mode = mode;
    };
    if (e) {
      if (e.id !== s.id) Object.assign(s, { id: e.id, hp: e.hp, flash: 0 });
      if (e.hp < s.hp) s.flash = now + 0.09;
      s.hp = e.hp;
      go(ctrl.cine?.kind === "boss" ? "roar" : "walk");
      h.visible = true;
      h.position.set(e.x, 0, e.z);
      // lúc gầm thì quay mặt ra phía người xem
      const face = s.mode === "roar" ? 0.9 : e.angle;
      const diff = Math.atan2(Math.sin(face - h.rotation.y), Math.cos(face - h.rotation.y));
      h.rotation.y += diff * Math.min(1, d * 7);
      const frozen = e.frozenUntil > ctrl.game.t;
      const col = now < s.flash ? WHITE : frozen ? FROZEN : e.slowUntil > ctrl.game.t ? ICY : BODY;
      for (const m of actor.bodies) m.color.copy(col);
      // trận đứng (tạm dừng, đang trả lời) hoặc bị đóng băng thì chân cũng đứng
      if (!frozen && (ctrl.running || s.mode === "roar")) actor.mixer.update(Math.min(d, 0.1) * (s.mode === "walk" ? ctrl.speed : 1));
    } else if (s.mode === "walk" || s.mode === "roar") {
      // vừa biến mất: hết máu thì ngã, còn máu là đã lọt vào lâu đài
      const killed = ctrl.fx.some((f) => f.ev.type === "kill" && f.ev.kind === "boss" && now - f.at < 0.5);
      if (killed) {
        go("death");
        s.diedAt = now;
        for (const m of actor.bodies) m.color.copy(BODY).multiplyScalar(0.75);
      } else {
        go("none");
        h.visible = false;
      }
    } else if (s.mode === "death") {
      actor.mixer.update(Math.min(d, 0.1));
      const el = now - s.diedAt - actor.death.getClip().duration - 1;
      if (el > 0) h.position.y = -el * 1.4;
      if (el > 1.4) {
        go("none");
        h.visible = false;
      }
    } else h.visible = false;
  });

  return (
    <group ref={holder} visible={false}>
      <primitive object={actor.root} scale={actor.unit} />
      <pointLight position={[0, 2, 0.6]} color="#ff7a2a" intensity={high ? 7 : 0} distance={5} />
    </group>
  );
}
