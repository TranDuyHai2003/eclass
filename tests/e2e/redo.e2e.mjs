/**
 * E2E làm lại câu sai (docs/ai-reviews/lam-lai-cau-sai/PLAN.md): nộp bài thật qua API → tới ngày → thẻ ở trang chủ →
 * làm lại (đúng / sai / chưa làm được) → bảng của thầy. Cần server đang chạy (BASE_URL) và DB local. Tự tạo / xoá dữ liệu thử.
 */
import { createRequire } from "module";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { openBrowser, sleep } from "./cdp.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(path.join(root, "package.json"));
require(path.join(root, "tests/setup/load-env.cjs")).loadEnv(path.join(root, ".env"));
const dbHost = (() => { try { return new URL(process.env.CUSTOM_DATABASE_URL || "").hostname; } catch { return ""; } })();
if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(dbHost)) {
  console.error(`Từ chối chạy: DB không phải local (${dbHost || "?"})`);
  process.exit(1);
}
const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = process.env.E2E_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), "redo-shots-"));
const { PrismaClient } = require("@prisma/client");
const { encode } = await import(pathToFileURL(require.resolve("@auth/core/jwt")).href);
const prisma = new PrismaClient();
const TAG = "e2e-redo-";
let failed = 0, passed = 0;
async function step(name, fn) {
  try { await fn(); passed++; console.log(`✔ ${name}`); } catch (err) { failed++; console.log(`✖ ${name}\n    ${err.message}`); }
}
const expect = (c, m) => { if (!c) throw new Error(m); };
async function cleanup() {
  await prisma.course.deleteMany({ where: { title: { startsWith: TAG } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await prisma.studyClass.deleteMany({ where: { name: { startsWith: TAG } } });
}

await cleanup();
const cls = await prisma.studyClass.create({ data: { name: `${TAG}lớp`, grade: 12 } });
const teacher = await prisma.user.create({ data: { email: `${TAG}gv@test.local`, name: "Thầy thử", role: "TEACHER", isApproved: true } });
const student = await prisma.user.create({ data: { email: `${TAG}hs@test.local`, name: "Trần Thử An", role: "STUDENT", isApproved: true, classId: cls.id } });
const course = await prisma.course.create({ data: { title: `${TAG}khoá 12`, userId: teacher.id, isPublished: true, classes: { connect: { id: cls.id } }, chapters: { create: { title: "Chương 5: OXYZ", isPublished: true, lessons: { create: { title: "Bài 1", isPublished: true } } } } }, include: { chapters: { include: { lessons: true } } } });
const lessonId = course.chapters[0].lessons[0].id;
const test = await prisma.test.create({ data: { title: "Đề thử", lessonId, pdfUrl: `${BASE_URL}/khong-co-file.pdf`, duration: 30, showAnswers: true, sections: { create: { name: "Phần 1", questions: { create: [
  { position: 0, type: "MULTIPLE_CHOICE", category: "Hình học", subCategory: "Góc hai mặt phẳng", correctAnswer: "B" },
  { position: 1, type: "SHORT_ANSWER", correctAnswer: "0,5" },
  { position: 2, type: "MULTIPLE_CHOICE_GROUP", subQuestions: { create: ["T", "F", "T", "F"].map((correctAnswer, position) => ({ correctAnswer, position, type: "TRUE_FALSE" })) } },
  { position: 3, type: "MULTIPLE_CHOICE", category: "Mặt cầu", correctAnswer: "D" },
] } } } } });
const qs = await prisma.question.findMany({ where: { section: { testId: test.id } }, orderBy: { position: "asc" } });
const attempt = await prisma.studentAttempt.create({ data: { userId: student.id, testId: test.id } });
const tokenOf = (u) => encode({ salt: "authjs.session-token", secret: process.env.AUTH_SECRET, token: { sub: u.id, role: u.role, isApproved: true }, maxAge: 3600 });

const b = await openBrowser({ baseUrl: BASE_URL, token: await tokenOf(student), width: 390, height: 800 });
const testid = (id) => `[data-testid="${id}"]`;
const click = async (sel) => { expect(await b.ev(`const e=document.querySelector(${JSON.stringify(sel)}); if(!e||e.disabled) return false; e.click(); return true;`), `không bấm được ${sel}`); await sleep(300); };
const waitFor = async (sel) => { for (let i = 0; i < 60; i++) { if (await b.ev(`return !!document.querySelector(${JSON.stringify(sel)})`)) return; await sleep(250); } throw new Error(`không thấy ${sel}`); };
const items = () => prisma.redoItem.findMany({ where: { userId: student.id }, orderBy: { question: { position: "asc" } } });
let score;

try {
  await step("Nộp bài qua API thật: ghi đúng 3 câu sai, hẹn ba ngày, hôm nay chưa hiện", async () => {
    await b.goto("/lam-lai", /không có câu nào phải làm lại/);
    const r = await b.ev(`return (await fetch("/api/tests/submit",{method:"POST",headers:{"content-type":"application/json"},body:${JSON.stringify(JSON.stringify({ attemptId: attempt.id, answersArray: qs.map((q, i) => ({ questionId: q.id, answerProvided: i === 3 ? "D" : "" })) }))}})).json()`);
    expect(r.success, JSON.stringify(r));
    score = r.score;
    const list = await items();
    expect(list.length === 3 && !list.some((x) => x.questionId === qs[3].id), `ghi ${list.length} câu`);
    const days = (list[0].dueAt.getTime() - Date.now()) / 86400_000;
    expect(days > 2 && days <= 3, `hẹn ${days} ngày`);
    await b.goto("/lam-lai", /Hẹn em quay lại/);
  });

  await step("Chưa tới ngày thì trang chủ không đòi gì; vào sổ lỗi, chưa chọn lý do thì chưa lưu được", async () => {
    await b.goto("/", /Chào/);
    expect(!(await b.ev(`return !!document.querySelector('${testid("redo-card")}')`)), "chưa tới ngày mà đã nhắc");
    await b.goto("/lam-lai/so-loi", /Mục lục/);
    await click("[data-chapter]");
    expect(!await b.ev('return !!document.querySelector("[data-testid=chapter-go]")'), "chưa tới hạn mà đã mời ôn");
    expect(!await b.ev('return !!document.querySelector(".sl-due")'), "câu chưa tới ngày đã hiện nhãn đến hạn");
    expect(await b.ev('return document.querySelector(".sl-summary strong")?.textContent === "3 câu" && document.querySelector(".sl-list").textContent.split("Đề thử").length === 2'), "tổng câu sai hoặc tên đề không hiện đúng một lần");
    // Chương mới chỉ có câu chưa ghi lý do: ngăn đó mở sẵn, bấm câu mới thấy đề
    expect(await b.ev(`return document.querySelectorAll('${testid("book-open")}').length === 3 && !document.querySelector('${testid("book-question")}')`), "ngăn chưa mở sẵn hoặc đề hiện khi chưa bấm");
    expect(await b.ev('return [...document.querySelectorAll(".sl-row strong")].some(e => e.textContent === "Câu 1 · Góc hai mặt phẳng")'), "câu gập thiếu dạng bài");
    await click(testid("book-open"));
    await waitFor(testid("reason-picker"));
    expect(await b.ev(`return !document.querySelector('${testid("reason-save")}') && document.querySelectorAll("[data-quick]").length === 4 && !document.querySelector("[data-group]")`), "bước đầu chỉ hiện bốn lý do nhanh");
    expect(await b.ev(`const arrows = [...document.querySelectorAll(".sl-row > svg:last-child")];
      return arrows.length === 3 && arrows.every(a => Math.abs(a.getBoundingClientRect().right - arrows[0].getBoundingClientRect().right) < 1)`), "mũi tên câu mở lệch cột");
    await b.fill(testid("quick-note"), "Đọc lại điều kiện");
    await click(".sl-toolbar button");
    expect((await items()).every((x) => !x.note), "chưa chọn lý do mà đã lưu nháp lên máy chủ");
    await click(testid("resume-note"));
    expect(await b.ev(`return document.querySelector('${testid("quick-note")}').value === "Đọc lại điều kiện"`), "mất lời nhắn khi chuyển mục");
    await click('[data-quick="SO.BASIC"]');
    await waitFor(".sl-entry blockquote");
    expect(await b.ev('return !document.querySelector(".sl-drafts")'), "đã lưu mà vẫn hiện lời nhắn nháp");
    expect((await items()).some((x) => x.reason === "SO.BASIC" && x.note === "Đọc lại điều kiện"), "chưa lưu lý do nhanh");
    expect(await b.ev(`return !!document.querySelector('.sl-shelf[data-on] [data-shelf="forget"]')`), "câu vừa ghi chưa sang ngăn Quên cách làm");
    const edited = await b.ev('return document.querySelector(".sl-entry[data-open=true]").dataset.item');
    await click(testid("book-edit"));
    await click(testid("reason-change"));
    await click(testid("reason-more"));
    await click('[data-group="CT"]');
    // Bài thuộc chương Oxyz → lỗi riêng của Oxyz đứng trước lỗi chung
    expect(await b.ev(`return document.querySelector("[data-reason]").dataset.reason.startsWith("OX12.")`), "chưa đưa lỗi của đúng chương lên đầu");
    let bad = await b.layoutProblems();
    expect(bad.length === 0, bad.join("; "));
    await b.setSize(320, 800);
    await waitFor(testid("redo-label"));
    await waitFor(".sl-sheet > div");
    const narrow = await b.layoutProblems();
    expect(narrow.length === 0, `Mở đề ở 320px: ${narrow.join("; ")}`);
    expect(await b.ev(`const sheet = document.querySelector('[data-testid="book-question"]');
      const box = sheet.parentElement.getBoundingClientRect(), rect = sheet.getBoundingClientRect();
      return rect.width > 0 && rect.left >= box.left && rect.right <= box.right;`), "đề vượt khung câu ở 320px");
    await b.setSize(390, 800);
    await click(testid("reason-back"));
    await click('[data-group="CACH"]');
    await click('[data-reason="CACH.OTHER"]');
    expect(await b.ev(`return document.querySelector('${testid("reason-note")}').value === "Đọc lại điều kiện"`), "đổi loại làm mất lời nhắn");
    await b.fill(testid("reason-note"), "");
    expect(await b.ev(`return document.querySelector('${testid("reason-save")}').disabled`), "lỗi khác mà chưa ghi gì thì chưa được lưu");
    await click(testid("reason-change"));
    await click(testid("reason-back"));
    await click('[data-group="CT"]');
    await click('[data-reason="OX12.DISTABS"]');
    await b.fill(testid("reason-note"), "quên công thức khoảng cách");
    const problems = await b.layoutProblems();
    expect(problems.length === 0, problems.join("; "));
    await click(testid("reason-save"));
    await waitFor(".sl-entry blockquote");
    expect(/quên công thức khoảng cách/.test(await b.text()), "thiếu lời nhắn sau khi lưu");
    // Sửa trong cùng ngăn giữ nguyên câu đang đọc. Chỉ khi vào lại chương mới chọn ngăn đầu.
    expect(await b.ev('return document.querySelector(".sl-shelf[data-on] [data-shelf=forget] ~ .sl-list .sl-entry[data-open=true]")?.dataset.item') === edited, "sửa lời nhắn làm mất câu đang mở trong Quên cách làm");
    await click(".sl-toolbar button");
    await click("[data-chapter]");
    expect(await b.ev('return !!document.querySelector(".sl-shelf[data-on] [data-shelf=none]")'), "chương nhiều ngăn chưa mở ngăn đầu có bài");
    expect(await b.ev('return document.querySelectorAll(".sl-shelf[data-on] [data-item]").length === 2 && !document.querySelector(".sl-entry[data-open=true]")'), "phải hiện hai câu chưa ghi lý do và chưa mở đề");
    expect(await b.ev('return !!document.querySelector(".sl-summary [data-testid=book-tab-notes]") && !!document.querySelector(".sl-summary ~ .sl-shelves")'), "lọc ghi chú phải nằm trước các ngăn");
    await click(testid("book-tab-notes"));
    expect(await b.ev('return document.querySelectorAll("[data-item]").length === 1'), "lọc lời nhắn sai");
    expect((await items()).filter((x) => x.reason === "OX12.DISTABS" && !x.doneAt).length === 1, "chưa vững thì phải còn mở");
    const current = await b.ev('return document.querySelector("[data-item]").dataset.item');
    expect(current === edited, "lọc ghi chú không trả về đúng câu vừa sửa");
    await click(testid("book-open"));
    await click(testid("book-solution"));
    expect(await b.waitText(/Đã ghi vào sổ lỗi/), "chưa mở lời giải từ sổ");
    await b.ev("history.back()");
    await waitFor('[data-testid="book-tab-notes"][aria-pressed="true"]');
    expect(await b.ev('return document.querySelector("[data-item]").dataset.item') === current, "quay lại sai câu");
    expect(await b.ev('return !!document.querySelector(".sl-shelves")'), "mất chương khi xem lời giải");
    await click(".sl-toolbar button");
    await b.fill(testid("book-search"), "quên công thức");
    await waitFor(testid("book-open"));
    await click(testid("book-open"));
    await click(testid("book-solution"));
    expect(await b.waitText(/Đã ghi vào sổ lỗi/), "chưa mở lời giải từ tìm kiếm");
    await b.ev("history.back()");
    await waitFor('[data-open="true"] [data-testid="book-solution"]');
    expect(await b.ev('return document.querySelector(".sl-search input")?.value === "quên công thức" && document.querySelector("[data-open=true]").dataset.item') === current, "mất tìm kiếm khi quay lại");
  });
  // step ghi nhận lỗi rồi chạy tiếp, nên dọn dữ liệu thử cả khi một kiểm tra thất bại.
  await prisma.redoItem.updateMany({ where: { userId: student.id }, data: { reason: null, note: null, notedAt: null } });

  await step("Màn chữa bài: ghi nhầm dấu ngay dưới câu sai thì câu được gạch", async () => {
    await b.goto(`/watch/${lessonId}/results/${attempt.id}?cau=${qs[1].id}`, /Ghi vào sổ để lần sau không sai nữa/);
    await waitFor(testid("reason-picker"));
    await click(testid("reason-more"));
    await click('[data-group="TINH"]');
    await click('[data-reason="TINH.MOVE"]');
    await click(testid("reason-save"));
    for (let i = 0; i < 40 && !/Đã ghi vào sổ lỗi/.test(await b.text()); i++) await sleep(250);
    expect(/Đã ghi vào sổ lỗi/.test(await b.text()), "chưa báo đã ghi");
    await click(testid("reason-next"));
    await waitFor(testid("reason-more"));
    await click(testid("reason-more"));
    await click(testid("reason-unsure"));
    for (let i = 0; i < 40 && !/bài này em mất/.test(await b.text()); i++) await sleep(250);
    expect(/bài này em mất 2,5 điểm vì nhầm lẫn/.test(await b.text()), "chưa nói số điểm mất");
    const it = (await items()).find((x) => x.questionId === qs[1].id);
    expect(it?.selfClosed && it.reason === "TINH.MOVE" && it.tries === 0, "dữ liệu sai");
  });
  await prisma.redoItem.updateMany({ where: { userId: student.id }, data: { reason: null, note: null, notedAt: null, doneAt: null, selfClosed: false } });

  await step("Đáp án bẫy: màn chữa bài hỏi em có nhầm chỗ đó không, một chạm là ghi xong", async () => {
    await prisma.studentAnswer.updateMany({ where: { attemptId: attempt.id, questionId: qs[0].id }, data: { answerProvided: "A" } });
    await prisma.questionHint.create({ data: { questionId: qs[0].id, level: "CB", answer: "B", traps: { A: { reason: "OX12.DIR", why: "đọc thẳng các mẫu số" } } } });
    await b.goto("/lam-lai/so-loi", /Mục lục/);
    await click("[data-chapter]");
    const trapped = (await items()).find((x) => x.questionId === qs[0].id);
    await click(`[data-item="${trapped.id}"] [data-testid="book-open"]`);
    expect(await b.ev('return document.querySelector("[data-testid=guess-box]")?.textContent.includes("Có phải em")'), "mở câu chưa thấy câu hỏi xác nhận");
    await click(testid("guess-other"));
    await b.fill(testid("quick-note"), "Xem lại dấu");
    await click(testid("book-edit"));
    await click(testid("resume-note"));
    expect(await b.ev('return document.querySelector("[data-testid=quick-note]")?.value === "Xem lại dấu" && !document.querySelector("[data-testid=guess-box]")'), "gợi ý che bản nháp");
    await b.goto(`/watch/${lessonId}/results/${attempt.id}?cau=${qs[0].id}`, /Em chọn A\. Có phải em đọc thẳng các mẫu số\?/);
    const problems = await b.layoutProblems();
    expect(problems.length === 0, problems.join("; "));
    await b.screenshot(path.join(SHOTS, "bay-390.png"));
    await click(testid("guess-yes"));
    for (let i = 0; i < 40 && !/Đã ghi vào sổ lỗi/.test(await b.text()); i++) await sleep(250);
    expect((await items()).find((x) => x.questionId === qs[0].id)?.reason === "OX12.DIR", "chưa lưu");
  });
  await prisma.redoItem.updateMany({ where: { userId: student.id }, data: { reason: null, note: null, notedAt: null } });

  await step("Màn chữa bài không bắt làm lại; bấm micro nói thì chữ vào ô, chạm lý do là lưu", async () => {
    await b.goto(`/watch/${lessonId}/results/${attempt.id}?cau=${qs[0].id}`, /Ghi vào sổ|Có phải em/);
    await b.ev(`window.SpeechRecognition = class { start() { setTimeout(() => { this.onresult({ results: [[{ transcript: "em nhầm dấu" }], [{ transcript: " lúc chuyển vế" }]] }); this.onend(); }, 50); } stop() {} abort() {} }; return 1`);
    if (await b.ev(`return !!document.querySelector('${testid("guess-other")}')`)) await click(testid("guess-other"));
    await waitFor(testid("speak"));
    const problems = await b.layoutProblems();
    expect(problems.length === 0, problems.join("; "));
    await click(testid("speak"));
    await sleep(400);
    expect(await b.ev(`return document.querySelector('${testid("quick-note")}').value`) === "em nhầm dấu lúc chuyển vế", "nói mà chữ không vào ô");
    await b.ev(`document.querySelector('${testid("reason-box")}').scrollIntoView({ block: "center" }); return 1`);
    await b.screenshot(path.join(SHOTS, "noi-loi-390.png"));
    await click('[data-quick]');
    for (let i = 0; i < 40 && !/Đã ghi vào sổ lỗi/.test(await b.text()); i++) await sleep(250);
    expect((await items()).find((x) => x.questionId === qs[0].id)?.note === "em nhầm dấu lúc chuyển vế", "chưa lưu lời em nói");
    expect(!/thử lại ngay|Thử lại câu này/.test(await b.text()), "vẫn bắt làm lại ở màn chữa bài");
    await b.screenshot(path.join(SHOTS, "da-ghi-390.png"));
    await prisma.redoItem.updateMany({ where: { userId: student.id }, data: { reason: null, note: null, notedAt: null, doneAt: null, selfClosed: false } });
  });

  await step("Câu làm đúng: một chạm lưu vào sổ, nhắn mình, thấy trong sổ, đổi bìa", async () => {
    await b.goto(`/watch/${lessonId}/results/${attempt.id}?cau=${qs[3].id}`, /Lưu vào sổ/);
    await click(testid("keep"));
    await waitFor(testid("keep-box"));
    await click(testid("keep-write"));
    await b.fill(testid("keep-text"), "Cách này nhanh hơn");
    await click(testid("keep-save"));
    for (let i = 0; i < 40 && !(await prisma.savedQuestion.findFirst({ where: { userId: student.id, note: "Cách này nhanh hơn" } })); i++) await sleep(250);
    await b.goto("/lam-lai/so-loi", /Trần Thử An/);
    await waitFor(testid("rest"));
    // Em online chưa được bật xu thì chỉ thấy bìa miễn phí
    await click(testid("cover-edit"));
    const onlyCurrent = (id) => b.ev(`const marks = document.querySelectorAll("[data-cover] .sl-current");
      return marks.length === 1 && marks[0].textContent === "Đang dùng" &&
        marks[0].closest("[data-cover]").dataset.cover === "${id}"`);
    expect(await b.ev('return !document.querySelector(".sl-goal") && !!document.querySelector(".sl-skins-plain .sl-skin-art .sl-current")'), "mở trang trí tự bung mục tiêu hoặc thiếu huy hiệu trên ô màu");
    expect(await onlyCurrent("blue"), "chưa lưu bìa phải đánh dấu duy nhất bìa xanh mặc định");
    expect(await b.ev(`return document.querySelectorAll("[data-cover]").length === 5 && !document.querySelector('${testid("cover-xu")}')`), "em không dùng xu mà vẫn thấy bìa bán");
    await prisma.user.update({ where: { id: student.id }, data: { studentType: "OFFLINE" } });
    // Mua một bìa bằng xu: thấy giá, ướm thử không mất gì, bấm mua mới trừ; thiếu xu thì nút khoá
    await prisma.pointWallet.upsert({ where: { userId: student.id }, create: { userId: student.id, balance: 150 }, update: { balance: 150 } });
    await b.goto("/lam-lai/so-loi", /Trần Thử An/);
    const xu = async () => (await prisma.pointWallet.findUnique({ where: { userId: student.id } })).balance;
    await b.setSize(390, 844);
    await click(".sl-goal-empty");
    expect(await b.ev('return !!document.querySelector(".sl-label input") && !document.querySelector(".sl-cover-edit")'), "sửa mục tiêu phải mở bảng trang trí");
    await click(testid("cover-edit"));
    await b.ev(`document.querySelector('[data-cover="hoang-hon"]').click()`);
    await waitFor('[data-cover="hoang-hon"][aria-pressed=true]');
    expect(await b.ev(`const tile = document.querySelector('[data-cover="hoang-hon"]');
      const box = tile.getBoundingClientRect(), strip = tile.parentElement.getBoundingClientRect();
      return box.left >= strip.left + 5 && box.right <= strip.right - 5 &&
        document.querySelector('[data-cover="blue"] .sl-current')?.textContent === "Đang dùng"`), "khuất bìa thử hoặc mất dấu bìa đang dùng");
    for (const [color, action] of [["pho-dem", "cover-buy"], ["night", "cover-save"]]) {
      await b.ev(`document.querySelector('[data-cover="${color}"]').scrollIntoView({block:"nearest", inline:"nearest"})`);
      await click(`[data-cover="${color}"]`);
      expect(await b.ev(`return document.querySelector("[data-cover-now]").dataset.coverNow === "${color}" &&
        document.querySelector(".sl-art").getBoundingClientRect().top >= 0 &&
        document.querySelector('[data-testid="${action}"]').getBoundingClientRect().bottom <= innerHeight`), "khuất bìa hoặc nút khi thử " + color);
    }
    await b.ev('document.querySelector(".sl-skins").scrollLeft = 0');
    await click('[data-cover="dem-sao"]');
    expect(await b.ev('return document.querySelector("[data-cover-now]").dataset.coverNow') === "dem-sao" && (await xu()) === 150, "ướm thử mà đã trừ xu");
    expect(/Đang thử/.test(await b.text()), "bìa chưa mua thiếu nhãn thử");
    expect(await b.ev(`return document.querySelectorAll("[data-cover] .lucide-check").length === 1 &&
      !!document.querySelector(".sl-current .lucide-check") && !!document.querySelector(".sl-fitting .lucide-eye")`),
      "chỉ bìa đang dùng có dấu tích, bìa thử dùng hình mắt");
    expect(await b.ev(`return [...document.querySelectorAll(".sl-current,.sl-fitting")].length === 2 &&
      [...document.querySelectorAll(".sl-current,.sl-fitting")].every(mark => {
        const tile = mark.parentElement.getBoundingClientRect(), r = mark.getBoundingClientRect();
        return mark.querySelector("svg") && r.left >= tile.left + tile.width / 2 && r.bottom <= tile.top + tile.height / 2;
      })`), "dấu chọn che tâm bìa");
    await b.fill(testid("cover-goal"), "Ôn hình học");
    await click(testid("goal-save"));
    await waitFor('[data-testid="cover-buy"]:not(:disabled)');
    const goal = await prisma.redoCover.findUnique({ where: { userId: student.id } });
    expect(goal?.goal === "Ôn hình học" && goal.color === "blue" && (await xu()) === 150, "lưu mục tiêu làm đổi bìa hoặc xu");
    await click("[data-chapter]");
    await click(".sl-toolbar button");
    await waitFor('[data-cover-now="blue"]');
    await click(testid("cover-edit"));
    await click('[data-cover="dem-sao"]');
    await click(testid("cover-buy"));
    await waitFor(testid("cover-save"));
    expect((await xu()) === 50 && (await prisma.userItem.count({ where: { userId: student.id, itemId: "so-bia-dem-sao" } })) === 1, "mua sai");
    await waitFor('[data-cover="anh-dao"]:not(:disabled)');
    await click('[data-cover="anh-dao"]');
    expect(await onlyCurrent("dem-sao"), "thử bìa khác phải giữ dấu trên bìa vừa mua");
    expect(await b.ev(`return document.querySelector('${testid("cover-buy")}').disabled`) && /còn thiếu 50 xu/.test(await b.text()), "thiếu xu mà vẫn mua được");
    await click(testid("cover-edit"));
    expect(await b.ev('return document.querySelector("[data-cover-now]").dataset.coverNow') === "dem-sao", "đóng ô chọn bìa thì phải về bìa đang dùng");
    await click(testid("cover-edit"));
    for (const w of [320, 390, 1366]) {
      await b.setSize(w, 844);
      await sleep(300);
      const bad = await b.layoutProblems();
      expect(await b.ev(`const tiles = [...document.querySelectorAll(".sl-skins-plain button")];
        return !document.querySelector(".sl-goal") && tiles.length === 5 &&
          tiles.every(t => t.offsetTop === tiles[0].offsetTop && t.offsetHeight >= 44 && t.scrollWidth <= t.clientWidth + 1)`), "bìa trơn lệch hàng hoặc tràn ở " + w);
      if (w <= 390) {
        expect(await b.ev(`return getComputedStyle(document.querySelector(".sl-skins")).scrollbarWidth === "none" &&
          [...document.querySelectorAll(".sl-skins-plain b")].every(name => name.offsetHeight === 34)`), "thanh cuộn hoặc tên màu lệch hàng ở " + w);
        for (const end of [false, true]) {
          await b.ev(`const s = document.querySelector(".sl-skins"); s.scrollLeft = ${end} ? s.scrollWidth : 0`);
          await sleep(300);
          expect(await b.ev('return !!document.querySelector(".sl-cover-edit h2 small")') === !end, "gợi ý vuốt sai ở " + w);
        }
      }
      expect(bad.length === 0, `chọn bìa ${w}: ${bad.join("; ")}`);
    }
    await b.setSize(390, 844);
    await click('[data-cover="green"]');
    await click(".sl-goal-empty");
    await b.fill(testid("cover-goal"), "8 điểm Toán");
    await click(testid("cover-save"));
    for (let i = 0; i < 40 && !/8 điểm Toán/.test(await b.text()); i++) await sleep(250);
    const c = await prisma.redoCover.findUnique({ where: { userId: student.id } });
    expect(c?.color === "green" && c.goal === "8 điểm Toán", "chưa lưu bìa");
    for (const w of [320, 390, 1366]) {
      await b.setSize(w, 844);
      await sleep(300);
      const bad = await b.layoutProblems();
      expect(bad.length === 0, `${w}: ${bad.join("; ")}`);
      await b.screenshot(path.join(SHOTS, `so-${w}.png`));
    }
    await b.setSize(390, 844);
    await click('.sl-tiles [data-shelf="saved"]');
    expect(/Cách này nhanh hơn/.test(await b.text()), "không thấy câu đã lưu");
    await click(testid("book-open"));
    expect(await b.ev('return document.querySelector(".sl-row strong").textContent === "Câu 4 · Mặt cầu"'), "câu tự lưu thiếu dạng bài");
    await waitFor(testid("saved-try"));
    await waitFor(".sl-sheet > div");
    expect(await b.ev(`const row = document.querySelector(".sl-entry[data-open]");
      const image = row.querySelector(".sl-sheet > div");
      const status = row.querySelector(".sl-status");
      return !row.querySelector('[aria-label="Phóng to đề"],[aria-label="Thu nhỏ đề"]')
        && row.querySelector(".sl-row [data-testid=redo-label]") && !image.querySelector("[data-testid=redo-label]")
        && image.getBoundingClientRect().top - status.getBoundingClientRect().bottom <= 20;`), "lặp tiêu đề hoặc còn thanh công cụ riêng ở 390px");
    expect(await b.ev('return !document.querySelector("[data-testid=saved-send]")'), "chưa chọn đáp án đã hiện nút kiểm tra");
    await b.click(/^A$/);
    expect(await b.ev('return document.querySelector("[data-testid=saved-send]")?.textContent.trim() === "Kiểm tra"'), "chọn đáp án chưa hiện Kiểm tra");
    await click(testid("saved-send"));
    expect(await b.waitText(/Chưa đúng\. Em thử lại/), "chưa báo sai");
    await b.click(/^D$/);
    await click(testid("saved-send"));
    await waitFor(testid("saved-right"));
    expect(!!(await prisma.savedQuestion.findFirst({ where: { userId: student.id } }))?.doneAt, "tự làm đúng mà chưa ghi ngày");
    await click(".sl-toolbar button");
    expect(await b.ev('return document.querySelector("[data-testid=book-tab-done] b")?.textContent === "1" && document.querySelector(".sl-cover-foot p").textContent.includes("1 câu")'), "chưa tính câu tự làm đúng");
    await click(testid("book-tab-done"));
    await waitFor('[data-state="saved"]');
    await click(".sl-toolbar button");
    await click("[data-chapter]");
    await click(testid("book-tab-notes"));
    await click('[data-state="saved"] [data-testid="book-open"]');
    await click(testid("book-edit"));
    await b.fill(testid("keep-text"), "");
    await click(testid("keep-save"));
    await waitFor('.sl-shelf[data-on] [data-state="saved"][data-open="true"]');
    expect(await b.ev('return !document.querySelector(".sl-entry blockquote")'), "xóa ghi chú chưa trở về câu hay");
    await click(testid("book-edit"));
    await click(testid("keep-remove"));
    expect(await b.ev('return !document.querySelector("[data-state=saved]")'), "câu vẫn hiện sau khi bấm bỏ lưu");
    for (let i = 0; i < 40 && (await prisma.savedQuestion.count({ where: { userId: student.id } })); i++) await sleep(250);
    expect(await b.ev('return document.querySelectorAll("[data-item]").length === 0'), "bỏ lưu mà vẫn hiện");
    expect(await prisma.savedQuestion.count({ where: { userId: student.id } }) === 0, "đã ẩn câu nhưng chưa bỏ lưu");
    await b.goto("/lam-lai/so-loi", /Mục lục/);
    expect(await b.ev('return document.querySelector(".sl-tiles [data-shelf=saved]")?.disabled && document.querySelector("[data-chapter] .sl-count")?.textContent === "3 câu"'), "tải lại sổ phải còn đủ ba câu sai và ngăn câu hay trống");
  });

  await step("Từ chương, ôn một chạm và tự làm trước khi xem ghi chú", async () => {
    const [target] = await items();
    const note = "Gọi tâm trước rồi mới tính bán kính";
    await prisma.redoItem.update({ where: { id: target.id }, data: { note, reason: "SO.BASIC", dueAt: new Date(Date.now() - 1000) } });
    await b.goto("/lam-lai/so-loi", /Mục lục/);
    await b.setSize(320, 800);
    await click("[data-chapter]");
    await waitFor(".sl-summary [data-testid=chapter-go]");
    expect(await b.ev(`const link = document.querySelector("[data-testid=chapter-go]");
      return link.getBoundingClientRect().height >= 44 && link.getBoundingClientRect().right <= innerWidth
        && new URL(link.href).searchParams.get("cau") === ${JSON.stringify(target.id)};`), "nút ôn sai câu hoặc không vừa ở 320px");
    await click(testid("chapter-go"));
    await waitFor(testid("redo-submit"));
    expect((await b.text()).includes("Tự làm trước") && !(await b.text()).includes(note), "không mở thẳng đề hoặc lộ ghi chú");
    await b.click(/^B$/);
    expect(!await b.isDisabled(/^Trả lời$/) && !(await b.text()).includes(note) && !await b.ev('return !!document.querySelector("[data-testid=redo-guess]")'), "lộ gợi ý khi chọn đáp án");
    await b.setSize(390, 800);
    await b.goto("/lam-lai/so-loi", /Mục lục/);
    await click("[data-chapter]");
    await click('[data-shelf="forget"]');
    expect(await b.ev(`return !!document.querySelector('.sl-shelf[data-on] [aria-label="Có ghi chú"]')`) && !(await b.text()).includes(note), "ngăn làm lộ ghi chú");
    const high = (await items()).find(item => item.id !== target.id);
    expect(await b.ev(`const row = document.querySelector('[data-item="${target.id}"] .sl-row');
      const due = row?.querySelector(".sl-due");
      return due?.innerText === "Đến hạn ôn" && due.offsetHeight >= 13 && due.scrollWidth <= due.clientWidth;`),
      "thiếu nhãn đến hạn đọc được ở câu cần ôn");
    for (const width of [320, 390]) {
      await b.setSize(width, 800);
      expect(await b.ev(`const row = document.querySelector('[data-item="${target.id}"] .sl-row');
        const title = row.querySelector("strong"), original = title.textContent;
        try {
          title.textContent = "Câu 9 · Khoảng cách hai mặt phẳng song song";
          return title.scrollHeight <= title.clientHeight + 1 && title.scrollWidth <= title.clientWidth + 1 &&
            title.offsetHeight <= 2 * parseFloat(getComputedStyle(title).lineHeight) + 1 &&
            row.offsetHeight >= 44 && row.getBoundingClientRect().right <= innerWidth;
        } finally { title.textContent = original; }`), "cắt tên Câu 9 hoặc tràn ở " + width);
    }
    await prisma.redoItem.update({ where: { id: high.id }, data: { reason: "SO.HIGH" } });
    await b.goto("/lam-lai/so-loi", /Mục lục/);
    await click("[data-chapter]");
    if (!(await b.ev('return !!document.querySelector(".sl-shelf[data-on] [data-shelf=forget]")'))) await click('[data-shelf="forget"]');
    expect(await b.ev(`const list = document.querySelector(".sl-shelf[data-on] .sl-list");
      const badges = list.querySelectorAll(".sl-row .sl-high");
      if (![...list.querySelectorAll(".sl-row")].every(r => r.querySelector("strong").textContent.includes(" · ") &&
        r.offsetHeight >= 44 && r.scrollWidth <= r.clientWidth + 1 && r.querySelector("strong").offsetHeight < 30)) return false;
      return !list.querySelector(".sl-group") && list.querySelectorAll(".sl-paper-name").length === 1
        && badges.length === 1 && badges[0].textContent === "9–10đ"
        && badges[0].closest("[data-item]").dataset.item === ${JSON.stringify(high.id)};`), "ngăn Quên cách làm còn chia tầng hoặc gắn nhầm mức điểm");
    await prisma.redoItem.update({ where: { id: high.id }, data: { reason: high.reason } });
    await prisma.redoItem.update({ where: { id: target.id }, data: { note: target.note, reason: target.reason, dueAt: target.dueAt } });
  });

  await prisma.redoItem.updateMany({ where: { userId: student.id }, data: { dueAt: new Date(Date.now() - 1000) } });

  await step("Sổ nói đúng một câu nên thử hôm nay, bấm vào là tới đúng câu đó", async () => {
    await b.goto("/lam-lai/so-loi", /Gợi ý hôm nay/);
    const name = await b.ev(`return document.querySelector('[data-testid="today"] h2').firstChild.textContent.split(" · ")[0]`);
    expect(await b.ev('return document.querySelector("[data-testid=today] h2 small").textContent.includes("Chương 5. Oxyz")'), "gợi ý thiếu chương");
    expect(await b.ev(`const card = document.querySelector(".sl-today");
      const tile = [...document.querySelectorAll(".sl-tiles button")].find(el => el.querySelector("span").textContent === card.querySelector(".sl-kicker span").textContent);
      return !!tile && !tile.disabled && getComputedStyle(card).borderLeftColor === getComputedStyle(tile).borderTopColor;`), "màu gợi ý khác ngăn");
    await click(testid("today-go"));
    await waitFor(testid("redo-label"));
    expect(await b.ev(`return document.querySelector('[data-testid="redo-label"]').textContent`) === name, "mở nhầm câu");
  });

  await step("Tới ngày: trang chủ có thẻ nhắc, bấm vào mở trang làm lại", async () => {
    await b.goto("/", /Thử lại 1 câu cũ/);
    await click(testid("redo-card"));
    await waitFor(testid("redo-progress"));
    const html = await b.ev("return document.documentElement.innerHTML");
    expect(!html.includes("correctAnswer") && !html.includes("OX12.DIR"), "lộ đáp án hoặc bẫy trong mã trang");
  });

  await step("Làm đúng thì gạch, sai và 'Chưa làm được' thì hẹn lại", async () => {
    await waitFor(testid("redo-submit"));
    expect(await b.isDisabled(/^Trả lời$/), "chưa chọn mà nút Trả lời đã bấm được");
    await b.click(/^B$/);
    await click(testid("redo-submit"));
    await waitFor(testid("redo-result"));
    expect(/Đúng rồi/.test(await b.text()) && /em sai câu này, hôm nay em làm đúng/.test(await b.text()), "câu 1 phải đúng");
    await click(testid("redo-next"));
    await b.fill(testid("redo-short"), "0.6");
    await click(testid("redo-submit"));
    await waitFor(testid("redo-result"));
    expect(/Chưa đúng/.test(await b.text()) && /quay lại/.test(await b.text()), "câu 2 phải sai");
    await click(testid("redo-why"));
    await waitFor(testid("reason-picker"));
    await click(testid("reason-more"));
    await click('[data-group="TINH"]');
    await click('[data-reason="TINH.ARITH"]');
    await click(testid("reason-save"));
    await waitFor(testid("redo-result"));
    await click(testid("redo-next"));
    const problems = await b.layoutProblems();
    expect(problems.length === 0, problems.join("; "));
    await b.screenshot(path.join(SHOTS, "redo-390.png"));
    await click(testid("redo-skip"));
    await waitFor(testid("redo-result"));
    await click(testid("redo-stop"));
    await waitFor(testid("redo-done"));
    expect(/làm lại đúng 1 câu/.test(await b.text()), "tổng kết sai");
    const list = await items();
    expect(list.map((x) => !!x.doneAt).join() === "true,false,false" && list.every((x) => x.tries === 1), "dữ liệu sai");
  });

  await step("Điểm cũ giữ nguyên, trang chủ hết thẻ nhắc, đầu sổ là câu vừa gỡ được", async () => {
    expect((await prisma.studentAttempt.findUnique({ where: { id: attempt.id } })).score === score, "điểm bị đổi");
    await b.goto("/", /Chào/);
    expect(!/Thử lại 1 câu/.test(await b.text()), "vẫn còn thẻ làm lại");
    await b.goto("/lam-lai/so-loi", /Đã làm lại đúng/);
    await click(testid("book-tab-done"));
    await click(testid("book-open"));
    expect(/làm lại đúng hôm/.test(await b.text()), "thiếu câu vừa sửa được");
  });

  await step("Học sinh không vào được bảng của thầy", async () => {
    await b.goto("/teacher/redo", /Chào/);
  });

  await step("Bảng của thầy: đúng số, không tràn ở 390 và 1366", async () => {
    const t = await openBrowser({ baseUrl: BASE_URL, token: await tokenOf(teacher), width: 1366, height: 900 });
    try {
      await t.goto(`/teacher/redo?class=${cls.id}`, /Trần Thử An/);
      expect(/Câu 2/.test(await t.text()) && /1 em thử lại vẫn sai/.test(await t.text()), "thiếu câu còn sai");
      for (const w of [1366, 390]) {
        await t.setSize(w, 900);
        await sleep(400);
        const problems = await t.layoutProblems();
        expect(problems.length === 0, `${w}: ${problems.join("; ")}`);
        await t.screenshot(path.join(SHOTS, `teacher-${w}.png`));
      }
      expect(t.errors.length === 0, t.errors.join("; "));
    } finally { await t.close(); }
  });

  await step("Thầy xem thử sổ của một em: thấy bìa của em, bấm thử không lưu gì", async () => {
    const dump = async () => JSON.stringify([await prisma.redoItem.findMany({ orderBy: { id: "asc" } }), await prisma.redoCover.findMany(), await prisma.savedQuestion.findMany()]);
    const before = await dump();
    const t = await openBrowser({ baseUrl: BASE_URL, token: await tokenOf(teacher), width: 390, height: 844 });
    try {
      await t.goto(`/teacher/redo/${student.id}?xem=hoc-sinh`, /Thầy đang xem thử sổ của em Trần Thử An/);
      const press = async (sel) => { expect(await t.ev(`const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; e.click(); return true`), `không bấm được ${sel}`); await sleep(400); };
      await press(testid("cover-edit"));
      await press('[data-cover="meo-luoi"]');
      await press(testid("cover-buy"));
      await press('[data-cover="plum"]');
      await press(testid("cover-save"));
      await press("[data-chapter]");
      expect(await t.ev('return !!document.querySelector(".sl-shelf[data-on] [data-shelf=none]")'), "xem thử chưa mở ngăn đầu");
      await press(testid("book-open"));
      for (let i = 0; i < 40 && !(await t.ev(`return !!document.querySelector('${testid("redo-label")}')`)); i++) await sleep(250);
      expect(await t.ev(`return !!document.querySelector('${testid("redo-label")}')`), "thầy không mở được đề trong sổ");
      for (let i = 0; i < 40 && !(await t.ev('return !!document.querySelector(".sl-sheet > div")')); i++) await sleep(250);
      expect(await t.ev('return !!document.querySelector(".sl-sheet > div")'), "không tải được khung đề khi xem thử");
      const bad = await t.layoutProblems();
      expect(bad.length === 0, bad.join("; "));
      expect(await dump() === before, "xem thử mà lại ghi dữ liệu");
      expect(t.errors.length === 0, t.errors.join("; "));
    } finally { await t.close(); }
  });

  await step("Thầy làm thử rồi bấm Xem như học sinh: thấy ô ghi lỗi và gợi ý bẫy, bấm thử không lưu gì", async () => {
    const own = await prisma.studentAttempt.create({ data: { userId: teacher.id, testId: test.id, completedAt: new Date(), score: 0, answers: { create: [{ questionId: qs[0].id, answerProvided: "A", isCorrect: false }] } } });
    const dump = async () => JSON.stringify([await prisma.redoItem.findMany({ orderBy: { id: "asc" } }), await prisma.studentAttempt.findUnique({ where: { id: own.id } })]);
    const before = await dump();
    const url = `/watch/${lessonId}/results/${own.id}`;
    const t = await openBrowser({ baseUrl: BASE_URL, token: await tokenOf(teacher), width: 1366, height: 900 });
    const press = (sel) => t.ev(`document.querySelector(${JSON.stringify(sel)}).click()`);
    const until = async (re, not = false) => { for (let i = 0; i < 80 && re.test(await t.text()) === not; i++) await sleep(250); expect(re.test(await t.text()) !== not, `${not ? "vẫn còn" : "không thấy"} ${re}`); };
    try {
      await t.goto(url, /Xem như học sinh/);
      expect(!/Có phải em/.test(await t.text()), "màn của thầy phải như cũ");
      await press(testid("view-as-student"));
      await until(/Có phải em đọc thẳng các mẫu số/);
      expect(!/Cho phép sửa bài/.test(await t.text()), "còn nút của thầy");
      for (const w of [1366, 390]) {
        await t.setSize(w, 844);
        await sleep(400);
        const problems = await t.layoutProblems();
        expect(problems.length === 0, `${w}: ${problems.join("; ")}`);
        await t.screenshot(path.join(SHOTS, `xem-nhu-hs-${w}.png`));
      }
      await press(testid("guess-yes"));
      await until(/Đã ghi vào sổ lỗi/);
      expect(await dump() === before, "xem thử mà lại ghi dữ liệu");
      await t.setSize(1366, 900);
      await press(`${testid("as-student")} a`);
      await until(/Cho phép sửa bài/);
      await until(/Đã ghi vào sổ lỗi/, true);
      await t.screenshot(path.join(SHOTS, "nut-cua-thay.png"));
      // Bài của học sinh, mở từ một câu cụ thể trên điện thoại.
      const pupilUrl = `/watch/${lessonId}/results/${attempt.id}?cau=${qs[1].id}`;
      await t.setSize(390, 844);
      await t.goto(pupilUrl, /Đề thử/);
      await until(/Đang xem như học sinh/, true);
      await sleep(500);
      expect((await t.layoutProblems()).length === 0, "tràn thanh công cụ của thầy");
      await t.screenshot(path.join(SHOTS, "nut-mobile.png"));
      await press(testid("view-as-student"));
      await until(/Đang xem như học sinh/);
      const current = () => t.ev("return new URLSearchParams(location.search).get('cau')");
      expect(await current() === qs[1].id, "vào xem thử bị đổi câu");
      await press(`${testid("as-student")} a`);
      await until(/Đang xem như học sinh/, true);
      expect(await current() === qs[1].id, "thoát xem thử bị đổi câu");
      await prisma.test.update({ where: { id: test.id }, data: { showAnswers: false } });
      await t.goto(url + "?xem=hoc-sinh", /Đang xem như học sinh/);
      expect(!/Có phải em|Ghi vào sổ|Lưu vào sổ|Đã ghi vào sổ lỗi/.test(await t.text()), "đề ẩn đáp án vẫn gợi ý lỗi");
      expect(await dump() === before, "xem bài của học sinh làm thay đổi sổ");
      expect(t.errors.length === 0, t.errors.join("; "));
    } finally { await t.close(); }
    // Học sinh gõ thêm ?xem=hoc-sinh thì không khác gì
    await b.goto(`/watch/${lessonId}/results/${attempt.id}?xem=hoc-sinh`, /Đề thử/);
    expect(!/Đang xem như học sinh/.test(await b.text()), "học sinh không được vào chế độ xem thử");
  });

  await step("Không có lỗi JavaScript", async () => expect(b.errors.length === 0, b.errors.join("\n    ")));
} finally {
  await b.close();
  await cleanup();
  await prisma.$disconnect();
}
console.log(`\n${passed}/${passed + failed} bước đạt. Ảnh chụp: ${SHOTS}`);
process.exit(failed ? 1 : 0);
