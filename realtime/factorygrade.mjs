// Worker chấm chính thức của phòng nhà máy (realtime/factoryhost.mjs): chạy LẠNH bố cục trên bản đồ màn bằng cùng hàm của client
// (gradeLayout ← lib/world/factory/room.ts → levels2.runContract / levels.measureNow) — tách luồng để không chặn vòng 10 Hz / 20 Hz.
import { parentPort } from "node:worker_threads";
import { gradeLayout } from "./factory.mjs";

parentPort.on("message", (j) => {
  try {
    parentPort.postMessage({ out: gradeLayout(j.level, j.mode, j.layout) });
  } catch (e) {
    parentPort.postMessage({ err: String(e?.message ?? e).slice(0, 200) });
  }
});
