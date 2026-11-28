"use client";
/**
 * Tay vươn theo dây (IK một khớp đơn giản): khi đang bắn / kéo / đu, xoay cánh tay trên + cẳng tay phải của VRM cho thẳng về
 * phía đầu dây, rồi đặt đầu dây đúng vào bàn tay thật và vẽ lại dây. Phải chạy SAU khi VRM cập nhật xương trong khung (Avatar.tsx
 * gọi vrm.update ở useFrame của nó) → phần trong được gắn lại (key) mỗi khi VRM mới xuất hiện, để đăng ký useFrame sau Avatar.
 * Chưa có VRM (chibi khối) → không làm gì, dây vẫn xuất phát từ vai ước lượng.
 */
import { useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CAM } from "../combat/combat";
import { PH, ROPE } from "./rope";
import { redrawRope } from "./Grapple";

export function ArmReach() {
  const [rig, setRig] = useState<THREE.Object3D | null>(null);
  const n = useRef(0);
  useFrame(() => {
    if (++n.current % 20 !== 0) return;
    // nhóm nhân vật của người chơi (Player đăng ký CAM.self)
    const root = CAM.self;
    if (!root) return;
    let found: THREE.Object3D | null = null;
    root.traverse((o) => {
      if (!found && o.name === "VRMHumanoidRig") found = o;
    });
    if (found !== rig) setRig(found);
  });
  return rig ? <ArmInner key={rig.uuid} rig={rig} /> : null;
}

const RE_UP = /(R_UpperArm|RightUpperArm|upperarm_r|Right_Upper_Arm)$/i;
const RE_LO = /(R_LowerArm|RightLowerArm|lowerarm_r|Right_Lower_Arm|R_Forearm)$/i;
const RE_HAND = /(R_Hand|RightHand|hand_r|Right_Hand)$/i;

const PQ = new THREE.Quaternion();
const QW = new THREE.Quaternion();
const QL = new THREE.Quaternion();
const R = new THREE.Quaternion();
const RK = new THREE.Quaternion();
const SH = new THREE.Vector3();
const DIR = new THREE.Vector3();
const TGT = new THREE.Vector3();
const ELB = new THREE.Vector3();

function ArmInner({ rig }: { rig: THREE.Object3D }) {
  const bones = useMemo(() => {
    const scene = rig.parent;
    let up: THREE.Object3D | null = null;
    let lo: THREE.Object3D | null = null;
    let hand: THREE.Object3D | null = null;
    scene?.traverse((o) => {
      if (o.name.startsWith("Normalized_")) return;
      if (!up && RE_UP.test(o.name)) up = o;
      if (!lo && RE_LO.test(o.name)) lo = o;
      if (!hand && RE_HAND.test(o.name)) hand = o;
    });
    return up && lo && hand ? { up: up as THREE.Object3D, lo: lo as THREE.Object3D, hand: hand as THREE.Object3D } : null;
  }, [rig]);
  const st = useMemo(() => ({ k: 0 }), []);
  useFrame((_, dt) => aim(bones, st, dt));
  return null;
}

function aim(b: { up: THREE.Object3D; lo: THREE.Object3D; hand: THREE.Object3D } | null, st: { k: number }, dt: number) {
  if (!b || !b.up.parent) return;
  const active = ROPE.phase === PH.shot || ROPE.phase === PH.swing || ROPE.phase === PH.zip;
  st.k += ((active ? 1 : 0) - st.k) * Math.min(1, dt * (active ? 16 : 6));
  if (st.k < 0.01) return;
  const k = st.k;
  // cánh tay trên: hướng vai → khuỷu xoay về phía đầu dây
  b.up.parent.updateWorldMatrix(true, false);
  b.up.parent.getWorldQuaternion(PQ);
  QW.copy(PQ).multiply(b.up.quaternion);
  SH.copy(b.up.position).applyMatrix4(b.up.parent.matrixWorld);
  DIR.copy(b.lo.position).applyQuaternion(QW);
  TGT.copy(ROPE.tip).sub(SH);
  if (DIR.lengthSq() < 1e-8 || TGT.lengthSq() < 1e-6) return;
  DIR.normalize();
  TGT.normalize();
  R.setFromUnitVectors(DIR, TGT);
  RK.identity().slerp(R, k);
  QW.premultiply(RK);
  b.up.quaternion.copy(PQ).invert().multiply(QW);
  // cẳng tay: duỗi thẳng theo cùng hướng
  QL.copy(QW).multiply(b.lo.quaternion);
  ELB.copy(b.hand.position).applyQuaternion(QL);
  if (ELB.lengthSq() > 1e-8) {
    ELB.normalize();
    R.setFromUnitVectors(ELB, TGT);
    RK.identity().slerp(R, k * 0.9);
    QL.premultiply(RK);
    b.lo.quaternion.copy(QW).invert().multiply(QL);
  }
  b.up.updateMatrixWorld(true);
  // đầu dây = bàn tay thật
  if (active) {
    b.hand.getWorldPosition(ROPE.hand);
    redrawRope();
  }
}
