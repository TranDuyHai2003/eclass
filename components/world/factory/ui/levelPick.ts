/**
 * Bản đồ chọn màn (LevelMap): một lần bấm vào chặng là CHỌN hay VÀO?
 * - Chuột: rê qua đã chọn → bấm = vào (như cũ).
 * - Bàn phím / tay cầm: tiêu điểm đã chọn → Enter / Ⓐ = vào (như cũ).
 * - Chạm / bút: chạm lần 1 = chọn (xem dải chi tiết), chạm lại chặng đang chọn = vào. Trước đây chạm làm nút nhận tiêu điểm
 *   (onFocus → chọn) NGAY TRƯỚC onClick nên một chạm là vào luôn; cú chạm kế ("Vào" / mũi tên cuộn) rơi đúng chỗ đáp án D của thẻ
 *   dự đoán hoặc nút "Thế giới" → tự trả lời / mở nhầm (chơi thử mù 1/12, điện thoại ngang).
 */
export type PickDown = { id: string; wasSel: boolean } | null;

/** ghi lúc pointerdown (TRƯỚC focus): chạm / bút → nhớ chặng này đã được chọn từ trước chưa; chuột → null */
export function pickDown(pointerType: string, id: string, sel: string): PickDown {
  return pointerType === "mouse" ? null : { id, wasSel: sel === id };
}

/** lúc click: true = vào màn, false = chỉ chọn */
export function pickPlays(id: string, sel: string, down: PickDown): boolean {
  if (down && down.id === id) return down.wasSel;
  return sel === id;
}
