/**
 * Ảnh thẻ mặt tự tải (docs/ai-reviews/cdn-assets/PLAN.md): magic bytes, mã mờ + URL CDN, chữ ký web ↔ máy chủ 99
 * (realtime/upload.mjs chạy thật trên cổng tạm: chữ ký / hết hạn / phát lại / băm / loại ảnh / cỡ / giới hạn mỗi người / không
 * ghi đè), thiếu env → tắt (không rơi về B2), luật hiện ảnh người khác, tuỳ chọn người chơi.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash, createHmac } from "node:crypto";
import { FACE_PHOTO_RE, facePhotoBase, facePhotoUrl, faceSigString, realtimeHttpBase, sniffImage, validFacePhoto } from "@/lib/world/facePhoto";
import { deleteFacePhoto, faceSigHeaders, facePhotoEnv, putFacePhoto, revokeFacePhoto } from "@/lib/world/facePhotoServer";
import { remoteFace, showRemotePhoto } from "@/lib/world/faceWire";
import { faceCode } from "@/lib/world/coopNet";
import { sanitizePrefs } from "@/lib/world/prefs";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 3)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBPVP8 "), Buffer.alloc(32, 1)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 2)]);
const ID = "AbCdEfGhIjKlMnOpQrStUv.webp";

type UploadMod = {
  createFaceUpload: (o: { secret: string; dir: string; onRevoke?: (id: string) => void; now?: () => number; limits?: Record<string, number> }) => (req: unknown, res: unknown) => boolean;
  sniffImage: (b: Uint8Array) => string | null;
  faceSigString: (op: string, s: string, exp: number, nonce: string, sha?: string) => string;
};
const loadUpload = () => (new Function("u", "return import(u)") as (u: string) => Promise<UploadMod>)(pathToFileURL(join(__dirname, "..", "..", "realtime", "upload.mjs")).href);

test("magic bytes: chỉ WebP / PNG / JPEG; GIF, SVG, HTML, rỗng → null; cùng luật ở realtime/upload.mjs", async () => {
  assert.equal(sniffImage(PNG), "png");
  assert.equal(sniffImage(WEBP), "webp");
  assert.equal(sniffImage(JPG), "jpg");
  const bad = [Buffer.from("GIF89a......"), Buffer.from("<svg xmlns='x'></svg>"), Buffer.from("<html></html>"), Buffer.alloc(0), Buffer.from("RIFF\0\0\0\0WAVE")];
  for (const b of bad) assert.equal(sniffImage(b), null, b.toString("latin1"));
  const up = await loadUpload();
  for (const b of [PNG, WEBP, JPG, ...bad]) assert.equal(up.sniffImage(b), sniffImage(b));
});

test("mã mờ: mẫu tên chặt; URL chỉ ghép từ gốc CDN + mã hợp lệ", () => {
  assert.ok(FACE_PHOTO_RE.test(ID));
  for (const bad of ["../../etc/passwd", "AbCdEfGhIjKlMnOpQrStUv.svg", "AbCdEfGhIjKlMnOpQrStU.webp", "https://evil.example/a.webp", "AbCdEfGhIjKlMnOpQrStUv.webp?x=1", 42, null, { id: ID }])
    assert.equal(validFacePhoto(bad), null, String(bad));
  assert.equal(facePhotoBase("https://cdn.example.test/world/"), "https://cdn.example.test/u/faces");
  assert.equal(facePhotoBase("https://cdn.example.test/world"), "https://cdn.example.test/u/faces");
  assert.equal(facePhotoBase(""), null);
  assert.equal(facePhotoBase("javascript:alert(1)"), null);
  assert.equal(facePhotoUrl("https://cdn.example.test/u/faces", ID), `https://cdn.example.test/u/faces/${ID}`);
  assert.equal(facePhotoUrl("https://cdn.example.test/u/faces", "../x.webp"), null);
  assert.equal(facePhotoUrl(null, ID), null);
  assert.equal(realtimeHttpBase("wss://rt.example.test"), "https://rt.example.test");
  assert.equal(realtimeHttpBase("ws://rt.lan.test:2567/"), "http://rt.lan.test:2567");
  assert.equal(realtimeHttpBase("ftp://x"), null);
});

test("thiếu env máy chủ 99 → tính năng tắt (null), không rơi về B2", () => {
  const full = { WORLD_RT_URL: "wss://rt.example.test", WORLD_RT_SECRET: "s", WORLD_HEAVY_ASSET_BASE: "https://cdn.example.test/world" };
  assert.deepEqual(facePhotoEnv(full), { rt: "https://rt.example.test", secret: "s", base: "https://cdn.example.test/u/faces" });
  for (const k of Object.keys(full)) assert.equal(facePhotoEnv({ ...full, [k]: undefined }), null, k);
  // B2 có đủ cũng không bật: luồng này không đọc biến B2
  assert.equal(facePhotoEnv({ B2_BUCKET_NAME: "b", B2_KEY_ID: "k", WORLD_RT_URL: "wss://rt.example.test" }), null);
});

test("chuỗi ký web = máy chủ 99 (cùng định dạng, cùng HMAC)", async () => {
  const up = await loadUpload();
  assert.equal(up.faceSigString("face-put", "u1", 123, "n".repeat(20), "ab"), faceSigString("face-put", "u1", 123, "n".repeat(20), "ab"));
  const h = faceSigHeaders("sec", "face-del", ID, "", 1000);
  const want = createHmac("sha256", "sec").update(faceSigString("face-del", ID, Number(h["x-face-exp"]), h["x-face-nonce"])).digest("base64url");
  assert.equal(h["x-face-sig"], want);
  assert.equal(Number(h["x-face-exp"]), 1000 + 2 * 60 * 1000);
  assert.ok(!("x-face-sha256" in h));
});

/** máy chủ 99 thật (upload.mjs) trên cổng tạm */
async function server99(opts: { now?: () => number; limits?: Record<string, number> } = {}) {
  const up = await loadUpload();
  const dir = mkdtempSync(join(tmpdir(), "faces-"));
  const revoked: string[] = [];
  const handle = up.createFaceUpload({ secret: "test-secret", dir, onRevoke: (id) => revoked.push(id), ...opts });
  const srv: Server = createServer((req, res) => {
    if (!handle(req, res)) {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  const port = (srv.address() as { port: number }).port;
  const cfg = { rt: `http://127.0.0.1:${port}`, secret: "test-secret", base: "https://cdn.example.test/u/faces" };
  return { dir, revoked, cfg, close: () => new Promise<void>((ok) => srv.close(() => ok())) };
}

test("web → máy chủ 99: tải được, tên ngẫu nhiên không lộ uid, không ghi đè; xoá + thu hồi", async () => {
  const s = await server99();
  try {
    const a = await putFacePhoto(s.cfg, "user_secret_id", PNG, "image/png");
    const b = await putFacePhoto(s.cfg, "user_secret_id", PNG, "image/png");
    assert.ok(a.ok && b.ok);
    if (!a.ok || !b.ok) return;
    assert.match(a.id, /^[A-Za-z0-9_-]{22}\.png$/);
    assert.notEqual(a.id, b.id);
    assert.ok(!a.id.includes("user_secret_id"));
    assert.deepEqual(readFileSync(join(s.dir, a.id)), PNG);
    assert.equal(await revokeFacePhoto(s.cfg, a.id), true);
    assert.deepEqual(s.revoked, [a.id]);
    assert.equal(await deleteFacePhoto(s.cfg, b.id), true);
    assert.ok(!existsSync(join(s.dir, b.id)));
    assert.deepEqual(s.revoked, [a.id, b.id]);
    // mã rác: không gửi đi
    assert.equal(await deleteFacePhoto(s.cfg, "../../data.json"), false);
  } finally {
    await s.close();
  }
});

test("máy chủ 99 từ chối: sai secret, hết hạn, phát lại, băm sai, không phải ảnh, quá cỡ, vượt giới hạn / ngày", async () => {
  let now = Date.now();
  const s = await server99({ now: () => now, limits: { PER_DAY: 3 } });
  const raw = (body: Buffer, h: Record<string, string>) => fetch(`${s.cfg.rt}/upload/face`, { method: "PUT", body: new Uint8Array(body), headers: h });
  const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
  const hdr = (body: Buffer, secret = "test-secret", at = now) => ({ "x-face-uid": "u9", ...faceSigHeaders(secret, "face-put", "u9", sha(body), at) });
  try {
    // sai secret
    assert.equal((await putFacePhoto({ ...s.cfg, secret: "wrong" }, "u9", PNG, "image/png")).ok, false);
    let r = await raw(PNG, hdr(PNG, "wrong"));
    assert.equal(r.status, 401);
    // hết hạn: ký lúc now − 3 phút (hạn 2 phút)
    r = await raw(PNG, hdr(PNG, "test-secret", now - 3 * 60 * 1000));
    assert.deepEqual([r.status, (await r.json()).error], [401, "expired"]);
    // phát lại đúng yêu cầu đã thành công
    const once = hdr(PNG);
    assert.equal((await raw(PNG, once)).status, 200);
    r = await raw(PNG, once);
    assert.deepEqual([r.status, (await r.json()).error], [401, "replay"]);
    // băm không khớp thân (đổi thân sau khi ký)
    r = await raw(JPG, hdr(PNG));
    assert.deepEqual([r.status, (await r.json()).error], [400, "hash"]);
    // không phải ảnh
    const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>1</script></svg>");
    r = await raw(svg, hdr(svg));
    assert.equal(r.status, 415);
    // quá cỡ
    const big = Buffer.concat([PNG, Buffer.alloc(513 * 1024)]);
    r = await raw(big, hdr(big));
    assert.equal(r.status, 413);
    // giới hạn mỗi người / 24 giờ (đã 1 lần thành công ở trên, trần 3)
    assert.equal((await putFacePhoto(s.cfg, "u9", PNG, "image/png")).ok, true);
    assert.equal((await putFacePhoto(s.cfg, "u9", WEBP, "image/webp")).ok, true);
    const over = await putFacePhoto(s.cfg, "u9", JPG, "image/jpeg");
    assert.deepEqual(over, { ok: false, error: "rate", status: 429 });
    // người khác không bị ảnh hưởng; sang ngày sau thì tải lại được
    assert.equal((await putFacePhoto(s.cfg, "u10", JPG, "image/jpeg")).ok, true);
    now += 25 * 3600 * 1000;
    const okLater = await fetch(`${s.cfg.rt}/upload/face`, { method: "PUT", body: new Uint8Array(JPG), headers: hdr(JPG) });
    assert.equal(okLater.status, 200);
    // xoá / thu hồi: chữ ký cho mã KHÁC không dùng được
    const files = readdirSync(s.dir);
    const h = faceSigHeaders("test-secret", "face-del", files[0], "", now);
    r = await fetch(`${s.cfg.rt}/upload/face/${files[1]}`, { method: "DELETE", headers: h });
    assert.equal(r.status, 401);
    assert.ok(existsSync(join(s.dir, files[1])));
  } finally {
    await s.close();
  }
});

test("máy chủ 99 thiếu secret → 503 (không nhận gì)", async () => {
  const up = await loadUpload();
  const handle = up.createFaceUpload({ secret: "", dir: "" });
  const srv = createServer((req, res) => void handle(req, res));
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  try {
    const r = await fetch(`http://127.0.0.1:${(srv.address() as { port: number }).port}/upload/face`, { method: "PUT", body: new Uint8Array(PNG) });
    assert.equal(r.status, 503);
  } finally {
    await new Promise<void>((ok) => srv.close(() => ok()));
  }
});

test("ảnh người khác: chỉ mã đã duyệt hợp lệ, tắt được, ẩn ngay khi đã báo cáo", () => {
  const code = faceCode(0, 2, 1);
  const f = remoteFace(code, ID)!;
  assert.equal(f.photo, ID);
  assert.equal(remoteFace(code, "https://evil.example/x.webp")!.photo, null);
  assert.equal(remoteFace(code)!.photo, null);
  assert.equal(showRemotePhoto(f, true, []), ID);
  assert.equal(showRemotePhoto(f, false, []), null);
  assert.equal(showRemotePhoto(f, true, [ID]), null);
  assert.equal(showRemotePhoto({ photo: null }, true, []), null);
});

test("tuỳ chọn: faceSrc chỉ chibi | photo (mặc định chibi), ảnh người khác mặc định bật", () => {
  assert.equal(sanitizePrefs({}).faceSrc, "chibi");
  assert.equal(sanitizePrefs({ faceSrc: "photo" }).faceSrc, "photo");
  assert.equal(sanitizePrefs({ faceSrc: "https://x" }).faceSrc, "chibi");
  assert.equal(sanitizePrefs({}).faceOthersImg, true);
  assert.equal(sanitizePrefs({ faceOthersImg: false }).faceOthersImg, false);
});
