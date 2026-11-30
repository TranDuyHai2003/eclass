/**
 * Ảnh thẻ mặt tự tải — gọi máy chủ 99 (realtime/upload.mjs) từ SERVER web app (docs/ai-reviews/cdn-assets/PLAN.md).
 * Cần đủ 3 env: WORLD_RT_URL (gốc HTTP suy từ ws/wss), WORLD_RT_SECRET (ký HMAC), WORLD_HEAVY_ASSET_BASE (gốc CDN để hiện ảnh).
 * Thiếu → tính năng TẮT (không rơi về B2: ảnh người chơi chỉ nằm trên CDN 99, có duyệt).
 */
import { createHash, createHmac, randomBytes } from "node:crypto";
import { FACE_SIG_TTL_MS, facePhotoBase, faceSigString, realtimeHttpBase, validFacePhoto, type FaceSigOp } from "./facePhoto";

export interface FacePhotoEnv {
  rt: string;
  secret: string;
  base: string;
}

/** cấu hình đủ → {gốc HTTP realtime, secret, gốc URL ảnh}; thiếu → null (tắt) */
export function facePhotoEnv(env: Record<string, string | undefined> = process.env): FacePhotoEnv | null {
  const rt = realtimeHttpBase(env.WORLD_RT_URL);
  const secret = env.WORLD_RT_SECRET || "";
  const base = facePhotoBase(env.WORLD_HEAVY_ASSET_BASE);
  return rt && secret && base ? { rt, secret, base } : null;
}

/** đầu ký cho một yêu cầu tới máy chủ 99 */
export function faceSigHeaders(secret: string, op: FaceSigOp, subject: string, sha = "", now = Date.now()): Record<string, string> {
  const exp = now + FACE_SIG_TTL_MS;
  const nonce = randomBytes(18).toString("base64url");
  const sig = createHmac("sha256", secret).update(faceSigString(op, subject, exp, nonce, sha)).digest("base64url");
  return { "x-face-exp": String(exp), "x-face-nonce": nonce, "x-face-sig": sig, ...(sha ? { "x-face-sha256": sha } : {}) };
}

type Fetch = typeof fetch;

/** gửi ảnh (đã kiểm magic bytes / cỡ ở route) → mã mờ trên CDN 99 */
export async function putFacePhoto(cfg: FacePhotoEnv, uid: string, body: Uint8Array, contentType: string, f: Fetch = fetch): Promise<{ ok: true; id: string } | { ok: false; error: string; status: number }> {
  const sha = createHash("sha256").update(body).digest("hex");
  let r: Response;
  try {
    r = await f(`${cfg.rt}/upload/face`, {
      method: "PUT",
      headers: { "content-type": contentType, "x-face-uid": uid, ...faceSigHeaders(cfg.secret, "face-put", uid, sha) },
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { ok: false, error: "unreachable", status: 502 };
  }
  const j = (await r.json().catch(() => null)) as { ok?: boolean; id?: unknown; error?: string } | null;
  const id = validFacePhoto(j?.id);
  if (!r.ok || !j?.ok || !id) return { ok: false, error: j?.error || `http_${r.status}`, status: r.status === 429 ? 429 : 502 };
  return { ok: true, id };
}

/** xoá file (từ chối / thay / gỡ) — cũng thu hồi khỏi người đang chơi; lỗi mạng → false (không chặn luồng chính) */
export async function deleteFacePhoto(cfg: FacePhotoEnv, id: string, f: Fetch = fetch): Promise<boolean> {
  if (!validFacePhoto(id)) return false;
  try {
    const r = await f(`${cfg.rt}/upload/face/${id}`, { method: "DELETE", headers: faceSigHeaders(cfg.secret, "face-del", id), signal: AbortSignal.timeout(10_000) });
    return r.ok;
  } catch {
    return false;
  }
}

/** thu hồi ngay khỏi người đang chơi (ảnh bị báo cáo → chờ duyệt lại; file giữ cho giáo viên xem) */
export async function revokeFacePhoto(cfg: FacePhotoEnv, id: string, f: Fetch = fetch): Promise<boolean> {
  if (!validFacePhoto(id)) return false;
  try {
    const r = await f(`${cfg.rt}/upload/face/${id}/revoke`, { method: "POST", headers: faceSigHeaders(cfg.secret, "face-revoke", id), signal: AbortSignal.timeout(10_000) });
    return r.ok;
  } catch {
    return false;
  }
}
