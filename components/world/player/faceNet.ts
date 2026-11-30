"use client";
/**
 * Thẻ mặt của mình qua mạng: chỉ gửi MÃ SỐ nhỏ (chỗ gắn + mẫu nhân vật vẽ sẵn gần nhất + khung — lib/world/faceWire.ts), không
 * bao giờ gửi ảnh / URL. Gửi kèm "join" (net.ts hỏi setNetFace) và tin "face" khi đổi chỗ gắn trong Cài đặt. Server cũ không có
 * tính năng "face" → net.ts không gửi gì.
 * Ảnh tự tải: chỉ gửi cờ ph: 1 ("dùng ảnh"); server tự gắn mã ảnh ĐÃ DUYỆT lấy từ vé — chưa duyệt thì người khác thấy mẫu chibi.
 */
import { netFace, setNetFace } from "../net";
import { usePrefs } from "../ui/prefs";
import { faceConfig, myPhotoId, useFacePhoto } from "./faceConfig";
import { myFaceCode } from "@/lib/world/faceWire";

const code = () => myFaceCode(usePrefs.getState().face, faceConfig());
const ph = () => usePrefs.getState().faceSrc === "photo" && !!myPhotoId();
setNetFace(code, ph);
if (typeof window !== "undefined") {
  usePrefs.subscribe((s, prev) => {
    if (s.face !== prev.face || s.faceSrc !== prev.faceSrc) netFace(code(), ph());
  });
  useFacePhoto.subscribe((s, prev) => {
    if (s.photo !== prev.photo) netFace(code(), ph());
  });
}
