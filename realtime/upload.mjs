/**
 * Ảnh thẻ mặt tự tải → kho CDN 99 (docs/ai-reviews/cdn-assets/PLAN.md). Chỉ WEB APP gọi (server → server), không phải trình duyệt.
 *
 *  PUT    /upload/face              thân = ảnh (≤ 512 KB). Đầu: x-face-uid, x-face-exp, x-face-nonce, x-face-sha256, x-face-sig
 *  DELETE /upload/face/<id>         xoá file (ảnh bị từ chối / thay / gỡ). Đầu: x-face-exp, x-face-nonce, x-face-sig
 *  POST   /upload/face/<id>/revoke  thu hồi ngay khỏi người đang chơi (ảnh bị báo cáo → về hàng đợi). Đầu như DELETE
 *
 * Chữ ký: base64url(HMAC-SHA256(WORLD_RT_SECRET, op\nsubject\nexp\nnonce\nsha)) — cùng định dạng lib/world/facePhoto.ts
 * faceSigString. Kiểm: chữ ký (so sánh hằng thời gian), hạn (now < exp ≤ now + 5 phút), nonce dùng một lần (chống phát lại),
 * SHA-256 của thân khớp, magic bytes (WebP / PNG / JPEG — không GIF / SVG / HTML), dung lượng, mỗi người ≤ N lần / 24 giờ,
 * tổng dung lượng thư mục ≤ trần. Tên file = 16 byte ngẫu nhiên (base64url, không lộ id người dùng), ghi cờ "wx" (không ghi đè).
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, readdirSync, statSync, writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";

export const FACE = {
  MAX_BYTES: 512 * 1024,
  PER_DAY: 10,
  EXP_MAX_MS: 5 * 60 * 1000,
  DIR_MAX_BYTES: 2 * 1024 * 1024 * 1024,
};
export const FACE_ID_RE = /^[A-Za-z0-9_-]{22}\.(webp|png|jpg)$/;
const UID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const NONCE_RE = /^[A-Za-z0-9_-]{16,64}$/;
const SHA_RE = /^[0-9a-f]{64}$/;
const CT = { webp: "image/webp", png: "image/png", jpg: "image/jpeg" };

/** loại ảnh theo magic bytes — cùng luật lib/world/facePhoto.ts sniffImage */
export function sniffImage(b) {
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  return null;
}

export const faceSigString = (op, subject, exp, nonce, sha = "") => [op, subject, String(exp), nonce, sha].join("\n");
export const faceSign = (secret, s) => createHmac("sha256", secret).update(s).digest("base64url");

/**
 * Bộ xử lý HTTP cho các đường /upload/face*. Trả hàm (req, res) → true nếu đã nhận đường này (kể cả trả lỗi), false để
 * server.mjs xử lý tiếp. opts: { secret, dir, onRevoke(id), now() }. Không có secret / dir → mọi yêu cầu 503.
 */
export function createFaceUpload(opts) {
  const secret = opts.secret || "";
  const dir = opts.dir || "";
  const now = opts.now || (() => Date.now());
  const L = { ...FACE, ...(opts.limits || {}) };
  /** nonce đã dùng → hạn (xoá dần) */
  const seen = new Map();
  /** uid → mốc các lần tải trong 24 giờ */
  const perUser = new Map();
  let used = 0;
  if (secret && dir) {
    mkdirSync(dir, { recursive: true });
    for (const f of readdirSync(dir)) {
      try {
        used += statSync(join(dir, f)).size;
      } catch {}
    }
  }

  const json = (res, code, body) => {
    res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
  };
  /** kiểm chữ ký + hạn + nonce (đánh dấu nonce đã dùng chỉ khi chữ ký đúng) → lỗi | null */
  function check(op, subject, h, sha = "") {
    const exp = Number(h["x-face-exp"]);
    const nonce = String(h["x-face-nonce"] || "");
    const sig = String(h["x-face-sig"] || "");
    const t = now();
    if (!Number.isFinite(exp) || !NONCE_RE.test(nonce) || !sig) return "bad";
    const want = Buffer.from(faceSign(secret, faceSigString(op, subject, exp, nonce, sha)));
    const got = Buffer.from(sig);
    if (got.length !== want.length || !timingSafeEqual(got, want)) return "sig";
    if (exp <= t || exp > t + L.EXP_MAX_MS) return "expired";
    for (const [k, e] of seen) if (e < t) seen.delete(k);
    if (seen.has(nonce)) return "replay";
    seen.set(nonce, exp);
    return null;
  }

  function readBody(req, max) {
    return new Promise((ok) => {
      const parts = [];
      let n = 0;
      let done = false;
      req.on("data", (c) => {
        if (done) return;
        n += c.length;
        if (n > max) {
          done = true;
          ok(null);
          req.resume();
          return;
        }
        parts.push(c);
      });
      req.on("end", () => !done && ((done = true), ok(Buffer.concat(parts))));
      req.on("error", () => !done && ((done = true), ok(null)));
    });
  }

  async function put(req, res) {
    const h = req.headers;
    const uid = String(h["x-face-uid"] || "");
    const sha = String(h["x-face-sha256"] || "").toLowerCase();
    if (!UID_RE.test(uid) || !SHA_RE.test(sha)) return json(res, 400, { ok: false, error: "bad" });
    const len = Number(h["content-length"] || 0);
    if (len > L.MAX_BYTES) return json(res, 413, { ok: false, error: "size" });
    const err = check("face-put", uid, h, sha);
    if (err) return json(res, err === "bad" ? 400 : 401, { ok: false, error: err });
    const body = await readBody(req, L.MAX_BYTES);
    if (!body) return json(res, 413, { ok: false, error: "size" });
    if (createHash("sha256").update(body).digest("hex") !== sha) return json(res, 400, { ok: false, error: "hash" });
    const ext = sniffImage(body);
    if (!ext) return json(res, 415, { ok: false, error: "type" });
    const t = now();
    const recent = (perUser.get(uid) || []).filter((x) => x > t - 24 * 3600 * 1000);
    if (recent.length >= L.PER_DAY) return json(res, 429, { ok: false, error: "rate" });
    if (used + body.length > L.DIR_MAX_BYTES) return json(res, 507, { ok: false, error: "full" });
    for (let i = 0; i < 4; i++) {
      const id = `${randomBytes(16).toString("base64url")}.${ext}`;
      try {
        writeFileSync(join(dir, id), body, { flag: "wx", mode: 0o644 });
      } catch (e) {
        if (e && e.code === "EEXIST") continue;
        return json(res, 500, { ok: false, error: "io" });
      }
      used += body.length;
      recent.push(t);
      perUser.set(uid, recent);
      return json(res, 200, { ok: true, id, type: CT[ext], bytes: body.length });
    }
    return json(res, 500, { ok: false, error: "io" });
  }

  function del(id, req, res) {
    const err = check("face-del", id, req.headers);
    if (err) return json(res, err === "bad" ? 400 : 401, { ok: false, error: err });
    opts.onRevoke?.(id);
    try {
      const p = join(dir, id);
      const sz = statSync(p).size;
      unlinkSync(p);
      used = Math.max(0, used - sz);
    } catch {
      return json(res, 200, { ok: true, gone: true });
    }
    return json(res, 200, { ok: true });
  }

  function revoke(id, req, res) {
    const err = check("face-revoke", id, req.headers);
    if (err) return json(res, err === "bad" ? 400 : 401, { ok: false, error: err });
    opts.onRevoke?.(id);
    return json(res, 200, { ok: true });
  }

  return function handle(req, res) {
    const path = (req.url || "").split("?")[0];
    if (path !== "/upload/face" && !path.startsWith("/upload/face/")) return false;
    if (!secret || !dir) {
      json(res, 503, { ok: false, error: "off" });
      return true;
    }
    if (path === "/upload/face") {
      if (req.method !== "PUT") json(res, 405, { ok: false, error: "method" });
      else put(req, res).catch(() => json(res, 500, { ok: false, error: "io" }));
      return true;
    }
    const m = /^\/upload\/face\/([^/]+?)(\/revoke)?$/.exec(path);
    const id = m && FACE_ID_RE.test(m[1]) ? m[1] : null;
    if (!id) json(res, 404, { ok: false, error: "id" });
    else if (!m[2] && req.method === "DELETE") del(id, req, res);
    else if (m[2] && req.method === "POST") revoke(id, req, res);
    else json(res, 405, { ok: false, error: "method" });
    return true;
  };
}
