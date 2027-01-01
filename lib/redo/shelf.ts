/** Kệ sổ: tên ngắn, tranh bìa của từng chương và cách trộn câu để ôn (phần thuần) */
import type { BookItem } from "./book";
import { chapterName } from "./chapter-name";
import { shelfOf, type ShelfKey } from "./notebook";
import { isOptional } from "./traps";

/** Từ khoá trong tên chương → tên in trên bìa, tranh ở public/so-loi/ke, màu gáy. Xếp từ riêng đến chung: "hàm số mũ" trước "hàm số" */
const ART: readonly [RegExp, string, string, string][] = [
  [/xây nền|kỹ năng|kĩ năng/, "Kỹ năng nền", "nen-tang", "#3b6699"],
  [/thực chiến/, "Thực chiến", "luyen-de", "#525d76"],
  [/luyện thi|cuối h?k|cuối kỳ|cuối kì/, "Luyện thi cuối kỳ", "luyen-de", "#525d76"],
  [/luyện đề|quan trọng|chuyên đề|đề thi/, "", "luyen-de", "#525d76"],
  [/xác suất có điều kiện/, "Xác suất có điều kiện", "xac-suat", "#2483b8"],
  [/xác suất/, "Xác suất", "xac-suat", "#2483b8"],
  [/tổ hợp|quy tắc đếm/, "Tổ hợp, đếm", "to-hop", "#8d3f78"],
  [/phân tán/, "Mức độ phân tán", "so-lieu", "#3c9160"],
  [/số liệu|thống kê|đặc trưng/, "Mẫu số liệu", "so-lieu", "#3c9160"],
  [/tọa độ.*vectơ|toạ độ.*vectơ/, "Tọa độ vectơ", "vecto", "#d9527c"],
  [/vectơ/, "Vectơ", "vecto", "#d9527c"],
  [/oxyz|(?:tọa độ|toạ độ|mặt phẳng|mặt cầu).*không gian/, "Oxyz", "oxyz", "#323c96"],
  [/nguyên hàm|tích phân/, "Nguyên hàm tích phân", "tich-phan", "#7a3680"],
  [/oxy|tọa độ|toạ độ|đường tròn/, "Tọa độ Oxy", "oxy", "#3867b0"],
  [/logarit|hàm số mũ/, "Mũ và logarit", "mu-logarit", "#33774e"],
  [/đạo hàm/, "Đạo hàm", "dao-ham", "#ad4a41"],
  [/lượng giác/, "Lượng giác", "luong-giac", "#bd6b3a"],
  [/hệ thức lượng|tam giác/, "Hệ thức lượng", "tam-giac", "#268167"],
  [/dãy số|cấp số/, "Dãy số, cấp số", "day-so", "#25827f"],
  [/giới hạn/, "Giới hạn", "gioi-han", "#9f4679"],
  [/song song/, "Quan hệ song song", "song-song", "#4859b0"],
  [/vuông góc/, "Quan hệ vuông góc", "vuong-goc", "#307598"],
  [/bất phương trình/, "Bất phương trình", "bat-phuong-trinh", "#b57026"],
  [/tập hợp|mệnh đề/, "Mệnh đề, tập hợp", "tap-hop", "#644aa7"],
  [/hàm số/, "Hàm số", "ham-so", "#15807e"],
];

export interface Volume { /** "Chương 5", có thể trống */ no: string; name: string; art: string; color: string }
export function volumeOf(chapterId: string, title: string): Volume {
  const t = chapterName(title), key = title.normalize("NFC").replace(/vecto(?!\p{L})/giu, "vectơ").toLowerCase();
  const no = t.no ? (t.part ? `${t.part}, chương ${t.no}` : `Chương ${t.no}`) : "";
  if (chapterId.startsWith("loose:")) return { no: "", name: "Bài chung", art: "luyen-de", color: "#525d76" };
  const hit = ART.find(([re]) => re.test(key));
  return { no, name: hit?.[1] || t.name, art: hit?.[2] ?? "nen-tang", color: hit?.[3] ?? "#3b6699" };
}

/** Bìa mua ở Tiệm bìa: màu gáy, màu trời phía sau tên sách, màu chữ đọc được trên nền đó */
export const SKIN_LOOK: Record<string, { color: string; sky: string; ink: string }> = {
  "dem-sao": { color: "#2b3277", sky: "#161b57", ink: "#fff" },
  "anh-dao": { color: "#d9688f", sky: "#ffd6e4", ink: "#6b1f4a" },
  "song-bien": { color: "#1f86a8", sky: "#8ed8ef", ink: "#0d3b58" },
  "rung-thong": { color: "#2f7d62", sky: "#cfeee1", ink: "#17473a" },
  "bang-phan": { color: "#345864", sky: "#1f3f4a", ink: "#fff" },
  "hoang-hon": { color: "#a63f68", sky: "#693c86", ink: "#fff" },
  "meo-luoi": { color: "#c07a2c", sky: "#fde2ae", ink: "#5a3210" },
  "pho-dem": { color: "#4d2f86", sky: "#2a1450", ink: "#fff" },
};

/** Loại câu trong sổ. Bốn loại có hộp riêng ở ngăn dưới của kệ */
export const KINDS: Record<ShelfKey, { label: string; color: string; box?: { bg: string; ink: string } }> = {
  "SO.SLIP": { label: "Nhầm lẫn", color: "#c2540f", box: { bg: "#f58a3c", ink: "#c9641c" } },
  forget: { label: "Quên cách làm", color: "#2c62dd", box: { bg: "#4e86ea", ink: "#2f61bd" } },
  "SO.NEW": { label: "Chưa biết làm", color: "#c7316b", box: { bg: "#ea5f83", ink: "#b93a5d" } },
  saved: { label: "Câu hay", color: "#7450d3", box: { bg: "#8a63dc", ink: "#6340ae" } },
  none: { label: "Chưa ghi lý do", color: "#74695f" },
  other: { label: "Lỗi khác", color: "#74695f" },
};
const KIND_KEYS = Object.keys(KINDS) as ShelfKey[];
export const kindCounts = (rows: readonly BookItem[]) => KIND_KEYS.map((key) => ({ key, ...KINDS[key], n: rows.filter((i) => shelfOf(i) === key).length }));

/** Một lượt ôn tối đa 10 câu: mỗi chương góp lần lượt một câu, câu hay nhầm ra trước. Câu đã làm lại đúng xếp sau */
export const ROUND = 10;
export function mixRound(books: readonly (readonly BookItem[])[]): BookItem[] {
  const done = (i: BookItem) => Number(!!i.doneAt);
  const rows = books.map((b) => b.filter((i) => i.gradable).sort((a, c) => done(a) - done(c) || KIND_KEYS.indexOf(shelfOf(a)) - KIND_KEYS.indexOf(shelfOf(c))));
  const round: BookItem[] = [];
  for (let k = 0; round.length < ROUND && rows.some((r) => r.length > k); k++) for (const r of rows) if (r[k] && round.length < ROUND) round.push(r[k]);
  return round;
}

/** "Ôn nhanh": em không phải chọn, máy chọn sẵn mấy câu đáng làm lại nhất */
export const QUICK = 3;
/**
 * Câu tới hẹn trước, rồi câu sắp tới hẹn, câu đã gạch nhờ ghi nhầm lẫn, câu hay; câu đã làm lại đúng xếp cuối.
 * Hai câu liền nhau khác dạng khi được. Câu "Chưa biết làm" chỉ một câu một lượt nếu còn câu khác, để em không nản.
 */
export function quickRound(items: readonly BookItem[], now: Date, skip: ReadonlySet<string> = new Set()): BookItem[] {
  const tier = (i: BookItem) => (i.doneAt && i.state !== "noted" ? 5 : i.state === "noted" ? 3 : i.saved && !i.unsure && +new Date(i.dueAt) === +new Date(i.wrongAt) ? 4 : isOptional(i.level) ? 2 : +new Date(i.dueAt) <= +now ? 0 : 1);
  const left = items.filter((i) => i.gradable && !i.putAwayAt && !skip.has(i.itemId)).map((i) => ({ i, tier: tier(i), due: +new Date(i.dueAt) }))
    .sort((a, b) => a.tier - b.tier || a.due - b.due);
  const round: BookItem[] = [];
  while (round.length < QUICK && left.length) {
    const hard = round.some((r) => shelfOf(r) === "SO.NEW"), last = round.at(-1)?.topic;
    const cost = (x: (typeof left)[number]) => Number(hard && shelfOf(x.i) === "SO.NEW") * 100 + x.tier * 10 + Number(!!last && x.i.topic === last);
    const best = left.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    left.splice(left.indexOf(best), 1);
    round.push(best.i);
  }
  return round;
}
