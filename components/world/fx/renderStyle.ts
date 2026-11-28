/**
 * Phong cách vẽ hiện tại cho các hệ thống không thuộc cảnh (nhân vật VRM…): WorldClient ghi mỗi lần render.
 * real = chế độ "siêu thực" (Hư Không Nghịch lý / Thế giới Bất Khả): không viền mực, nhân vật shading mềm kiểu Endfield.
 * noOutline = cảnh tả thực (Thư khố) tự bật khi gắn: tắt lượt viền MToon của nhân vật (−1 lượt vẽ mỗi lưới da) mà vẫn giữ shading cel.
 */
export const RENDER_STYLE = { real: false, noOutline: false };
