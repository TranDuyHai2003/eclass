/**
 * Thẻ mặt qua mạng — phía client (thuần): cấu hình chibi của mình → MÃ SỐ NHỎ (lib/world/coopNet.ts faceCode), mã của người
 * khác → cấu hình mẫu để vẽ. Chỉ gửi chỉ số "mẫu nhân vật" vẽ sẵn + khung đã sở hữu (không gửi ảnh, URL hay cấu hình tự do):
 * nhân vật tự phối khác mẫu thì người khác thấy mẫu có cùng khuôn mặt vẽ tay gần nhất (mình vẫn thấy đúng nhân vật của mình).
 */
import { FACE_FRAMES, FACE_SPOT_IDS, faceCode, faceDecode, validFacePhoto } from "./coopNet";
import { PRESETS, currentFaceId, paintedLook, presetIndexOf, type LookConfig } from "@/lib/game/presets";
import type { FaceSpot } from "./prefs";

/** mẫu nhân vật gần nhất: trùng mẫu → mẫu đó; không thì mẫu có cùng khuôn mặt vẽ tay; không thì mẫu của đầu tranh; không thì 0 */
export function faceLookOf(cfg: LookConfig): number {
  const exact = presetIndexOf(cfg);
  if (exact >= 0) return exact;
  const fid = currentFaceId(cfg);
  const byFace = fid ? PRESETS.findIndex((p) => p.id === fid) : -1;
  if (byFace >= 0) return byFace;
  const base = paintedLook(cfg)?.base ?? -1;
  return base >= 0 && base < PRESETS.length ? base : 0;
}

/** khung đã đeo → chỉ số trên dây (0 = không / khung lạ) */
export function faceFrameOf(cfg: LookConfig): number {
  const f = cfg.frame ?? null;
  const i = f ? (FACE_FRAMES as readonly string[]).indexOf(f) : -1;
  return i + 1;
}

/** mã thẻ mặt của mình; tắt thẻ / chưa có nhân vật → null (không hiện với người khác) */
export function myFaceCode(spot: FaceSpot, cfg: LookConfig | null): number | null {
  if (spot === "off" || !cfg) return null;
  const s = (FACE_SPOT_IDS as readonly string[]).indexOf(spot);
  const c = faceCode(s, faceLookOf(cfg), faceFrameOf(cfg));
  return c >= 0 ? c : null;
}

export interface RemoteFace {
  spot: Exclude<FaceSpot, "off">;
  look: number;
  frame: number;
  /** khoá texture dùng chung (mẫu + khung) */
  key: string;
  /** mã ảnh tự tải ĐÃ DUYỆT (server gắn từ vé) — null = chỉ có mẫu chibi */
  photo: string | null;
}

/** mã của người khác → chỗ gắn + cấu hình mẫu (+ mã ảnh đã duyệt nếu có, mẫu tên chặt); rác → null */
export function remoteFace(code: unknown, fp?: unknown): RemoteFace | null {
  const d = faceDecode(code);
  if (!d || d.look >= PRESETS.length) return null;
  const frame = d.frame <= FACE_FRAMES.length ? d.frame : 0;
  return { spot: FACE_SPOT_IDS[d.spot], look: d.look, frame, key: `${d.look}:${frame}`, photo: validFacePhoto(fp) };
}

/** ảnh của người khác có được vẽ không: có mã đã duyệt, mình bật "ảnh tự tải của người khác", chưa báo cáo ảnh đó */
export function showRemotePhoto(f: Pick<RemoteFace, "photo">, othersImg: boolean, reported: readonly string[]): string | null {
  return f.photo && othersImg && !reported.includes(f.photo) ? f.photo : null;
}

/** cấu hình để vẽ thẻ mặt của người khác (mẫu vẽ sẵn → cắt từ sprite, không dựng SVG) */
export function remoteFaceConfig(f: { look: number; frame: number }): LookConfig {
  return { ...PRESETS[f.look].items, frame: f.frame > 0 ? FACE_FRAMES[f.frame - 1] : null };
}
