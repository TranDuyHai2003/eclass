"use client";
/**
 * Thẻ mặt: nhân vật chibi của học sinh (UserAvatar đã có — không phải ảnh thật) dán lên một ô bo góc có khung đã sở hữu,
 * gắn vào xương của VRM: che mặt ("mặt nạ giấy"), trước ngực, hoặc lơ lửng trên đầu (luôn quay về máy quay).
 * Gắn làm con của xương CHUẨN HOÁ của three-vrm (Normalized_*: trục ±Z = hướng mặt, +Y = lên — VRM 0.x quay 180° nên mặt
 * nhìn về −Z của khung chuẩn hoá; dò một lần lúc gắn bằng cách so với hướng nhân vật) → đi theo hoạt ảnh không trễ khung. Chưa có VRM (nhân vật chibi khối lúc tải) → gắn vào nhóm nhân vật ở độ cao đầu.
 * Ẩn khi "Ẩn chữ trên đầu"; chế độ chụp ảnh: ẩn trừ khi bật "Thẻ mặt khi chụp ảnh".
 * Người khác (RemotePlayers, prop `face`): chỉ có MÃ SỐ nhỏ qua mạng (lib/world/faceWire.ts) → vẽ mẫu nhân vật vẽ sẵn + khung
 * (cắt từ sprite, không ảnh thật / URL); texture dùng chung theo (mẫu, khung); tắt bằng "Thẻ mặt của người khác".
 * 1 lệnh vẽ, texture vẽ một lần (faceTexture.ts) và dùng lại khi đổi cảnh.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { usePrefs } from "../ui/prefs";
import { faceConfig } from "./faceConfig";
import "./faceNet";
import type { FaceSpot } from "@/lib/world/prefs";
import { remoteFaceConfig, type RemoteFace } from "@/lib/world/faceWire";

let TEX: THREE.CanvasTexture | null = null;
let TEX_P: Promise<THREE.CanvasTexture | null> | null = null;
function faceTexture(): Promise<THREE.CanvasTexture | null> {
  if (TEX) return Promise.resolve(TEX);
  if (!TEX_P) {
    const cfg = faceConfig();
    if (!cfg) return Promise.resolve(null);
    TEX_P = import("./faceTexture")
      .then((m) => m.renderFaceCanvas(cfg))
      .then((c) => {
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 4;
        TEX = t;
        return t;
      })
      .catch((e) => {
        console.warn("[world] không vẽ được thẻ mặt", e);
        TEX_P = null;
        return null;
      });
  }
  return TEX_P;
}

/** texture thẻ mặt của người khác: theo (mẫu, khung) — vài cái, giữ suốt phiên */
const REMOTE = new Map<string, Promise<THREE.CanvasTexture | null>>();
function remoteTexture(f: RemoteFace): Promise<THREE.CanvasTexture | null> {
  let p = REMOTE.get(f.key);
  if (!p) {
    p = import("./faceTexture")
      .then((m) => m.renderFaceCanvas(remoteFaceConfig(f)))
      .then((c) => {
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 4;
        return t;
      })
      .catch((e) => {
        console.warn("[world] không vẽ được thẻ mặt (người khác)", e);
        REMOTE.delete(f.key);
        return null;
      });
    REMOTE.set(f.key, p);
  }
  return p;
}

/** vị trí / cỡ theo chỗ gắn (trong hệ xương chuẩn hoá: +Z trước mặt, +Y lên) */
const SPOT: Record<Exclude<FaceSpot, "off">, { size: number; pos: [number, number, number]; fallback: [number, number, number]; bone: "head" | "chest" }> = {
  mask: { size: 0.3, pos: [0, 0.075, 0.16], fallback: [0, 1.25, 0.34], bone: "head" },
  chest: { size: 0.34, pos: [0, 0.12, 0.24], fallback: [0, 1.0, 0.34], bone: "chest" },
  above: { size: 0.42, pos: [0, 0.44, 0], fallback: [0, 2.05, 0], bone: "head" },
};
const RE_HEAD = /^Normalized_.*head$/i;
const RE_CHEST = /^Normalized_.*(upperchest|chest)$/i;

const PQ = new THREE.Quaternion();
const CQ = new THREE.Quaternion();
const FA = new THREE.Vector3();
const FB = new THREE.Vector3();
const FLIP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

/** face: thẻ mặt của người khác (đổi mã → gắn lại bằng key); không có = của mình */
export function FacePlate({ face }: { face?: RemoteFace }) {
  const mySpot = usePrefs((s) => s.face);
  const spot: FaceSpot = face ? face.spot : mySpot;
  const keepInPhoto = usePrefs((s) => s.facePhoto);
  const labelsOff = usePrefs((s) => s.hideLabels);
  const photo = usePrefs((s) => s.photo);
  const others = usePrefs((s) => s.faceOthers);
  const show = spot !== "off" && (photo ? keepInPhoto : !labelsOff) && (!face || others);
  const [tex, setTex] = useState<THREE.CanvasTexture | null>(face ? null : TEX);
  useEffect(() => {
    if (!show || tex) return;
    let alive = true;
    (face ? remoteTexture(face) : faceTexture()).then((t) => alive && t && setTex(t));
    return () => {
      alive = false;
    };
  }, [show, tex, face]);

  const anchor = useRef<THREE.Group>(null);
  const mesh = useMemo(() => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: false, alphaTest: 0.5, side: THREE.FrontSide }));
    m.name = "faceplate";
    m.userData.noReal = true;
    m.renderOrder = 2;
    m.visible = false;
    return m;
  }, []);
  useEffect(() => {
    const mat = mesh.material as THREE.MeshBasicMaterial;
    mat.map = tex;
    mat.needsUpdate = true;
  }, [mesh, tex]);
  useEffect(
    () => () => {
      // texture dùng chung (của mình / theo mẫu) — không huỷ ở đây
      mesh.removeFromParent();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    },
    [mesh],
  );

  const st = useMemo(() => ({ bone: null as THREE.Object3D | null, kind: "" as string, check: 0, flip: false }), []);
  useFrame((state) => {
    const root = anchor.current?.parent;
    const on = show && !!tex && !!root;
    mesh.visible = on;
    if (!on || !root) return;
    const S = SPOT[spot];
    // tìm xương (đổi nhân vật / VRM vừa tải xong) — kiểm lại thưa
    if (st.kind !== S.bone || --st.check <= 0 || (st.bone && !isUnder(st.bone, root))) {
      st.check = 30;
      st.kind = S.bone;
      st.bone = null;
      const re = S.bone === "head" ? RE_HEAD : RE_CHEST;
      root.traverse((o) => {
        if (!st.bone && o !== mesh && re.test(o.name)) st.bone = o;
      });
      // không có ngực → dùng đầu
      if (!st.bone && S.bone === "chest") root.traverse((o) => void (!st.bone && RE_HEAD.test(o.name) && (st.bone = o)));
      // mặt nhìn về +Z hay −Z của xương (VRM 0.x / 1.0): so với hướng nhân vật
      const found = st.bone as THREE.Object3D | null;
      if (found) {
        FA.set(0, 0, 1).applyQuaternion(found.getWorldQuaternion(PQ));
        FB.set(0, 0, 1).applyQuaternion(root.getWorldQuaternion(CQ));
        st.flip = FA.dot(FB) < 0;
      } else st.flip = false;
    }
    const parent = st.bone ?? anchor.current!;
    if (mesh.parent !== parent) parent.add(mesh);
    const p = st.bone ? S.pos : S.fallback;
    // ngực khi chỉ có xương đầu: hạ xuống dưới cằm
    const fz = st.flip ? -1 : 1;
    if (st.bone && spot === "chest" && RE_HEAD.test(st.bone.name)) mesh.position.set(0, -0.28, 0.24 * fz);
    else mesh.position.set(p[0], p[1], p[2] * fz);
    mesh.scale.setScalar(S.size);
    if (spot === "above") {
      // luôn quay về máy quay: q = (q thế giới của cha)⁻¹ · q máy quay
      parent.getWorldQuaternion(PQ).invert();
      state.camera.getWorldQuaternion(CQ);
      mesh.quaternion.copy(PQ.multiply(CQ));
    } else if (st.flip) mesh.quaternion.copy(FLIP);
    else mesh.quaternion.identity();
  });

  return <group ref={anchor} />;
}

function isUnder(o: THREE.Object3D, root: THREE.Object3D): boolean {
  let p: THREE.Object3D | null = o;
  for (let i = 0; i < 64 && p; i++) {
    if (p === root) return true;
    p = p.parent;
  }
  return false;
}
