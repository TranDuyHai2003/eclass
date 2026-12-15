"use client";
/**
 * Trùm Golem Dung Nham (PLAN-do-hoa-moi mục 7): mô hình riêng của dự án dựng bằng Blender, gắn vào khung xương + động tác KayKit.
 * Mỗi trận chỉ có một trùm nên vẽ riêng được, không cần nướng khung hình như quái thường. Bóng, thanh máu vẫn do Enemies vẽ.
 */
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { CHAR_BASE, charUrl, ENEMY_CHAR } from "./chars";
import type { Controller } from "./controller";
import { addOutline } from "./outline";

const GOLEM = `${CHAR_BASE}golem.glb`;

/**
 * Golem dựng bằng Blender (scripts/phao-dai-golem.py): hai lưới đá / dung nham ở tư thế gốc của khung KayKit, mỗi đỉnh thuộc đúng một xương.
 * Đổi số xương trong file sang số xương của khung đang dùng, màu lưu căn bậc hai thì bình phương lại.
 */
function skinned(src: THREE.BufferGeometry, bones: string[], skeleton: THREE.Skeleton) {
  const norm = (n: string) => n.replace(/[^a-z0-9]/gi, "");
  const map = bones.map((n) => skeleton.bones.findIndex((b) => norm(b.name) === norm(n)));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", src.attributes.position);
  g.setIndex(src.index);
  g.computeVertexNormals();
  const n = src.attributes.position.count;
  const bone = src.attributes._bone;
  const col = src.attributes.color;
  const joint = new Uint8Array(n * 4);
  const weight = new Float32Array(n * 4);
  const rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    joint[i * 4] = Math.max(0, map[bone.getX(i)]);
    weight[i * 4] = 1;
    rgb.set([col.getX(i) ** 2, col.getY(i) ** 2, col.getZ(i) ** 2], i * 3);
  }
  g.setAttribute("skinIndex", new THREE.Uint8BufferAttribute(joint, 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(weight, 4));
  g.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
  return g;
}

const BODY = new THREE.Color(1.22, 1.24, 1.34);
const WHITE = new THREE.Color(3.4, 3.1, 2.9);
const FROZEN = new THREE.Color(1.5, 2.6, 3.4);
const ICY = new THREE.Color(1.1, 1.5, 2.1);
const HOT = new THREE.Color(1.25, 1.25, 1.25);
const COLD = new THREE.Color(0.35, 0.6, 0.8);

/** Chiều cao từ bàn chân tới đỉnh đầu (không kể sừng, vương miện) trong file golem.glb */
const GOLEM_HEIGHT = 2.36;

export function Boss({ ctrl, high }: { ctrl: Controller; high: boolean }) {
  const war = useGLTF(charUrl("warrior"));
  const barb = useGLTF(charUrl("barbarian"));
  const golem = useGLTF(GOLEM);
  const actor = useMemo(() => {
    // mượn khung xương + động tác của chiến binh xương KayKit, thay toàn bộ lưới bằng golem
    const root = cloneSkinned(war.scene);
    const old: THREE.SkinnedMesh[] = [];
    const extra: THREE.Object3D[] = [];
    root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) old.push(o as THREE.SkinnedMesh);
      else if ((o as THREE.Mesh).isMesh) extra.push(o);
    });
    const { skeleton, bindMatrix } = old[0];
    const home = old[0].parent!;
    for (const o of [...old, ...extra]) o.removeFromParent();
    const stone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, color: BODY });
    const lava = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: HOT });
    const bones = golem.scene.userData.bones as string[];
    for (const [name, mat] of [["stone", stone], ["lava", lava]] as const) {
      const m = new THREE.SkinnedMesh(skinned((golem.scene.getObjectByName(name) as THREE.Mesh).geometry, bones, skeleton), mat);
      m.bind(skeleton, bindMatrix);
      m.frustumCulled = false;
      m.castShadow = high && name === "stone";
      // dung nham nằm sát mặt đá, không cần viền
      if (name === "lava") m.userData.outline = true;
      home.add(m);
    }
    root.updateMatrixWorld(true);
    const unit = ENEMY_CHAR.boss.height / GOLEM_HEIGHT;
    addOutline(root, 0.034, unit);
    const head = root.getObjectByName("head");
    const mixer = new THREE.AnimationMixer(root);
    const clip = (list: THREE.AnimationClip[], n: string) => mixer.clipAction(list.find((c) => c.name === n) ?? list[0]);
    const walk = clip(war.animations, "Walking_D_Skeletons");
    const death = clip(war.animations, "Death_A");
    const roar = clip(barb.animations, "Cheer");
    walk.setEffectiveTimeScale(ENEMY_CHAR.boss.rate);
    death.setLoop(THREE.LoopOnce, 1);
    death.clampWhenFinished = true;
    return { root, head, mixer, walk, death, roar, unit, stone, lava };
  }, [war, barb, golem, high]);
  const holder = useRef<THREE.Group>(null);
  const st = useRef({ mode: "none" as "none" | "walk" | "roar" | "death", id: -1, hp: 0, flash: 0, diedAt: 0 });

  useEffect(() => () => void actor.mixer.stopAllAction(), [actor]);

  useFrame(({ camera }, d) => {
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
      const face = s.mode === "roar" ? Math.atan2(camera.matrixWorld.elements[8], camera.matrixWorld.elements[10]) + 0.22 : e.angle;
      const diff = Math.atan2(Math.sin(face - h.rotation.y), Math.cos(face - h.rotation.y));
      h.rotation.y += diff * Math.min(1, d * 7);
      const frozen = e.frozenUntil > ctrl.game.t;
      const col = now < s.flash ? WHITE : frozen ? FROZEN : e.slowUntil > ctrl.game.t ? ICY : BODY;
      actor.stone.color.copy(col);
      actor.lava.color.copy(frozen ? COLD : HOT);
      // trận đứng (tạm dừng, đang trả lời) hoặc bị đóng băng thì chân cũng đứng
      if (!frozen && (ctrl.running || s.mode === "roar")) {
        actor.mixer.update(Math.min(d, 0.1) * (s.mode === "walk" ? ctrl.speed : 1));
        // máy quay nhìn từ trên xuống: ngửa đầu để thấy mặt (động tác ghi lại góc đầu mỗi khung hình nên không cộng dồn)
        actor.head?.rotateX(s.mode === "roar" ? -0.42 : -0.26);
      }
    } else if (s.mode === "walk" || s.mode === "roar") {
      // vừa biến mất: hết máu thì ngã, còn máu là đã lọt vào lâu đài
      const killed = ctrl.fx.some((f) => f.ev.type === "kill" && f.ev.kind === "boss" && now - f.at < 0.5);
      if (killed) {
        go("death");
        s.diedAt = now;
        // tắt lửa: dung nham nguội dần, đá sẫm lại
        actor.stone.color.copy(BODY).multiplyScalar(0.8);
      } else {
        go("none");
        h.visible = false;
      }
    } else if (s.mode === "death") {
      actor.mixer.update(Math.min(d, 0.1));
      actor.lava.color.copy(HOT).multiplyScalar(Math.max(0.12, 1 - (now - s.diedAt) / 1.6));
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
      {/* đèn ở hẳn trên đầu: để sát người thì mặt đá chạm đèn sáng vọt lên, bloom loang trắng cả màn hình */}
      <pointLight position={[0, 5.4, 1]} color="#ff7a2a" intensity={high ? 12 : 0} distance={9} />
    </group>
  );
}
