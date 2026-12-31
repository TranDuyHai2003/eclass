/**
 * E2E Thầy xem như học sinh (lib/student-view.ts): chọn em, thấy trang của em, mọi đường ghi bị chặn, thoát về trang thầy;
 * cookie còn sót lại không ảnh hưởng học sinh đăng nhập sau trên cùng máy.
 * Cần server đang chạy (BASE_URL) và DB local. Tự tạo, tự xoá hai tài khoản thử.
 */
import { createRequire } from "module";
import path from "path";
import { fileURLToPath } from "url";
import { openBrowser, sleep } from "./cdp.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(path.join(root, "package.json"));
require(path.join(root, "tests/setup/load-env.cjs")).loadEnv(path.join(root, ".env"));
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.CUSTOM_DATABASE_URL || "")) {
  console.error("Từ chối chạy: DB không phải local");
  process.exit(1);
}
const { PrismaClient } = require("@prisma/client");
const { encode } = await import("file:///" + require.resolve("@auth/core/jwt").replace(/\\/g, "/"));
const prisma = new PrismaClient();
const baseUrl = process.env.BASE_URL || "http://localhost:3000";
const TAG = "e2e-xem-hs-";
const COOKIE = "xem-nhu-hoc-sinh";
const wipe = () => prisma.user.deleteMany({ where: { email: { startsWith: TAG } } });
const make = (role, name) => prisma.user.create({ data: { email: `${TAG}${role}@test.local`, name, role, isApproved: true, studentType: "OFFLINE" } });
const token = (u) => encode({ salt: "authjs.session-token", secret: process.env.AUTH_SECRET, token: { sub: u.id, role: u.role, isApproved: true, name: u.name }, maxAge: 3600 });

let failed = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "✔" : "✘"} ${name}${ok ? "" : ` ${extra}`}`);
};
const waitFor = async (s, js) => {
  for (let i = 0; i < 80; i++) {
    if (await s.ev(`return !!(${js})`).catch(() => false)) return true;
    await sleep(250);
  }
  return false;
};
const BANNER = `document.querySelector('[data-testid="student-view-banner"]')`;
const post = (s, body, url = "/api/tests/submit") => s.ev(`const r = await fetch(${JSON.stringify(url)}, { method: 'POST', redirect: 'manual', ${body} }); return r.status`);

await wipe();
const teacher = await make("TEACHER", "Thầy Thử");
const student = await make("STUDENT", "Em Thử Xem");
const s = await openBrowser({ baseUrl, width: 1280, height: 800, token: await token(teacher) });
let h;
try {
  await s.goto("/teacher/xem-nhu-hoc-sinh", /./);
  check("trang chọn em có tên em vừa duyệt", await waitFor(s, `document.querySelector('button[name="em"][value="${student.id}"]')`));
  await s.ev(`document.querySelector('button[name="em"][value="${student.id}"]').click()`);
  check("bấm tên em: về trang chủ của em, có dải báo", await waitFor(s, `location.pathname === "/" && ${BANNER}?.innerText.includes("Em Thử Xem")`));
  check("API ghi bị chặn 403", (await post(s, `headers: { 'content-type': 'application/json' }, body: '{}'`)) === 403);
  await s.goto("/teacher/courses", /./);
  check("không vào được trang thầy khi đang xem", await waitFor(s, `location.pathname === "/" && ${BANNER}`));
  await s.ev(`document.querySelector('[data-testid="student-view-exit"]').click()`);
  check("thoát: về trang thầy, hết dải báo", await waitFor(s, `!${BANNER} && document.querySelector('[data-testid="student-view-open"]')`));

  h = await openBrowser({ baseUrl, width: 1280, height: 800, token: await token(student) });
  await h.goto("/courses", /./);
  await h.ev(`document.cookie = "${COOKIE}=${teacher.id}; path=/"; return 1`);
  await h.goto("/courses", /./);
  check("học sinh tự đặt cookie: không đổi thành người khác", !(await h.ev(`return !!${BANNER}`)));
  check("học sinh không bị chặn ghi vì cookie sót lại", (await post(h, `headers: { 'content-type': 'application/json' }, body: '{}'`)) !== 403);
} catch (e) {
  check("chạy hết các bước", false, String(e));
} finally {
  await s.close();
  await h?.close();
  await wipe();
  await prisma.$disconnect();
}
console.log(failed ? `HỎNG ${failed}` : "Đạt hết");
process.exit(failed ? 1 : 0);
