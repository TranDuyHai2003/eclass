// Sinh lib/game/assetVersions.json: dấu phiên bản (8 ký tự md5) của mọi ảnh trong public/world/studio (tiệm quà, nhân vật).
// worldAsset() gắn "?v=<dấu>" khi tải từ kho CDN → Cloudflare / trình duyệt (cache 7 ngày) tự lấy bản mới khi
// file đổi nội dung mà giữ tên. Chạy lại mỗi lần đổi ảnh, TRƯỚC khi tải lên kho và push:  node scripts/world-asset-versions.mjs
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const BASE = join(process.cwd(), "public", "world");
const out = {};
(function walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (!name.endsWith(".md")) out[relative(BASE, p).split(sep).join("/")] = createHash("md5").update(readFileSync(p)).digest("hex").slice(0, 8);
  }
})(join(BASE, "studio"));
writeFileSync(join(process.cwd(), "lib", "game", "assetVersions.json"), JSON.stringify(out, null, 0).replace(/,"/g, ',\n"') + "\n");
console.log(Object.keys(out).length, "files");
