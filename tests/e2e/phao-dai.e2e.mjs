/**
 * E2E "Pháo Đài Pha Lê" (docs/ai-reviews/phao-dai/PLAN.md GĐ 1 + 2): chọn chủ đề → vào trận → hướng dẫn 5 bước → bấm bệ
 * (chuột thật trên canvas) → xây / nâng cấp (thiếu Pha Lê) → trả lời câu hỏi (chấm ở máy chủ) → chạy đợt → kỹ năng (thiên
 * thạch bấm chỗ thả, đóng băng) → tắt tiếng / đồ hoạ Thấp → hết trận → chơi lại; bản đồ Cầu Dung Nham + câu ngân hàng; điện thoại.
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

/** Mở bảng chủ đề, bật một chủ đề rồi đóng */
async function pickTopic(b, topic) {
  await b.ev(`document.querySelector('[data-testid="phao-dai-topics"]').click(); return true;`);
  await until(b, `document.querySelector('[data-topic="${topic}"]')`, 5000, "bảng chủ đề");
  await b.ev(`const t = document.querySelector('[data-topic="${topic}"]'); if (t.getAttribute("aria-pressed") !== "true") t.click(); document.querySelector('[data-testid="phao-dai-topics-done"]').click(); return true;`);
  await sleep(150);
}

/** Vào trận với chủ đề / bản đồ đã chọn (độ khó mặc định Vừa); bỏ qua hướng dẫn nếu hiện */
async function enterGame(b, topic, map) {
  await b.goto("/games/phao-dai", /Vào trận/);
  if (topic || map) {
    await b.ev(`localStorage.removeItem("phao-dai:setup"); return true;`);
    await b.goto("/games/phao-dai", /Vào trận/);
    if (topic) await pickTopic(b, topic);
    if (map) await b.ev(`document.querySelector('[data-map="${map}"]').click(); return true;`);
    await sleep(300);
  }
  await b.click(/^Vào trận$/);
  await until(b, `window.__phaoDai && window.__phaoDai.padScreen(0)`, 30000, "cảnh 3D dựng xong");
  await sleep(800);
  if (await b.ev(`return !!document.querySelector('[data-testid="phao-dai-tutorial"]')`)) {
    await b.ev(`document.querySelector('[data-testid="phao-dai-tutorial-skip"]').click(); return true;`);
    await sleep(200);
  }
}

try {
  const b = await openBrowser({ baseUrl: BASE_URL, token, width: 1366, height: 768 });
  try {
    await step("Màn chọn: 3 bản đồ, 17 chủ đề sinh + 6 chủ đề ngân hàng mẫu, 3 độ khó; không tràn khung", async () => {
      await b.goto("/games/phao-dai", /Pháo Đài Pha Lê/);
      await b.ev(`localStorage.removeItem("phao-dai:settings"); localStorage.removeItem("phao-dai:setup"); return true;`);
      await b.goto("/games/phao-dai", /Pháo Đài Pha Lê/);
      expect((await b.ev(`return [...document.querySelectorAll("[data-map]")].map((x) => x.dataset.map).join()`)) === "valley,mist,lava", "thiếu bản đồ");
      expect(await b.ev(`return document.querySelector('[data-map="valley"]').getAttribute("aria-pressed") === "true"`), "mặc định không phải Thung Lũng");
      const t = await b.text();
      for (const s of ["Dễ", "Vừa", "Khó", "Vào trận", "Đèo Sương Mù", "Cầu Dung Nham", "Tất cả chủ đề"]) expect(t.includes(s), `thiếu "${s}"`);
      const thumbs = await b.ev(`return [...document.querySelectorAll("[data-map] img")].every((i) => i.complete && i.naturalWidth > 0)`);
      expect(thumbs, "ảnh bản đồ không tải được");
      await until(b, `document.querySelector('[data-testid="phao-dai-hero"][data-ready]')`, 60000, "cảnh 3D nền màn chọn");
      const lp = await b.layoutProblems();
      expect(!lp.length, lp.join("; "));
      await b.screenshot(path.join(SHOTS, "1-menu.png"));
      // bảng chủ đề: đủ chủ đề + ngân hàng mẫu, chọn xong thì tên hiện trên nút
      await b.ev(`document.querySelector('[data-testid="phao-dai-topics"]').click(); return true;`);
      await until(b, `document.querySelector("[data-topic]")`, 5000, "bảng chủ đề");
      expect((await b.ev(`return document.querySelectorAll("[data-topic]").length`)) === 23, "không đủ 23 chủ đề");
      expect((await b.ev(`return document.querySelectorAll('[data-testid="phao-dai-bank"] [data-topic^="bank-mau-"]').length`)) === 6, "thiếu mục ngân hàng câu");
      const t2 = await b.text();
      for (const s of ["Lớp 10", "Lớp 11", "Lớp 12", "Ngân hàng câu hỏi (mẫu)"]) expect(t2.includes(s), `thiếu "${s}"`);
      await b.screenshot(path.join(SHOTS, "1b-topics.png"));
      await b.ev(`document.querySelector('[data-testid="phao-dai-topics-done"]').click(); return true;`);
      // đổi bản đồ → cảnh nền đổi theo
      await b.ev(`document.querySelector('[data-map="lava"]').click(); return true;`);
      await until(b, `document.querySelector('[data-testid="phao-dai-hero"][data-ready]')`, 60000, "cảnh nền Cầu Dung Nham");
      await b.ev(`document.querySelector('[data-map="valley"]').click(); return true;`);
      // cài đặt
      await b.ev(`document.querySelector('[data-testid="phao-dai-options"]').click(); return true;`);
      await until(b, `document.querySelectorAll('[data-testid="phao-dai-quality"] [data-quality]').length === 4`, 5000, "4 mức đồ hoạ");
      await b.click(/^Đóng$/);
    });

    await step("Lần đầu vào trận: hướng dẫn 5 bước, đi hết → lưu đã xem", async () => {
      await pickTopic(b, "derivative");
      await b.click(/^Vào trận$/);
      await until(b, `document.querySelector('[data-testid="phao-dai-tutorial"]')`, 30000, "hướng dẫn");
      expect(await b.waitText(/Hướng dẫn 1\/5/), "không có bước 1/5");
      await b.screenshot(path.join(SHOTS, "2a-tutorial.png"));
      for (let i = 0; i < 4; i++) {
        await b.ev(`document.querySelector('[data-testid="phao-dai-tutorial-next"]').click(); return true;`);
        await sleep(150);
      }
      expect(await b.waitText(/Hướng dẫn 5\/5/), "không tới bước 5/5");
      expect(await b.waitText(/Mưa Thiên Thạch/), "bước 5 không nói kỹ năng");
      await b.click(/^Vào chơi!$/);
      expect(!(await b.ev(`return !!document.querySelector('[data-testid="phao-dai-tutorial"]')`)), "hướng dẫn chưa đóng");
      expect(await b.ev(`return JSON.parse(localStorage.getItem("phao-dai:settings")).tutorialDone === true`), "chưa lưu đã xem hướng dẫn");
    });

    await step("Vào trận: HUD đủ (đợt 1/10, 130 vàng, 0 Pha Lê, 15 mạng), canvas WebGL vẽ được", async () => {
      await enterGame(b, "derivative");
      expect(!(await b.ev(`return !!document.querySelector('[data-testid="phao-dai-tutorial"]')`)), "hướng dẫn hiện lại dù đã xem");
      expect((await b.ev("return window.__phaoDai.mapId()")) === "valley", "không phải Thung Lũng");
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

    await step("Camera: lăn chuột phóng to quanh con trỏ, kéo để dời (không chọn nhầm bệ), chạm đúp về khung cũ", async () => {
      await b.press("Escape");
      await sleep(300);
      const pads = async () => b.ev("return [0, 1].map((i) => window.__phaoDai.padScreen(i))");
      const dist = (q) => Math.hypot(q[0].x - q[1].x, q[0].y - q[1].y);
      const home = await pads();
      await b.ev(`const c = document.querySelector("canvas"); c.dispatchEvent(new WheelEvent("wheel", { deltaY: -400, clientX: 683, clientY: 420, bubbles: true, cancelable: true })); return true;`);
      await sleep(900);
      const zoomed = await pads();
      expect(dist(zoomed) > dist(home) * 1.4, `không phóng to: ${dist(home)} → ${dist(zoomed)}`);
      await b.mouseDrag(683, 420, 563, 380, 10);
      await sleep(300);
      const moved = await pads();
      const dx = moved[0].x - zoomed[0].x;
      const dy = moved[0].y - zoomed[0].y;
      expect(Math.abs(dx + 120) < 12 && Math.abs(dy + 40) < 12, `kéo không dời đúng: ${dx}, ${dy}`);
      expect(!(await b.ev(`return !!document.querySelector('[data-testid="phao-dai-panel"]')`)), "kéo mà lại mở bảng bệ");
      // chạm đúp: tạo sự kiện ngay trong trang (Chrome headless vẽ chậm, hai cú bấm qua CDP cách nhau tới 2 giây)
      await b.ev(`const c = document.querySelector("canvas");
        const o = { clientX: 400, clientY: 120, pointerId: 7, pointerType: "touch", isPrimary: true, bubbles: true };
        for (const t of ["pointerdown", "pointerup", "pointerdown", "pointerup"]) c.dispatchEvent(new PointerEvent(t, o));
        return true;`);
      await sleep(900);
      const back = await pads();
      expect(Math.abs(back[0].x - home[0].x) < 3 && Math.abs(back[0].y - home[0].y) < 3, `chạm đúp không về khung cũ: ${JSON.stringify([home[0], back[0]])}`);
      await b.press("Escape");
    });

    await step("Xoay góc nhìn: hai nút, phím mũi tên; xoay 180° mọi bệ vẫn trong khung và bấm được; đủ tám nấc thì về góc cũ", async () => {
      const angle = () => b.ev("return window.__phaoDai.viewAngle().az");
      const near = (x, y) => Math.abs(Math.atan2(Math.sin(x - y), Math.cos(x - y))) < 0.03;
      const turned = async (from, by, what) => {
        for (let i = 0; i < 50 && !near(await angle(), from + by); i++) await sleep(200);
        const now = await angle();
        expect(near(now, from + by), `${what}: góc ${from} → ${now}`);
      };
      const hit = (d) => b.ev(`const r = document.querySelectorAll('[data-testid="phao-dai-turn"] button')[${d}].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2];`);
      const home = await angle();
      const before = await b.ev("return window.__phaoDai.padScreen(0)");
      const [back, next] = [await hit(0), await hit(1)];
      await b.mouseClick(...next);
      for (let i = 0; i < 50 && near(await angle(), home); i++) await sleep(200);
      await sleep(1500);
      const now = await angle();
      expect(near(now, home + Math.PI / 4) || near(now, home - Math.PI / 4), `nút xoay không đổi góc nhìn 45°: ${home} → ${now}`);
      await b.mouseClick(...back);
      await turned(home, 0, "nút xoay ngược không về góc cũ");
      for (let i = 0; i < 4; i++) await b.press("ArrowRight");
      await turned(home, Math.PI, "bốn lần mũi tên phải");
      await sleep(600);
      const after = await b.ev("return window.__phaoDai.padScreen(0)");
      expect(Math.hypot(after.x - before.x, after.y - before.y) > 100, "xoay 180° mà bệ đứng yên");
      const size = await b.ev("return [innerWidth, innerHeight]");
      const n = await b.ev("return window.__phaoDai.pads()");
      for (let i = 0; i < n; i++) {
        const p = await b.ev(`return window.__phaoDai.padScreen(${i})`);
        expect(p.x > 10 && p.x < size[0] - 10 && p.y > 50 && p.y < size[1] - 60, `xoay 180°: bệ ${i} ra ngoài khung ${JSON.stringify(p)}`);
      }
      await b.screenshot(path.join(SHOTS, "3b-xoay-180.png"));
      const p = await b.ev("return window.__phaoDai.padScreen(2)");
      await b.mouseClick(Math.round(p.x), Math.round(p.y));
      await until(b, `document.querySelector('[data-testid="phao-dai-panel"]')`, 5000, "bảng xây khi đã xoay");
      await b.press("Escape");
      for (let i = 0; i < 4; i++) await b.press("ArrowRight");
      await turned(home, 0, "đủ tám nấc");
      await sleep(600);
    });

    await step("Toàn màn hình: nút bật / tắt, phím F, nhãn nút đổi theo", async () => {
      const full = (want, what) => until(b, `!!document.fullscreenElement === ${want}`, 5000, what);
      const at = await b.ev(`const r = document.querySelector('[data-testid="phao-dai-fullscreen"]')?.getBoundingClientRect(); return r ? [r.x + r.width / 2, r.y + r.height / 2] : null;`);
      expect(at, "không thấy nút toàn màn hình");
      await b.mouseClick(...at);
      await full(true, "bấm nút → toàn màn hình");
      await until(b, `document.querySelector('[data-testid="phao-dai-fullscreen"]').getAttribute("aria-label") === "Thoát toàn màn hình"`, 3000, "nhãn nút khi đang toàn màn hình");
      await b.press("f");
      await full(false, "phím F → thoát");
      await b.press("f");
      await full(true, "phím F → bật lại");
      await b.ev(`document.querySelector('[data-testid="phao-dai-fullscreen"]').click(); return 1`);
      await full(false, "bấm nút → thoát");
      await sleep(500);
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
      expect(/Đợt tới: 8 /.test(await b.ev(`return document.querySelector('[data-testid="phao-dai-next"]')?.getAttribute("aria-label") ?? ""`)), "không báo trước đàn quái đợt 1");
      await b.click(/Bắt đầu đợt 1|Đợt 1 ▶/);
      await sleep(4500);
      expect(!(await b.ev(`return !!document.querySelector('[data-testid="phao-dai-next"]')`)), "đang đánh mà bảng đợt tới còn che trận");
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

    await step("Kỹ năng: lúc xây không dùng được; Mưa Thiên Thạch bấm chỗ thả (−3 Pha Lê, hồi chiêu); Đóng Băng làm quái đứng im", async () => {
      await b.ev("window.__phaoDai.setCrystals(10); return true;");
      await b.ev(`document.querySelector('[data-testid="phao-dai-skill-freeze"]').click(); return true;`);
      expect(await b.waitText(/Chỉ dùng kỹ năng khi đợt quái/, 3000), "lúc xây không báo");
      await b.click(/Bắt đầu đợt 2|Đợt 2 ▶/);
      await until(b, `window.__phaoDai.enemies().length >= 3`, 20000, "quái đợt 2 ra");
      // Thiên thạch: bấm nút → dải "Chọn chỗ" → bấm chuột thật vào chỗ con quái đầu tiên
      await b.ev(`document.querySelector('[data-testid="phao-dai-skill-meteor"]').click(); return true;`);
      expect(await b.waitText(/Chọn chỗ trên bản đồ/, 3000), "không vào chế độ ngắm");
      const e = (await b.ev("return window.__phaoDai.enemies()"))[0];
      const p = await b.ev(`return window.__phaoDai.groundScreen(${e.x}, ${e.z})`);
      await b.mouseClick(Math.round(p.x), Math.round(p.y));
      await sleep(150);
      let h = await hud(b);
      expect(h.crystals === 7, `sau thiên thạch Pha Lê = ${h.crystals}`);
      expect(h.skillWait.meteor > 20, `hồi chiêu = ${h.skillWait.meteor}`);
      await sleep(1500);
      expect((await b.ev("return window.__phaoDai.meteors()")) === 0, "thiên thạch chưa rơi hết");
      await b.screenshot(path.join(SHOTS, "6a-meteor.png"));
      // Đóng Băng (phím E)
      await b.press("e");
      await sleep(200);
      h = await hud(b);
      expect(h.crystals === 5 && h.frozen, `sau đóng băng: ${JSON.stringify(h)}`);
      // quái đang có mặt lúc dùng thì đứng im (quái ra sau vẫn đi — đúng luật)
      const en = (await b.ev("return window.__phaoDai.enemies()")).filter((x) => x.frozen);
      expect(en.length >= 1, "không con nào bị đóng băng");
      await sleep(300);
      const after = await b.ev("return window.__phaoDai.enemies()");
      // đang ×2 và Chrome headless lúc nhanh lúc chậm: chỉ xét con VẪN còn băng ở lần đọc sau (băng liên tục từ lúc dùng)
      expect(after.some((a) => a.frozen && en.some((x) => x.id === a.id)), "băng tan quá sớm");
      for (const x of en) {
        const y = after.find((a) => a.id === x.id);
        expect(!y || !y.frozen || (Math.abs(y.x - x.x) < 1e-6 && Math.abs(y.z - x.z) < 1e-6), `quái ${x.id} bị đóng băng mà vẫn đi`);
      }
      expect(await b.ev(`return !!document.querySelector('[data-testid="phao-dai-frozen"]')`), "không có lớp phủ băng");
      await b.screenshot(path.join(SHOTS, "6b-freeze.png"));
      // dùng lại ngay → báo hồi chiêu
      await b.press("e");
      expect(await b.waitText(/hồi chiêu, còn \d+ giây/, 3000), "không báo hồi chiêu");
      await until(b, `window.__phaoDai.hud().phase !== "wave"`, 90000, "hết đợt 2");
    });

    await step("Tắt tiếng + đồ hoạ Thấp: lưu máy, cảnh vẫn vẽ", async () => {
      await b.ev(`document.querySelector('[data-testid="phao-dai-mute"]').click(); return true;`);
      await sleep(200);
      await b.click(/^❚❚$/);
      await b.ev(`document.querySelector('[data-quality="low"]').click(); return true;`);
      await sleep(300);
      const st = await b.ev(`return JSON.parse(localStorage.getItem("phao-dai:settings"))`);
      expect(st.muted === true && st.quality === "low", JSON.stringify(st));
      await b.click(/^Tiếp tục$/);
      await sleep(800);
      expect(await b.ev(`const c=document.querySelector("canvas"); return !!c && c.width > 300`), "mất canvas sau khi đổi đồ hoạ");
      await b.screenshot(path.join(SHOTS, "6c-low.png"));
      await b.click(/^❚❚$/);
      await b.ev(`document.querySelector('[data-quality="auto"]').click(); return true;`);
      await b.click(/^Tiếp tục$/);
    });

    await step("Nâng tháp lên cấp 3 (có Pha Lê); đợt 10: trùm ra mắt có thanh máu riêng, chạm để bỏ qua rồi trận chạy tiếp", async () => {
      await b.ev("window.__phaoDai.setGold(5000); window.__phaoDai.setCrystals(20); return true;");
      const p = await b.ev("return window.__phaoDai.padScreen(window.__phaoDai.towers()[0].pad)");
      await b.mouseClick(Math.round(p.x), Math.round(p.y));
      await until(b, `document.querySelector('[data-action="upgrade"]')`, 5000, "nút nâng cấp");
      for (const level of [1, 2]) {
        await b.ev(`document.querySelector('[data-action="upgrade"]').click(); return true;`);
        await until(b, `window.__phaoDai.towers()[0].level === ${level}`, 5000, `tháp cấp ${level + 1}`);
      }
      await sleep(400);
      await b.screenshot(path.join(SHOTS, "6d-tower-3.png"));
      await b.press("Escape");
      await until(b, `window.__phaoDai.hud().phase === "build"`, 60000, "giờ xây");
      await b.ev("window.__phaoDai.toBoss(); return true;");
      await until(b, `[...document.querySelectorAll("button")].some((x) => /Bắt đầu đợt 10/.test(x.textContent))`, 5000, "nút đợt 10");
      await b.click(/Bắt đầu đợt 10/);
      await until(b, `document.querySelector('[data-testid="phao-dai-boss-intro"]')`, 60000, "màn trùm xuất hiện");
      expect((await b.ev("return window.__phaoDai.cine()")) === "boss", "máy quay không lia vào trùm");
      expect(/Trùm xuất hiện/i.test(await b.text()), "thiếu tên trùm");
      await b.screenshot(path.join(SHOTS, "6e-boss.png"));
      await b.mouseClick(683, 380);
      await until(b, `window.__phaoDai.cine() === null && !document.querySelector('[data-testid="phao-dai-boss-intro"]')`, 3000, "bỏ qua đoạn lia máy");
      await until(b, `document.querySelector('[data-testid="phao-dai-boss"]')`, 3000, "thanh máu trùm");
      const at = () => b.ev(`return window.__phaoDai.enemies().find((e) => e.kind === "boar")`);
      const a = await at();
      await sleep(1500);
      const z = await at();
      expect(a && z && Math.hypot(a.x - z.x, a.z - z.z) > 0.1, "trùm không đi tiếp sau đoạn lia máy");
    });

    await step("Hết trận → màn kết quả + kỷ lục lưu máy; Chơi lại → trận mới", async () => {
      await b.ev("window.__phaoDai.runToEnd(); return true;");
      await until(b, `document.querySelector('[data-testid="phao-dai-result"]')`, 10000, "màn kết quả");
      const t = await b.text();
      expect(/Pha Lê đã vỡ|Pháo đài đứng vững/.test(t), "không thấy kết quả");
      const best = await b.ev(`return JSON.parse(localStorage.getItem("phao-dai:best2") || "{}")`);
      expect(best["valley:normal"] && typeof best["valley:normal"].wave === "number", `kỷ lục: ${JSON.stringify(best)}`);
      await b.screenshot(path.join(SHOTS, "7-result.png"));
      await b.click(/^Chơi lại$/);
      await until(b, `window.__phaoDai && window.__phaoDai.hud().wave === 0 && window.__phaoDai.hud().gold === 130`, 15000, "trận mới");
      expect((await b.ev("return window.__phaoDai.towers()")).length === 0, "trận mới còn tháp cũ");
    });

    await step("Cầu Dung Nham + câu ngân hàng mẫu (Oxyz): đúng bản đồ, câu có KaTeX, chấm ở máy chủ", async () => {
      await enterGame(b, "bank-mau-oxyz", "lava");
      expect((await b.ev("return window.__phaoDai.mapId()")) === "lava", "không phải bản đồ dung nham");
      expect((await b.ev(`return document.querySelector('[data-testid="phao-dai-game"]').dataset.map`)) === "lava", "data-map sai");
      expect((await b.ev("return window.__phaoDai.pads()")) === 12, "Cầu Dung Nham phải có 12 bệ");
      await b.screenshot(path.join(SHOTS, "8a-lava.png"));
      await b.ev(`document.querySelector('[data-testid="phao-dai-ask"]').click(); return true;`);
      await until(b, `document.querySelector('[data-testid="phao-dai-stem"]')`, 10000, "đề câu hỏi");
      expect(/Oxyz \(mẫu\)/.test(await b.text()), "không phải câu ngân hàng Oxyz");
      expect(await b.ev(`return !!document.querySelector('[data-testid="phao-dai-question"] .katex')`), "câu ngân hàng không hiện KaTeX");
      await b.screenshot(path.join(SHOTS, "8b-bank-question.png"));
      await b.ev(`document.querySelector('[data-option="2"]').click(); return true;`);
      await until(b, `document.querySelector('[data-testid="phao-dai-verdict"]')`, 10000, "kết quả");
      const stats = await b.ev("return window.__phaoDai.stats()");
      expect(stats.correct + stats.wrong === 1, JSON.stringify(stats));
      await b.click(/^Về trận$/);
    });

    await step("Sáu loại tháp: thẻ xây đủ ảnh, bấm phím 1–6 xây đúng loại; Trại Lính có lính ra đường; quái của bản đồ là Quỷ Lửa, Bọ Giáp", async () => {
      await b.ev("window.__phaoDai.setGold(9000); window.__phaoDai.setCrystals(50); return true;");
      const kinds = ["cannon", "tesla", "frost", "archer", "alchemy", "barracks"];
      for (let i = 0; i < kinds.length; i++) {
        const p = await b.ev(`return window.__phaoDai.padScreen(${i})`);
        await b.mouseClick(Math.round(p.x), Math.round(p.y));
        await until(b, `document.querySelectorAll("[data-build]").length === 6`, 5000, "sáu thẻ tháp");
        if (i === 0) {
          await until(b, `[...document.querySelectorAll("[data-build] img")].every((x) => x.complete && x.naturalWidth > 0)`, 10000, "ảnh thẻ tháp");
          await b.screenshot(path.join(SHOTS, "8c-build.png"));
        }
        await b.press(String(i + 1));
        await until(b, `window.__phaoDai.towers().length === ${i + 1}`, 5000, `xây ${kinds[i]} bằng phím ${i + 1}`);
        await b.press("Escape");
      }
      const built = await b.ev("return window.__phaoDai.towers().map((t) => t.kind).join()");
      expect(built === kinds.join(), built);
      expect((await b.ev("return window.__phaoDai.soldiers().length")) === 3, "trại không có ba lính");
      await b.ev("window.__phaoDai.toBoss(3); return true;");
      await until(b, `[...document.querySelectorAll("button")].some((x) => /Bắt đầu đợt 4|Đợt 4 ▶/.test(x.textContent))`, 5000, "nút đợt 4");
      await b.click(/Bắt đầu đợt 4|Đợt 4 ▶/);
      await until(b, `new Set(window.__phaoDai.enemies().map((e) => e.kind)).size >= 2`, 30000, "hai loại quái");
      const seen = await b.ev("return [...new Set(window.__phaoDai.enemies().map((e) => e.kind))].sort().join()");
      expect(seen === "beetle,imp", `quái lạ: ${seen}`);
      await sleep(1500);
      await b.screenshot(path.join(SHOTS, "8d-six-towers.png"));
    });

    await step("Máy yếu: mức Thấp vẽ cả trận đông quái dưới 100 lệnh vẽ", async () => {
      await b.click(/^❚❚$/);
      await b.ev(`document.querySelector('[data-quality="low"]').click(); return true;`);
      await b.click(/^Tiếp tục$/);
      await sleep(1500);
      const r = await b.ev("return window.__phaoDai.render()");
      expect(r && r.calls > 10 && r.calls < 100, JSON.stringify(r));
      await b.screenshot(path.join(SHOTS, "8e-low.png"));
    });

    await step("Mọi mô hình của game tải được (không còn file KayKit)", async () => {
      const files = fs.readdirSync(path.join(root, "public/games/phao-dai"), { recursive: true }).map(String).filter((f) => /\.(glb|webp)$/.test(f));
      expect(files.length > 70, `${files.length} file`);
      expect(!files.some((f) => /kaykit/.test(f)), "còn file KayKit");
      const bad = await b.ev(`const out = []; for (const f of ${JSON.stringify(files)}) { const r = await fetch("/games/phao-dai/" + f); if (r.status !== 200) out.push(f + " " + r.status); } return out;`);
      expect(!bad.length, bad.join("; "));
    });

    const has = (id) => `document.querySelector('[data-testid="${id}"]')`;
    const G = "window.__phaoDai.game()";
    const space = () => b.ev(`dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space" })); return 1`);
    /** Về giờ xây (dọn đợt đang dở), đặt đợt kế; không để lá Phước Lành chen ngang */
    const toWave = async (n) => {
      await b.ev(`const g = ${G}; g.enemies.length = 0; g.spawnQueue.length = 0; g.hurls.length = 0; g.offer = null; g.phase = "build"; window.__phaoDai.toBoss(${n}); window.__phaoDai.setGold(9000); window.__phaoDai.setCrystals(60); return 1`);
      await sleep(400);
    };
    const tapTower = async (i) => {
      const p = await b.ev(`return window.__phaoDai.padScreen(window.__phaoDai.towers()[${i}].pad)`);
      await b.mouseClick(Math.round(p.x), Math.round(p.y));
    };

    await step("Cấp 4: lên cấp 3 thì hiện hai hướng có ảnh; chọn một hướng trừ vàng và Pha Lê; chọn được mục tiêu ưu tiên", async () => {
      await toWave(4);
      await tapTower(0);
      for (const level of [1, 2]) {
        await until(b, `document.querySelector('[data-action="upgrade"]')`, 5000, "nút nâng cấp");
        await b.ev(`document.querySelector('[data-action="upgrade"]').click(); return 1`);
        await until(b, `window.__phaoDai.towers()[0].level === ${level}`, 5000, `cấp ${level + 1}`);
      }
      await until(b, `document.querySelectorAll("[data-branch]").length === 2`, 5000, "hai hướng cấp 4");
      await until(b, `[...document.querySelectorAll("[data-branch] img")].every((x) => x.complete && x.naturalWidth > 0)`, 10000, "ảnh hai hướng");
      await b.screenshot(path.join(SHOTS, "11-branches.png"));
      const before = await hud(b);
      await b.ev(`document.querySelector('[data-branch="0"]').click(); return 1`);
      await until(b, `window.__phaoDai.towers()[0].branch === 0`, 5000, "lên cấp 4");
      const after = await hud(b);
      expect(before.gold - after.gold === 90 && before.crystals - after.crystals === 3, JSON.stringify([before, after]));
      expect(!(await b.ev(`return !!document.querySelector("[data-branch]")`)), "đã cấp 4 mà còn mời chọn hướng");
      await b.ev(`document.querySelector('[data-focus="strong"]').click(); return 1`);
      expect((await b.ev(`return ${G}.towers[0].focus`)) === "strong", "không đổi được mục tiêu");
      await sleep(600);
      await b.screenshot(path.join(SHOTS, "11a-level-4.png"));
      await b.press("Escape");
    });

    await step("Phước Lành sau đợt 3: ba lá có tranh, lá ba khoá tới khi đúng đủ câu; chọn lá thì trận đi tiếp", async () => {
      await toWave(2);
      await space();
      await until(b, "window.__phaoDai.hud().wave === 3 && window.__phaoDai.enemies().length > 0", 20000, "đợt 3 ra quái");
      // đợt này dài: dọn quái cho hết đợt luôn (phần đánh đã kiểm ở các bước trên)
      await b.ev(`const g = ${G}; g.spawnQueue.length = 0; g.enemies.length = 0; return 1`);
      await until(b, has("phao-dai-perks"), 10000, "màn Phước Lành");
      await until(b, `[...document.querySelectorAll('[data-testid="phao-dai-perks"] img')].every((x) => x.complete && x.naturalWidth > 0)`, 10000, "tranh trên lá");
      const cards = await b.ev(`return [...document.querySelectorAll("[data-perk]")].map((x) => ({ id: x.dataset.perk, locked: x.dataset.locked }))`);
      expect(cards.length === 3 && new Set(cards.map((c) => c.id)).size === 3 && cards[2].locked === "true", JSON.stringify(cards));
      expect(await b.ev(`const d = ${has("phao-dai-perks")}; return getComputedStyle(d).overflowX === "hidden"`), "màn Phước Lành có thanh cuộn ngang");
      await b.screenshot(path.join(SHOTS, "12-perks.png"));
      await space();
      await sleep(300);
      expect((await hud(b)).phase === "build", "chưa chọn lá mà đợt sau đã chạy");
      await b.ev(`document.querySelector("[data-perk]").click(); return 1`);
      await until(b, `!${has("phao-dai-perks")}`, 5000, "đóng màn Phước Lành");
      expect((await b.ev(`return ${G}.perks.join()`)) === cards[0].id, "không nhận đúng lá đã chọn");
    });

    await step("Gọi đợt sau sớm: hiện nút khi quái đã ra hết, bấm thì được vàng và hai đợt chạy chồng", async () => {
      await toWave(3);
      await space();
      await until(b, has("phao-dai-early"), 60000, "nút gọi sớm");
      const r = await b.ev(`const g = ${G}; const a = [g.wave, g.gold]; ${has("phao-dai-early")}.click(); return [...a, g.wave, g.gold]`);
      expect(r[2] === r[0] + 1 && r[3] > r[1], JSON.stringify(r));
    });

    await step("Trùm dùng chiêu: có báo trước; tháp bị choáng thì chạm vào là tỉnh", async () => {
      await toWave(9);
      await space();
      await until(b, has("phao-dai-boss-intro"), 60000, "trùm ra mắt");
      await b.mouseClick(683, 380);
      await until(b, has("phao-dai-warn"), 60000, "báo chiêu trùm");
      await b.screenshot(path.join(SHOTS, "13-boss-skill.png"));
      const box = (id) => b.ev(`const r = ${has(id)}.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }`);
      const [bar, warn] = [await box("phao-dai-boss"), await box("phao-dai-warn")];
      expect(warn.top >= bar.bottom - 1, `báo chiêu đè thanh máu: ${JSON.stringify([bar, warn])}`);
      await b.ev(`const g = ${G}; g.towers[1].stunUntil = g.t + 60; return 1`);
      await tapTower(1);
      await until(b, "!window.__phaoDai.towers()[1].stunned", 3000, "chạm tháp choáng mà không tỉnh");
      expect(!(await b.ev(`return !!${has("phao-dai-panel")}`)), "cứu tháp mà lại mở bảng nâng cấp");
    });

    await step("Thắng trùm → đánh tiếp Vô Tận: giữ tháp, sang đợt 11, thua thì ghi kỷ lục riêng", async () => {
      await b.ev(`const g = ${G}; for (const e of g.enemies) e.hp = Math.min(e.hp, 1); return 1`);
      await until(b, has("phao-dai-endless"), 90000, "nút đánh tiếp Vô Tận");
      await b.ev(`${has("phao-dai-endless")}.click(); return 1`);
      await until(b, `window.__phaoDai.hud().endless && !${has("phao-dai-result")}`, 5000, "vào Vô Tận");
      expect((await b.ev("return window.__phaoDai.towers().length")) === 6, "mất tháp khi vào Vô Tận");
      expect(/Vô Tận/.test(await b.ev(`return ${has("phao-dai-wave")}.innerText`)), "ô đợt không ghi Vô Tận");
      await space();
      await until(b, "window.__phaoDai.hud().wave === 11 && window.__phaoDai.enemies().length > 0", 20000, "đợt 11");
      await b.screenshot(path.join(SHOTS, "14-endless.png"));
      await b.ev(`${G}.lives = 1; ${G}.towers.length = 0; window.__phaoDai.sync(); return 1`);
      await until(b, has("phao-dai-result"), 120000, "thua ở Vô Tận");
      expect(/Trụ tới đợt 11/.test(await b.text()), "màn kết quả Vô Tận sai chữ");
      const rec = await b.ev(`return Object.entries(localStorage).filter(([k]) => /endless/.test(k)).map(([, v]) => v).join()`);
      expect(/11/.test(rec), `kỷ lục Vô Tận: ${rec}`);
    });

    await step("Không lỗi JS trên trang", async () => {
      expect(!b.errors.length, b.errors.join(" | "));
    });
  } finally {
    await b.close();
  }

  await step("Điện thoại dọc 390×844: menu không tràn; mọi bệ nằm trong vùng chơi, không bị cột kỹ năng che; bấm được bệ", async () => {
    const m = await openBrowser({ baseUrl: BASE_URL, token, width: 390, height: 844 });
    try {
      await m.goto("/games/phao-dai", /Vào trận/);
      const lp = await m.layoutProblems();
      expect(!lp.length, lp.join("; "));
      const go = await m.ev(`const r = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Vào trận").getBoundingClientRect(); return { bottom: r.bottom, h: innerHeight };`);
      expect(go.bottom <= go.h, `nút Vào trận phải cuộn mới thấy: ${JSON.stringify(go)}`);
      await m.screenshot(path.join(SHOTS, "8-mobile-menu.png"));
      await enterGame(m);
      // thanh trên không tràn (nút Tạm dừng nằm trọn trong màn hình)
      const pr = await m.ev(`const r = document.querySelector('[aria-label="Tạm dừng"]').getBoundingClientRect(); return { right: r.right, w: innerWidth };`);
      expect(pr.right <= pr.w, `nút Tạm dừng tràn ra ngoài: ${JSON.stringify(pr)}`);
      // giàu nhất có thể gặp + Vô Tận: thanh trên vẫn vừa
      await m.ev(`const g = window.__phaoDai.game(); g.endless = true; g.wave = 24; window.__phaoDai.setGold(4888); window.__phaoDai.setCrystals(88); return 1`);
      await sleep(900);
      const wide = await m.ev(`const r = document.querySelector('[aria-label="Tạm dừng"]').getBoundingClientRect(); return { right: r.right, w: innerWidth };`);
      expect(wide.right <= wide.w - 2, `vàng 4 chữ số thì thanh trên tràn: ${JSON.stringify(wide)}`);
      await m.screenshot(path.join(SHOTS, "9a-mobile-rich.png"));
      await m.ev(`const g = window.__phaoDai.game(); g.endless = false; g.wave = 0; return 1`);
      const n = await m.ev("return window.__phaoDai.pads()");
      const col = await m.ev(`const r = document.querySelector('[data-testid="phao-dai-skills"]').getBoundingClientRect(); return { left: r.left, top: r.top, bottom: r.bottom };`);
      for (let i = 0; i < n; i++) {
        const p = await m.ev(`return window.__phaoDai.padScreen(${i})`);
        expect(p.x > 10 && p.x < 380 && p.y > 60 && p.y < 844 - 76, `bệ ${i} ngoài vùng chơi: ${JSON.stringify(p)}`);
        expect(!(p.x > col.left - 4 && p.y > col.top - 4 && p.y < col.bottom + 4), `bệ ${i} bị cột kỹ năng che: ${JSON.stringify(p)} ${JSON.stringify(col)}`);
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

  await step("Điện thoại ngang 844×390: nút Vào trận thấy ngay, menu không tràn", async () => {
    const m = await openBrowser({ baseUrl: BASE_URL, token, width: 844, height: 390 });
    try {
      await m.goto("/games/phao-dai", /Vào trận/);
      const lp = await m.layoutProblems();
      expect(!lp.length, lp.join("; "));
      const go = await m.ev(`const r = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Vào trận").getBoundingClientRect(); return { bottom: r.bottom, h: innerHeight };`);
      expect(go.bottom <= go.h, `nút Vào trận phải cuộn mới thấy: ${JSON.stringify(go)}`);
      await m.screenshot(path.join(SHOTS, "10-landscape-menu.png"));
      await enterGame(m);
      // chưa chọn lá mà bấm đánh tiếp thì màn chọn phải mở ra
      await m.ev(`const g = window.__phaoDai.game(); g.offer = ["powder", "interest", "range"]; return 1`);
      await m.click(/Bắt đầu đợt 1/);
      await until(m, `document.querySelector('[data-testid="phao-dai-perks"]')`, 5000, "Phước Lành cầm ngang");
      const inside = (sel) => m.ev(`return [...document.querySelectorAll('${sel}')].every((x) => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })`);
      expect(await inside("[data-perk]"), "lá Phước Lành tràn khung khi cầm ngang");
      await m.ev(`const g = window.__phaoDai.game(); g.offer = null; g.perks = ["powder", "interest", "range"]; g.phase = "won"; g.events.push({ type: "won" }); return 1`);
      await until(m, `document.querySelector('[data-testid="phao-dai-endless"]')`, 5000, "kết quả cầm ngang");
      await sleep(700);
      expect(await inside('[data-testid="phao-dai-result"] button'), "nút màn kết quả tràn khung khi cầm ngang");
      expect(await inside('[data-testid="phao-dai-result"] .pd-panel'), "bảng kết quả bị cắt mép khi cầm ngang");
      await m.screenshot(path.join(SHOTS, "10a-landscape-result.png"));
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
