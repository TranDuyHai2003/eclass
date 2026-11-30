/**
 * Cử chỉ xây (thuần, test được) — đợt C · sửa nhỏ.
 *
 * Chơi thử C #9 / D bảng kiểm d): ô lưới nhỏ (35–45 px) + phối cảnh làm nét kéo băng hay lệch một cột. Một nét kéo THẲNG trên màn
 * hình ở rìa khung nhìn không song song với cột lưới (các cột hội tụ về điểm tụ), nên ngón tay / chuột đi thẳng vẫn trôi sang cột kề
 * và `floor` của điểm chạm bẻ nét thành chữ L ở ô cuối. Ở đây ô cuối được tính từ điểm chạm LIÊN TỤC so với TÂM ô bắt đầu:
 *  • trục chính = trục lệch nhiều hơn (như `beltPath`);
 *  • trục phụ giữ thẳng hàng ô bắt đầu tới khi lệch ≥ `dead` ô tính từ tâm, rồi mới theo ô dưới con trỏ. Độ trôi do phối cảnh tăng
 *    theo chiều dài nét (đo trên trình duyệt: nét thẳng dọc màn 5 ô ở rìa trái khung 1280 × 720 trôi ~1 ô) nên mặc định
 *    dead = ¼ chiều dài trục chính, kẹp [1; 2] ô. Rẽ có chủ ý (lệch rõ) vẫn ra chữ L như cũ.
 */

/** ô cuối của nét kéo từ ô (sx, sy) tới điểm liên tục (gx, gy) — đơn vị ô, tâm ô (x, y) = (x + 0,5; y + 0,5) */
export function dragEnd(sx: number, sy: number, gx: number, gy: number, dead?: number): { x: number; y: number } {
  const dx = gx - (sx + 0.5);
  const dy = gy - (sy + 0.5);
  const horiz = Math.abs(dx) >= Math.abs(dy);
  const off = horiz ? dy : dx;
  const main = horiz ? dx : dy;
  const keep = Math.abs(off) < (dead ?? Math.min(2, Math.max(1, Math.abs(main) / 4)));
  return horiz ? { x: Math.floor(gx), y: keep ? sy : Math.floor(gy) } : { x: keep ? sx : Math.floor(gx), y: Math.floor(gy) };
}
