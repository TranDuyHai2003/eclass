/**
 * Chụp màn hình Trợ lý AI (máy tính + điện thoại) để rà giao diện. Cần dữ liệu thử: scripts/ai-demo.ts.
 *   BASE_URL=http://localhost:3000 OUT=/tmp/ai-shots node tests/tools/ai-shots.mjs
 */
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { openBrowser, sleep } from "../e2e/cdp.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(path.join(root, "package.json"));
require(path.join(root, "tests/setup/load-env.cjs")).loadEnv(path.join(root, ".env"));
const { PrismaClient } = require("@prisma/client");
const { encode } = await import(require.resolve("@auth/core/jwt"));
const prisma = new PrismaClient();
const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const OUT = process.env.OUT || "/tmp/ai-shots";
fs.mkdirSync(OUT, { recursive: true });

const student = await prisma.user.findUnique({ where: { email: "hs.ai.demo@test.local" } });
const teacher = await prisma.user.findUnique({ where: { email: "gv.ai.demo@test.local" } });
if (!student || !teacher) throw new Error("Chưa có dữ liệu thử — chạy scripts/ai-demo.ts trước");
const course = await prisma.course.findFirst({ where: { title: { startsWith: "[AI demo]" } }, include: { chapters: { orderBy: { position: "asc" }, include: { lessons: { orderBy: { position: "asc" }, include: { test: true } } } } } });
const l1 = course.chapters[0].lessons[0];
const tok = (u) => encode({ salt: "authjs.session-token", secret: process.env.AUTH_SECRET, token: { sub: u.id, email: u.email, name: u.name, role: u.role, isApproved: true, studentType: "OFFLINE" }, maxAge: 3600 });
const only = (process.env.ONLY || "").split(",").filter(Boolean);
const want = (n) => !only.length || only.some((o) => n.includes(o));

async function studentFlow(w, h, tag) {
  const b = await openBrowser({ baseUrl: BASE_URL, token: await tok(student), width: w, height: h });
  const shot = async (name) => {
    await sleep(600);
    await b.screenshot(path.join(OUT, `${tag}-${name}.png`));
    console.log(`  ${tag}-${name}.png`);
  };
  const click = async (sel) => {
    const r = await b.ev(`const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect(); return [r.x+r.width/2, r.y+r.height/2]`);
    if (!r) throw new Error(`không thấy ${sel}`);
    await b.mouseClick(r[0], r[1]);
  };
  const waitFor = async (sel, ms = 15000) => {
    for (let i = 0; i < ms / 250; i++) {
      if (await b.ev(`return !!document.querySelector(${JSON.stringify(sel)})`)) return true;
      await sleep(250);
    }
    return false;
  };
  try {
    if (want("home")) {
      await b.goto("/", /./);
      await waitFor('[data-testid="ask-ai-fab"]');
      await shot("1-home-fab");
      await click('[data-testid="ask-ai-fab"]');
      await waitFor('[data-testid="ask-ai-panel"]');
      await shot("2-panel-empty");
      await b.ev(`const t=document.querySelector('[data-testid="ai-input"]'); const set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set; set.call(t,'Tìm m để hàm số y = x^4 - 2mx^2 + 1 có 3 cực trị'); t.dispatchEvent(new Event('input',{bubbles:true}));`);
      await click('[data-testid="ai-send"]');
      await waitFor('[data-testid="ai-result"]');
      await shot("3-panel-result");
    }
    if (want("watch")) {
      await b.goto(`/watch/${l1.id}`, /./);
      await waitFor('[data-testid="ask-ai-fab"]');
      await shot("4-watch");
    }
    if (want("quiz")) {
      await b.goto(`/watch/${l1.id}/quiz`, /./);
      await waitFor('[data-testid="ask-video-btn"]', 20000);
      await shot("5-quiz");
      await click('[data-testid="ask-video-btn"]');
      await waitFor('[data-testid="ai-result"]');
      await shot("6-quiz-map-panel");
      await click('[data-testid="ai-video-card"]');
      await sleep(2500);
      await shot("7-quiz-after-card");
    }
  } finally {
    await b.close();
  }
}
async function teacherFlow(w, h, tag) {
  const b = await openBrowser({ baseUrl: BASE_URL, token: await tok(teacher), width: w, height: h });
  try {
    await b.goto("/teacher/ai-stats?days=30", /Trợ lý AI/);
    await sleep(800);
    await b.screenshot(path.join(OUT, `${tag}-8-stats.png`), { fullPage: true });
    console.log(`  ${tag}-8-stats.png`);
  } finally {
    await b.close();
  }
}
try {
  await studentFlow(1366, 900, "pc");
  await studentFlow(390, 844, "mb");
  if (want("stats")) {
    await teacherFlow(1366, 900, "pc");
    await teacherFlow(390, 844, "mb");
  }
} finally {
  await prisma.$disconnect();
}
console.log(`Ảnh: ${OUT}`);
