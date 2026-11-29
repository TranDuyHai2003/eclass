/**
 * Chữ trên tường phòng Học cùng nhau — ÍT và mang tính trang trí (không còn bảng khẩu hiệu / "Lời thề"):
 *  - CALLIGRAPHY: bốn cuộn thư pháp chữ Quốc ngữ một chữ (Học · Hỏi · Tĩnh · Tâm), mỗi chữ kèm một câu giải nghĩa ngắn
 *    (hiện khi đứng gần — UI, không vẽ lên tường).
 *  - MATH_ART: ba tranh toán / khoa học đóng khung (bản đồ sao, đẳng thức Euler, đường xoắn vàng).
 *  - QUOTES: danh ngôn ngắn về học hỏi / tò mò của triết gia, nhà khoa học — CHỈ những câu đã kiểm chứng xuất xứ
 *    (tác phẩm / thư / bài phỏng vấn gốc; nguồn ghi ở `src`). Câu không rõ nguồn (vd. "Nothing in life is to be
 *    feared…" gán cho Marie Curie, "ai cũng là thiên tài… cá leo cây" gán cho Einstein) bị loại. Không dùng lời của
 *    chính khách (phòng học giữ phi chính trị). Hiện ở 2 chỗ: giá vẽ trước cửa sổ và bục đọc cạnh cửa vào.
 */

export type ArtId = "hoc" | "hoi" | "tinh" | "tam" | "stars" | "euler" | "spiral";

export const CALLIGRAPHY: Record<"hoc" | "hoi" | "tinh" | "tam", { word: string; vi: string; en: string }> = {
  hoc: { word: "Học", vi: "Học — mỗi ngày một chút, đều đặn.", en: "Learn — a little every day." },
  hoi: { word: "Hỏi", vi: "Hỏi — không biết thì hỏi, không xấu hổ.", en: "Ask — not knowing is where learning starts." },
  tinh: { word: "Tĩnh", vi: "Tĩnh — lặng lại để nghĩ cho sâu.", en: "Stillness — quiet the mind to think deeply." },
  tam: { word: "Tâm", vi: "Tâm — để hết lòng vào việc đang làm.", en: "Heart — give your whole attention to the task." },
};

export const MATH_ART: Record<"stars" | "euler" | "spiral", { vi: string; en: string }> = {
  stars: { vi: "Bản đồ sao — các chòm sao bầu trời phương Bắc", en: "Star chart — constellations of the northern sky" },
  euler: { vi: "Đẳng thức Euler: e^{iπ} + 1 = 0 — năm hằng số quan trọng nhất trong một dòng", en: "Euler's identity: e^{iπ} + 1 = 0 — five key constants in one line" },
  spiral: { vi: "Đường xoắn vàng — các hình vuông cạnh là số Fibonacci", en: "Golden spiral — squares with Fibonacci sides" },
};

export interface Quote {
  who: { vi: string; en: string };
  vi: string;
  en: string;
  /** xuất xứ (đã kiểm chứng) */
  src: string;
}

export const QUOTES: Quote[] = [
  { who: { vi: "Socrates", en: "Socrates" }, vi: "Một cuộc đời không được tự vấn thì không đáng sống.", en: "The unexamined life is not worth living.", src: "Plato, Apology 38a" },
  { who: { vi: "Khổng Tử", en: "Confucius" }, vi: "Học mà không nghĩ thì uổng công; nghĩ mà không học thì nguy hại.", en: "Learning without thought is labour lost; thought without learning is perilous.", src: "Analects 2.15 (Legge)" },
  { who: { vi: "Khổng Tử", en: "Confucius" }, vi: "Biết thì nói là biết, không biết thì nói là không biết — thế mới thật là biết.", en: "To know what you know and to admit what you do not know — that is knowledge.", src: "Analects 2.17" },
  { who: { vi: "Aristotle", en: "Aristotle" }, vi: "Mọi người, tự bản tính, đều khao khát hiểu biết.", en: "All men by nature desire to know.", src: "Metaphysics I.1, 980a21" },
  { who: { vi: "René Descartes", en: "René Descartes" }, vi: "Có trí tuệ tốt thôi chưa đủ; điều chính yếu là dùng nó cho đúng.", en: "It is not enough to have a good mind; the main thing is to use it well.", src: "Discourse on Method, Part I (1637)" },
  { who: { vi: "René Descartes", en: "René Descartes" }, vi: "Tôi tư duy, nên tôi tồn tại.", en: "I think, therefore I am.", src: "Discourse on Method, Part IV (1637)" },
  { who: { vi: "Immanuel Kant", en: "Immanuel Kant" }, vi: "Hãy dám biết! Hãy can đảm sử dụng lý trí của chính mình!", en: "Sapere aude! Have courage to use your own understanding!", src: "What Is Enlightenment? (1784)" },
  { who: { vi: "Galileo Galilei", en: "Galileo Galilei" }, vi: "Cuốn sách lớn của vũ trụ được viết bằng ngôn ngữ toán học.", en: "The great book of the universe is written in the language of mathematics.", src: "The Assayer §6 (1623)" },
  { who: { vi: "Isaac Newton", en: "Isaac Newton" }, vi: "Nếu tôi nhìn xa hơn, ấy là nhờ đứng trên vai những người khổng lồ.", en: "If I have seen further, it is by standing on the shoulders of giants.", src: "Letter to Robert Hooke (1676)" },
  { who: { vi: "Marie Curie", en: "Marie Curie" }, vi: "Người ta không bao giờ để ý điều đã làm được; chỉ thấy điều còn phải làm.", en: "One never notices what has been done; one can only see what remains to be done.", src: "Letter to her brother (1894)" },
  { who: { vi: "Albert Einstein", en: "Albert Einstein" }, vi: "Điều quan trọng là không ngừng đặt câu hỏi. Sự tò mò có lý do tồn tại của riêng nó.", en: "The important thing is not to stop questioning. Curiosity has its own reason for existence.", src: "LIFE, 2 May 1955" },
  { who: { vi: "Albert Einstein", en: "Albert Einstein" }, vi: "Trí tưởng tượng quan trọng hơn kiến thức.", en: "Imagination is more important than knowledge.", src: "The Saturday Evening Post (1929)" },
  { who: { vi: "Euclid", en: "Euclid" }, vi: "Không có con đường dành riêng cho vua chúa để đến với hình học.", en: "There is no royal road to geometry.", src: "Proclus, Commentary on Euclid" },
  { who: { vi: "Archimedes", en: "Archimedes" }, vi: "Hãy cho tôi một điểm tựa, tôi sẽ nâng bổng Trái Đất.", en: "Give me a place to stand, and I will move the Earth.", src: "Pappus, Collection VIII" },
  { who: { vi: "Seneca", en: "Seneca" }, vi: "Người ta học được trong khi dạy.", en: "People learn while they teach.", src: "Letters to Lucilius 7.8" },
  { who: { vi: "Plutarch", en: "Plutarch" }, vi: "Trí óc không phải chiếc bình cần rót đầy, mà là củi cần được nhóm lửa.", en: "The mind is not a vessel that needs filling, but wood that needs igniting.", src: "On Listening, Moralia 48C" },
  { who: { vi: "Henri Poincaré", en: "Henri Poincaré" }, vi: "Nhà khoa học tìm hiểu thiên nhiên không phải vì nó có ích; họ tìm hiểu vì thấy vui, và vui vì thiên nhiên đẹp.", en: "The scientist does not study nature because it is useful; he studies it because he delights in it, and he delights in it because it is beautiful.", src: "Science et méthode, Livre I, ch. 1 (1908)" },
  { who: { vi: "Richard Feynman", en: "Richard Feynman" }, vi: "Phép thử của mọi tri thức là thực nghiệm.", en: "The test of all knowledge is experiment.", src: "The Feynman Lectures on Physics, Vol. I, §1-1 (1963)" },
  { who: { vi: "Thân Nhân Trung", en: "Thân Nhân Trung" }, vi: "Hiền tài là nguyên khí của quốc gia.", en: "People of virtue and talent are the vital force of the nation.", src: "Bia tiến sĩ Văn Miếu (1484)" },
  { who: { vi: "Lê Quý Đôn", en: "Lê Quý Đôn" }, vi: "Đi đến đâu, tôi lưu ý sưu tầm hỏi han sách vở.", en: "Wherever I went, I made a point of seeking out books and asking about them.", src: "Kiến văn tiểu lục, lời tựa (1777)" },
];

/** Thời gian mỗi danh ngôn ở trên bảng */
export const QUOTE_PERIOD_MS = 45_000;

/**
 * Danh ngôn cho bảng thứ `board` ở thời điểm `now` (theo giờ thực → mọi người trong phòng thấy giống nhau).
 * Các bảng luôn hiện các câu KHÁC nhau (khi số câu ≥ số bảng); thứ tự được xáo cố định để hai câu của cùng
 * một tác giả ít khi đứng cạnh nhau.
 */
export function quoteIndex(board: number, boards: number, now: number, n = QUOTES.length, period = QUOTE_PERIOD_MS): number {
  const step = Math.floor(now / period);
  // mỗi bảng đi lần lượt qua MỌI câu; các bảng lệch nhau đều n/boards bước → không bao giờ trùng
  const slot = (((step + board * Math.floor(n / Math.max(1, boards))) % n) + n) % n;
  return ORDER[slot % ORDER.length] % n;
}
/** hoán vị cố định 0..n−1 (bước nhảy nguyên tố cùng nhau với n) */
const ORDER: number[] = (() => {
  const n = QUOTES.length;
  let k = 7;
  while (gcd(k, n) !== 1) k++;
  return Array.from({ length: n }, (_, i) => (i * k) % n);
})();
function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}
