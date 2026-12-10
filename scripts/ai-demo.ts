/**
 * Tạo bộ dữ liệu THỬ TAY Trợ lý AI trên DB local (docs/ai-reviews/ai-tim-bai/PLAN.md): lớp + học sinh có mật khẩu,
 * khoá có 2 bài (video YouTube bài giảng + video chữa BTVN), đoạn video, đề 2 phần đã nối câu 1 và câu 3, mã API v1
 * để thử luồng tdk.py bằng curl. Chạy lại = xoá và tạo mới (dữ liệu nhận ra bằng tiền tố "[AI demo]").
 *
 *   node --no-experimental-strip-types -r ./tests/setup/register.cjs scripts/ai-demo.ts          # tạo
 *   node --no-experimental-strip-types -r ./tests/setup/register.cjs scripts/ai-demo.ts --xoa    # dọn
 *
 * Web dev phải đang chạy với AI_FAKE=1 (AI giả lập, khớp từ khoá) hoặc GEMINI_API_KEY (AI thật).
 * register.cjs chặn DB không phải localhost — không chạy nhầm lên production được.
 */
import { hash } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { generateApiKey } from "@/lib/lesson-api";
import { segmentHash } from "@/lib/segment-api";

const TAG = "[AI demo] ";
const EMAIL_HS = "hs.ai.demo@test.local";
const EMAIL_GV = "gv.ai.demo@test.local";
const PASSWORD = "demo1234";
const VIDEO = "https://www.youtube.com/watch?v=aqz-KE-bpKQ"; // video công khai dài ~10 phút, chỉ để tua thử
const BASE = process.env.BASE_URL || "http://localhost:3000";

async function clean() {
  await prisma.course.deleteMany({ where: { title: { startsWith: TAG } } });
  await prisma.apiKey.deleteMany({ where: { name: { startsWith: TAG } } });
  await prisma.user.deleteMany({ where: { email: { in: [EMAIL_HS, EMAIL_GV] } } });
  await prisma.studyClass.deleteMany({ where: { name: { startsWith: TAG } } });
}

async function main() {
  await clean();
  if (process.argv.includes("--xoa")) {
    console.log("Đã xoá dữ liệu thử.");
    return;
  }
  const pw = await hash(PASSWORD, 10);
  const cls = await prisma.studyClass.create({ data: { name: `${TAG}Lớp 12A` } });
  const teacher = await prisma.user.create({ data: { email: EMAIL_GV, name: "Thầy (demo AI)", role: "TEACHER", isApproved: true, password: pw } });
  const student = await prisma.user.create({ data: { email: EMAIL_HS, name: "Học sinh (demo AI)", role: "STUDENT", isApproved: true, password: pw, classId: cls.id, studentType: "OFFLINE" } });

  const course = await prisma.course.create({
    data: {
      title: `${TAG}Toán 12 — Hàm số & Tích phân`,
      userId: teacher.id,
      isPublished: true,
      level: "BASIC",
      classes: { connect: { id: cls.id } },
      chapters: {
        create: [
          {
            title: "Chương 1: Hàm số",
            position: 0,
            isPublished: true,
            lessons: {
              create: [
                { title: "Bài 1: Tính đơn điệu và cực trị của hàm số", position: 0, isPublished: true, type: "VIDEO", videoUrl: VIDEO, hasHomework: true, homeworkVideoUrl: VIDEO },
                { title: "Bài 2: Tiệm cận và đồ thị hàm số", position: 1, isPublished: true, type: "VIDEO", videoUrl: VIDEO },
              ],
            },
          },
          {
            title: "Chương 2: Nguyên hàm – Tích phân",
            position: 1,
            isPublished: true,
            lessons: { create: [{ title: "Bài 3: Tích phân từng phần", position: 0, isPublished: true, type: "VIDEO", videoUrl: VIDEO }] },
          },
        ],
      },
    },
    include: { chapters: { orderBy: { position: "asc" }, include: { lessons: { orderBy: { position: "asc" } } } } },
  });
  const [l1, l2] = course.chapters[0].lessons;
  const l3 = course.chapters[1].lessons[0];

  type Seg = { startSec: number; endSec: number; title: string; exampleLatex: string; summary: string; tags: string[]; difficulty?: string };
  const put = async (lessonId: string, videoSource: "LECTURE" | "HOMEWORK", segs: Seg[]) => {
    const out = [];
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      out.push(await prisma.videoSegment.create({ data: { lessonId, videoSource, position: i, startSec: s.startSec, endSec: s.endSec, title: s.title, exampleLatex: s.exampleLatex, summary: s.summary, tags: s.tags, difficulty: s.difficulty ?? "TB", textHash: segmentHash(s) } }));
    }
    return out;
  };
  const lec1 = await put(l1.id, "LECTURE", [
    { startSec: 45, endSec: 180, title: "VD1: Xét tính đơn điệu bằng đạo hàm", exampleLatex: "Xét tính đơn điệu của hàm số $y = x^3 - 3x^2 + 2$", summary: "Tính $y'$, giải $y' = 0$, lập bảng xét dấu, kết luận khoảng đồng biến / nghịch biến", tags: ["đơn điệu", "đồng biến", "nghịch biến", "đạo hàm"] },
    { startSec: 180, endSec: 330, title: "VD2: Tìm m để hàm số đồng biến trên R", exampleLatex: "Tìm $m$ để $y = x^3 + mx^2 + 3x + 1$ đồng biến trên $\\mathbb{R}$", summary: "Điều kiện $y' \\ge 0$ với mọi $x$: $a > 0$ và $\\Delta' \\le 0$", tags: ["đơn điệu", "tham số m", "đồng biến trên R"], difficulty: "KHÁ" },
    { startSec: 330, endSec: 480, title: "VD3: Tìm cực trị của hàm số", exampleLatex: "Tìm cực trị của hàm số $y = x^4 - 2x^2 + 3$", summary: "Giải $y' = 0$, xét dấu $y'$ đổi dấu qua nghiệm → cực đại / cực tiểu", tags: ["cực trị", "cực đại", "cực tiểu"] },
    { startSec: 480, endSec: 590, title: "VD4: Tìm m để hàm số có 3 cực trị", exampleLatex: "Tìm $m$ để $y = x^4 - 2mx^2 + 1$ có ba điểm cực trị", summary: "Hàm trùng phương có 3 cực trị khi $ab < 0$ → $m > 0$", tags: ["cực trị", "tham số m", "hàm trùng phương"], difficulty: "KHÁ" },
  ]);
  const hw1 = await put(l1.id, "HOMEWORK", [
    { startSec: 20, endSec: 150, title: "Chữa câu 1 BTVN: khoảng nghịch biến", exampleLatex: "Hàm số $y = -x^3 + 3x + 1$ nghịch biến trên khoảng nào?", summary: "$y' = -3x^2 + 3$, nghịch biến khi $y' < 0$", tags: ["đơn điệu", "nghịch biến"] },
    { startSec: 150, endSec: 300, title: "Chữa câu 3 BTVN: giá trị cực tiểu", exampleLatex: "Giá trị cực tiểu của hàm số $y = x^3 - 3x + 2$", summary: "Cực tiểu tại $x = 1$, $y_{CT} = 0$", tags: ["cực trị", "cực tiểu"] },
  ]);
  await put(l2.id, "LECTURE", [
    { startSec: 60, endSec: 200, title: "VD1: Tìm tiệm cận đứng và tiệm cận ngang", exampleLatex: "Tìm các tiệm cận của đồ thị $y = \\dfrac{2x + 1}{x - 1}$", summary: "Tiệm cận đứng $x = 1$ (mẫu = 0), tiệm cận ngang $y = 2$ (giới hạn tại vô cực)", tags: ["tiệm cận", "tiệm cận đứng", "tiệm cận ngang"] },
  ]);
  await put(l3.id, "LECTURE", [
    { startSec: 30, endSec: 240, title: "VD1: Tích phân từng phần với $x e^x$", exampleLatex: "Tính $I = \\int_0^1 x e^x \\,dx$", summary: "Đặt $u = x$, $dv = e^x dx$ → $I = [x e^x]_0^1 - \\int_0^1 e^x dx = 1$", tags: ["tích phân", "từng phần", "mũ"] },
    { startSec: 240, endSec: 420, title: "VD2: Tích phân từng phần với $x \\sin x$", exampleLatex: "Tính $\\int_0^{\\pi} x \\sin x \\,dx$", summary: "Đặt $u = x$, $dv = \\sin x\\,dx$", tags: ["tích phân", "từng phần", "lượng giác"] },
  ]);

  const test = await prisma.test.create({
    data: {
      lessonId: l1.id,
      title: "BTVN Bài 1: Đơn điệu – Cực trị",
      pdfUrl: "https://cdn.teacherduc.me/documents/de-mau.pdf",
      duration: 20,
      type: "HOMEWORK",
      sections: {
        create: [
          { name: "Phần 1: Trắc nghiệm", position: 0, questions: { create: [{ position: 0, type: "MULTIPLE_CHOICE", correctAnswer: "A" }, { position: 1, type: "MULTIPLE_CHOICE", correctAnswer: "B" }] } },
          { name: "Phần 2: Trả lời ngắn", position: 1, questions: { create: [{ position: 0, type: "SHORT_ANSWER", correctAnswer: "0" }] } },
        ],
      },
    },
    include: { sections: { orderBy: { position: "asc" }, include: { questions: { orderBy: { position: "asc" } } } } },
  });
  const [q1, q2] = test.sections[0].questions;
  const q3 = test.sections[1].questions[0];
  await prisma.questionVideoMap.createMany({
    data: [
      { questionId: q1.id, segmentId: lec1[0].id, note: "đơn điệu" },
      { questionId: q1.id, segmentId: hw1[0].id, note: "chữa BTVN" },
      { questionId: q3.id, segmentId: hw1[1].id },
    ],
  });

  const k = generateApiKey();
  await prisma.apiKey.create({ data: { name: `${TAG}tdk.py`, prefix: k.prefix, keyHash: k.keyHash, userId: teacher.id, courseIds: [] } });

  console.log(`
ĐÃ TẠO DỮ LIỆU THỬ (DB local). Mở ${BASE}

1) Học sinh — đăng nhập ${BASE}/login
   Email: ${EMAIL_HS}   Mật khẩu: ${PASSWORD}   (lớp "${cls.name}", thấy khoá "${course.title}")
   • Trang bài 1 (video + ?t=):   ${BASE}/watch/${l1.id}
   • Làm BTVN bài 1 (nút cạnh câu, Mini-Player): ${BASE}/watch/${l1.id}/quiz
       câu 1 đã nối 2 đoạn (bài giảng VD1 + chữa BTVN) → "Xem thầy giảng"; câu 2 chưa nối → "Hỏi AI"; phần 2 câu 1 → nối video chữa BTVN
   • Nút nổi "Hỏi AI" góc phải dưới: thử gõ
       "Xét tính đơn điệu của hàm số y = x^3 - 3x^2"      → VD1 bài 1 (phút 0:45)
       "Tìm m để hàm số y = x^4 - 2mx^2 + 1 có 3 cực trị" → VD4 bài 1 (phút 8:00)
       "Tính tích phân từng phần của x e^x"               → VD1 bài 3
       "Tìm tiệm cận của đồ thị hàm số"                   → VD1 bài 2
       "Xác suất gieo hai con xúc xắc"                    → AI chưa thấy video (không có đoạn nào)
     Lưu ý: AI giả lập (AI_FAKE=1) chỉ khớp theo TỪ trùng nhau, không hiểu dạng toán — muốn xem AI chọn đúng dạng
     và đọc ảnh chụp đề thì đặt GEMINI_API_KEY trong .env, bỏ AI_FAKE rồi chạy lại web dev

2) Thầy — đăng nhập ${EMAIL_GV} / ${PASSWORD}
   • Thống kê: ${BASE}/teacher/ai-stats
   • Admin bật/tắt + hạn mức: ${BASE}/admin/settings (cần tài khoản ADMIN)

3) Luồng tdk.py (API v1) — mã API (chỉ hiện 1 lần): ${k.key}
   Xem đoạn:   curl -s ${BASE}/api/v1/lessons/${l1.id}/segments -H "Authorization: Bearer ${k.key}" | jq .
   Xem map:    curl -s ${BASE}/api/v1/lessons/${l1.id}/test-video-map -H "Authorization: Bearer ${k.key}" | jq .
   Đẩy lại đoạn bài 2 (thêm 1 đoạn mới, giữ đoạn cũ vì chữ không đổi):
     curl -s -X PUT ${BASE}/api/v1/lessons/${l2.id}/segments -H "Authorization: Bearer ${k.key}" -H "Content-Type: application/json" -d '{"videoSource":"LECTURE","segments":[{"startSec":60,"endSec":200,"title":"VD1: Tìm tiệm cận đứng và tiệm cận ngang","exampleLatex":"Tìm các tiệm cận của đồ thị $y = \\\\dfrac{2x + 1}{x - 1}$","summary":"Tiệm cận đứng $x = 1$ (mẫu = 0), tiệm cận ngang $y = 2$ (giới hạn tại vô cực)","tags":["tiệm cận","tiệm cận đứng","tiệm cận ngang"]},{"startSec":200,"endSec":330,"title":"VD2: Khảo sát và vẽ đồ thị hàm bậc ba","exampleLatex":"Khảo sát sự biến thiên và vẽ đồ thị $y = x^3 - 3x$","summary":"TXĐ, đạo hàm, bảng biến thiên, điểm đặc biệt, vẽ","tags":["khảo sát","đồ thị","hàm bậc ba"]}]}' | jq '.created, (.segments|map(.title))'
   Nối câu 2 với đoạn VD3 (cực trị) bằng số câu + vị trí đoạn:
     curl -s -X PUT ${BASE}/api/v1/lessons/${l1.id}/test-video-map -H "Authorization: Bearer ${k.key}" -H "Content-Type: application/json" -d '{"map":[{"question":1,"videoSource":"LECTURE","segmentIndex":0},{"question":1,"videoSource":"HOMEWORK","segmentIndex":0},{"question":2,"videoSource":"LECTURE","segmentIndex":2},{"section":2,"index":1,"videoSource":"HOMEWORK","segmentIndex":1}]}' | jq '.map|map({question,section,index,title})'
     → tải lại trang làm BTVN: câu 2 đổi thành "Xem thầy giảng"

Dọn: node --no-experimental-strip-types -r ./tests/setup/register.cjs scripts/ai-demo.ts --xoa
`);
  void q2;
  void student;
}

main()
  .catch((e) => {
    console.error("❌", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
