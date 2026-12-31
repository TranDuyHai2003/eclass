/**
 * E2E làm bài kiểm tra: vào bài → làm đủ ba loại câu → lưu nháp → nộp → kết quả, và dữ liệu trang của học sinh.
 *
 * Cần server production đang chạy (BASE_URL; `next dev` chèn thêm dữ liệu gỡ lỗi vào trang nên không dùng để kiểm phần dữ liệu)
 * và DB local. Tự tạo/xoá khoá học + tài khoản thử.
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
const TAG = "e2e-taking-";
const SECRET = "BIMATLOIGIAI";
const SHORT = "73915";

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

const testData = (title, showAnswers) => ({
  title, showAnswers, pdfUrl: "x.pdf", duration: 15, accessCode: SECRET,
  explanation: `https://example.test/${SECRET}.pdf`,
  solutionVideos: [{ title: "Chữa", url: `https://example.test/${SECRET}.mp4` }],
  sections: {
    create: [
      { name: "Phần 1", position: 0, questions: { create: [{ position: 0, type: "MULTIPLE_CHOICE", correctAnswer: "A", explanation: SECRET, videoUrl: SECRET }] } },
      { name: "Phần 2", position: 1, questions: { create: [{ position: 0, type: "MULTIPLE_CHOICE_GROUP", subQuestions: { create: ["T", "F", "F", "T"].map((correctAnswer, position) => ({ correctAnswer, position })) } }] } },
      { name: "Phần 3", position: 2, questions: { create: [{ position: 0, type: "SHORT_ANSWER", correctAnswer: SHORT }] } },
    ],
  },
});
const TEST_INCLUDE = { sections: { orderBy: { position: "asc" }, include: { questions: { include: { subQuestions: { orderBy: { position: "asc" } } } } } } };

await cleanup();
const teacher = await prisma.user.create({ data: { email: `${TAG}gv@test.local`, name: `${TAG}Thầy`, role: "TEACHER", isApproved: true } });
const student = await prisma.user.create({ data: { email: `${TAG}hs@test.local`, name: `${TAG}Học sinh`, role: "STUDENT", isApproved: true } });
const course = await prisma.course.create({
  data: {
    title: `${TAG}Khoá thử làm bài`, userId: teacher.id, isPublished: true,
    finalTest: { create: testData("Đề ẩn đáp án", false) },
    enrollments: { create: { userId: student.id, status: "ACTIVE" } },
    chapters: { create: [{ title: "Chương 1", position: 0, isPublished: true, lessons: { create: [{ title: "Bài kiểm tra thử", position: 0, isPublished: true, type: "QUIZ", test: { create: testData("Đề cho xem đáp án", true) } }] } }] },
  },
  include: { finalTest: { include: TEST_INCLUDE }, chapters: { include: { lessons: { include: { test: { include: TEST_INCLUDE } } } } } },
});
const lesson = course.chapters[0].lessons[0];
const hidden = course.finalTest;

const cookieOf = async (u) => `authjs.session-token=${await encode({ salt: "authjs.session-token", secret: process.env.AUTH_SECRET, token: { sub: u.id, role: u.role, isApproved: true }, maxAge: 3600 })}`;
const studentCookie = await cookieOf(student);
const teacherCookie = await cookieOf(teacher);
/** Toàn bộ dữ liệu trang trình duyệt nhận được: bản HTML và bản chuyển trang (RSC) */
async function pageData(url, cookie = studentCookie) {
  const [html, rsc] = await Promise.all(
    [{}, { RSC: "1" }].map(async (h) => {
      const r = await fetch(BASE_URL + url, { headers: { cookie, ...h }, redirect: "manual" });
      expect(r.status === 200, `${url} trả ${r.status}`);
      return r.text();
    }),
  );
  return html + rsc;
}
const post = async (url, body) => (await fetch(BASE_URL + url, { method: "POST", headers: { cookie: studentCookie, "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) })).json();
const PRIVATE = ["correctAnswer", "explanation", "solutionVideos", "solutionAnchors", "accessCode", SECRET, SHORT];
const found = (data, words) => words.filter((w) => data.includes(w));

let b;
try {
  for (const [name, url, mustHave] of [
    ["Trang vào bài", `/watch/${lesson.id}`, "Bài kiểm tra thử"],
    ["Trang làm bài", `/watch/${lesson.id}/quiz`, lesson.test.sections[1].questions[0].subQuestions[0].id],
    ["Trang thi cuối khoá", `/courses/${course.id}/final-test`, hidden.sections[1].questions[0].subQuestions[0].id],
  ]) {
    await step(`${name}: chỉ có dữ liệu cần để làm bài`, async () => {
      const data = await pageData(url);
      expect(data.includes(mustHave), "trang không có nội dung đề (kiểm tra sai trang?)");
      const bad = found(data, PRIVATE);
      expect(bad.length === 0, `trang còn: ${bad.join(", ")}`);
    });
  }

  b = await openBrowser({ baseUrl: BASE_URL, token: studentCookie.split("=")[1], width: 1366, height: 900 });
  const cards = `[...document.querySelectorAll("button")].filter(e=>e.offsetParent)`;
  /** Bấm nút thứ n trong các nút đang hiện có đúng chữ này */
  const clickNth = async (label, n) => {
    expect(await b.ev(`const e=${cards}.filter(e=>e.innerText.trim()===${JSON.stringify(label)})[${n}]; if(!e) return false; e.click(); return true;`), `thiếu nút ${label} #${n}`);
    await sleep(100);
  };
  const chosen = () => b.ev(`return [...${cards}.filter(e=>/^(A|B|C|D|Đúng|Sai)$/.test(e.innerText.trim())&&e.getAttribute("aria-pressed")==="true").map(e=>e.innerText.trim()), document.querySelector('input[placeholder="Nhập đáp số"]')?.value]`);
  const want = JSON.stringify(["A", "Đúng", "Sai", "Đúng", "Đúng", SHORT]);

  await step("Làm đủ ba loại câu, nháp lưu lên máy chủ và khôi phục khi mở lại ở máy khác", async () => {
    await b.goto(`/watch/${lesson.id}/quiz`, /PHẦN 3/i);
    await clickNth("A", 0);
    for (const [i, v] of ["Đúng", "Sai", "Đúng", "Đúng"].entries()) await clickNth(v, i); // ý c sai
    await b.fill('input[placeholder="Nhập đáp số"]', SHORT);
    expect(JSON.stringify(await chosen()) === want, `chọn không đúng: ${JSON.stringify(await chosen())}`);
    let drafts = 0;
    for (let i = 0; i < 40 && drafts < 3; i++) {
      await sleep(250);
      drafts = await prisma.studentAnswer.count({ where: { attempt: { testId: lesson.test.id, userId: student.id, completedAt: null } } });
    }
    expect(drafts === 3, `nháp có ${drafts}/3 câu`);
    await b.ev("localStorage.clear()");
    // Chặn lưu ngược lúc rời trang: xoá nháp ở trang trắng cùng gốc rồi mới mở lại
    await b.goto("/courses", /./);
    await b.ev("localStorage.clear()");
    await b.goto(`/watch/${lesson.id}/quiz`, /PHẦN 3/i);
    let now;
    for (let i = 0; i < 20 && JSON.stringify(now) !== want; i++) {
      await sleep(250);
      now = await chosen();
    }
    expect(JSON.stringify(now) === want, `khôi phục sai: ${JSON.stringify(now)}`);
  });

  await step("Bấm lại ô đang chọn không mất đáp án; Xoá chọn thì bỏ; nộp khi còn thiếu có hộp chỉ từng câu, bấm số câu quay về làm", async () => {
    await clickNth("A", 0);
    expect(JSON.stringify(await chosen()) === want, `bấm lại mất đáp án: ${JSON.stringify(await chosen())}`);
    await clickNth("Đúng", 0); // chọn câu đúng sai làm câu đang làm
    await clickNth("Xoá chọn", 0);
    expect((await chosen()).filter((v) => v === "Đúng" || v === "Sai").length === 0, "Xoá chọn chưa xoá bốn ý");
    await clickNth("Đúng", 0);
    expect(await b.waitText(/Còn ý b, c, d/, 2000), "không báo ý còn thiếu");
    await b.click(/nộp bài/, "button");
    expect(await b.waitText(/Còn 1 câu chưa xong/, 3000), "không hiện hộp câu thiếu");
    expect(await b.ev(`const e=document.querySelector('[role="alertdialog"] [aria-label^="Câu"]'); if(!e) return false; e.click(); return true;`), "hộp thiếu số câu");
    await sleep(500);
    expect(await b.ev(`return !document.querySelector('[role="alertdialog"]')`), "bấm số câu mà hộp không đóng");
    for (const [i, v] of ["Đúng", "Sai", "Đúng", "Đúng"].entries()) await clickNth(v, i);
    expect(JSON.stringify(await chosen()) === want, `làm lại không đúng: ${JSON.stringify(await chosen())}`);
  });

  await step("Nộp bài: chấm đúng (1 + 0,5 + 1 trên 3 câu = 8,33) và màn kết quả chữa được từng câu", async () => {
    await b.click(/nộp bài/, "button");
    expect(await b.waitText(/Chữa từng câu/, 20000), "không sang màn kết quả");
    const a = await prisma.studentAttempt.findFirst({ where: { testId: lesson.test.id, userId: student.id }, include: { answers: { include: { subAnswers: true, question: true } } } });
    expect(a?.completedAt && a.score === 8.33, `điểm ${a?.score}`);
    const pts = Object.fromEntries(a.answers.map((x) => [x.question.type, x.pointsAwarded]));
    expect(pts.MULTIPLE_CHOICE === 1 && pts.MULTIPLE_CHOICE_GROUP === 0.5 && pts.SHORT_ANSWER === 1, JSON.stringify(pts));
    expect(await b.waitText(/8[.,]33/, 3000), "màn kết quả không hiện điểm");
    const data = await pageData(`/watch/${lesson.id}/results/${a.id}`);
    expect(data.includes(SHORT) && data.includes(SECRET), "đề cho xem đáp án mà thiếu đáp án / lời giải");
    expect(b.errors.length === 0, `lỗi JS: ${b.errors.join("; ")}`);
  });

  await step("Đề ẩn đáp án: chấm đúng, màn kết quả có điểm và tổng số câu, không có kết quả từng câu", async () => {
    const [mc, group, short] = hidden.sections.map((s) => s.questions[0]);
    const { attempt } = await post(`/api/tests/${hidden.id}/attempt`);
    const res = await post("/api/tests/submit", {
      attemptId: attempt.id,
      answersArray: [
        { questionId: mc.id, answerProvided: "B" },
        { questionId: group.id, answerProvided: "", subAnswers: group.subQuestions.map((s, i) => ({ subQuestionId: s.id, answerProvided: ["T", "F", "T", "T"][i] })) },
        { questionId: short.id, answerProvided: SHORT },
      ],
    });
    expect(res.success && res.score === 5, JSON.stringify(res));
    expect(!("answers" in res) && found(JSON.stringify(res), PRIVATE).length === 0, "trả lời nộp bài có dữ liệu thừa");
    const url = `/courses/${course.id}/final-test/results/${attempt.id}`;
    const data = await pageData(url);
    expect(data.includes(group.subQuestions[0].id), "trang kết quả không có bài làm");
    expect(!data.includes(SECRET), "trang còn lời giải");
    expect(!/isCorrect\\*":\s*(true|false)/.test(data), "trang còn kết quả từng câu / từng ý");
    expect(!/correctAnswer\\*":\s*\\*"[^"\\]/.test(data), "trang còn đáp án");
    await b.goto(url, /Đã nộp bài thành công/);
    expect(await b.waitText(/Đúng 1\s*Sai 2/, 3000), "thiếu tổng số câu đúng / sai");
    expect(!(await b.waitText(/Chữa từng câu/, 500)), "đề ẩn đáp án mà hiện tab chữa bài");
    const forTeacher = await pageData(url, teacherCookie);
    expect(forTeacher.includes(SHORT) && /isCorrect\\*":\s*true/.test(forTeacher), "giáo viên không xem được đáp án");
  });
} finally {
  await b?.close?.();
  await cleanup();
  await prisma.$disconnect();
}
console.log(failed ? `\n${failed} bước lỗi` : "\nTất cả đạt");
process.exit(failed ? 1 : 0);
