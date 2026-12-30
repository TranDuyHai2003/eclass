/**
 * Danh mục lỗi hai tầng cho học sinh tự chọn: sáu nhóm lớn dễ bấm → lỗi cụ thể (lỗi chung + lỗi riêng của phần đang học).
 * Thuần, dùng cả ở máy chủ và trình duyệt. DB lưu mã "nhóm hoặc phần.mã lỗi", mã đã lưu thì không đổi, chỉ thêm.
 */
import { TOPICS, type Entry } from "./topics";

export type GroupCode = "TINH" | "DE" | "GHI" | "CT" | "CACH" | "GIO" | "CHUA";
export interface Group {
  code: GroupCode;
  label: string;
  hint: string;
  /** Nhầm lẫn: ghi xong là gạch. Còn lại là chưa vững: vẫn phải làm lại */
  careless: boolean;
}
/** Sáu nhóm để em chọn */
export const GROUPS: readonly Group[] = [
  { code: "TINH", label: "Tính toán", hint: "Nhầm dấu, bấm máy", careless: true },
  { code: "DE", label: "Đọc đề", hint: "Sót chữ, nhầm câu hỏi", careless: true },
  { code: "GHI", label: "Ghi đáp án", hint: "Chọn nhầm, gõ nhầm", careless: true },
  { code: "CT", label: "Công thức", hint: "Quên, nhầm, chưa hiểu", careless: false },
  { code: "CACH", label: "Cách làm", hint: "Bí, thiếu bước", careless: false },
  { code: "GIO", label: "Thời gian", hint: "Hết giờ, khoanh bừa", careless: false },
];

/** Em chưa biết mình sai ở đâu: đếm riêng, không gộp vào "chưa vững" để thầy khỏi hiểu nhầm. Vẫn phải làm lại */
const UNSURE_GROUP: Group = { code: "CHUA", label: "Chưa biết vì sao", hint: "", careless: false };
export const UNSURE = "CHUA.UNSURE";
export const ALL_GROUPS: readonly Group[] = [...GROUPS, UNSURE_GROUP];

const COMMON: readonly Entry[] = [
  ["MOVE", "TINH", "Chuyển vế quên đổi dấu", "Mỗi lần chuyển vế, dừng lại nhìn dấu một lượt."],
  ["PAREN", "TINH", "Phá ngoặc sai dấu", "Trước ngoặc có dấu trừ thì đổi dấu mọi số bên trong."],
  ["ARITH", "TINH", "Cộng, trừ, nhân, chia nhầm", "Bấm máy lại phép tính cuối trước khi chọn."],
  ["FRAC", "TINH", "Quy đồng, rút gọn sai", "Thay một số bất kỳ vào trước và sau khi rút gọn để so."],
  ["EXPAND", "TINH", "Khai triển hằng đẳng thức sai", "Viết đủ ba số hạng khi bình phương một tổng."],
  ["ROOT", "TINH", "Bình phương, lấy căn sai", "Lấy căn của một bình phương thì ra trị tuyệt đối."],
  ["CASIO", "TINH", "Bấm máy sai", "Đọc lại biểu thức trên màn hình trước khi bấm bằng."],
  ["UNIT", "TINH", "Quên đổi đơn vị", "Đưa mọi số về cùng đơn vị ngay khi đọc đề."],
  ["COPY", "TINH", "Chép nhầm số từ dòng trên", "Chép xong một dòng thì liếc lại dòng vừa viết."],
  ["EARLY", "TINH", "Làm tròn quá sớm", "Giữ nguyên số lẻ trên máy, chỉ làm tròn ở bước cuối."],

  ["ASK", "DE", "Trả lời nhầm cái đề hỏi", "Gạch chân câu hỏi cuối, trước khi chọn thì đọc lại."],
  ["COND", "DE", "Bỏ sót điều kiện đề cho", "Mỗi điều kiện dùng xong thì đánh dấu vào đề."],
  ["NEG", "DE", "Không để ý chữ “sai”, chữ “không”", "Khoanh tròn các chữ này ngay lần đọc đầu."],
  ["NUM", "DE", "Nhìn nhầm số, nhầm dấu trong đề", "Chép đề ra nháp xong thì so lại một lần."],
  ["FIG", "DE", "Nhìn nhầm hình, bảng, đồ thị", "Chỉ tay vào đúng cột, đúng vạch số rồi mới đọc."],
  ["UNITASK", "DE", "Không để ý đơn vị đề hỏi", "Ghi đơn vị đề hỏi ra cạnh chỗ đáp số."],
  ["INT", "DE", "Không để ý đề hỏi số nguyên, số dương", "Khoanh chữ nguyên, dương trước khi đếm."],

  ["LETTER", "GHI", "Làm đúng mà chọn nhầm chữ", "So đáp số với đúng chữ vừa chọn trước khi nộp."],
  ["TF", "GHI", "Nhầm ý đúng với ý sai", "Làm xong ý nào thì ghi Đ hoặc S ra nháp ý đó."],
  ["TYPE", "GHI", "Gõ nhầm đáp số", "Đọc lại đáp số trong ô, để ý dấu phẩy và dấu trừ."],
  ["ROUND", "GHI", "Làm tròn không đúng yêu cầu", "Gạch chân câu “làm tròn đến hàng” trong đề."],
  ["HALF", "GHI", "Mới ra kết quả giữa chừng đã chọn", "Hỏi lại: số này có đúng là cái đề hỏi không."],
  ["BLANK", "GHI", "Làm rồi mà quên điền", "Trước khi nộp, lướt một lượt xem còn ô trống không."],

  ["FORGET", "CT", "Quên công thức", "Chép công thức ra giấy, hôm sau tự viết lại."],
  ["MIX", "CT", "Nhầm công thức này với công thức kia", "Viết hai công thức cạnh nhau, khoanh chỗ khác nhau."],
  ["WHEN", "CT", "Quên điều kiện để dùng công thức", "Ghi điều kiện ngay bên cạnh công thức."],
  ["CONCEPT", "CT", "Chưa hiểu khái niệm", "Đọc lại phần lý thuyết và một ví dụ dễ."],
  ["PROP", "CT", "Nhớ sai tính chất, định lí", "Mở lại phiếu, đọc đúng từng chữ của định lí."],

  ["START", "CACH", "Không biết bắt đầu từ đâu", "Xem lại ví dụ cùng dạng, rồi tự làm lại từ đầu."],
  ["STUCK", "CACH", "Làm nửa chừng thì tắc", "Đánh dấu dòng bị tắc rồi xem lời giải từ đúng dòng đó."],
  ["KIND", "CACH", "Nhận nhầm dạng bài", "Ghi ra dấu hiệu giúp nhận ra dạng này."],
  ["MODEL", "CACH", "Không lập được phép tính từ đề thực tế", "Gọi ẩn trước, rồi dịch từng câu trong đề thành phép tính."],
  ["DRAW", "CACH", "Không vẽ, không hình dung được hình", "Vẽ to, ghi hết số đề cho lên hình."],
  ["CASE", "CACH", "Thiếu trường hợp", "Viết sẵn trường hợp 1, trường hợp 2 rồi mới giải."],
  ["REJECT", "CACH", "Quên loại nghiệm", "Đối chiếu nghiệm với điều kiện ở dòng đầu."],
  ["NEW", "CACH", "Dạng này em chưa gặp", "Xem lại video chữa câu này, rồi làm lại một lần."],

  ["OUT", "GIO", "Hết giờ, chưa làm tới", "Lần tới làm hết câu dễ trước, câu khó để sau."],
  ["OTHERQ", "GIO", "Mất nhiều thời gian ở câu khác", "Quá ba phút chưa ra hướng thì để lại, làm câu khác."],
  ["RUSH", "GIO", "Làm vội", "Để dành năm phút cuối để dò lại."],
  ["GUESS", "GIO", "Khoanh bừa", "Loại được đáp án nào thì gạch đáp án đó trước khi chọn."],
  ["SKIP", "GIO", "Thấy dài, thấy khó nên bỏ", "Thử làm ý đầu tiên, thường ý đó dễ."],
  ["TIRED", "GIO", "Mệt, mất tập trung", "Chia bài làm hai lần, mỗi lần khoảng 25 phút."],
];

export interface Reason { code: string; group: Group; label: string; fix: string; needNote: boolean; topic: string | null }
const groupOf = new Map(GROUPS.map((g) => [g.code, g]));
const make = (prefix: string, topic: string | null) => ([slug, g, label, fix]: Entry): Reason => ({ code: `${prefix}.${slug}`, group: groupOf.get(g)!, label, fix, needNote: false, topic });

const common = COMMON.map((e) => make(e[1], null)(e));
const byTopic = new Map(TOPICS.map((t) => [t.code, t.errors.map(make(t.code, t.code))]));
/** Mỗi nhóm có một ô để em tự ghi lỗi chưa có trong danh sách */
const others = GROUPS.map((g): Reason => ({ code: `${g.code}.OTHER`, group: g, label: "Lỗi khác, em tự ghi", fix: "", needNote: true, topic: null }));
const unsure: Reason = { code: UNSURE, group: UNSURE_GROUP, label: "Em chưa biết vì sao", fix: "Xem lời giải, tìm dòng đầu tiên khác với bài em làm.", needNote: false, topic: null };
/** Explicit student choices. The score band is never inferred from a test score. */
export const QUICK_REASONS = [
  make("SO", null)(["SLIP", "TINH", "Nhầm lẫn", "Đọc lại yêu cầu, kiểm tra dấu và đáp số trước khi nộp."]),
  make("SO", null)(["BASIC", "CACH", "Quên cách làm (1–8 điểm)", "Che lời giải và viết lại bước đầu tiên từ trí nhớ."]),
  make("SO", null)(["HIGH", "CACH", "Quên cách làm (9–10 điểm)", "Ghi lại ý tưởng then chốt rồi thử dựng lại lời giải."]),
  make("SO", null)(["NEW", "CACH", "Chưa biết làm", "Xem thầy làm bước đầu rồi tự thử bước tiếp theo."]),
] as const;
export const ALL_REASONS: readonly Reason[] = [...QUICK_REASONS, ...common, ...[...byTopic.values()].flat(), ...others, unsure];

const byCode = new Map(ALL_REASONS.map((r) => [r.code, r]));
export const reasonOf = (code: string | null | undefined): Reason | null => (code ? byCode.get(code) ?? null : null);

/** Lỗi cụ thể trong một nhóm: lỗi riêng của phần đang học, rồi tới lỗi chung */
export const reasonsIn = (group: GroupCode, topic: string | null): { own: Reason[]; common: Reason[] } => ({
  own: (topic ? byTopic.get(topic) ?? [] : []).filter((r) => r.group.code === group),
  common: [...common, ...others].filter((r) => r.group.code === group),
});

export const NOTE_MAX = 200;
export const cleanNote = (v: string | null | undefined): string | null => v?.replace(/\s+/g, " ").trim().slice(0, NOTE_MAX) || null;

export interface CountRow { key: string; label: string; count: number }
export interface GroupRow extends CountRow { careless: boolean; details: CountRow[] }

const desc = (a: CountRow, b: CountRow) => b.count - a.count;
/** Đếm theo nhóm, trong nhóm đếm từng lỗi cụ thể; nhiều nhất lên đầu */
export function countReasons(codes: (string | null)[]): GroupRow[] {
  const n = new Map<string, number>();
  for (const c of codes) if (c && byCode.has(c)) n.set(c, (n.get(c) ?? 0) + 1);
  return ALL_GROUPS.map((g): GroupRow => {
    const details = [...n].map(([key, count]) => ({ r: byCode.get(key)!, count })).filter((x) => x.r.group.code === g.code)
      .map((x) => ({ key: x.r.code, label: x.r.needNote ? "Lỗi khác" : x.r.label, count: x.count })).sort(desc);
    return { key: g.code, label: g.label, careless: g.careless, count: details.reduce((s, d) => s + d.count, 0), details };
  }).filter((g) => g.count > 0).sort(desc);
}
/** Lỗi cụ thể gặp nhiều nhất, bỏ ô "Lỗi khác" và "Chưa biết vì sao" */
export const topDetail = (rows: GroupRow[]): CountRow | null => rows.flatMap((g) => g.details).filter((d) => !d.key.endsWith(".OTHER") && d.key !== UNSURE).sort(desc)[0] ?? null;

export function countBy(labels: string[]): CountRow[] {
  const m = new Map<string, number>();
  for (const l of labels) m.set(l, (m.get(l) ?? 0) + 1);
  return [...m].map(([label, count]) => ({ key: label, label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "vi"));
}

export interface ErrorRow<T> { code: string; group: GroupCode; label: string; fix: string; careless: boolean; lastAt: Date; items: T[] }
/** Gom các câu theo từng lỗi: gặp nhiều lên đầu, bằng nhau thì lỗi mới hơn lên trước; trong mỗi lỗi câu mới lên trước */
export function groupByError<T extends { reason: string | null; wrongAt: Date }>(items: T[]): ErrorRow<T>[] {
  const m = new Map<string, T[]>();
  for (const i of items) if (reasonOf(i.reason)) m.set(i.reason!, [...(m.get(i.reason!) ?? []), i]);
  const time = (i: T) => new Date(i.wrongAt).getTime();
  return [...m].map(([code, list]): ErrorRow<T> => {
    const r = reasonOf(code)!;
    const sorted = [...list].sort((a, b) => time(b) - time(a));
    return { code, group: r.group.code, label: r.needNote ? `Lỗi khác về ${r.group.label.toLowerCase()}` : r.label, fix: r.fix, careless: r.group.careless, lastAt: sorted[0].wrongAt, items: sorted };
  }).sort((a, b) => b.items.length - a.items.length || time(b.items[0]) - time(a.items[0]));
}
