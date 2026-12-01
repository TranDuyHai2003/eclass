/**
 * UI lượt 4 — KHE THÔNG TIN của điện thoại ngang (docs/ai-reviews/factory-map/PLAN.md "UI lượt 4"). Phần thuần (không React / DOM)
 * để test được: thứ tự ưu tiên + hàng đợi của các lớp dùng chung một khe, hình học khe, xếp hàng ô bánh xe chọn loại.
 *
 * Điện thoại ngang chỉ cao 375–390 px: mọi lớp thông tin chính (thẻ công trình, cảnh báo B1, thẻ "Công cụ mới", thẻ hướng dẫn) dồn về
 * MỘT khe ở cột trái (dưới dòng mục tiêu, trên hotbar). Mỗi lúc chỉ một lớp hiện; lớp còn lại thành thẻ chờ (tab) dưới khe.
 */

export type LaneId = "info" | "alert" | "unlock" | "coach";
/** ưu tiên giảm dần: thẻ công trình (người chơi vừa bấm) > cảnh báo (sắp có thiệt hại) > công cụ mới (vài giây) > hướng dẫn (chờ được) */
export const LANE_ORDER: readonly LaneId[] = ["info", "alert", "unlock", "coach"];
export type LaneWant = Partial<Record<LaneId, number>>;

/** lớp đang chiếm khe: lớp người chơi ghim (bấm tab) nếu còn, không thì lớp ưu tiên cao nhất đang xin chỗ */
export function laneActive(want: LaneWant, pin: LaneId | null): LaneId | null {
  if (pin && (want[pin] ?? 0) > 0) return pin;
  for (const id of LANE_ORDER) if ((want[id] ?? 0) > 0) return id;
  return null;
}

/** các lớp đang chờ (theo thứ tự ưu tiên), không kể lớp đang hiện */
export function laneQueue(want: LaneWant, pin: LaneId | null): LaneId[] {
  const a = laneActive(want, pin);
  return LANE_ORDER.filter((id) => id !== a && (want[id] ?? 0) > 0);
}

/** một lớp xin / trả chỗ (đếm tham chiếu: cảnh báo B1 có hai nơi vẽ). Lớp mới xin chỗ → bỏ ghim (lớp ưu tiên cao vào ngay) */
export function laneAdd(want: LaneWant, id: LaneId): LaneWant {
  return { ...want, [id]: (want[id] ?? 0) + 1 };
}
export function laneDrop(want: LaneWant, id: LaneId): LaneWant {
  const n = Math.max(0, (want[id] ?? 0) - 1);
  const out = { ...want };
  if (n) out[id] = n;
  else delete out[id];
  return out;
}

export type Box = { left: number; top: number; right: number; bottom: number };

/**
 * Hình học khe: trên = đáy cụm mục tiêu + 8; dưới = đỉnh hotbar − 8 (khi khe và hotbar chồng nhau theo chiều ngang), không thì đáy màn
 * trừ vùng an toàn. Bề ngang = min(300, 42 % màn), cắt bớt nếu chạm cột phải (cụm thao tác). Trả null khi khe quá thấp (< 96 px).
 */
export function laneBox(o: { W: number; H: number; left: number; bottomInset: number; top: Box | null; hotbar: Box | null; acts: Box | null }): { left: number; top: number; width: number; height: number } | null {
  const width0 = Math.round(Math.min(300, o.W * 0.42));
  const right0 = o.left + width0;
  const top = Math.round((o.top?.bottom ?? 56) + 8);
  let bottom = o.H - o.bottomInset;
  if (o.hotbar && o.hotbar.left < right0 && o.hotbar.right > o.left) bottom = Math.min(bottom, o.hotbar.top - 8);
  let width = width0;
  if (o.acts && o.acts.top < bottom && o.acts.left < right0) width = Math.max(0, o.acts.left - 8 - o.left);
  const height = Math.round(bottom - top);
  if (height < 96 || width < 200) return null;
  return { left: o.left, top, width, height };
}

/**
 * Chỗ của hàng tab chờ (n ô 44 px, khe 6 px): bên trái hotbar, đáy thẳng đáy hotbar, khi khoảng trống [left, hotbar.left − 8] đủ rộng —
 * khe giữ trọn chiều cao cho thẻ. Không đủ (hotbar rộng) → null: tab xuống hàng cuối của khe.
 */
export function laneTabsAt(n: number, left: number, hotbar: Box | null): { x: number; y: number } | null {
  if (n <= 0 || !hotbar) return null;
  const w = n * 44 + (n - 1) * 6;
  if (hotbar.left - 8 - left < w) return null;
  return { x: Math.round(left), y: Math.round(hotbar.bottom - 44) };
}

/**
 * UI lượt 5 — tab chờ CÓ NHÃN. `full[i]` = bề ngang tab i khi có nhãn ("⚠ Cảnh báo"), tab không nhãn 44 px. Thứ tự thử:
 *  1. đang gợi ý lần đầu (`hint`) → hàng cuối của khe, CÓ nhãn (khe chừa 52 px — người chơi đọc được tab nào là gì), sau đó tab
 *     "về chỗ" cạnh hotbar;
 *  2. cạnh trái hotbar có nhãn nếu vừa (màn rộng, vd. 844);
 *  3. cạnh trái hotbar chỉ biểu tượng (667: chỉ vừa 2 × 44);
 *  4. không vừa → hàng cuối của khe, có nhãn.
 */
export type LaneTabsPlan = { at: "row" | "lane"; label: boolean; x: number; y: number } | null;
export function laneTabsPlan(full: readonly number[], left: number, hotbar: Box | null, hint: boolean, gap = 6): LaneTabsPlan {
  const n = full.length;
  if (!n) return null;
  const room = hotbar ? hotbar.left - 8 - left : -1;
  const wFull = full.reduce((a, w) => a + w, 0) + gap * (n - 1);
  const wIcon = n * 44 + gap * (n - 1);
  const y = hotbar ? Math.round(hotbar.bottom - 44) : 0;
  if (!hint && hotbar && room >= wFull) return { at: "row", label: true, x: Math.round(left), y };
  if (!hint && hotbar && room >= wIcon) return { at: "row", label: false, x: Math.round(left), y };
  return { at: "lane", label: true, x: Math.round(left), y: 0 };
}

/**
 * Chơi thử mù đợt 3 — tab chờ khi hàng KHÔNG đủ chỗ cho nhãn ngang (vd. 3 tab "Cảnh báo / Công cụ / Hướng dẫn" ở hàng cuối khe 280 px):
 * trước rơi về chỉ biểu tượng (người chơi lại phải đoán); giờ thử xếp NHÃN DƯỚI BIỂU TƯỢNG (chữ 10 px, đệm 6) trước khi bỏ chữ.
 * `full[i]` = bề ngang tab i khi có nhãn ngang (52 + chữ 12 px, như laneTabsPlan).
 */
export const laneStackW = (full: number) => Math.max(44, Math.ceil(((full - 52) * 10) / 12) + 12);
export function laneTabsFit(full: readonly number[], width: number, gap = 6): "label" | "stack" | "icon" {
  const n = full.length;
  if (!n) return "icon";
  const g = gap * (n - 1);
  if (full.reduce((a, w) => a + w, 0) + g <= width) return "label";
  if (full.reduce((a, w) => a + laneStackW(w), 0) + g <= width) return "stack";
  return "icon";
}
/**
 * gợi ý nhãn lần đầu có được chiếm hàng cuối khe không: KHÔNG khi thẻ công trình đang hiện — người chơi vừa chạm vật để xem / thao tác,
 * thẻ bị thu thấp 52 px làm nút "Thước băng" khuất 4,5 s (PLAN "UI lượt 5" còn mở). Gợi ý chờ tới lúc khe không có thẻ công trình.
 */
export const laneHintOn = (hint: boolean, active: LaneId | null) => hint && active !== "info";

/** tab nào chưa từng được gợi ý (nhãn lần đầu) — `seen` lưu trên máy */
export function laneHintIds(ids: readonly LaneId[], seen: readonly LaneId[]): LaneId[] {
  return ids.filter((id) => !seen.includes(id));
}

/**
 * Xếp các ô bánh xe chọn loại thành hàng (điện thoại): mỗi hàng ≤ bề ngang [lo, hi] được phép; tâm hàng gần cx nhất có thể nhưng KHÔNG
 * vượt [lo, hi] (trước: chỉ kẹp mép màn 8 px → ô "Kho" đè cụm thao tác 54 px ở 667). Trả toạ độ tâm từng ô theo màn (x) + số hàng
 * tính từ hàng sát hotbar (row 0).
 */
export function wheelRows(ws: readonly number[], cx: number, lo: number, hi: number, gap = 6): { x: number; row: number }[] {
  const avail = Math.max(1, hi - lo);
  const rows: number[][] = [[]];
  let wRow = 0;
  ws.forEach((w, k) => {
    const cur = rows[rows.length - 1];
    if (cur.length && wRow + gap + w > avail) {
      rows.push([k]);
      wRow = w;
      return;
    }
    cur.push(k);
    wRow += (cur.length > 1 ? gap : 0) + w;
  });
  const out: { x: number; row: number }[] = new Array(ws.length);
  rows.forEach((ks, ri) => {
    const total = ks.reduce((a, k) => a + ws[k], 0) + gap * (ks.length - 1);
    let x0 = cx - total / 2;
    if (x0 + total > hi) x0 = hi - total;
    if (x0 < lo) x0 = lo;
    for (const k of ks) {
      out[k] = { x: x0 + ws[k] / 2, row: rows.length - 1 - ri };
      x0 += ws[k] + gap;
    }
  });
  return out;
}
