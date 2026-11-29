"use client";
/**
 * Thẻ mặt của mình qua mạng: chỉ gửi MÃ SỐ nhỏ (chỗ gắn + mẫu nhân vật vẽ sẵn gần nhất + khung — lib/world/faceWire.ts), không
 * bao giờ gửi ảnh / URL. Gửi kèm "join" (net.ts hỏi setNetFace) và tin "face" khi đổi chỗ gắn trong Cài đặt. Server cũ không có
 * tính năng "face" → net.ts không gửi gì.
 */
import { netFace, setNetFace } from "../net";
import { usePrefs } from "../ui/prefs";
import { faceConfig } from "./faceConfig";
import { myFaceCode } from "@/lib/world/faceWire";

const code = () => myFaceCode(usePrefs.getState().face, faceConfig());
setNetFace(code);
if (typeof window !== "undefined") {
  usePrefs.subscribe((s, prev) => {
    if (s.face !== prev.face) netFace(code());
  });
}
