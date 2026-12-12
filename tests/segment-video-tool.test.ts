/**
 * Công cụ lập mục lục tự động scripts/segment-video.mjs — các hàm thuần (không gọi AI / mạng).
 * Lỗi thật 12/12/2026 (bài 7.3): AI gán đoạn của video chữa BTVN vào khối ví dụ trên lớp → bảng nối câu rỗng.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

type Block = { max: number; btvnHeader: boolean; heads: Record<number, string> };
type Tool = {
  pdfBlocks: (t: string) => Block[];
  onlineQuestion: (b: Block[], s: number[], block: number, num: number) => number | null;
  fixBlock: (b: Block[], seg: { block: number; num: number; exampleGuess?: string; title?: string }, o?: { homework?: boolean; sections?: number[] }) => { block: number; why: string } | null;
  frameNum: (tl: { t: number; label: string }[], a: number, b: number) => number | null;
  labelRuns: (tl: { t: number; label: string; page?: string }[], every?: number) => { n: number; label: string; first: number; end: number; frames: number; pages: string[] }[];
  missingLabels: (tl: { t: number; label: string; view: string }[], segs: { startSec: number; endSec: number; num: number; title?: string }[]) => { seg: number; t: number; num: number }[];
  stripLabel: (s: string) => string;
  blockByLatex: (b: Block[], block: number, num: number, latex: string) => number | null;
  pickProblem: (pdf: string, screen: string) => { latex: string; from: "pdf" | "screen" | "none" };
  normalizeSegments: (s: { startSec: number; endSec: number; title: string }[], d: number, keep?: (x: { title: string }) => boolean) => { segments: { startSec: number; endSec: number; title: string }[]; notes: string[] };
};
// import() thật (ts-node đổi import() thành require, không nạp được .mjs)
const esmImport = new Function("u", "return import(u)") as (u: string) => Promise<Tool>;
const load = () => esmImport(pathToFileURL(path.join(process.cwd(), "scripts/segment-video.mjs")).href);

// rút gọn từ pdftotext của đề 7.3: khối 1 = ví dụ trên lớp, khối 2 = sau "BÀI TẬP VỀ NHÀ"
const PDF73 = [
  "BÀI 7.3 - TÍNH THỂ TÍCH QUA THIẾT DIỆN",
  "TDHT 1. Tính thể tích vật thể giới hạn bởi hai mặt phẳng x = 0 và x = 2, thiết diện là hình vuông cạnh x",
  "TDHT 2. Tính thể tích khối bê tông cao 2m đặt trên mặt đất, thiết diện có diện tích 5 nhân 0,5 mũ x",
  "TDHT 3. Một chiếc chậu nước có hình dạng như hình bên dưới với chiều cao là 16cm khi đổ nước",
  "                        BÀI TẬP VỀ NHÀ",
  "TDHT 1. Cho vật thể có đáy là hình tròn bán kính 2, thiết diện là tam giác vuông cân",
  "TDHT 2. Tính thể tích vật thể nằm giữa hai mặt phẳng x = 1 và x = 4 thiết diện hình chữ nhật",
  "TDHT 3. Một vật thể có kích thước và hình dáng như hình vẽ, đáy là hình elip có độ dài trục lớn bằng 6 và độ dài trục bé bằng 4",
].join("\n");

describe("Khối đề trong PDF", () => {
  test("pdfBlocks: tiêu đề 'BÀI 7.3' không thành khối; khối 2 sau BÀI TẬP VỀ NHÀ", async () => {
    const { pdfBlocks } = await load();
    const b = pdfBlocks(PDF73);
    assert.equal(b.length, 2);
    assert.deepEqual(b.map((x) => [x.max, x.btvnHeader]), [[3, false], [3, true]]);
  });

  test("fixBlock: video chữa BTVN gán nhầm khối trên lớp → đổi sang khối BTVN (đề khớp)", async () => {
    const { pdfBlocks, fixBlock, onlineQuestion } = await load();
    const b = pdfBlocks(PDF73);
    const seg = { block: 1, num: 3, title: "Chữa câu 3", exampleGuess: "Một vật thể có kích thước và hình dáng như hình vẽ, đáy là hình elip có độ dài trục lớn bằng 6 và độ dài trục bé bằng 4..." };
    assert.equal(onlineQuestion(b, [3], seg.block, seg.num), null); // trước khi sửa: không nối được
    const r = fixBlock(b, seg, { homework: true, sections: [3] });
    assert.equal(r?.block, 2);
    assert.equal(onlineQuestion(b, [3], r!.block, seg.num), 3);
  });

  test("fixBlock: video BTVN, lời thầy không rõ → vẫn về khối BTVN duy nhất; video bài giảng thì giữ", async () => {
    const { pdfBlocks, fixBlock } = await load();
    const b = pdfBlocks(PDF73);
    const seg = { block: 1, num: 2, title: "Chữa câu 2", exampleGuess: "câu này các em làm tương tự" };
    assert.equal(fixBlock(b, seg, { homework: true, sections: [3] })?.block, 2);
    assert.equal(fixBlock(b, seg, { homework: false, sections: [3] }), null);
  });

  test("fixBlock: đã đúng khối thì giữ; bài giảng nhầm sang khối BTVN mà đề khớp khối 1 → về khối 1", async () => {
    const { pdfBlocks, fixBlock } = await load();
    const b = pdfBlocks(PDF73);
    assert.equal(fixBlock(b, { block: 2, num: 3, exampleGuess: "đáy là hình elip có độ dài trục lớn bằng 6 và độ dài trục bé bằng 4" }, { homework: true, sections: [3] }), null);
    const r = fixBlock(b, { block: 2, num: 3, exampleGuess: "Một chiếc chậu nước có hình dạng như hình bên dưới với chiều cao là 16cm" });
    assert.equal(r?.block, 1);
  });

  test("blockByLatex: đề đã chép khớp câu cùng số ở khối khác → đổi khối (bài 6.1 câu 18 Sở Đà Nẵng ở phần 3)", async () => {
    const { pdfBlocks, blockByLatex } = await load();
    const b = pdfBlocks(PDF73);
    const latex = "Một vật thể có kích thước và hình dáng như hình vẽ, đáy là hình elip có độ dài trục lớn bằng $6$ và độ dài trục bé bằng $4$. Khi cắt vật thể…";
    assert.equal(blockByLatex(b, 1, 3, latex), 2);
    assert.equal(blockByLatex(b, 2, 3, latex), null); // đã đúng khối
    assert.equal(blockByLatex(b, 1, 3, "một đề hoàn toàn khác không trùng chữ nào"), null);
  });

  test("fixBlock: số câu không có trong PDF / khối 0 → không đụng", async () => {
    const { pdfBlocks, fixBlock } = await load();
    const b = pdfBlocks(PDF73);
    assert.equal(fixBlock(b, { block: 0, num: 0 }), null);
    assert.equal(fixBlock(b, { block: 1, num: 9, exampleGuess: "x" }, { homework: true, sections: [3] }), null);
  });
});

describe("Đối chiếu khung hình", () => {
  test("frameNum: lấy số câu chiếm đa số trong đoạn; ít khung / lẫn lộn → null", async () => {
    const { frameNum } = await load();
    const tl = [
      { t: 735, label: "TDHT 1" }, { t: 780, label: "TDHT 1" }, { t: 825, label: "TDHT 2" },
      { t: 1365, label: "TDHT 6" }, { t: 1410, label: "TDHT 6" }, { t: 1455, label: "" }, { t: 1500, label: "Ví dụ 6" },
    ];
    assert.equal(frameNum(tl, 1360, 1600), 6);
    assert.equal(frameNum(tl, 700, 800), 1);
    assert.equal(frameNum(tl, 700, 850), 1); // 2/3 = TDHT 1
    assert.equal(frameNum(tl, 820, 830), null); // chỉ 1 khung
  });

  test("labelRuns: gộp khung cùng nhãn thành quãng; bỏ khung lẻ kẹp giữa (thầy kéo lên xem câu cũ); khung trống không cắt quãng", async () => {
    const { labelRuns } = await load();
    // nhãn thật bài 7.1 (tài liệu giảng 37 trang)
    const tl = [
      { t: 690, label: "Ví dụ 1", page: "3/37" }, { t: 735, label: "", page: "" }, { t: 780, label: "Ví dụ 1", page: "3/37" },
      { t: 1005, label: "Ví dụ 2", page: "3/37" }, { t: 1050, label: "Ví dụ 3", page: "4/37" },
      { t: 1635, label: "Ví dụ 5", page: "4/37" }, { t: 1995, label: "Ví dụ 3", page: "4/37" }, { t: 2040, label: "Ví dụ 5", page: "4/37" },
      { t: 2310, label: "Ví dụ 6", page: "5/37" },
    ];
    const r = labelRuns(tl, 45);
    assert.deepEqual(r.map((x) => [x.n, x.first, x.end, x.frames]), [[1, 690, 825, 2], [2, 1005, 1050, 1], [3, 1050, 1095, 1], [5, 1635, 2085, 2], [6, 2310, 2355, 1]]);
    assert.deepEqual(r[0].pages, ["3/37"]);
  });

  test("missingLabels: câu hiện trên màn hình mà không đoạn nào ghi → báo ở đoạn chứa nó (bài 7.3: VD13 nuốt TDHT 14)", async () => {
    const { missingLabels } = await load();
    const tl = [
      { t: 735, label: "TDHT 1", view: "đề" }, // trước đoạn đầu → bỏ qua
      { t: 3705, label: "TDHT 13", view: "đề" },
      { t: 4425, label: "TDHT 14", view: "đề" },
      { t: 4470, label: "TDHT 14", view: "lời giải/bảng" },
      { t: 5055, label: "TDHT 10", view: "đề" },
      { t: 8385, label: "TDHT 12", view: "lời giải/bảng" }, // không phải khung đề
    ];
    const segs = [{ startSec: 3770, endSec: 5020, num: 13 }, { startSec: 5020, endSec: 8370, num: 10 }, { startSec: 8370, endSec: 9558, num: 11 }];
    assert.deepEqual(missingLabels(tl, segs), [{ seg: 0, t: 4425, num: 14 }]);
    // số trong TÊN đoạn cũng tính là "có" (bài giảng chiếu tài liệu khác: title "VD14" nhưng num PDF = 0)
    assert.deepEqual(missingLabels(tl, [{ ...segs[0], num: 0, title: "VD13: cốc" }, { startSec: 4400, endSec: 5020, num: 0, title: "VD14: tòa nhà" }]), []);
  });

  test("pickProblem: đề PDF khớp màn hình → dùng PDF; khác hẳn (tài liệu khác trùng số) → dùng màn hình", async () => {
    const { pickProblem } = await load();
    const pdf = "Một vật thể có kích thước và hình dáng như hình vẽ, đáy là hình elip có độ dài trục lớn bằng $6$ và độ dài trục bé bằng $4$.";
    const screenSame = "Một vật thể có kích thước và hình dáng như hình vẽ, đáy là hình elip có độ dài trục lớn bằng 6, trục bé bằng 4";
    assert.equal(pickProblem(pdf, screenSame).from, "pdf");
    // bài 7.1: tài liệu giảng "Ví dụ 4: bình gốm" ≠ PDF BTVN "TDHT 4"
    const screenOther = "Một bác thợ gốm làm một cái bình có dạng khối tròn xoay, tính thể tích bên trong cái bình";
    assert.deepEqual(pickProblem("Tính thể tích khối tròn xoay khi quay hình phẳng giới hạn bởi $y = \\sqrt{x}$, trục $Ox$ và $x = 4$", screenOther), { latex: screenOther, from: "screen" });
    assert.equal(pickProblem(pdf, "").from, "pdf"); // màn hình không đọc được → tin PDF
    // bài 7.1: màn hình có ghi chú của thầy ở đầu → vẫn là cùng câu
    const pdf75 = "Cho các nửa đường tròn như hình vẽ sau, trong đó đường kính của nửa đường tròn lớn gấp đôi đường kính của nửa đường tròn nhỏ. Biết rằng nửa hình tròn đường kính $AB$ có diện tích là $32\\pi$";
    const scr75 = "[HAY] [Cần tự gắn trục tìm hàm - demo cho buổi sau] Cho các nửa đường tròn như hình vẽ sau, trong đó đường kính của nửa đường tròn lớn gấp đôi";
    assert.equal(pickProblem(pdf75, scr75).from, "pdf");
    assert.equal(pickProblem("", "").from, "none");
    const { stripLabel } = await load();
    assert.equal(stripLabel("Ví dụ 2: Thể tích khối tròn xoay"), "Thể tích khối tròn xoay");
    assert.equal(stripLabel("TDHT 5. [HOT] Từ một quả cầu"), "[HOT] Từ một quả cầu");
    assert.equal(stripLabel("Cho hàm số $y = x^2$"), "Cho hàm số $y = x^2$");
    assert.equal(stripLabel("Ví dụ 6 [Ý nghĩa hình học]: Tính tích phân"), "Tính tích phân"); // bài 6.1
  });

  test("normalizeSegments: đoạn < 75 s bị bỏ và ghi lại để thầy biết", async () => {
    const { normalizeSegments } = await load();
    const r = normalizeSegments([
      { startSec: 0, endSec: 600, title: "Lý thuyết" },
      { startSec: 600, endSec: 645, title: "Câu 5 (lướt)" },
      { startSec: 645, endSec: 1200, title: "Câu 6" },
    ], 1200);
    assert.deepEqual(r.segments.map((x) => x.title), ["Lý thuyết", "Câu 6"]);
    assert.ok(r.notes.some((n) => n.includes("Câu 5")));
    // video bài giảng: khung hình xác nhận → giữ đoạn 30–75 s; dưới 30 s thì vẫn bỏ
    const k = normalizeSegments([
      { startSec: 778, endSec: 812, title: "VD1" },
      { startSec: 812, endSec: 830, title: "VD2" },
    ], 1200, () => true);
    assert.deepEqual(k.segments.map((x) => x.title), ["VD1"]);
  });
});
