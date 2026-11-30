/**
 * Ảnh thẻ mặt tự tải trong Thế giới Toán (docs/ai-reviews/cdn-assets/PLAN.md).
 *  GET    → { enabled, photo: {id, status} | null }
 *  POST   thân = ảnh đã cắt vuông 256² (webp / png / jpeg, ≤ 512 KB) → ký HMAC, chuyển máy chủ 99 → { photo }
 *  DELETE → gỡ ảnh của mình (về mẫu chibi)
 * Không phải ảnh đại diện hồ sơ (luồng đó vẫn /api/upload/proxy → B2). Thiếu env máy chủ 99 → 503 "off" (không rơi về B2).
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { FACE_PHOTO_MAX_BYTES, sniffImage } from "@/lib/world/facePhoto";
import { facePhotoEnv } from "@/lib/world/facePhotoServer";
import { FacePhotoError, getMyFacePhoto, removeMyFacePhoto, uploadFacePhoto } from "@/lib/world/facePhotoService";

export const dynamic = "force-dynamic";

const CT = { webp: "image/webp", png: "image/png", jpg: "image/jpeg" } as const;
const err = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status, headers: { "cache-control": "no-store" } });

/** đọc thân có trần (không tin content-length) */
async function readLimited(req: NextRequest, max: number): Promise<Uint8Array | null> {
  const len = Number(req.headers.get("content-length") || 0);
  if (len > max) return null;
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

async function user() {
  const s = await auth();
  return s?.user?.id ? { id: s.user.id, demo: !!s.user.isDemo } : null;
}

export async function GET() {
  const u = await user();
  if (!u) return err("auth", 401);
  const enabled = !!facePhotoEnv() && !u.demo;
  const photo = enabled ? await getMyFacePhoto(u.id) : null;
  return NextResponse.json({ ok: true, enabled, photo }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const u = await user();
  if (!u) return err("auth", 401);
  if (u.demo) return err("demo", 403);
  if (!facePhotoEnv()) return err("off", 503);
  const body = await readLimited(req, FACE_PHOTO_MAX_BYTES);
  if (!body) return err("size", 413);
  const ext = sniffImage(body);
  if (!ext) return err("type", 415);
  try {
    const photo = await uploadFacePhoto(u.id, body, CT[ext]);
    return NextResponse.json({ ok: true, photo }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof FacePhotoError) return err(e.code, e.status);
    console.error("[face-photo]", e);
    return err("server", 500);
  }
}

export async function DELETE() {
  const u = await user();
  if (!u) return err("auth", 401);
  if (u.demo) return err("demo", 403);
  await removeMyFacePhoto(u.id);
  return NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
}
