/**
 * E2E "Nộp lại bài chữa (Tự luận)" ở cột Nội dung khoá học (/watch/[lessonId]) — 18/12/2026.
 *
 * Chọn ảnh → hiện ngay mỗi ảnh một dòng + ảnh xem trước nhúng sẵn trong JPEG (EXIF), nén + tải lên trong nền
 * (tối đa 3 ảnh tải cùng lúc), ảnh lỗi có Thử lại, đang tải thì chưa Nộp bài được, Nộp bài lưu đủ ảnh vào DB.
 * Ảnh thử (12MP, có / không có ảnh nhỏ nhúng) tạo ngay trong trình duyệt; PUT /api/upload/proxy bị chặn trong trình duyệt
 * và trả URL giả (chậm 1,5s, lần thứ 2 trả lỗi 500) → không ghi gì vào kho ảnh B2.
 *
 * Cần server đang chạy (BASE_URL, mặc định http://localhost:3000) và DB local. Tự tạo/xoá khoá học + học sinh thử.
 */
import { createRequire } from "module";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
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
const { PrismaClient } = require("@prisma/client");
const { encode } = await import(pathToFileURL(require.resolve("@auth/core/jwt")).href);
const prisma = new PrismaClient();
const TAG = "e2e-hwup-";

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

async function cleanup() {
  await prisma.course.deleteMany({ where: { title: { startsWith: TAG } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: TAG } } });
}
await cleanup();
const teacher = await prisma.user.create({ data: { email: `${TAG}gv@test.local`, name: `${TAG}Thầy`, role: "TEACHER", isApproved: true } });
const student = await prisma.user.create({ data: { email: `${TAG}hs@test.local`, name: `${TAG}Học sinh`, role: "STUDENT", isApproved: true } });
const course = await prisma.course.create({
  data: {
    title: `${TAG}Khoá`,
    userId: teacher.id,
    isPublished: true,
    chapters: { create: [{ title: "Chương 1", position: 0, isPublished: true, lessons: { create: [{ title: "Đề số 02", position: 0, isPublished: true, type: "DOCUMENT", hasHomework: true }] } }] },
  },
  include: { chapters: { include: { lessons: true } } },
});
const lesson = course.chapters[0].lessons[0];
const token = await encode({ salt: "authjs.session-token", secret: process.env.AUTH_SECRET, token: { sub: student.id, role: "STUDENT", isApproved: true }, maxAge: 3600 });

/** Tạo ảnh 4000×3000 trong trang (3 ảnh có ảnh nhỏ EXIF, 1 ảnh không) rồi đưa vào ô chọn tệp như học sinh chọn */
const PICK_FILES = `
  const jpeg = (c, q) => new Promise((r) => c.toBlob(r, "image/jpeg", q));
  const draw = (w, h, seed) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); let s = seed;
    for (let i = 0; i < 3000; i++) { s = (s * 16807) % 2147483647; x.strokeStyle = "#" + (s % 0xffffff).toString(16).padStart(6, "0");
      x.lineWidth = 3; x.beginPath(); x.moveTo(s % w, (s >> 3) % h); x.lineTo((s >> 5) % w, (s >> 7) % h); x.stroke(); }
    return c; };
  const withExifThumb = async (big, small) => {
    const b = new Uint8Array(await big.arrayBuffer()), t = new Uint8Array(await small.arrayBuffer());
    const tiff = []; const u16 = (n) => [n & 255, n >> 8]; const u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24];
    const ifd1 = 8 + 2 + 12 + 4, at = ifd1 + 2 + 24 + 4;
    tiff.push(0x49, 0x49, ...u16(42), ...u32(8), ...u16(1), ...u16(0x0112), ...u16(3), ...u32(1), ...u16(1), 0, 0, ...u32(ifd1));
    tiff.push(...u16(2), ...u16(0x0201), ...u16(4), ...u32(1), ...u32(at), ...u16(0x0202), ...u16(4), ...u32(1), ...u32(t.length), ...u32(0), ...t);
    const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
    return new Blob([b.slice(0, 2), new Uint8Array([0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255, ...exif]), b.slice(2)], { type: "image/jpeg" });
  };
  const dt = new DataTransfer();
  for (let i = 1; i <= 4; i++) {
    const big = draw(4000, 3000, i * 7919);
    const blob = await jpeg(big, 0.92);
    const small = document.createElement("canvas"); small.width = 160; small.height = 120; small.getContext("2d").drawImage(big, 0, 0, 160, 120);
    const file = i <= 3 ? await withExifThumb(blob, await jpeg(small, 0.7)) : blob;
    dt.items.add(new File([file], "anh" + i + ".jpg", { type: "image/jpeg" }));
    big.width = 0; small.width = 0;
  }
  const sizes = [...dt.files].map((f) => f.size); // trang xoá ô chọn tệp sau khi nhận → đếm trước
  const input = document.querySelector('input[type=file][multiple]');
  window.__picked = performance.now();
  input.files = dt.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  return sizes;
`;

const b = await openBrowser({ baseUrl: BASE_URL, token, width: 390, height: 844 });
let uploads = 0;
let inFlight = 0;
let peak = 0;
b.on("Fetch.requestPaused", async (p) => {
  const n = ++uploads;
  inFlight++;
  peak = Math.max(peak, inFlight);
  await sleep(1500);
  inFlight--;
  const fail = n === 2;
  const body = fail ? "Lỗi thử nghiệm" : JSON.stringify({ publicUrl: `https://cdn.teacherduc.me/images/e2ehwupAAAAAAAAAAAAA${n % 10}-homework-anh${n}.jpg` });
  await b.send("Fetch.fulfillRequest", {
    requestId: p.requestId,
    responseCode: fail ? 500 : 200,
    responseHeaders: [{ name: "Content-Type", value: fail ? "text/plain; charset=utf-8" : "application/json" }],
    body: Buffer.from(body).toString("base64"),
  });
});
const rows = () =>
  b.ev(`return [...document.querySelectorAll('[data-testid=hw-upload-row]')].map((r) => { const im = r.querySelector('img');
    return { status: r.dataset.status, text: r.innerText.replace(/\\n/g, ' '), thumb: !!(im && im.complete && im.naturalWidth > 0) }; })`);
const attachedCount = () => b.ev(`return (document.body.innerText.match(/Mới thêm/g) || []).length`);

try {
  await b.send("Fetch.enable", { patterns: [{ urlPattern: "*api/upload/proxy*", requestStage: "Request" }] });

  await step("Mở khung Nộp lại bài chữa trên điện thoại", async () => {
    await b.goto(`/watch/${lesson.id}`, /Đề số 02/);
    await b.ev(`const t = [...document.querySelectorAll('button')].find((x) => /^Nội dung/.test(x.innerText.trim())); t && t.click(); return 1`);
    await sleep(400);
    await b.ev(`const c = [...document.querySelectorAll('[data-panel="curriculum"] button')].find((x) => /Chương 1/.test(x.innerText)); c && c.click(); return 1`);
    await sleep(500);
    const ok = await b.ev(`const x = [...document.querySelectorAll('button')].find((y) => /Nộp bài chữa/.test(y.innerText)); if (!x) return false; x.click(); return true`);
    expect(ok, "không thấy nút Nộp lại bài chữa");
    await sleep(400);
    expect(await b.ev(`return !!document.querySelector('input[type=file][multiple]')`), "không có ô chọn tệp");
  });

  await step("Chọn 4 ảnh 12MP → hiện ngay 4 dòng, 3 ảnh có ảnh xem trước nhúng sẵn trong < 1,5s", async () => {
    const sizes = await b.ev(PICK_FILES);
    expect(sizes?.length === 4, "không tạo được ảnh thử");
    let r = [];
    for (let i = 0; i < 30; i++) {
      r = await rows();
      if (r.length === 4 && r.filter((x) => x.thumb).length >= 3) break;
      await sleep(50);
    }
    const ms = await b.ev(`return Math.round(performance.now() - window.__picked)`);
    expect(r.length === 4, `số dòng ${r.length}`);
    expect(r.filter((x) => x.thumb).length >= 3, `ảnh xem trước: ${JSON.stringify(r)}`);
    expect(ms < 1500, `ảnh xem trước hiện sau ${ms}ms`);
    expect(r.some((x) => /Đang nén|Đang tải/.test(x.text)), "không hiện trạng thái đang xử lý");
    expect(await b.ev(`return [...document.querySelectorAll('button')].find((x) => /^Nộp bài$/.test(x.innerText.trim()))?.disabled`), "đang tải mà vẫn bấm được Nộp bài");
  });

  await step("Nén + tải trong nền: 3 ảnh xong, ảnh lỗi hiện lý do + Thử lại; tối đa 3 ảnh tải cùng lúc", async () => {
    let r = [];
    for (let i = 0; i < 160; i++) {
      r = await rows();
      if (r.length === 1 && r[0].status === "error") break;
      await sleep(250);
    }
    expect(r.length === 1 && r[0].status === "error", `còn ${JSON.stringify(r)}`);
    expect(/Lỗi thử nghiệm/.test(r[0].text) && /Thử lại/.test(r[0].text), `dòng lỗi: ${r[0].text}`);
    expect((await attachedCount()) === 3, `số ảnh đã thêm ${await attachedCount()}`);
    expect(peak <= 3, `tải cùng lúc ${peak} ảnh`);
  });

  await step("Thử lại → đủ 4 ảnh, ảnh nào cũng có ảnh xem trước; Nộp bài lưu 4 ảnh", async () => {
    await b.ev(`const r = document.querySelector('[data-testid=hw-upload-row]'); [...r.querySelectorAll('button')].find((x) => /Thử lại/.test(x.innerText)).click(); return 1`);
    for (let i = 0; i < 40 && (await rows()).length; i++) await sleep(250);
    expect((await rows()).length === 0, "ảnh thử lại chưa xong");
    expect((await attachedCount()) === 4, `số ảnh đã thêm ${await attachedCount()}`);
    const thumbs = await b.ev(`return [...document.querySelectorAll('[data-panel="curriculum"] img')].filter((i) => i.naturalWidth > 0).length`);
    expect(thumbs === 4, `ảnh xem trước ${thumbs}/4`);
    await b.ev(`[...document.querySelectorAll('button')].find((x) => /^Nộp bài$/.test(x.innerText.trim())).click(); return 1`);
    let sub = null;
    for (let i = 0; i < 40 && !sub; i++) {
      await sleep(300);
      sub = await prisma.homeworkSubmission.findFirst({ where: { userId: student.id, lessonId: lesson.id } });
    }
    const att = Array.isArray(sub?.attachments) ? sub.attachments : [];
    expect(att.length === 4, `DB có ${att.length} ảnh`);
    expect(att.every((a) => /\.jpg$/.test(a.name)), `tên ảnh ${JSON.stringify(att.map((a) => a.name))}`);
  });

  await step("Không lỗi JS", async () => {
    expect(b.errors.length === 0, b.errors.join(" | "));
  });
} finally {
  await b.close();
  await cleanup();
  await prisma.$disconnect();
}
console.log(failed ? `\n${failed} bước hỏng` : "\nTất cả đạt");
process.exit(failed ? 1 : 0);
