// Sinh mã server realtime từ TypeScript dùng chung (bỏ kiểu TypeScript, gộp thành MỘT file vì Dockerfile realtime chỉ chép *.mjs):
//   realtime/vault.mjs ← lib/world/vault/*.ts   (Hầm Bổ đề)
//   realtime/forge.mjs ← lib/world/matrixForge.ts (Lò rèn Ma trận: kiểm + khai triển thông điệp "forge")
//   realtime/bossrelay.mjs ← lib/world/bossRelay.ts (boss / sự kiện Vùng Kỳ quan nhiều người: kiểm triệu hồi, chọn chủ trận)
//   realtime/chat.mjs ← lib/world/chatRules.ts (chat an toàn + ping: lọc, giới hạn tần suất, kiểm thông điệp, kênh Gần)
//   realtime/party.mjs ← lib/world/party.ts (tổ đội: mời / nhận / rời / mời ra, tối đa 4, giữ chỗ khi mất kết nối, hạt giống)
//   realtime/coopnet.mjs ← lib/world/coopNet.ts (dây tơ nhện "gr", mã thẻ mặt, luật kéo bạn "yank")
//   realtime/social.mjs ← lib/world/social/{rules,store,sqlite,service}.ts (bạn bè / chặn / nhắn riêng / online — realtime/friends.mjs)
//   realtime/farmnet.mjs ← lib/world/farm/farmNet.ts (Làng Bến Mây F2: gói vườn, tưới hộ, thư lá, đổi 1–1 — realtime/farm.mjs dùng)
//   realtime/factory.mjs ← lib/world/factory/*.ts (lõi mô phỏng nhà máy + lưới theo trang + màn + chấm + phòng co-op authoritative + AOI chiếu — CÙNG mã với Worker)
//   node scripts/gen-realtime.mjs          → ghi lại các file trên
//   node scripts/gen-realtime.mjs --check  → thoát 1 nếu file đang có đã cũ (tests/world/vaultSync.test.ts dùng)
// Quy ước cho lib/world/vault: chỉ import lẫn nhau bằng "./x" (named import), không import gì ngoài thư mục, không trùng tên
// khai báo cấp cao nhất giữa các file (script kiểm và báo lỗi). lib/world/matrixForge.ts: không import gì.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
/** thứ tự phụ thuộc */
const TARGETS = [
  { dir: "lib/world/vault", modules: ["geom", "konigsberg", "balance", "fourier", "threshold", "run"], out: "realtime/vault.mjs", from: "lib/world/vault/*.ts" },
  { dir: "lib/world", modules: ["matrixForge"], out: "realtime/forge.mjs", from: "lib/world/matrixForge.ts" },
  { dir: "lib/world", modules: ["bossRelay"], out: "realtime/bossrelay.mjs", from: "lib/world/bossRelay.ts" },
  { dir: "lib/world", modules: ["chatRules"], out: "realtime/chat.mjs", from: "lib/world/chatRules.ts" },
  { dir: "lib/world", modules: ["party"], out: "realtime/party.mjs", from: "lib/world/party.ts" },
  { dir: "lib/world", modules: ["coopNet"], out: "realtime/coopnet.mjs", from: "lib/world/coopNet.ts" },
  { dir: "lib/world/farm", modules: ["farmNet"], out: "realtime/farmnet.mjs", from: "lib/world/farm/farmNet.ts" },
  // bạn bè · online · nhắn riêng: luật + interface lưu trữ + bản SQLite (DB truyền vào) + nghiệp vụ — realtime/friends.mjs dùng
  { dir: "lib/world/social", modules: ["rules", "store", "sqlite", "service"], out: "realtime/social.mjs", from: "lib/world/social/*.ts" },
  // lõi nhà máy: thứ tự phụ thuộc giá trị (không vòng); `export { a, b }` tái xuất bị bỏ (tên đã khai báo trong gói);
  // khai báo một dòng TRÙNG HỆT giữa hai file (vd. `const per = …` ở levels.ts + levels2.ts) chỉ giữ bản đầu
  {
    dir: "lib/world/factory",
    modules: ["defs", "paged", "crossing", "ports", "power", "rs3", "rs4", "rs5", "inserter", "topo", "sim", "grading", "layoutKit", "solver", "levels", "levels3", "levels4", "levels5", "levels2", "canon", "aoi", "blueprint", "room"],
    out: "realtime/factory.mjs",
    from: "lib/world/factory/*.ts",
    dropReexports: true,
    dedupeIdentical: true,
  },
];

export function build(target = TARGETS[0]) {
  const parts = [];
  const seen = new Map();
  for (const m of target.modules) {
    const src = readFileSync(join(ROOT, ...target.dir.split("/"), `${m}.ts`), "utf8");
    let js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, removeComments: false }, fileName: `${m}.ts` }).outputText;
    for (const imp of js.match(/^import[\s\S]*?from\s+["'][^"']+["'];?[ \t]*$/gm) ?? []) {
      const from = /from\s+["']([^"']+)["']/.exec(imp)[1];
      if (!from.startsWith("./") || target.modules.length === 1) throw new Error(`${m}.ts: chỉ được import trong thư mục ${target.dir} (gặp "${from}")`);
      js = js.replace(imp, "");
    }
    js = js.replace(/^export \{\};?\s*$/gm, "");
    if (target.dropReexports) js = js.replace(/^export \{[^}]*\};?[ \t]*$/gm, "");
    for (const [line, name] of [...js.matchAll(/^(?:export )?(?:async )?(?:const|let|var|function\*?|class) ([A-Za-z_$][\w$]*).*$/gm)]) {
      if (seen.has(name)) {
        const [file, text] = seen.get(name);
        const bare = (s) => s.replace(/\s*\/\/[^"'`]*$/, "");
        if (target.dedupeIdentical && bare(text) === bare(line) && /;$/.test(bare(line))) {
          js = js.replace(line, `// (trùng hệt ${file}.ts) ${line.replace(/^export /, "")}`);
          continue;
        }
        throw new Error(`trùng tên cấp cao nhất "${name}" ở ${file}.ts và ${m}.ts`);
      }
      seen.set(name, [m, line]);
    }
    parts.push(`// ─────────── ${target.dir}/${m}.ts ───────────\n${js.trim()}\n`);
  }
  return `// AUTO-SINH từ ${target.from} bằng scripts/gen-realtime.mjs — ĐỪNG SỬA TAY (sửa file .ts rồi chạy lại script).\n${parts.join("\n")}`;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  let stale = false;
  for (const t of TARGETS) {
    const out = build(t);
    const file = join(ROOT, ...t.out.split("/"));
    if (process.argv.includes("--check")) {
      const cur = existsSync(file) ? readFileSync(file, "utf8").replace(/\r\n/g, "\n") : "";
      if (cur !== out) {
        console.error(`${t.out} đã cũ — chạy: node scripts/gen-realtime.mjs`);
        stale = true;
      } else console.log(`${t.out} khớp ${t.from}`);
    } else {
      // chỉ ghi khi nội dung đổi (giữ nguyên kiểu xuống dòng của file đang khớp)
      const cur = existsSync(file) ? readFileSync(file, "utf8").replace(/\r\n/g, "\n") : null;
      if (cur === out) console.log(`${t.out} đã khớp`);
      else {
        writeFileSync(file, out);
        console.log(`đã ghi ${file} (${out.length} byte)`);
      }
    }
  }
  if (stale) process.exit(1);
}
