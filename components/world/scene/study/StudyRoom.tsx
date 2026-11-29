"use client";
/**
 * Cảnh "Học cùng nhau" (Study with me): thư viện hai tầng giá + góc thiền + vườn trong nhà, nắng chiều sau mưa qua cửa sổ vòm.
 * Phòng dựng trong Blender, ánh sáng bake sẵn (StudyGlb, scripts/study-room.py); GLB chưa có / tải hỏng → bản thủ tục
 * (StudyDecor) theo CÙNG bố cục (lib/world/studyRoom.ts) nên va chạm, chỗ ngồi vẫn đúng.
 * Đi tới ghế, bấm F để ngồi (động tác Sitting_Idle_Loop); đồng hồ Pomodoro chung theo giờ thực; người chơi khác
 * (RemotePlayers) ngồi học cùng — đếm số người đang ngồi từ động tác ngồi trong ảnh chụp mạng (không đổi giao thức).
 * Bảng điều khiển (đồng hồ, mục tiêu, tập trung, âm nền, thống kê) ở ui/StudyPanel.tsx.
 */
import { Component, useEffect, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useWorld } from "../../store";
import { AVATAR_BY_ID } from "@/lib/world/avatars";
import { EXIT_POINT, SR, SUN_DIR, artNear, seatNear, studyBlocked, studyFloor } from "@/lib/world/studyRoom";
import { CALLIGRAPHY, MATH_ART } from "@/lib/world/studyQuotes";
import { Player, type Nearby } from "../Hub";
import { RemotePlayers } from "../RemotePlayers";
import { StudyDecor } from "./StudyDecor";
import { StudyGlb } from "./StudyGlb";
import { StudyWindow } from "./StudyWindow";
import { StudyBoards } from "./StudyBoards";
import { StudyArt } from "./StudyArt";
import { Fire, Motes, Ripple, SunShafts } from "./StudyFx";
import { SIT_EMOTE, SIT_LIFT, loadStudy, occupiedSeats, stand, useStudy } from "./studyState";
import { setAmbient, stopAmbient } from "./studyAudio";

/** lỗi lúc dựng phòng GLB (hiếm: tải hỏng đã được StudyGlb xử lý) → bản thủ tục, không làm sập cả cảnh */
class RoomGuard extends Component<{ children: ReactNode; fallback: ReactNode }, { err: boolean }> {
  state = { err: false };
  static getDerivedStateFromError() {
    return { err: true };
  }
  componentDidCatch(e: unknown) {
    console.warn("[study] không tải được phòng Blender — dùng bản dựng thủ tục", e);
  }
  render() {
    return this.state.err ? this.props.fallback : this.props.children;
  }
}

export function Study() {
  const avatar = useWorld((s) => s.avatar);
  const quality = useWorld((s) => s.quality);
  useEffect(() => {
    loadStudy();
    const s = useStudy.getState();
    // âm nền theo lựa chọn lần trước (người chơi đã bấm vào game → được phép phát)
    if (s.ambient !== "off") setAmbient(s.ambient, s.vol);
    if (process.env.NODE_ENV !== "production") (window as unknown as { __study: unknown }).__study = useStudy;
    return () => {
      stand(false);
      useStudy.setState({ focus: false, askGoal: false });
      stopAmbient();
    };
  }, []);
  // Ngồi: người chơi tự bước đi (Player xoá động tác) → đứng dậy đúng chỗ sau lưng ghế
  useFrame(() => {
    const st = useStudy.getState();
    if (st.seat === null) return;
    if (useWorld.getState().emote !== SIT_EMOTE) stand();
  });
  const low = quality === "low";
  return (
    <group>
      <color attach="background" args={["#1a120c"]} />
      {/* Phòng đã bake ánh sáng (MeshBasic) — đèn dưới đây chỉ chiếu NHÂN VẬT cho khớp: ánh dội ấm, nắng chiều từ cửa sổ
          vòm, hai đèn lồng giữa phòng */}
      <hemisphereLight args={["#ffe1bd", "#5a3a2a", 1.25]} />
      <directionalLight position={[SUN_DIR[0] * 20, SUN_DIR[1] * 20, SUN_DIR[2] * 20]} intensity={1.3} color="#ffc98a" />
      {(low ? [0.2] : [-4, 3]).map((z) => (
        <pointLight key={z} position={[0, 3.4, z]} color="#ffc27a" intensity={low ? 10 : 7} distance={low ? 16 : 11} decay={1.3} />
      ))}
      <RoomGuard fallback={<StudyDecor />}>
        <StudyGlb fallback={<StudyDecor />} />
      </RoomGuard>
      <StudyWindow />
      <SunShafts />
      <Motes />
      <Ripple />
      <Fire />
      <StudyArt />
      <StudyBoards />
      <RemotePlayers />
      <Player avatarFile={AVATAR_BY_ID[avatar]?.file} ground={studyGround} blocked={blockedNow} findNearby={studyNearby} camClamp={clampCam} />
    </group>
  );
}

function studyGround(x: number, z: number) {
  return useStudy.getState().seat !== null ? SIT_LIFT : studyFloor(x, z);
}
function blockedNow(x: number, z: number) {
  return studyBlocked(x, z, 0.28, useStudy.getState().seat);
}

/** Máy quay luôn ở trong phòng (không chui qua tường / trần) */
function clampCam(pos: THREE.Vector3) {
  pos.x = Math.max(-SR.W + 0.25, Math.min(SR.W - 0.25, pos.x));
  pos.z = Math.max(-SR.D + 0.25, Math.min(SR.D - 0.25, pos.z));
  pos.y = Math.min(SR.H - 0.6, pos.y);
}

function studyNearby(p: THREE.Vector3): Nearby | null {
  const vi = useWorld.getState().lang === "vi";
  const st = useStudy.getState();
  if (st.seat !== null) return { kind: "study", id: "stand", label: vi ? "Đứng dậy" : "Stand up" };
  if (Math.hypot(p.x - EXIT_POINT.x, p.z - EXIT_POINT.z) < EXIT_POINT.r) return { kind: "study", id: "exit", label: vi ? "Về Quảng trường" : "Back to the Plaza" };
  const s = seatNear(p.x, p.z);
  if (s) {
    if (occupiedSeats().has(s.id)) return { kind: "study", id: "taken", label: vi ? "Ghế này đã có người ngồi" : "This seat is taken" };
    return { kind: "study", id: `seat:${s.id}`, label: vi ? `Ngồi học · chỗ ${s.id + 1}` : `Sit and study · seat ${s.id + 1}` };
  }
  // đứng trước tranh / thư pháp → chú thích ngắn (không có hành động)
  const a = artNear(p.x, p.z);
  if (a) {
    const t = a.id in CALLIGRAPHY ? CALLIGRAPHY[a.id as keyof typeof CALLIGRAPHY] : MATH_ART[a.id as keyof typeof MATH_ART];
    return { kind: "study", id: `art:${a.id}`, label: vi ? t.vi : t.en };
  }
  return null;
}
