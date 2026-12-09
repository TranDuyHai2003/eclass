import QRCode from "qrcode";

/** Mã QR dạng SVG (chuỗi) để in trên phiếu — sinh ở server, không kéo thư viện vào trình duyệt */
export function qrSvg(text: string): Promise<string> {
  return QRCode.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
}
