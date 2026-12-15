/**
 * Bóng đổ của cảnh tĩnh chỉ cần vẽ lại khi cảnh đổi (xây tháp, mô hình vừa tải xong). Mức Vừa dùng cách này: bản đồ bóng đứng yên,
 * nhân vật có bóng tròn dưới chân. Mức Cao vẫn vẽ lại mỗi khung hình để nhân vật có bóng thật.
 */
let stamp = 1;
export const markShadows = () => void stamp++;
export const shadowStamp = () => stamp;
