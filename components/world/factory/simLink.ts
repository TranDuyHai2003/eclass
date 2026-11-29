"use client";
/**
 * Cầu nối luồng chính ↔ lõi mô phỏng: ưu tiên Web Worker; trình duyệt không có Worker / Worker lỗi khi nạp → chạy SimHost ngay
 * trên luồng chính (cùng mã, cùng giao thức). DEV: `?factoryMain=1` hoặc `window.__factoryMain = true` để ép chạy luồng chính.
 */
import { SimHost, type FromHost, type ToHost, type ViewRect } from "@/lib/world/factory/host";

export class SimLink {
  mode: "worker" | "main" = "worker";
  private w: Worker | null = null;
  private host: SimHost | null = null;
  private timer = 0;
  private lastInit: ToHost | null = null;
  private dead = false;
  /** khung nhìn đã gửi (AOI) — chỉ gửi khi đổi */
  private viewKey = "";
  private view: ViewRect | null = null;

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
    if (this.view) this.host.handle({ t: "view", v: this.view }, performance.now());
  }

  /**
   * Khung nhìn của máy quay (ô, đã có lề — AOI): lõi chỉ xuất món trong khung. Làm tròn ra bội 4 ô để không gửi mỗi khung hình;
   * null = cả bản đồ. Cảnh gọi mỗi khung (components/world/factory/CoopLayer.tsx → FactoryView).
   */
  setView(v: ViewRect | null) {
    const q = v ? { x0: Math.floor(v.x0 / 4) * 4, y0: Math.floor(v.y0 / 4) * 4, x1: Math.ceil(v.x1 / 4) * 4, y1: Math.ceil(v.y1 / 4) * 4 } : null;
    const k = q ? `${q.x0},${q.y0},${q.x1},${q.y1}` : "";
    if (k === this.viewKey) return;
    this.viewKey = k;
    this.view = q;
    this.send({ t: "view", v: q });
  }

  send(m: ToHost, transfer?: Transferable[]) {
    if (m.t === "init" || m.t === "replica") this.lastInit = m;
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
