/**
 * Ping phía client (thuần — test ở tests/world/ping.test.ts): nhãn / màu từng loại, thời gian sống dấu (6 s), mũi tên ở mép
 * màn hình khi dấu nằm ngoài khung, chọn ô của bánh xe theo hướng kéo. Loại + giới hạn 1 ping / 1,5 s: lib/world/chatRules.ts.
 */
import { PING_KINDS, type PingKind } from "./chatRules";
import type { L } from "./i18n";

export const PING_MS = 6000;

export const PING_META: Record<PingKind, { color: string; label: L }> = {
  here: { color: "#7fd6ff", label: { vi: "Ở đây", en: "Here" } },
  danger: { color: "#ff5d7a", label: { vi: "Nguy hiểm", en: "Danger" } },
  help: { color: "#ffc857", label: { vi: "Giúp với", en: "Help" } },
  go: { color: "#8be86b", label: { vi: "Đi thôi", en: "Let's go" } },
  answer: { color: "#c9a7ff", label: { vi: "Đáp án ở đây?", en: "Answer here?" } },
};
/** thứ tự quanh bánh xe (ô 0 ở trên cùng, theo chiều kim đồng hồ) */
export const WHEEL_KINDS: readonly PingKind[] = PING_KINDS;

/** độ đậm dấu theo tuổi: bật nhanh 0,2 s, giữ, mờ 1 s cuối */
export function pingAlpha(age: number): number {
  if (age < 0 || age >= PING_MS) return 0;
  if (age < 200) return age / 200;
  if (age > PING_MS - 1000) return (PING_MS - age) / 1000;
  return 1;
}
/** "nảy" lúc mới cắm (tỉ lệ 1,6 → 1 trong 0,35 s) */
export function pingPop(age: number): number {
  if (age <= 0) return 1.6;
  if (age >= 350) return 1;
  const k = age / 350;
  return 1 + 0.6 * (1 - k) * (1 - k);
}

/**
 * Vị trí trên màn hình cho một điểm đã chiếu (NDC x, y ∈ [−1, 1] khi trong khung; behind = điểm ở sau máy quay).
 * Trong khung (chừa lề) → onScreen; ngoài khung / sau lưng → đẩy ra mép (lề margin px) theo hướng từ tâm, kèm góc mũi tên
 * (radian, 0 = chỉ sang phải, chiều kim đồng hồ trên màn hình vì trục y hướng xuống). Ghi vào `out` (không cấp phát).
 */
export function edgePlace(ndcX: number, ndcY: number, behind: boolean, w: number, h: number, margin: number, out: { x: number; y: number; ang: number; on: boolean }) {
  let dx = ndcX;
  let dy = -ndcY;
  if (behind) {
    // sau lưng: phép chiếu lật hướng → đảo lại; luôn đẩy ra mép
    dx = -dx;
    dy = -dy;
    if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) dy = 1;
  }
  const hw = w / 2;
  const hh = h / 2;
  const px = dx * hw;
  const py = dy * hh;
  const inside = !behind && Math.abs(px) <= hw - margin && Math.abs(py) <= hh - margin;
  if (inside) {
    out.x = hw + px;
    out.y = hh + py;
    out.ang = 0;
    out.on = true;
    return out;
  }
  const ax = Math.max(1e-6, Math.abs(px));
  const ay = Math.max(1e-6, Math.abs(py));
  const k = Math.min((hw - margin) / ax, (hh - margin) / ay);
  out.x = hw + px * k;
  out.y = hh + py * k;
  out.ang = Math.atan2(py, px);
  out.on = false;
  return out;
}

/**
 * Bánh xe n ô: hướng kéo (dx, dy px, y hướng xuống) → chỉ số ô (0 = trên cùng, theo chiều kim đồng hồ); kéo chưa quá `dead`
 * px → −1 (ở giữa = huỷ / mặc định).
 */
export function wheelPick(dx: number, dy: number, n: number, dead = 22): number {
  if (n <= 0 || Math.hypot(dx, dy) < dead) return -1;
  // góc từ trục "lên", chiều kim đồng hồ
  let a = Math.atan2(dx, -dy);
  if (a < 0) a += Math.PI * 2;
  const step = (Math.PI * 2) / n;
  return Math.floor((a + step / 2) / step) % n;
}

/** vị trí ô i của bánh xe n ô trên elip (rx, ry) — tâm (0, 0), ô 0 ở trên */
export function wheelSlot(i: number, n: number, rx: number, ry: number): [number, number] {
  const a = (i / n) * Math.PI * 2;
  return [Math.sin(a) * rx, -Math.cos(a) * ry];
}

/** khoảng cách hiển thị: "8 m", "120 m" */
export const fmtDist = (d: number) => `${Math.max(0, Math.round(d))} m`;
