"use client";
/**
 * Tay vươn theo dây (IK một khớp đơn giản): khi đang bắn / kéo / đu, xoay cánh tay trên + cẳng tay phải của VRM cho thẳng về
 * phía đầu dây, rồi đặt đầu dây đúng vào bàn tay thật và vẽ lại dây. Dùng cho nhân vật của mình (Grapple.tsx) và của người khác
 * (RemoteRope.tsx): `root` = nhóm nhân vật, `target` = đầu dây / bàn tay / còn dùng không. Phải chạy SAU khi VRM cập nhật xương trong khung (Avatar.tsx
 * gọi vrm.update ở useFrame của nó) → phần trong được gắn lại (key) mỗi khi VRM mới xuất hiện, để đăng ký useFrame sau Avatar.
 * Chưa có VRM (chibi khối) → không làm gì, dây vẫn xuất phát từ vai ước lượng.
 */
import { useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

export interface ArmTarget {
  /** dây đang dùng (bắn / móc) — không thì tay thả về hoạt ảnh */
  active: () => boolean;
  /** đầu dây (thế giới) */
  tip: THREE.Vector3;
  /** ghi vị trí bàn tay thật vào đây khi đang dùng */
  hand: THREE.Vector3;
  /** gọi sau khi đã ghi bàn tay (vẽ lại dây) */
  onHand?: () => void;
}

export function ArmReach({ root: getRoot, target }: { root: () => THREE.Object3D | null; target: ArmTarget }) {
  const [rig, setRig] = useState<THREE.Object3D | null>(null);
  const n = useRef(0);
  useFrame(() => {
    // tìm khung xương ngay khung đầu, rồi kiểm lại thưa (VRM vừa tải xong / đổi nhân vật)
    if (n.current++ % 20 !== 0) return;
    const root = getRoot();
    if (!root) return;
    let found: THREE.Object3D | null = null;
    root.traverse((o) => {
      if (!found && o.name === "VRMHumanoidRig") found = o;
    });
    if (found !== rig) setRig(found);
  });
  return rig ? <ArmInner key={rig.uuid} rig={rig} target={target} /> : null;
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

function ArmInner({ rig, target }: { rig: THREE.Object3D; target: ArmTarget }) {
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
  useFrame((_, dt) => aim(bones, st, dt, target));
  return null;
}

function aim(b: { up: THREE.Object3D; lo: THREE.Object3D; hand: THREE.Object3D } | null, st: { k: number }, dt: number, target: ArmTarget) {
  if (!b || !b.up.parent) return;
  const active = target.active();
  st.k += ((active ? 1 : 0) - st.k) * Math.min(1, dt * (active ? 16 : 6));
  if (st.k < 0.01) return;
  const k = st.k;
  // cánh tay trên: hướng vai → khuỷu xoay về phía đầu dây
  b.up.parent.updateWorldMatrix(true, false);
  b.up.parent.getWorldQuaternion(PQ);
  QW.copy(PQ).multiply(b.up.quaternion);
  SH.copy(b.up.position).applyMatrix4(b.up.parent.matrixWorld);
  DIR.copy(b.lo.position).applyQuaternion(QW);
  TGT.copy(target.tip).sub(SH);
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
    b.hand.getWorldPosition(target.hand);
    target.onHand?.();
  }
}
