"use client";
/**
 * Cấu hình nhân vật chibi của học sinh đang chơi (UserAvatar đã làm sạch ở server — app/world/page.tsx → WorldPage) cho thẻ mặt
 * trên nhân vật 3D. Trang thử /world/preview không có người dùng → dùng nhân vật mẫu mặc định. Module nhỏ, không kéo theo Chibi.
 *
 * Ảnh thẻ mặt tự tải (docs/ai-reviews/cdn-assets/PLAN.md): trạng thái ảnh của mình (mã mờ + chờ duyệt / đã duyệt / bị từ chối,
 * server truyền xuống lúc mở /world, cập nhật sau khi tải) + danh sách ảnh của người khác mình đã báo cáo (ẩn ngay, nhớ trên máy).
 */
import { create } from "zustand";
import { defaultAvatar, type AvatarConfig } from "@/lib/game/avatar";
import { facePhotoBase, facePhotoUrl, validFacePhoto, type FacePhotoState } from "@/lib/world/facePhoto";
import { heavyAssetBase } from "@/lib/world/avatars";

let CFG: AvatarConfig | null = null;
export function setFaceConfig(c: AvatarConfig | null | undefined) {
  CFG = c ?? null;
}
export function faceConfig(): AvatarConfig | null {
  if (CFG) return CFG;
  if (typeof window !== "undefined" && window.location.pathname.startsWith("/world/preview")) {
    // DEV: /world/preview#chibi → nhân vật vẽ SVG (không trùng mẫu tranh) để thử nhánh vẽ SVG
    return window.location.hash.includes("chibi") ? { ...defaultAvatar("preview"), hair: "hair-twin", hairColor: "hc-pink", eyes: "eye-blue", outfit: "outfit-tee", frame: "frame-sakura" } : { ...defaultAvatar("preview"), frame: "frame-gold" };
  }
  return null;
}

export interface MyFacePhoto {
  id: string;
  status: FacePhotoState;
}
interface FacePhotoStore {
  /** máy chủ 99 đã cấu hình (đủ env) và không phải tài khoản demo */
  enabled: boolean;
  photo: MyFacePhoto | null;
  /** mã ảnh của người khác mình đã báo cáo → không vẽ nữa (về mẫu chibi) */
  reported: string[];
}
const REP_KEY = "world.faceReported";
function loadReported(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const v = JSON.parse(localStorage.getItem(REP_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => validFacePhoto(x)).slice(-200) : [];
  } catch {
    return [];
  }
}
export const useFacePhoto = create<FacePhotoStore>(() => ({ enabled: false, photo: null, reported: loadReported() }));

export function setFacePhoto(v: { enabled: boolean; photo: MyFacePhoto | null } | null | undefined) {
  const photo = v?.photo && validFacePhoto(v.photo.id) ? v.photo : null;
  useFacePhoto.setState({ enabled: !!v?.enabled, photo });
}

/** ẩn ngay ảnh của người khác (đã báo cáo) */
export function hideReportedPhoto(id: string) {
  if (!validFacePhoto(id)) return;
  const reported = [...useFacePhoto.getState().reported.filter((x) => x !== id), id].slice(-200);
  useFacePhoto.setState({ reported });
  try {
    localStorage.setItem(REP_KEY, JSON.stringify(reported));
  } catch {}
}

/** URL ảnh trên CDN 99 từ mã mờ (gốc = WORLD_HEAVY_ASSET_BASE đã đặt ở WorldPage); mã sai / chưa có gốc → null */
export function photoUrl(id: string | null | undefined): string | null {
  return facePhotoUrl(facePhotoBase(heavyAssetBase()), id);
}

/** ảnh của mình dùng được cho thẻ mặt (chờ duyệt vẫn hiện cho CHÍNH MÌNH; bị từ chối → không) */
export function myPhotoId(s: Pick<FacePhotoStore, "enabled" | "photo"> = useFacePhoto.getState()): string | null {
  return s.enabled && s.photo && s.photo.status !== "REJECTED" ? s.photo.id : null;
}
