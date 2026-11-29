"use client";
/**
 * Cầu nối luồng chính ↔ lõi mô phỏng: ưu tiên Web Worker; trình duyệt không có Worker / Worker lỗi khi nạp → chạy SimHost ngay
 * trên luồng chính (cùng mã, cùng giao thức). DEV: `?factoryMain=1` hoặc `window.__factoryMain = true` để ép chạy luồng chính.
 */
import { SimHost, type FromHost, type ToHost } from "@/lib/world/factory/host";

export class SimLink {
  mode: "worker" | "main" = "worker";
  private w: Worker | null = null;
  private host: SimHost | null = null;
  private timer = 0;
  private lastInit: ToHost | null = null;
  private dead = false;

  constructor(private onMsg: (m: FromHost) => void) {
    const forceMain =
      process.env.NODE_ENV !== "production" &&
      (/[?&]factoryMain=1/.test(location.search) || !!(window as unknown as { __factoryMain?: boolean }).__factoryMain);
    try {
      if (typeof Worker === "undefined" || forceMain) throw new Error("no-worker");
      const w = new Worker(new URL("./simWorker.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent<FromHost>) => this.onMsg(e.data);
      w.onerror = (e) => {
        e.preventDefault?.();
        this.fallback();
      };
      this.w = w;
    } catch {
      this.fallback();
    }
  }

  private fallback() {
    if (this.host || this.dead) return;
    this.w?.terminate();
    this.w = null;
    this.mode = "main";
    this.host = new SimHost((m) => this.onMsg(m));
    this.timer = window.setInterval(() => this.host?.pump(performance.now()), 16);
    if (this.lastInit) this.host.handle(this.lastInit, performance.now());
  }

  send(m: ToHost, transfer?: Transferable[]) {
    if (m.t === "init") this.lastInit = m;
    if (this.w) this.w.postMessage(m, transfer ?? []);
    else this.host?.handle(m, performance.now());
  }

  dispose() {
    this.dead = true;
    this.w?.terminate();
    this.w = null;
    window.clearInterval(this.timer);
    this.host = null;
  }
}
