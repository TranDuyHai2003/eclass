/**
 * E2E "Pháo Đài Pha Lê" (docs/ai-reviews/phao-dai/PLAN.md GĐ 1): chọn chủ đề → vào trận → bấm bệ (chuột thật trên canvas)
 * → xây / nâng cấp (thiếu Pha Lê) → trả lời câu hỏi (chấm ở máy chủ) → chạy đợt → tạm dừng → hết trận → chơi lại; bản điện thoại.
 * Cần server dev (móc window.__phaoDai chỉ có ngoài production).
 */
import { createRequire } from "module";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { openBrowser, sleep } from "./cdp.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(path.join(root, "package.json"));
require(path.join(root, "tests/setup/load-env.cjs")).loadEnv(path.join(root, ".env"));
const dbHost = (() => {
  try {
    return new URL(process.env.CUSTOM_DATABASE_URL || "").hostname;
  } catch {
    return "";
  }
})();
if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(dbHost)) {
  console.error(`Từ chối chạy: DB không phải local (${dbHost || "?"})`);
  process.exit(1);
}
const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = process.env.E2E_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), "phao-dai-shots-"));
fs.mkdirSync(SHOTS, { recursive: true });
const { PrismaClient } = require("@prisma/client");
const { encode } = await import(require.resolve("@auth/core/jwt"));
const prisma = new PrismaClient();
const TAG = "e2e-phao-dai-";

let failed = 0;
async function step(name, fn) {
  try {
    await fn();
    console.log(`✔ ${name}`);
  } catch (err) {
    failed++;
    console.log(`✖ ${name}\n    ${err.message}`);
  }
}
const expect = (c, m) => {
  if (!c) throw new Error(m);
};
const cleanup = () => prisma.user.deleteMany({ where: { email: { startsWith: TAG } } });

await cleanup();
const student = await prisma.user.create({ data: { email: `${TAG}hs@test.local`, name: `${TAG}Học sinh`, role: "STUDENT", isApproved: true } });
const token = await encode({ salt: "authjs.session-token", secret: process.env.AUTH_SECRET, token: { sub: student.id, role: student.role, isApproved: true }, maxAge: 3600 });

/** Chờ tới khi biểu thức JS trả về giá trị truthy */
async function until(b, expr, timeout = 20000, what = expr) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    // phần tử DOM không trả về được qua CDP (returnByValue) → đổi thành true
    const v = await b.ev(`try { const v = (${expr}); return v instanceof Element ? true : v; } catch { return null; }`);
    if (v) return v;
    await sleep(200);
  }
  throw new Error(`Hết giờ chờ: ${what}`);
}
const hud = (b) => b.ev("return window.__phaoDai.hud()");

/** Vào trận với chủ đề đã chọn (độ khó mặc định Vừa) */
async function enterGame(b, topic) {
  await b.goto("/games/phao-dai", /Vào trận/);
  if (topic) {
    await b.ev(`localStorage.removeItem("phao-dai:setup"); document.querySelector('[data-topic="${topic}"]').click(); return true;`);
    await sleep(300);
  }
  await b.click(/^Vào trận$/);
  await until(b, `window.__phaoDai && window.__phaoDai.padScreen(0)`, 30000, "cảnh 3D dựng xong");
  await sleep(800);
}

try {
  const b = await openBrowser({ baseUrl: BASE_URL, token, width: 1366, height: 768 });
  try {
    await step("Màn chọn: 17 chủ đề theo 3 lớp, 3 độ khó; không tràn khung", async () => {
      await b.goto("/games/phao-dai", /Pháo Đài Pha Lê/);
      expect((await b.ev(`return document.querySelectorAll("[data-topic]").length`)) === 17, "không đủ 17 chủ đề");
      const t = await b.text();
      for (const s of ["Lớp 10", "Lớp 11", "Lớp 12", "Dễ", "Vừa", "Khó", "Vào trận"]) expect(t.includes(s), `thiếu "${s}"`);
      const lp = await b.layoutProblems();
      expect(!lp.length, lp.join("; "));
      await b.screenshot(path.join(SHOTS, "1-menu.png"));
    });

    await step("Vào trận: HUD đủ (đợt 1/10, 130 vàng, 0 Pha Lê, 15 mạng), canvas WebGL vẽ được", async () => {
      await enterGame(b, "derivative");
      const h = await hud(b);
      expect(h.gold === 130 && h.crystals === 0 && h.lives === 15 && h.wave === 0 && h.phase === "build", JSON.stringify(h));
      expect(await b.waitText(/Đợt 1\/10/), "không thấy Đợt 1/10");
      expect(await b.waitText(/Bắt đầu đợt 1/), "không thấy nút Bắt đầu đợt 1");
      expect(await b.ev(`const c=document.querySelector("canvas"); return !!c && c.width > 300`), "không có canvas");
      await b.screenshot(path.join(SHOTS, "2-game.png"));
    });

    await step("Bấm chuột thật vào bệ → bảng Xây tháp → xây Pháo Đá (−60 vàng)", async () => {
      const p = await b.ev("return window.__phaoDai.padScreen(0)");
      await b.mouseClick(Math.round(p.x), Math.round(p.y));
      await until(b, `document.querySelector('[data-testid="phao-dai-panel"]')`, 5000, "bảng xây");
      await b.ev(`document.querySelector('[data-build="cannon"]').click(); return true;`);
      await sleep(500);
      const towers = await b.ev("return window.__phaoDai.towers()");
      expect(towers.length === 1 && towers[0].kind === "cannon" && towers[0].pad === 0, JSON.stringify(towers));
      expect((await hud(b)).gold === 70, "vàng không còn 70");
    });

    await step("Nâng cấp khi chưa có Pha Lê → báo cần Pha Lê, tháp vẫn cấp 1", async () => {
      const p = await b.ev("return window.__phaoDai.padScreen(0)");
      await b.mouseClick(Math.round(p.x), Math.round(p.y) - 10);
      await until(b, `document.querySelector('[data-action="upgrade"]')`, 5000, "nút nâng cấp");
      await b.ev(`document.querySelector('[data-action="upgrade"]').click(); return true;`);
      expect(await b.waitText(/Pha Lê — trả lời đúng/, 3000), "không báo cần Pha Lê");
      expect((await b.ev("return window.__phaoDai.towers()"))[0].level === 0, "tháp bị nâng cấp");
      await b.screenshot(path.join(SHOTS, "3-upgrade-panel.png"));
      await b.press("Escape");
    });

    await step("API câu hỏi: không lộ đáp án; chỉ lấy trong chủ đề đã chọn; vé giả bị từ chối", async () => {
      const r = await b.ev(`const r = await fetch("/api/phao-dai/question?topics=derivative"); return { status: r.status, body: await r.json() };`);
      expect(r.status === 200, `status ${r.status}`);
      expect(JSON.stringify(Object.keys(r.body).sort()) === JSON.stringify(["options", "stem", "token", "topic", "topicName"]), `khoá lạ: ${Object.keys(r.body)}`);
      expect(r.body.topic === "derivative" && r.body.options.length === 4, JSON.stringify(r.body));
      const bad = await b.ev(`const r = await fetch("/api/phao-dai/answer?token=abc.def&choice=0"); return r.status;`);
      expect(bad === 400, `vé giả → ${bad}`);
    });

    await step("Trả lời câu hỏi: trận tạm dừng; kết quả do máy chủ chấm; đúng +1 Pha Lê / sai phải chờ 5 giây", async () => {
      await b.ev(`document.querySelector('[data-testid="phao-dai-ask"]').click(); return true;`);
      await sleep(500);
      await until(b, `document.querySelector('[data-testid="phao-dai-stem"]')`, 10000, "đề câu hỏi");
      const t = await b.text();
      expect(/Đạo hàm/i.test(t), "câu hỏi không thuộc chủ đề Đạo hàm đã chọn");
      expect(await b.ev(`return !!document.querySelector('[data-testid="phao-dai-stem"] .katex')`), "công thức không hiện bằng KaTeX");
      await b.screenshot(path.join(SHOTS, "4-question.png"));
      await b.ev(`document.querySelector('[data-option="0"]').click(); return true;`);
      await until(b, `document.querySelector('[data-testid="phao-dai-verdict"]')`, 10000, "kết quả");
      const verdict = await b.ev(`return document.querySelector('[data-testid="phao-dai-verdict"]').innerText`);
      const h = await hud(b);
      if (/Chính xác/.test(verdict)) expect(h.crystals === 1, `đúng mà Pha Lê = ${h.crystals}`);
      else {
        expect(h.crystals === 0, `sai mà Pha Lê = ${h.crystals}`);
        expect(await b.waitText(/Câu tiếp \(chờ \ds\)/, 2000), "câu sai không phải chờ");
      }
      const stats = await b.ev("return window.__phaoDai.stats()");
      expect(stats.correct + stats.wrong === 1, JSON.stringify(stats));
      await b.screenshot(path.join(SHOTS, "5-verdict.png"));
      await b.click(/^Về trận$/);
      expect(!(await b.ev(`return !!document.querySelector('[data-testid="phao-dai-question"]')`)), "hộp câu hỏi chưa đóng");
    });

    await step("Bắt đầu đợt 1: quái ra, tháp bắn; ×2 và Tạm dừng hoạt động", async () => {
      await b.click(/Bắt đầu đợt 1|Đợt 1 ▶/);
      await sleep(4500);
      let h = await hud(b);
      expect(h.phase === "wave" && h.wave === 1, JSON.stringify(h));
      await b.screenshot(path.join(SHOTS, "6-wave.png"));
      await b.click(/^×1$/);
      await b.click(/^❚❚$/);
      expect(await b.waitText(/Tạm dừng/, 2000), "không có màn Tạm dừng");
      const left = (await hud(b)).left;
      await sleep(1500);
      expect((await hud(b)).left === left, "tạm dừng mà quái vẫn đi");
      await b.click(/^Tiếp tục$/);
      // chờ hết đợt 1 (×2)
      await until(b, `window.__phaoDai.hud().phase !== "wave"`, 60000, "hết đợt 1");
      h = await hud(b);
      const stats = await b.ev("return window.__phaoDai.stats()");
      expect(h.phase === "build" && stats.kills > 0, `${JSON.stringify(h)} ${JSON.stringify(stats)}`);
      expect(await b.waitText(/Qua đợt 1!/, 3000), "không mời trả lời giữa hai đợt");
    });

    await step("Hết trận → màn kết quả + kỷ lục lưu máy; Chơi lại → trận mới", async () => {
      await b.ev("window.__phaoDai.runToEnd(); return true;");
      await until(b, `document.querySelector('[data-testid="phao-dai-result"]')`, 10000, "màn kết quả");
      const t = await b.text();
      expect(/Pha Lê đã vỡ|Pháo đài đứng vững/.test(t), "không thấy kết quả");
      const best = await b.ev(`return JSON.parse(localStorage.getItem("phao-dai:best") || "{}")`);
      expect(best.normal && typeof best.normal.wave === "number", `kỷ lục: ${JSON.stringify(best)}`);
      await b.screenshot(path.join(SHOTS, "7-result.png"));
      await b.click(/^Chơi lại$/);
      await until(b, `window.__phaoDai && window.__phaoDai.hud().wave === 0 && window.__phaoDai.hud().gold === 130`, 15000, "trận mới");
      expect((await b.ev("return window.__phaoDai.towers()")).length === 0, "trận mới còn tháp cũ");
    });

    await step("Không lỗi JS trên trang", async () => {
      expect(!b.errors.length, b.errors.join(" | "));
    });
  } finally {
    await b.close();
  }

  await step("Điện thoại dọc 390×844: menu không tràn; 8 bệ đều nằm trong vùng chơi; bấm được bệ", async () => {
    const m = await openBrowser({ baseUrl: BASE_URL, token, width: 390, height: 844 });
    try {
      await m.goto("/games/phao-dai", /Vào trận/);
      const lp = await m.layoutProblems();
      expect(!lp.length, lp.join("; "));
      await m.screenshot(path.join(SHOTS, "8-mobile-menu.png"));
      await enterGame(m);
      for (let i = 0; i < 8; i++) {
        const p = await m.ev(`return window.__phaoDai.padScreen(${i})`);
        expect(p.x > 10 && p.x < 380 && p.y > 60 && p.y < 844 - 76, `bệ ${i} ngoài vùng chơi: ${JSON.stringify(p)}`);
      }
      const p = await m.ev("return window.__phaoDai.padScreen(3)");
      await m.mouseClick(Math.round(p.x), Math.round(p.y));
      await until(m, `document.querySelector('[data-testid="phao-dai-panel"]')`, 5000, "bảng xây trên điện thoại");
      await m.screenshot(path.join(SHOTS, "9-mobile-game.png"));
      expect(!m.errors.length, m.errors.join(" | "));
    } finally {
      await m.close();
    }
  });

  await step("Chưa đăng nhập → chuyển sang /login; API trả 401", async () => {
    const g = await openBrowser({ baseUrl: BASE_URL, width: 1000, height: 700 });
    try {
      await g.goto("/games/phao-dai");
      await sleep(1500);
      expect((await g.ev("return location.pathname")) === "/login", "không chuyển sang /login");
      const s = await g.ev(`return (await fetch("/api/phao-dai/question")).status`);
      expect(s === 401, `API → ${s}`);
    } finally {
      await g.close();
    }
  });
} finally {
  await cleanup();
  await prisma.$disconnect();
}
console.log(`\nẢnh: ${SHOTS}`);
if (failed) {
  console.log(`\n${failed} bước lỗi`);
  process.exit(1);
}
