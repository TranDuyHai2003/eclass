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
const test = await prisma.test.create({ data: { title: "Đề thử", lessonId, pdfUrl: `${BASE_URL}/de-thu-lam-lai.pdf`, duration: 30, showAnswers: true, sections: { create: { name: "Phần 1", questions: { create: [
  { position: 0, type: "MULTIPLE_CHOICE", category: "Hình học", subCategory: "Góc hai mặt phẳng", correctAnswer: "B" },
  { position: 1, type: "SHORT_ANSWER", correctAnswer: "0,5" },
  { position: 2, type: "MULTIPLE_CHOICE_GROUP", subQuestions: { create: ["T", "F", "T", "F"].map((correctAnswer, position) => ({ correctAnswer, position, type: "TRUE_FALSE" })) } },
  { position: 3, type: "MULTIPLE_CHOICE", category: "Mặt cầu", correctAnswer: "D" },
] } } } } });
const qs = await prisma.question.findMany({ where: { section: { testId: test.id } }, orderBy: { position: "asc" } });
const attempt = await prisma.studentAttempt.create({ data: { userId: student.id, testId: test.id } });
const tokenOf = (u) => encode({ salt: "authjs.session-token", secret: process.env.AUTH_SECRET, token: { sub: u.id, role: u.role, isApproved: true }, maxAge: 3600 });

const b = await openBrowser({ baseUrl: BASE_URL, token: await tokenOf(student), width: 390, height: 800 });
/** Đề thử in ra PDF ngay tại chỗ rồi trả thẳng cho trình duyệt: không phải để file đề trong kho mã */
const cau = (n, stem, options) => `<p><b>Câu ${n}.</b> ${stem}</p><p class="o">${options.map((o, i) => `<span><b>${options.length === 4 && n !== 3 ? `${"ABCD"[i]}.` : `${"abcd"[i]})`}</b> ${o}</span>`).join("")}</p>`;
await b.send("Page.setDocumentContent", { frameId: (await b.send("Page.getFrameTree")).result.frameTree.frame.id, html: `<meta charset="utf-8"><style>@page{size:A4;margin:16mm}body{font:12.5pt "Times New Roman"}p{margin:0 0 9px;line-height:1.5}.o{display:flex;margin-bottom:26px}.o span{flex:1}.o.d{display:block}.o.d span{display:block}</style>
  ${cau(1, "Trong không gian, cho hai mặt phẳng vuông góc với nhau. Hỏi góc giữa hai mặt phẳng đó bằng bao nhiêu độ, biết rằng góc được tính theo quy ước trong sách giáo khoa?", ["45", "90", "60", "30"])}
  <p><b>Câu 2.</b> Một chiếc bể hình hộp chứa nước đến nửa chiều cao. Tỉ số giữa thể tích nước và thể tích của bể bằng bao nhiêu? Viết kết quả dưới dạng số thập phân.</p><br>
  ${cau(3, "Cho mặt cầu có bán kính bằng 2. Xét tính đúng sai của các mệnh đề sau.", ["Đường kính bằng 4.", "Diện tích bằng 4.", "Tâm nằm trong mặt cầu.", "Thể tích bằng 2."]).replace('class="o"', 'class="o d"')}
  ${cau(4, "Mặt cầu có đường kính bằng 10 thì bán kính bằng", ["20", "10", "15", "5"])}` });
const paper = (await b.send("Page.printToPDF", { preferCSSPageSize: true })).result.data;
const servePaper = async (page) => {
  page.on("Fetch.requestPaused", ({ requestId }) => page.send("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "application/pdf" }], body: paper }));
  await page.send("Fetch.enable", { patterns: [{ urlPattern: "*de-thu-lam-lai.pdf*" }] });
};
await servePaper(b);
const testid = (id) => `[data-testid="${id}"]`;
const click = async (sel) => { expect(await b.ev(`const e=document.querySelector(${JSON.stringify(sel)}); if(!e||e.disabled) return false; e.click(); return true;`), `không bấm được ${sel}`); await sleep(300); };
const waitFor = async (sel) => { for (let i = 0; i < 60; i++) { if (await b.ev(`return !!document.querySelector(${JSON.stringify(sel)})`)) return; await sleep(250); } throw new Error(`không thấy ${sel}`); };
const until = async (fn, what) => { for (let i = 0; i < 60; i++) { if (await fn()) return; await sleep(250); } throw new Error(what); };
const seen = (re) => until(async () => re.test(await b.text()), `không thấy ${re}`);
/** Vào kệ, mở cuốn đầu tiên: màn "Em muốn ôn lại phần nào?" */
const shelf = () => b.goto("/lam-lai/so-loi", /Kệ sổ của An/);
const paperShown = async () => { await waitFor(testid("round")); await until(() => b.ev(`const a=[...document.querySelectorAll(".sl [data-shown]")]; return a.length > 0 && a.every((e) => ["flow","image","whole"].includes(e.dataset.shown))`), "đề không hiện"); };
const openBook = async () => { await shelf(); await click("[data-book]"); await waitFor(testid("parts")); };
/** Mở một phần rồi bắt đầu ôn */
const openPart = async (part) => { await openBook(); await click(`[data-part="${part}"]`); await click(testid("part-go")); await paperShown(); };
const current = () => b.ev(`return document.querySelector('${testid("round")}').dataset.item`);
const result = (r) => waitFor(`${testid("round")}[data-result="${r}"]`);
/** Để sau các câu khác, tới khi gặp câu cần thử */
const goTo = async (id) => { for (let k = 0; k < 4 && (await current()) !== id; k++) { await click(testid("menu-open")); await click(testid("menu-skip")); await paperShown(); } expect((await current()) === id, "không tới được câu cần thử"); };
const count = () => b.ev(`return document.querySelector('[data-testid="book-count"]').textContent`);
const noOverflow = async (name) => { const bad = await b.layoutProblems(); expect(bad.length === 0, `${name}: ${bad.join("; ")}`); };
const items = () => prisma.redoItem.findMany({ where: { userId: student.id }, orderBy: { question: { position: "asc" } } });
let score;

try {
  await step("Nộp bài qua API thật: ghi nhận đúng 3 câu sai nhưng chưa câu nào tự vào sổ", async () => {
    await b.goto("/lam-lai", /không có câu nào phải làm lại/);
    const r = await b.ev(`return (await fetch("/api/tests/submit",{method:"POST",headers:{"content-type":"application/json"},body:${JSON.stringify(JSON.stringify({ attemptId: attempt.id, answersArray: qs.map((q, i) => ({ questionId: q.id, answerProvided: i === 3 ? "D" : "" })) }))}})).json()`);
    expect(r.success, JSON.stringify(r));
    score = r.score;
    const list = await items();
    expect(list.length === 3 && !list.some((x) => x.questionId === qs[3].id), `ghi ${list.length} câu`);
    const days = (list[0].dueAt.getTime() - Date.now()) / 86400_000;
    expect(days > 2 && days <= 3, `hẹn ${days} ngày`);
    await b.goto("/lam-lai", /Câu sai em lưu vào sổ sẽ hiện ở đây/);
    await shelf();
    expect((await count()) === "0 câu, đã chắc 0", await count());
  });

  await step("Em bấm Lưu vào sổ dưới từng câu sai thì câu đó mới lên kệ", async () => {
    for (const [i, q] of qs.slice(0, 3).entries()) {
      await b.goto(`/watch/${lessonId}/results/${attempt.id}?cau=${q.id}`, /Câu này chưa có trong sổ/);
      await waitFor(testid("redo-keep"));
      await noOverflow(`nút lưu câu ${i + 1}`);
      if (i === 0) await b.screenshot(path.join(SHOTS, "chua-luu-390.png"));
      await click(testid("redo-keep"));
      await waitFor(testid("redo-kept"));
      if (i === 0) await b.screenshot(path.join(SHOTS, "da-luu-390.png"));
      expect((await items()).filter((x) => x.notedAt).length === i + 1, "lưu sai số câu");
    }
    await b.goto("/lam-lai", /Hẹn em quay lại/);
  });

  await step("Chưa tới ngày: kệ không đòi gì; mở cuốn thấy các phần, đề xếp lại dòng, không lộ đáp án", async () => {
    await b.goto("/", /Chào/);
    expect(!(await b.ev(`return !!document.querySelector('${testid("redo-card")}')`)), "chưa tới ngày mà đã nhắc");
    await shelf();
    expect((await count()) === "3 câu, đã chắc 0", await count());
    expect(await b.ev(`return !document.querySelector('${testid("today")}') && !!document.querySelector('${testid("rest")}') && !document.querySelector('${testid("shop-open")}')`), "chưa tới hẹn mà đã mời ôn, hoặc em không dùng xu mà thấy Tiệm bìa");
    await openBook();
    expect(/Em muốn ôn lại phần nào\?/.test(await b.text()), "chưa hỏi em ôn phần nào");
    expect(await b.ev(`return document.querySelector('[data-part="none"]').textContent.includes("3") && document.querySelector('[data-part="SO.SLIP"]').disabled`), "đếm sai từng phần");
    for (const w of [320, 390, 1366]) { await b.setSize(w, 844); await sleep(400); await noOverflow(`chọn phần ${w}`); await b.screenshot(path.join(SHOTS, `phan-${w}.png`)); }
    await b.setSize(390, 800);
    await click('[data-part="none"]');
    expect(await b.ev(`return document.querySelectorAll('${testid("part-list")} [data-item]').length`) === 3, "danh sách thiếu câu");
    await noOverflow("danh sách câu");
    await click(testid("part-go"));
    await paperShown();
    await goTo((await items())[0].id);
    expect(await b.ev('return document.querySelector(".sl [data-shown]").dataset.shown') === "flow", "đề không xếp lại được dòng");
    const said = await b.ev('return document.querySelector(".sl .chude").getAttribute("aria-label")');
    expect(/góc giữa hai mặt phẳng đó/.test(said) && !/Câu 2/.test(said), `đề sai câu: ${said}`);
    expect(!/Đáp án/.test(await b.text()), "lộ đáp án khi chưa làm");
    for (const w of [320, 390, 1366]) {
      await b.setSize(w, 844);
      await sleep(400);
      await noOverflow(`làm lại ${w}`);
      expect(await b.ev(`return [...document.querySelectorAll(".sl .chude")].every((d) => { const box = d.getBoundingClientRect(); return [...d.querySelectorAll("canvas")].every((c) => { const r = c.getBoundingClientRect(); return r.width > 0 && r.left >= box.left - 1 && r.right <= box.right + 1; }); })`), `chữ của đề tràn khung ở ${w}`);
      await b.screenshot(path.join(SHOTS, `lam-${w}.png`));
    }
    await b.setSize(390, 800);
  });


  await step("Chưa ghi lý do: chạm câu là chọn lý do, câu sang đúng phần, đổi lại được", async () => {
    await openBook();
    await click('[data-part="none"]');
    const id = (await items())[0].id;
    await click(`[data-item="${id}"]`);
    await waitFor(testid("reason-picker"));
    await b.fill(testid("quick-note"), "Đọc lại điều kiện");
    await noOverflow("ghi lý do");
    expect((await items()).every((x) => !x.note), "chưa chọn lý do mà đã lưu");
    await click('[data-quick="SO.BASIC"]');
    await until(async () => { const row = (await items()).find((x) => x.id === id); return row.reason === "SO.BASIC" && row.note === "Đọc lại điều kiện"; }, "chưa lưu lý do");
    await openPart("forget");
    expect((await current()) === id, "câu chưa sang phần Quên cách làm");
    await click(testid("menu-open"));
    await click(testid("menu-reason"));
    await click(testid("reason-change"));
    await click(testid("reason-more"));
    await click('[data-group="CT"]');
    expect(await b.ev(`return document.querySelector("[data-reason]").dataset.reason.startsWith("OX12.")`), "chưa đưa lỗi của đúng chương lên đầu");
    await b.setSize(320, 800);
    await noOverflow("lỗi cụ thể 320");
    await b.setSize(390, 800);
    await click('[data-reason="OX12.DISTABS"]');
    await b.fill(testid("reason-note"), "quên công thức khoảng cách");
    await click(testid("reason-save"));
    await until(async () => (await items()).find((x) => x.id === id).reason === "OX12.DISTABS", "chưa đổi lý do");
    // Hộp ở ngăn dưới đếm theo, mở ra là danh sách đúng loại
    await shelf();
    expect(await b.ev('return document.querySelector(".hop [data-shelf=forget] b").textContent === "1"'), "hộp Quên cách làm chưa đếm");
    await click(".hop [data-shelf=forget]");
    await waitFor(testid("part-list"));
    expect(await b.ev(`return document.querySelector('${testid("part-list")} [data-item]').dataset.item`) === id, "hộp mở sai câu");
    await seen(/quên công thức khoảng cách/);
  });


  await step("Tự làm lại: sai thì thấy lời giải và ghi điều cần nhớ; đúng thì chưa chắc hoặc bỏ khỏi sổ, lấy lại được", async () => {
    await openPart("forget");
    const id = await current();
    expect(await b.ev(`return document.querySelector('${testid("round-check")}').disabled`), "chưa chọn mà đã kiểm tra được");
    await click('[data-key="A"]');
    await click(testid("round-check"));
    await result("sai");
    expect(/Đáp án B/.test(await b.text()), "chưa nói đáp án đúng");
    await noOverflow("làm sai");
    await b.fill(testid("remember"), "Góc vuông là 90 độ");
    await b.screenshot(path.join(SHOTS, "sai-390.png"));
    await waitFor(`${testid("round-next")}:not([disabled])`);
    await click(testid("round-next"));
    await until(async () => (await items()).find((x) => x.id === id).note === "Góc vuông là 90 độ", "chưa lưu điều cần nhớ");
    await waitFor(testid("round-done"));
    await noOverflow("tổng kết");
    await waitFor(`${testid("round-wrong")}:not([disabled])`);
    await click(testid("round-wrong"));
    await paperShown();
    await click('[data-key="B"]');
    await click(testid("round-check"));
    await result("dung");
    expect(!(await items()).find((x) => x.id === id).doneAt, "chưa tới hẹn mà đã ghi là làm lại đúng");
    await noOverflow("làm đúng");
    await b.screenshot(path.join(SHOTS, "dung-390.png"));
    await waitFor(`${testid("round-again")}:not([disabled])`);
    await click(testid("round-again"));
    await until(async () => { const x = (await items()).find((y) => y.id === id); return x.unsure && x.dueAt > new Date(); }, "chưa hẹn lại câu chưa chắc");
    await openPart("forget");
    await click('[data-key="B"]');
    await click(testid("round-check"));
    await result("dung");
    await waitFor(`${testid("round-sure")}:not([disabled])`);
    await click(testid("round-sure"));
    await until(async () => (await items()).find((x) => x.id === id).putAwayAt, "chưa cất");
    await shelf();
    expect((await count()) === "2 câu, đã chắc 1", await count());
    await click(testid("recent"));
    await click(testid("take-back"));
    await until(async () => !(await items()).find((x) => x.id === id).putAwayAt, "chưa lấy lại");
    expect(!(await items()).find((x) => x.id === id).doneAt, "lấy lại mà câu vẫn bị gạch");
  });


  await step("Câu chưa chắc quay lại bằng câu tương tự; chưa tới hẹn thì chỉ chấm", async () => {
    const other = await prisma.test.create({ data: { title: "Đề khác", courseId: (await prisma.course.create({ data: { title: `${TAG}khoá khác`, userId: teacher.id } })).id, pdfUrl: `${BASE_URL}/de-thu-lam-lai.pdf`, duration: 30, showAnswers: true, sections: { create: { name: "Phần 1", questions: { create: [0, 1, 2, 3].map((position) => ({ position, type: "MULTIPLE_CHOICE", correctAnswer: "D" })) } } } }, include: { sections: { include: { questions: { orderBy: { position: "asc" } } } } } });
    await prisma.questionHint.create({ data: { questionId: qs[0].id, level: "CB", answer: "B", twinId: other.sections[0].questions[3].id } });
    await prisma.redoItem.updateMany({ where: { userId: student.id, questionId: qs[0].id }, data: { unsure: true } });
    await openPart("forget");
    await waitFor(testid("twin"));
    expect(/đường kính bằng 10/.test(await b.ev('return document.querySelector(".sl .chude").getAttribute("aria-label")')), "hiện sai câu tương tự");
    await click('[data-key="A"]');
    await click(testid("round-check"));
    await result("sai");
    expect(/Đáp án D/.test(await b.text()), "chưa nói đáp án đúng");
    expect((await items()).every((x) => !x.tries && !x.doneAt), "chưa tới hẹn mà đã ghi lượt làm lại");
    await prisma.questionHint.deleteMany({ where: { questionId: qs[0].id } });
    await prisma.redoItem.updateMany({ where: { userId: student.id }, data: { unsure: false } });
  });

  // step ghi nhận lỗi rồi chạy tiếp, nên dọn dữ liệu thử cả khi một kiểm tra thất bại.
  await prisma.redoItem.updateMany({ where: { userId: student.id }, data: { reason: null, note: null } });

  await step("Màn chữa bài: ghi nhầm dấu ngay dưới câu sai thì câu được gạch", async () => {
    await b.goto(`/watch/${lessonId}/results/${attempt.id}?cau=${qs[1].id}`, /Đã lưu vào sổ/);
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
  await prisma.redoItem.updateMany({ where: { userId: student.id }, data: { reason: null, note: null, doneAt: null, selfClosed: false } });

  await step("Đáp án bẫy: màn chữa bài hỏi em có nhầm chỗ đó không, một chạm là ghi xong", async () => {
    await prisma.studentAnswer.updateMany({ where: { attemptId: attempt.id, questionId: qs[0].id }, data: { answerProvided: "A" } });
    await prisma.questionHint.create({ data: { questionId: qs[0].id, level: "CB", answer: "B", traps: { A: { reason: "OX12.DIR", why: "đọc thẳng các mẫu số" } } } });
    await openBook();
    await click('[data-part="none"]');
    await click(`[data-item="${(await items())[0].id}"]`);
    await waitFor(testid("guess-box"));
    expect(await b.ev('return document.querySelector("[data-testid=guess-box]")?.textContent.includes("Có phải em")'), "trong sổ chưa thấy câu hỏi xác nhận");
    await click(testid("guess-other"));
    await waitFor(testid("quick-note"));
    await b.goto(`/watch/${lessonId}/results/${attempt.id}?cau=${qs[0].id}`, /Em chọn A\. Có phải em đọc thẳng các mẫu số\?/);
    const problems = await b.layoutProblems();
    expect(problems.length === 0, problems.join("; "));
    await b.screenshot(path.join(SHOTS, "bay-390.png"));
    await click(testid("guess-yes"));
    for (let i = 0; i < 40 && !/Đã ghi vào sổ lỗi/.test(await b.text()); i++) await sleep(250);
    expect((await items()).find((x) => x.questionId === qs[0].id)?.reason === "OX12.DIR", "chưa lưu");
  });
  await prisma.redoItem.updateMany({ where: { userId: student.id }, data: { reason: null, note: null } });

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
    await prisma.redoItem.updateMany({ where: { userId: student.id }, data: { reason: null, note: null, doneAt: null, selfClosed: false } });
  });

  await step("Câu làm đúng: một chạm lưu vào sổ, nhắn mình, thấy trong hộp Câu hay, bỏ lưu được", async () => {
    await b.goto(`/watch/${lessonId}/results/${attempt.id}?cau=${qs[3].id}`, /Lưu vào sổ/);
    await click(testid("keep"));
    await waitFor(testid("keep-box"));
    await click(testid("keep-write"));
    await b.fill(testid("keep-text"), "Cách này nhanh hơn");
    await click(testid("keep-save"));
    for (let i = 0; i < 40 && !(await prisma.savedQuestion.findFirst({ where: { userId: student.id, note: "Cách này nhanh hơn" } })); i++) await sleep(250);
    await shelf();
    expect((await count()) === "4 câu, đã chắc 0" && await b.ev('return document.querySelector(".hop [data-shelf=saved] b").textContent') === "1", "câu hay chưa vào kệ");
    await click(".hop [data-shelf=saved]");
    await waitFor(testid("part-list"));
    await seen(/Cách này nhanh hơn/);
    await click(testid("part-go"));
    await paperShown();
    await click('[data-key="D"]');
    await click(testid("round-check"));
    await result("dung");
    expect(!!(await prisma.savedQuestion.findFirst({ where: { userId: student.id } }))?.doneAt, "tự làm đúng mà chưa ghi ngày");
    await waitFor(`${testid("round-sure")}:not([disabled])`);
    await click(testid("round-sure"));
    await until(async () => (await prisma.savedQuestion.findFirst({ where: { userId: student.id } }))?.putAwayAt, "chưa bỏ khỏi sổ");
    await prisma.savedQuestion.deleteMany({ where: { userId: student.id } });
    await shelf();
    expect((await count()) === "3 câu, đã chắc 0", "bỏ rồi mà vẫn đếm");
  });

  await step("Tiệm bìa: mua một lần bằng xu, thay cho cuốn đầu kệ, thiếu xu thì không mua được", async () => {
    await prisma.user.update({ where: { id: student.id }, data: { studentType: "OFFLINE" } });
    await prisma.pointWallet.upsert({ where: { userId: student.id }, create: { userId: student.id, balance: 150 }, update: { balance: 150 } });
    const xu = async () => (await prisma.pointWallet.findUnique({ where: { userId: student.id } })).balance;
    const worn = async () => Object.values((await prisma.redoCover.findUnique({ where: { userId: student.id } }))?.chapters ?? {}).join();
    await shelf();
    await click(testid("shop-open"));
    await waitFor('[data-cover="dem-sao"]');
    expect(await b.ev('return document.querySelectorAll("[data-cover]").length') === 9, "thiếu bìa");
    await click('[data-cover="dem-sao"]');
    expect((await xu()) === 150, "chọn xem mà đã trừ xu");
    for (const w of [320, 390, 1366]) { await b.setSize(w, 844); await sleep(300); await noOverflow(`Tiệm bìa ${w}`); await b.screenshot(path.join(SHOTS, `tiem-${w}.png`)); }
    await b.setSize(390, 844);
    await click(testid("cover-buy"));
    await until(async () => (await xu()) === 50 && (await worn()) === "dem-sao", "mua sai");
    await waitFor('[data-cover="anh-dao"]:not(:disabled)');
    await click('[data-cover="anh-dao"]');
    expect(await b.ev(`return document.querySelector('${testid("cover-buy")}').disabled`) && /còn thiếu 50 xu/.test(await b.text()), "thiếu xu mà vẫn mua được");
    await click('[data-cover="goc"]');
    await until(async () => (await worn()) === "", "chưa về bìa gốc");
    await waitFor('[data-cover="dem-sao"]:not(:disabled)');
    await click('[data-cover="dem-sao"]');
    await until(async () => (await worn()) === "dem-sao" && (await xu()) === 50, "thay lại bìa đã mua mà sai");
    await click(testid("panel-close"));
    for (const w of [320, 390, 768, 1366]) {
      await b.setSize(w, 844);
      await sleep(400);
      await noOverflow(`kệ ${w}`);
      await b.screenshot(path.join(SHOTS, `ke-${w}.png`));
    }
    await b.setSize(390, 844);
  });

  await prisma.redoItem.updateMany({ where: { userId: student.id }, data: { dueAt: new Date(Date.now() - 1000) } });

  await step("Tới hẹn: kệ mời đúng một câu; ôn nhanh đưa câu tới hẹn, làm đúng thì ghi như làm lại", async () => {
    await shelf();
    await waitFor(testid("today-go"));
    await click(testid("today-go"));
    await paperShown();
    await openBook();
    await click(testid("quick"));
    await paperShown();
    for (let i = 0; i < 3; i++) {
      const id = await current(), q = (await items()).find((x) => x.id === id).questionId;
      if (q === qs[0].id) { await click('[data-key="B"]'); await click(testid("round-check")); await result("dung"); await until(async () => (await items()).find((x) => x.id === id).doneAt, "chưa ghi là làm lại đúng"); break; }
      await click(testid("menu-open"));
      await click(testid("menu-skip"));
      await paperShown();
    }
    const list = await items();
    expect(list.map((x) => !!x.doneAt && !x.selfClosed).join() === "true,false,false" && list.map((x) => x.tries).join() === "1,0,0", "ghi sai lượt ôn");
    await prisma.redoTry.deleteMany({ where: { item: { userId: student.id } } });
    await prisma.redoItem.updateMany({ where: { userId: student.id }, data: { doneAt: null, tries: 0, dueAt: new Date(Date.now() - 1000) } });
  });

  await step("Tới ngày: trang chủ có thẻ nhắc, bấm vào mở trang làm lại", async () => {
    await b.goto("/", /Thử lại 1 câu cũ/);
    await click(testid("redo-card"));
    await waitFor(testid("today"));
    await b.goto("/lam-lai", /Thử lại 1 câu cũ/);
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

  await step("Điểm cũ giữ nguyên, trang chủ hết thẻ nhắc, câu làm đúng vẫn ở kệ tới khi em cất", async () => {
    expect((await prisma.studentAttempt.findUnique({ where: { id: attempt.id } })).score === score, "điểm bị đổi");
    await b.goto("/", /Chào/);
    expect(!/Thử lại 1 câu/.test(await b.text()), "vẫn còn thẻ làm lại");
    await shelf();
    expect((await count()) === "3 câu, đã chắc 0", await count());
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
    await servePaper(t);
    try {
      await t.goto(`/teacher/redo/${student.id}?xem=hoc-sinh`, /Thầy đang xem thử sổ của em Trần Thử An/);
      const press = async (sel) => { expect(await t.ev(`const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; e.click(); return true`), `không bấm được ${sel}`); await sleep(400); };
      const wait = async (sel) => { for (let i = 0; i < 60; i++) { if (await t.ev(`return !!document.querySelector(${JSON.stringify(sel)})`)) return; await sleep(250); } throw new Error(`không thấy ${sel}`); };
      // máy chủ vừa bật thì trang có thể chưa nhận bấm: bấm tới khi tiệm mở
      for (let i = 0; i < 20 && !(await t.ev(`return !!document.querySelector('[data-cover]')`)); i++) await press(testid("shop-open"));
      await press('[data-cover="meo-luoi"]');
      await press(testid("cover-buy"));
      await wait('[data-cover="meo-luoi"][aria-pressed="true"]');
      await press(testid("panel-close"));
      await press("[data-book]");
      await wait(testid("quick"));
      await press(testid("quick"));
      await wait('.sl [data-shown="flow"]');
      for (let k = 0; k < 4 && !(await t.ev(`return !!document.querySelector('[data-key="B"]')`)); k++) { await press(testid("menu-open")); await press(testid("menu-skip")); await sleep(800); }
      await press('[data-key="B"]');
      await press(testid("round-check"));
      await wait(`${testid("round")}[data-result="dung"]`);
      await press(testid("round-sure"));
      expect(/đã chắc 1/.test(await t.ev(`return document.querySelector('${testid("book-count")}').textContent`)), "xem thử bấm cất mà kệ không đổi");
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
