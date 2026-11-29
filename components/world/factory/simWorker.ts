/// <reference lib="webworker" />
/**
 * Web Worker chạy lõi mô phỏng nhà máy (lib/world/factory/host.ts) — luồng giao diện không phải gánh tick.
 * Bơm theo đồng hồ ~8 ms; khung gửi bằng ArrayBuffer chuyển nhượng, luồng chính trả bộ đệm cũ về để dùng lại.
 */
import { SimHost, type ToHost } from "@/lib/world/factory/host";

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const host = new SimHost((m, transfer) => ctx.postMessage(m, transfer ?? []));
ctx.onmessage = (e: MessageEvent<ToHost>) => host.handle(e.data, performance.now());
const loop = () => {
  host.pump(performance.now());
  setTimeout(loop, 8);
};
loop();
