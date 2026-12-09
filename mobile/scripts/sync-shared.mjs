/**
 * Chép các file dùng chung của web (../shared/*.ts) vào src/shared để app đóng gói được độc lập (EAS build chỉ thấy thư mục mobile/).
 * `--check`: chỉ so sánh, lệch → thoát mã 1 (web có test tests/shared-sync.test.ts gọi cùng kiểm tra này).
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, "../../shared");
const dst = path.resolve(here, "../src/shared");
const check = process.argv.includes("--check");
const HEADER = "// FILE CHÉP TỰ ĐỘNG từ ../shared (web) — sửa ở web rồi chạy `npm run sync-shared`, không sửa tại đây.\n";
let diff = 0;
for (const f of fs.readdirSync(src).filter((n) => n.endsWith(".ts"))) {
  const want = HEADER + fs.readFileSync(path.join(src, f), "utf8");
  const out = path.join(dst, f);
  const have = fs.existsSync(out) ? fs.readFileSync(out, "utf8") : null;
  if (have === want) continue;
  diff++;
  if (check) console.error(`Lệch: shared/${f} ≠ mobile/src/shared/${f}`);
  else {
    fs.mkdirSync(dst, { recursive: true });
    fs.writeFileSync(out, want);
    console.log(`Đã chép ${f}`);
  }
}
if (check && diff) process.exit(1);
if (!diff) console.log(check ? "Khớp." : "Không có gì để chép.");
