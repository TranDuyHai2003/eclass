/**
 * Xếp lại dòng một câu trong PDF cho vừa màn hình: cắt từng chữ, từng công thức, từng hình ra khỏi ảnh trang rồi xếp lại,
 * nên công thức giữ nguyên nét in của thầy. Chỉ chạy ở trình duyệt.
 * Không chắc (mất nét mực, có mẩu lạc khỏi dòng) thì `reflow` trả null và sổ hiện ảnh đề gốc.
 */
import type { PDFDocumentProxy } from "pdfjs-dist";

interface Box { x: number; y: number; w: number; h: number }
/** `dn` = phần thò xuống dưới đường chân; `pun` = dấu câu, dính liền chữ trước */
interface Word extends Box { dn: number; pun: boolean }
/** `key` = chữ cái của đáp án khi nhãn "A." hay "a)" đứng riêng thành một mẩu, nên bỏ nhãn đi được */
type Block = { fig: Box } | { words: Word[]; option: boolean; key?: string };
export interface Flow { canvas: HTMLCanvasElement; blocks: Block[]; em: number; text: string; /** Đã tới chỗ để trống cho em viết */ done: boolean }
interface Text { s: string; x: number; y: number; w: number; h: number; f: string; label?: boolean }
type Run = [number, number];
/** Mép phải `x` của chữ ở các hàng a đến b, khi chữ bị hình hay bảng ép hẹp lại */
interface Margin { a: number; b: number; x: number; /** Mép trái của lời các mệnh đề */ l?: number }

const VN = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
const OPTION = /^\s*(?:[A-D]\s*\.|[a-d]\s*\))/;
const OPERATOR = /[=+\-−–<>≤≥]$/, OPERATOR_FIRST = /^[=+−–<>≤≥]/;
const SCALE = 4;
/** Cỡ chữ đề khi hiện trong sổ */
const SIZE = 17;

/** Các đoạn liền nhau khác 0, coi khoảng hở tới `gap` vẫn là liền */
function runs(a: ArrayLike<number>, gap: number): Run[] {
  const r: Run[] = [];
  for (let i = 0; i < a.length; i++) if (a[i]) {
    const last = r.at(-1);
    if (last && i - last[1] <= gap) last[1] = i + 1; else r.push([i, i + 1]);
  }
  return r;
}

/** Đoạn thẳng đứng dài nhất trong cột x, giữa hai hàng y0 và y1 */
function stroke(ink: Uint8Array, W: number, x: number, y0: number, y1: number): Run {
  let best: Run = [y0, y0];
  for (let y = y0, from = y0; y <= y1; y++) if (y === y1 || !ink[y * W + x]) { if (y - from > best[1] - best[0]) best = [from, y]; from = y + 1; }
  return best;
}

/** Bỏ khung trang trí: nét dọc dài nằm bên trái mọi chữ, và nét dọc đối diện bên phải nếu có */
function dropFrame(ink: Uint8Array, W: number, H: number, T: readonly Text[], em: number) {
  const left = Math.floor(Math.min(...T.map((t) => t.x)) - 3), right = Math.ceil(Math.max(...T.map((t) => t.x + t.w)) + 3);
  const tall = (x: number) => { const r = stroke(ink, W, x, 0, H); return r[1] - r[0] > em * 1.6 ? r : null; };
  let frame: Run | null = null;
  for (let x = 0; x < left; x++) {
    const r = tall(x);
    if (r) frame = frame ? [Math.min(frame[0], r[0]), Math.max(frame[1], r[1])] : r;
  }
  if (!frame) return;
  let end = W;
  for (let x = W - 1; x > right; x--) if (tall(x)) end = x;
  const a = Math.max(0, Math.floor(frame[0] - em * 0.6)), b = Math.min(H, Math.ceil(frame[1] + em * 0.6));
  for (let y = a; y < b; y++) { ink.fill(0, y * W, y * W + left); ink.fill(0, y * W + Math.max(right, Math.floor(end - em * 0.4)), (y + 1) * W); }
}

/** Dòng chấm để viết: rất nhiều chấm nhỏ cách đều. Nét khuất trong hình có gạch dài hơn nên không bị nhầm */
function dropDots(ink: Uint8Array, W: number, H: number, em: number) {
  const found: { y: number; x0: number; x1: number }[] = [];
  for (let y = 0; y < H; y++) {
    const r = runs(ink.subarray(y * W, (y + 1) * W), 0);
    for (let i = 0; i < r.length;) {
      let j = i;
      const pitch = i + 1 < r.length ? r[i + 1][0] - r[i][0] : 0;
      if (pitch && pitch < em * 0.45) while (j + 1 < r.length && r[j][1] - r[j][0] < em * 0.2 && Math.abs(r[j + 1][0] - r[j][0] - pitch) <= 2 + pitch * 0.15) j++;
      if (j - i > 20 && r[j][1] - r[i][0] > em * 9) found.push({ y, x0: r[i][0], x1: r[j][1] });
      i = Math.max(j, i + 1);
    }
  }
  for (const d of found) for (let y = Math.max(0, d.y - 3); y < Math.min(H, d.y + 4); y++) ink.fill(0, y * W + Math.max(0, d.x0 - 2), y * W + Math.min(W, d.x1 + Math.round(em * 0.5)));
  return found[0]?.y ?? H;
}

/** Bảng đúng sai: chỉ giữ lời các mệnh đề, bỏ dòng tiêu đề, hai cột để tích và nét kẻ */
function dropTrueFalse(ink: Uint8Array, W: number, H: number, T: Text[], em: number, shift: (t: Text, dy: number) => void): Margin | null {
  const sorted = [...T].sort((a, b) => a.y - b.y || a.x - b.x);
  for (const seed of sorted) {
    const row = sorted.filter((t) => Math.abs(t.y - seed.y) < em * 0.25).sort((a, b) => a.x - b.x);
    if (row[0] !== seed) continue;
    const said = row.map((t) => t.s).join("").normalize("NFC"), m = /^\s*((?:phát biểu|mệnh đề|khẳng định|ý|xét tính|đúng|sai|\s|\/)*?)\s*(Đúng|ĐÚNG|Đ)\s*(Sai|SAI|S)\s*$/i.exec(said);
    if (!m) continue;
    let n = 0;
    const from = m[0].length - m[0].slice(m[1].length).trimStart().length, tick = row.find((t) => (n += t.s.normalize("NFC").length) > from)!, end = row.at(-1)!;
    const labels = sorted.filter((t) => t.label && t.y > seed.y && /^\s*[a-d]/.test(t.s) && t.x < tick.x);
    if (labels.length < 2) continue;
    // Bề ngang của bảng và mép dưới
    const lx = Math.floor(labels[0].x), tx = Math.floor(tick.x), jump = em * 0.3;
    const lines = (y: number): Run | null => {
      let n = 0;
      for (let x = lx; x < tx; x++) n += ink[y * W + x];
      if (n < (tx - lx) * 0.9) return null;
      let a = lx, b = tx;
      for (let x = lx; x >= 0 && a - x < jump; x--) if (ink[y * W + x]) a = x;
      for (let x = tx; x < W && x - b < jump; x++) if (ink[y * W + x]) b = x;
      return [a, b + 1];
    };
    // Mệnh đề cuối có thể dài mấy dòng
    let base = labels.at(-1)!.y;
    for (const t of sorted) if (t.y > base && t.y - base < em * 1.9 && t.x >= lx && t.x < tx && !/bài|kết/i.test(t.s)) base = t.y;
    const next = Math.min(H, ...T.filter((t) => t.y > base + em * 0.3 && t.x < end.x).map((t) => Math.floor(t.y - t.h)));
    let y1 = Math.min(next, Math.ceil(base + em * 0.8));
    let x0 = lx - em * 2, x1 = 0;
    for (let y = Math.ceil(base + em * 0.15), stop = Math.min(H, base + em * 2.4); y < stop; y++) {
      const l = lines(y);
      if (!l) continue;
      while (y < H && lines(y)) y++;
      y1 = Math.min(Math.max(next, y), y + Math.round(em * 0.95));
      x0 = Math.min(x0, l[0]);
      x1 = Math.max(x1, l[1]);
      if (y > next) break;
    }
    x0 = Math.max(0, Math.floor(x0) - 6);
    let y0 = Math.floor(seed.y - em * 0.9);
    const above = Math.max(0, ...T.filter((t) => t.y < seed.y - em * 0.5 && t.x < end.x).map((t) => Math.ceil(t.y + em * 0.3)));
    for (let y = y0; y >= above && y > y0 - em * 0.9; y--) if (lines(y)) y0 = y;
    for (let y = y0; y < seed.y; y++) x1 = Math.max(x1, lines(y)?.[1] ?? 0);
    y0 = Math.max(above, Math.floor(y0 - em * 0.2));
    let head = Math.ceil(seed.y + em * 0.3);
    while (head < labels[0].y - em && lines(head)) head++;
    let c0 = Math.floor(tick.x), c1 = Math.ceil(end.x + end.w);
    for (let x = c0; x > c0 - em * 2.5; x--) if (stroke(ink, W, x, head, y1)[1] - stroke(ink, W, x, head, y1)[0] > em * 1.3) { c0 = x - 3; break; }
    for (let x = c1; x < Math.min(W, c1 + em * 2.5); x++) if (stroke(ink, W, x, head, y1)[1] - stroke(ink, W, x, head, y1)[0] > em * 1.3) { c1 = x + 6; break; }
    if (x1 > c1 && x1 - c1 < em * 3) c1 = x1;
    c1 = Math.min(W, c1 + Math.round(em * 0.4));
    const inside = (t: Text) => t.y > head && t.y < y1 && t.x + t.w / 2 > c0 && t.x < c1;
    if (T.some((t) => inside(t) && VN.test(t.s))) continue;
    const bars = T.filter((t) => t.y > head && t.y < y1 + em && t.x < c0 && /[|∣‖()[\]{}]/.test(t.s));
    for (let x = x0; x < c0; x++) {
      const [a, b] = stroke(ink, W, x, head, y1);
      if (b - a > em * 1.05 && !bars.some((t) => t.x - 1 < x && t.x + t.w + 1 > x && t.y > a && t.y - t.h < b && !t.label)) for (let y = a; y < b; y++) ink[y * W + x] = 0;
    }
    // Nhãn a) b) c) d) đứng giữa ô nhiều dòng: đưa lên ngang dòng đầu của ô để đọc đúng thứ tự
    const says = T.filter((t) => t.y > head && t.y < y1 && t.x < c0 && t.h > em * 0.8 && !labels.includes(t) && t.x > lx + em * 0.8);
    const ups = labels.map((l) => {
      let top = Math.floor(l.y - em * 0.3);
      while (top > head && !lines(top)) top--;
      return Math.min(l.y, ...says.filter((t) => t.y > Math.max(top, head) && t.y < l.y - em * 0.3 && VN.test(t.s)).map((t) => t.y)) - l.y;
    });
    for (let y = above - Math.round(em * 0.25); y < y0; y++) {
      const l = lines(y);
      if (l) ink.fill(0, y * W + l[0], y * W + l[1]);
    }
    for (let y = y0; y < y1; y++) {
      if (y < head) ink.fill(0, y * W + x0, y * W + c1); else { ink.fill(0, y * W + x0, y * W + lx - 3); ink.fill(0, y * W + c0, y * W + c1); }
      const l = lines(y);
      if (l) ink.fill(0, y * W + l[0], y * W + l[1]);
    }
    for (const t of T.filter((t) => row.includes(t) || inside(t))) T.splice(T.indexOf(t), 1);
    labels.forEach((l, i) => { if (ups[i]) shift(l, Math.round(ups[i])); });
    return { a: head, b: y1, l: Math.min(...says.map((t) => t.x)), x: Math.max(...says.map((t) => t.x + t.w)) };
  }
  return null;
}

export async function reflow(pdf: PDFDocumentProxy, segments: readonly { page: number; top: number; bottom: number }[], width: number): Promise<Flow[] | null> {
  const flows: Flow[] = [];
  for (const [n, s] of segments.entries()) {
    const f = await strip(pdf, s, n === 0, n === segments.length - 1, width, !!flows.at(-1)?.done);
    if (!f) return null;
    flows.push(f);
  }
  return flows;
}

async function strip(pdf: PDFDocumentProxy, seg: { page: number; top: number; bottom: number }, first: boolean, last: boolean, width: number, done: boolean, lift = 0): Promise<Flow | null> {
  const page = await pdf.getPage(seg.page), vp = page.getViewport({ scale: SCALE });
  if (vp.rotation || vp.width > 4000) return null;
  const its: Text[] = (await page.getTextContent()).items.flatMap((t) => {
    if (!("str" in t) || !t.str.trim()) return [];
    const [x, y] = vp.convertToViewportPoint(t.transform[4], t.transform[5]);
    return [{ s: t.str, x, y, w: t.width * SCALE, h: Math.hypot(t.transform[2], t.transform[3]) * SCALE, f: t.fontName }];
  });
  const top = seg.top / 100 * vp.height, bottom = seg.bottom / 100 * vp.height;
  // Dòng đầu của câu, và dòng đầu của phần kế tiếp ngay dưới
  const start = its.filter((t) => t.y > top + t.h * 0.3 && t.y < bottom).sort((a, b) => a.y - b.y || a.x - b.x);
  const A = start.find((t) => /^\s*(C|L|H)/.test(t.s) && t.y < start[0].y + t.h * 1.2) ?? start[0];
  if (!A) return null;
  const B = last ? its.filter((t) => t.y > bottom + t.h * 0.3 && t.y < bottom + t.h * 2.2 && t.h > A.h * 0.7).sort((a, b) => a.y - b.y)[0] : undefined;
  const y0 = first ? Math.max(0, Math.floor(A.y - A.h * (lift ? 10 : 1.9))) : Math.floor(top);
  const y1 = Math.floor(B ? Math.max(bottom, B.y - B.h * 0.6) : Math.min(vp.height, bottom));
  const canvas = document.createElement("canvas");
  // Trang sau, khi đề đã hết: chỉ còn chỗ viết và tiêu đề phần kế tiếp
  if (done && !start.some((t) => OPTION.test(t.s))) return { canvas, blocks: [], em: 1, text: "", done };
  canvas.width = Math.ceil(vp.width);
  canvas.height = y1 - y0;
  const W = canvas.width, H = canvas.height;
  if (H < 20 || W * H > 14_000_000) return null;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  await page.render({ canvas, canvasContext: ctx, viewport: vp, transform: [1, 0, 0, 1, 0, -y0], background: "#fff" }).promise;
  const px = ctx.getImageData(0, 0, W, H).data, ink = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) ink[i] = Math.min(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) < 225 ? 1 : 0;
  const T = its.map((t) => ({ ...t, y: t.y - y0 })).filter((t) => t.y > 0 && t.y < H + 4);
  const body = new Set(its.filter((t) => VN.test(t.s)).map((t) => t.f));
  // Nhãn đáp án "A." hay "a)" cũng nằm trên đường chân của dòng, kể cả khi in bằng phông khác
  for (const t of T) t.label = OPTION.test(t.s) || (/^\s*[A-Da-d]\s*$/.test(t.s) && T.some((o) => o !== t && Math.abs(o.y - t.y) < 4 && o.x > t.x && o.x - t.x - t.w < t.h * 0.5 && /^\s*[.)]/.test(o.s)));
  // Nhãn khoanh tròn A B C D: đủ bốn chữ, đúng thứ tự đọc, đứng rời, ngay sau là chữ khác
  const single = T.filter((t) => /^\s*[A-D]\s*$/.test(t.s) && T.some((o) => Math.abs(o.y - t.y) < t.h * 0.6 && o.x - t.x - t.w > t.h * 0.2 && o.x - t.x - t.w < t.h * 1.6 && !/^\s*[,;.)]/.test(o.s))).sort((p, q) => (Math.abs(p.y - q.y) < p.h ? p.x - q.x : p.y - q.y));
  for (const f of new Set(single.map((t) => t.f))) {
    const four = single.filter((t) => t.f === f);
    if (four.map((t) => t.s.trim()).join("") === "ABCD") for (const t of four) { t.label = true; t.s = `${t.s.trim()}.`; }
  }
  const isMath = (t: Text) => !t.label && (!body.has(t.f) || /^[\s\d=+\-−–*/()[\]{}|<>≤≥∫√,.;]+$/.test(t.s) || /^\s*(sin|cos|tan|cot|ln|log|lim|max|min|dx|dt|d)\s*$/.test(t.s));
  const heights = T.filter((t) => body.has(t.f)).map((t) => t.h).sort((a, b) => a - b), em = heights[heights.length >> 1];
  if (!em) return null; // Trang quét, không có lớp chữ
  const inkRow = (y: number) => { for (let x = y * W; x < (y + 1) * W; x++) if (ink[x]) return true; return false; };

  if (first) {
    // Nét trang trí có màu: vạch ngang dài ngay trên câu
    const aY = A.y - y0;
    for (let y = 0; y < Math.min(H, aY + em * 1.2); y++) for (let x = 0; x < W;) {
      if (!ink[y * W + x]) { x++; continue; }
      let e = x, colored = 0;
      while (e < W && ink[y * W + e]) {
        const p = (y * W + e) * 4;
        if (Math.max(px[p], px[p + 1], px[p + 2]) - Math.min(px[p], px[p + 1], px[p + 2]) > 50) colored++;
        e++;
      }
      const thick = (m: number) => { let n = 0; for (let j = y; j >= 0 && ink[j * W + m]; j--) n++; for (let j = y + 1; j < H && ink[j * W + m]; j++) n++; return n > em * 0.2; };
      if (e - x > em * 2 && colored > (e - x) * 0.7 && !thick(x + ((e - x) >> 2)) && !thick(e - 1 - ((e - x) >> 2))) for (let i = x; i < e; i++) for (let j = -2; j < 3; j++) if (y + j >= 0 && y + j < H) ink[(y + j) * W + i] = 0;
      x = e;
    }
    // Mực của câu trước nằm trên hẳn dòng đầu
    let y = Math.max(0, Math.floor(aY - Math.round(em * 0.95)));
    while (y > 0 && inkRow(y)) y--;
    // Mũi tên vectơ, cận trên, tử số nằm rời ngay phía trên chữ: giữ lại, miễn là không phải chữ của câu trước
    for (;;) {
      let u = y;
      while (u > 0 && !inkRow(u)) u--;
      let v = u;
      while (v > 0 && inkRow(v)) v--;
      if (v > 0 && y - u < em * 0.35 && u - v < em && !T.some((t) => t.y > v - 2 && t.y < u + em * 0.4 && !isMath(t))) y = v; else break;
    }
    let up = y;
    // Hình bên phải nhô lên cao hơn dòng đầu: giữ phần liền với hình
    if (lift) for (let r = y, gap = 0; r >= 0 && gap < em * 0.6; r--) {
      let has = false;
      for (let x = lift; x < W && !has; x++) has = !!ink[r * W + x];
      if (has) { up = r; gap = 0; } else gap++;
    }
    ink.fill(0, 0, up * W);
    for (let r = up; r < y; r++) ink.fill(0, r * W, r * W + lift);
    for (const t of T.filter((t) => t.y < y && t.x < lift || t.y < up)) T.splice(T.indexOf(t), 1);
  }
  // Mép dưới: từ thân chữ của câu kế tiếp đi lên tới khoảng trắng đầu tiên. Không có khoảng trắng thì coi là không chắc
  if (B && y1 > B.y - B.h * 0.7) {
    let y = H - 1;
    while (y > 0 && inkRow(y)) y--;
    for (;;) {
      let u = y;
      while (u > 0 && !inkRow(u)) u--;
      let v = u;
      while (v > 0 && inkRow(v)) v--;
      if (u - v < B.h * 0.35 && v > B.y - y0 - B.h * 1.2) y = v; else break;
    }
    if (H - y > B.h * 1.1 + Math.max(0, y1 - (B.y - B.h * 0.6))) return null;
    ink.fill(0, y * W);
  }

  const inkOf = (t: Text) => {
    let n = 0;
    for (let y = Math.max(0, Math.floor(t.y - t.h * 0.7)); y < Math.min(H, t.y + 2); y++) for (let x = Math.max(0, Math.floor(t.x)); x < Math.min(W, t.x + t.w); x++) n += ink[y * W + x];
    return n;
  };
  const had = new Map(T.map((t) => [t, inkOf(t)]));
  // Khung, dòng kẻ, dòng chấm để viết, ô "Kết quả", chữ "Bài làm" không thuộc đề
  dropFrame(ink, W, H, T, em);
  let write = dropDots(ink, W, H, em);
  const shift = (t: Text, dy: number) => {
    const x = Math.floor(t.x) - 1, w = Math.ceil(t.w) + 2, y = Math.floor(t.y - t.h * 0.95), h = Math.ceil(t.h * 1.3), px = ctx.getImageData(x, y, w, h);
    ctx.fillStyle = "#fff";
    ctx.fillRect(x, y, w, h);
    ctx.putImageData(px, x, y + dy);
    for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) if (ink[r * W + c]) { ink[r * W + c] = 0; ink[(r + dy) * W + c] = 1; }
    t.y += dy;
  };
  const table = dropTrueFalse(ink, W, H, T, em, shift), margins: Margin[] = table ? [table] : [];
  // Chốt an toàn: chữ nào của đề bị mất nét thì không dùng bản xếp lại
  if (T.some((t) => /[\p{L}\p{N}]/u.test(t.s) && inkOf(t) < had.get(t)! * 0.75)) return null;
  const rows = new Uint32Array(H);
  const count = () => { for (let y = 0, i = 0; y < H; y++) { rows[y] = 0; for (let x = 0; x < W; x++, i++) rows[y] += ink[i]; } };
  count();
  let total = 0, used = 0, stray = 0;
  const colsOf = (a: number, b: number) => {
    const cols = new Uint32Array(W);
    for (let y = a; y < b; y++) for (let x = 0; x < W; x++) cols[x] += ink[y * W + x];
    return cols;
  };
  const crop = (x0: number, x1: number, a: number, b: number): Box | null => {
    let t = b, u = a;
    for (let y = a; y < b; y++) for (let x = x0; x < x1; x++) if (ink[y * W + x]) { used++; if (y < t) t = y; if (y + 1 > u) u = y + 1; }
    return u > t ? { x: x0, w: x1 - x0, y: t, h: u - t } : null;
  };

  const left = Math.min(...T.map((t) => t.x)), right = Math.max(...T.map((t) => t.x + t.w));
  // Hình đứng cạnh chữ: tách ra, đặt dưới đoạn chữ
  const side: Box[] = [];
  for (const [a, b] of runs(rows, 1)) {
    if (b - a < em * 3) continue;
    const g = runs(colsOf(a, b), em * 0.45), t = T.filter((o) => o.y > a && o.y < b + 5 && (o.label || VN.test(o.s)));
    const from = g.findIndex((r, i) => i > 0 && !t.some((o) => o.x + o.w > r[0])), x0 = g[from]?.[0], x1 = g.at(-1)![1];
    if (from < 1 || x1 - x0 < em * 3 || Math.max(...t.map((o) => o.y)) - Math.min(...t.map((o) => o.y)) < em) continue;
    // Nhãn đỉnh nằm ngay trên hoặc ngay dưới hình, lọt sang hàng chữ bên cạnh
    const free = Math.max(...t.map((o) => o.x + o.w)) + em * 0.3, xa = Math.floor(Math.max(free, x0 - em)), xb = Math.min(W, Math.ceil(x1 + em));
    const reach = (from: number, step: number) => {
      let end = from;
      for (let y = from, gap = 0; y >= 0 && y < H && gap < em * 0.6 && Math.abs(y - from) < em * 1.8; y += step) {
        let has = false;
        for (let x = xa; x < xb && !has; x++) has = !!ink[y * W + x];
        if (has) { end = y; gap = 0; } else gap++;
      }
      return T.some((o) => (o.label || VN.test(o.s)) && o.x < xa && o.x + o.w > xa && o.y > Math.min(from, end) && o.y - o.h * 0.7 < Math.max(from, end) && end !== from) ? from : end;
    };
    const ya = reach(a, -1), yb = reach(b - 1, 1) + 1;
    if (first && !lift && y0 > 0 && ink.subarray(xa, xb).includes(1)) return strip(pdf, seg, first, last, width, done, xa);
    const c = crop(xa, xb, ya, yb);
    used = 0;
    if (!c) continue;
    for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) if (ink[y * W + x]) { ink[y * W + x] = 0; rows[y]--; }
    side.push(c);
    margins.push({ a: ya, b: yb, x: free - em * 0.3 });
    for (const o of T.filter((o) => o.y > ya && o.y < yb + em * 0.3 && o.x >= xa - 3)) T.splice(T.indexOf(o), 1);
  }

  for (const [a, b] of runs(rows, 0)) {
    const said = T.filter((t) => t.y > a - em * 0.1 && t.y <= b + em * 0.35).map((t) => t.s).join("").replace(/[\s.…_:]/g, "").normalize("NFC");
    // Nét kẻ phải liền và dài hơn nửa bề ngang chữ: hàng mũi tên vectơ, gạch phân số không bị nhầm
    const cols = colsOf(a, b), [x0, x1] = runs(cols, W)[0], rule = x1 - x0 > (right - left) * 0.6 && cols.filter(Boolean).length > (x1 - x0) * 0.95, blank = /^(bàilàm|kếtquả|đápsố|trảlời)$/i.test(said);
    // Đầu vạch "Bài làm" còn sót ở mép dưới
    const tip = !said && b > H - em * 0.3 && b - a < em * 0.3 && x1 - x0 < em * 0.3 && x0 < left + em * 0.1;
    if (blank || tip || (!said && b - a < em * 0.25 && rule)) ink.fill(0, a * W, b * W);
    if (blank) write = Math.min(write, a);
  }
  count();
  // Phía dưới chỗ viết chỉ còn tiêu đề của phần sau: bỏ, trừ khi ở đó còn đáp án hoặc hình
  const after = T.filter((t) => t.y > write);
  if (!after.some((t) => t.label) && !runs(rows, 1).some(([a, b]) => a > write && b - a > em * 5 && !after.some((t) => t.y > a && t.y <= b && VN.test(t.s)))) { ink.fill(0, write * W); rows.fill(0, write); }
  for (const v of rows) total += v;
  if (!total) return side.length || !first ? { canvas, blocks: side.map((fig) => ({ fig })), em, text: "", done: done || write < H } : null;

  // Ghép mẩu lẻ (dấu, cận tích phân) vào dòng gần nhất có đường chân chữ
  const alone: number[] = [];
  let bands = runs(rows, 1).filter((b) => b[1] - b[0] > 2);
  const baseline = (b: Run): number | undefined => {
    const c = new Map<number, number>();
    for (const t of T) if ((t.label || (body.has(t.f) && !isMath(t))) && t.h > em * 0.8 && t.y > b[0] && t.y <= b[1] + em * 0.1) {
      const k = Math.round(t.y / 3) * 3;
      c.set(k, (c.get(k) ?? 0) + t.s.trim().length + (t.label ? 9 : 0));
    }
    return [...c].sort((p, q) => q[1] - p[1])[0]?.[0] ?? alone.find((y) => y > b[0] && y <= b[1] + em * 0.1);
  };
  // Dòng chỉ có công thức: cỡ chữ thường, sát lề trái, cách các dòng khác từ một dòng trở lên
  const known = bands.flatMap((b) => baseline(b) ?? []);
  for (const b of bands) {
    const t = T.filter((t) => t.y > b[0] && t.y <= b[1] + em * 0.1 && t.h > em * 0.85).sort((p, q) => p.x - q.x)[0];
    if (t && [left, ...margins.map((m) => m.l ?? left)].some((l) => Math.abs(t.x - l) < em * 2.5) && b[1] - b[0] > em * 0.45 && !baseline(b) && known.every((y) => Math.abs(y - t.y) > em * 1.1)) alone.push(t.y);
  }
  const middle = bands.map((b) => { const v = baseline(b); return v && v - em * 0.33; });
  const merged = new Map<number, Run>();
  bands.forEach((b, k) => {
    let own = k;
    if (!middle[k] && b[1] - b[0] < em * 1.2) {
      const c = (b[0] + b[1]) / 2;
      let near = em * 1.9;
      middle.forEach((v, j) => { if (v && Math.abs(v - c) < near) { near = Math.abs(v - c); own = j; } });
    }
    const g = merged.get(own);
    merged.set(own, g ? [Math.min(g[0], b[0]), Math.max(g[1], b[1])] : [...b]);
  });
  bands = [...merged.values()].sort((a, b) => a[0] - b[0]);

  // Bảng số liệu: từ ba nét kẻ dọc (hoặc ô tô màu) suốt chiều cao hàng, có ở cả hai mép. Các hàng liền nhau gom thành một hình
  const grid = ([a, b]: Run) => {
    if (b - a < em * 0.9) return false;
    const cols = colsOf(a, b), [x0, x1] = runs(cols, W)[0], v = runs(cols.map((c) => (c >= (b - a) * 0.93 ? 1 : 0)), 3);
    return v.length > 2 && v[0][0] - x0 < em * 0.3 && x1 - v.at(-1)![1] < em * 0.3;
  };
  const tables = new Set<Run>();
  bands = bands.reduce<Run[]>((all, b) => {
    const l = all.at(-1), g = grid(b);
    if (g && l && tables.has(l) && b[0] - l[1] < em * 0.6) l[1] = b[1]; else { all.push(b); if (g) tables.add(b); }
    return all;
  }, []);

  const k = SIZE / em, blocks: Block[] = [];
  let para: Extract<Block, { words: Word[] }> | null = null, endsShort = true;
  for (const [n, [a, b]] of bands.entries()) {
    const cols = colsOf(a, b), line = baseline([a, b]);
    if (!line && b - a < em * 0.12 && runs(cols, W)[0][1] < left + em * 0.3) { total -= cols.reduce((m, v) => m + v, 0); continue; } // Chân của vạch trang trí
    if (!line && b - a < em * 1.2) stray++;
    const txt = T.filter((t) => t.y > a && t.y <= b + em * 0.1).sort((m, n) => m.x - n.x);
    if (!line || b - a > em * 4.2 || tables.has(bands[n])) {
      const [x0, x1] = runs(cols, W)[0], c = crop(x0, x1, a, b);
      // Hình có chữ mà thu nhỏ tới mức khó đọc thì thôi
      if (txt.some((t) => t.label || VN.test(t.s)) && em * Math.min(k, width / (x1 - x0)) < 9) stray++;
      const l = blocks.at(-1);
      if (c && l && "fig" in l && c.y - l.fig.y - l.fig.h < em) {
        // Nhãn trục, tên hình tách rời: gộp vào hình
        const x = Math.min(l.fig.x, c.x), y = l.fig.y;
        l.fig = { x, y, w: Math.max(l.fig.x + l.fig.w, c.x + c.w) - x, h: c.y + c.h - y };
      } else if (c) blocks.push({ fig: c });
      para = null;
      continue;
    }
    const mathCols = new Uint8Array(W);
    for (const t of txt) if (isMath(t)) mathCols.fill(1, Math.max(0, Math.floor(t.x)), Math.min(W, Math.ceil(t.x + t.w)));
    const math = runs(mathCols, em * 0.55), words: Run[] = [];
    for (const s of runs(cols, em * 0.13)) {
      const l = words.at(-1), gap = l && (l[1] + s[0]) / 2;
      if (l && math.some((m) => m[0] < gap! && gap! < m[1])) l[1] = s[1]; else words.push([...s]);
    }
    // Không bẻ dòng ngay sau hoặc ngay trước dấu phép tính
    const textIn = (w: Run) => txt.filter((t) => t.x + t.w / 2 > w[0] && t.x + t.w / 2 < w[1]).map((t) => t.s.trim()).join("");
    for (let i = 1; i < words.length; i++) {
      const l = words[i - 1], s = words[i];
      if (s[0] - l[1] < em * 0.7 && (OPERATOR.test(textIn(l)) || OPERATOR_FIRST.test(textIn(s))) && !OPTION.test(textIn(s)) && s[1] - l[0] < width / k) { l[1] = s[1]; words.splice(i--, 1); }
    }
    const option = words.map((w) => OPTION.test(txt.filter((t) => t.x + t.w > w[0] && t.x < w[1] + em * 0.4 && t.x > w[0] - em * 0.3).map((t) => t.s).join("")));
    const keyOf = (w: Run) => /^([A-Da-d])[.)]?$/.exec(textIn(w).replace(/\s/g, ""))?.[1];
    if (!para || endsShort || option[0]) blocks.push(para = { words: [], option: option[0], ...(option[0] && { key: keyOf(words[0]) }) });
    // Chú thích của hình (chữ nhỏ, đứng rời) lọt vào dòng đề: không chắc
    if (txt.some((t) => VN.test(t.s) && t.h < em * 0.9 && words.some((w, i) => i && t.x >= w[0] - 2 && t.x < w[0] + em && w[0] - words[i - 1][1] > em))) stray++;
    words.forEach((w, i) => {
      if (i && option[i] && w[0] - words[i - 1][1] > em * 0.4) blocks.push(para = { words: [], option: true, key: keyOf(w) });
      const c = crop(w[0], w[1], a, b);
      if (!c) return;
      if (c.y >= line || c.y + c.h < line - em * 0.55) {
        if (c.w < em * 0.3 && c.h < em * 0.12 && c.x + c.w < left + em * 0.3) return; // Chân của vạch trang trí
        stray++;
      }
      para!.words.push({ ...c, dn: c.y + c.h - line, pun: c.w < em * 0.22 && c.h < em * 0.36 && c.y > line - em * 0.35 && para!.words.length > 0 });
    });
    const edge = Math.min(right, ...margins.filter((m) => m.a < line && m.b > line - em * 0.7).map((m) => m.x));
    endsShort = words.at(-1)![1] < edge - em * 3;
  }
  if (stray || used !== total) return null;
  const text = [...T].sort((p, q) => Math.round(p.y / em) - Math.round(q.y / em) || p.x - q.x).map((t) => t.s).join(" ").replace(/\s+/g, " ");
  return { canvas, blocks: [...blocks, ...side.map((fig) => ({ fig }))], em, text, done: done || write < H };
}

/**
 * Tách các đáp án ra khỏi đề, để mỗi đáp án thành một ô bấm được. `keys` = "ABCD" hoặc "abcd".
 * Chỉ tách khi đủ nhãn, đúng thứ tự, đáp án nào cũng có chữ và không có gì lạc ở giữa; không thì trả null, đề giữ nguyên một khối.
 */
export function splitOptions(flows: readonly Flow[], keys: string): { stem: Flow[]; options: Flow[] } | null {
  const all = flows.flatMap((f) => f.blocks), from = all.findIndex((b) => "words" in b && b.option);
  if (from < 0) return null;
  const opts = all.slice(from, from + keys.length);
  if (opts.length !== keys.length || !opts.every((b, i) => "words" in b && b.option && b.key === keys[i] && b.words.length > 1)) return null;
  // Sau đáp án cuối chỉ còn hình của đề (hình đứng cạnh chữ được xếp xuống cuối)
  if (all.slice(from + keys.length).some((b) => "words" in b)) return null;
  const rest = new Set<Block>(opts);
  const options: Flow[] = flows.flatMap((f) => f.blocks.flatMap((b) => (rest.has(b) && "words" in b ? [{ ...f, blocks: [{ words: b.words.slice(1), option: false }] }] : [])));
  return { stem: flows.map((f) => ({ ...f, blocks: f.blocks.filter((b) => !rest.has(b)) })), options };
}

/** Vẽ các mẩu đã cắt vào `box`, chữ cỡ `size`, công thức ngắn thì hai đáp án một hàng */
export function paintFlow(box: HTMLElement, flows: readonly Flow[], size = SIZE) {
  const inner = box.clientWidth;
  box.replaceChildren();
  for (const { canvas, blocks, em } of flows) {
    const k = size / em;
    // Thu nhỏ sẵn tới gần cỡ hiện: để trình duyệt tự thu nhiều lần thì dấu trừ, gạch phân số mảnh bị mất
    const cut = (c: Box, s: number) => {
      const e = document.createElement("canvas"), r = Math.min(1, s * Math.max(2, window.devicePixelRatio)), ctx = e.getContext("2d")!;
      e.width = Math.ceil(c.w * r);
      e.height = Math.ceil(c.h * r);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(canvas, c.x, c.y, c.w, c.h, 0, 0, e.width, e.height);
      return e;
    };
    let group: HTMLElement | null = null;
    for (const b of blocks) {
      if ("fig" in b) {
        const s = Math.min(k, inner / b.fig.w), e = cut(b.fig, s);
        e.className = "fig";
        e.style.width = `${b.fig.w * s}px`;
        box.append(e);
        group = null;
        continue;
      }
      const p = document.createElement("p");
      for (const c of b.words) {
        const s = Math.min(k, inner / c.w), e = cut(c, s);
        e.style.cssText = `width:${c.w * s}px;height:${c.h * s}px;vertical-align:${-c.dn * s}px`;
        const before = p.lastElementChild;
        if (c.pun && before) {
          const keep = document.createElement("span");
          keep.style.whiteSpace = "nowrap";
          before.replaceWith(keep);
          keep.append(before, e);
          p.append(" ");
        } else p.append(e, " ");
      }
      if (b.option) {
        if (!group) { group = document.createElement("div"); group.className = "opts hai"; box.append(group); }
        if (b.words.reduce((m, c) => m + c.w * k + 5, 0) >= inner / 2 - 8) group.classList.remove("hai");
        group.append(p);
      } else { group = null; box.append(p); }
    }
  }
}
