"use client";
/**
 * Lượt Vui — cinematic hoàn thành màn (≈ 2,8 s), phát khi lượt chấm ĐẠT:
 *  0,0 s  máy tăng tốc (đồng hồ hoạt ảnh ×2,2), đốm sáng chạy dọc mọi tuyến, tiếng máy vút lên;
 *  0–2,2  máy quay lướt dọc tuyến chính (nguồn → bến), lại gần rồi xoay nhẹ;
 *  0,9 s  pháo sáng ở bến (≤ 2 chùm / s — an toàn cho người nhạy cảm ánh sáng, không loé toàn khung);
 *  1,2 s  sao bật từng ngôi trên bến chính (0,4 s / ngôi) — sự kiện `cine-star` để thẻ kết quả bật cùng nhịp;
 *  2,2–2,8 máy quay về chỗ cũ → `cine-end`.
 * Chạm / bấm phím / lăn chuột → bỏ qua ngay (máy quay về chỗ cũ). Giảm chuyển động: KHÔNG lướt máy quay, không pháo / đốm; sao vẫn
 * hiện (đứng yên) và sự kiện vẫn phát.
 * Thuần dữ liệu + bước thời gian (FactoryScene gọi `cineStep` mỗi khung, trước khi máy quay tính vị trí).
 */
import { emitFactoryEvent, useFactoryOutput } from "./factoryEvents";
import { spinUp, starPing } from "./factoryAudio";

export interface CineFx {
  /** bến + tuyến cấp hàng (ô lưới, độ sâu từ bến) */
  lines(): { sink: { x: number; y: number }; cells: { x: number; y: number; d: number; kind: number }[] }[];
  cellPos(x: number, y: number, h: number): [number, number, number];
  wave(cells: { x: number; y: number; d: number; kind: number }[], dur: number, col: unknown, delay?: number): void;
  firework(x: number, y: number, z: number, hue: number, delay?: number): void;
  star(x: number, y: number, z: number, delay: number): void;
  gold: unknown;
}

export interface CamLike {
  tx: number;
  tz: number;
  dist: number;
  yaw: number;
  fit: number;
}

export const CINE_DUR = 2.8;
/** lúc bắn pháo sáng trong cinematic (s) — cách nhau ≥ 0,5 s (≤ 2 chùm / s, test kiểm) */
export const CINE_FIRES = [0.9, 1.45, 2.0] as const;
/** hệ số tăng tốc hoạt ảnh tối đa (đèn tắc 1 Hz × hệ số ≤ 3 Hz, test kiểm) */
export const CINE_BOOST_MAX = 2.2;
const FLY = 2.2;
const STAR_T0 = 1.2;
const STAR_DT = 0.4;

interface Run {
  t: number;
  saved: { tx: number; tz: number; dist: number; yaw: number };
  path: { x: number; z: number }[];
  stars: number;
  starAt: [number, number, number];
  fired: number;
  fireAt: { x: number; y: number; z: number }[];
  firesDone: number;
  calm: boolean;
}

let run: Run | null = null;
let offAbort: (() => void) | null = null;

/** hệ số "tăng tốc" hoạt ảnh máy (0 … 1) — FactoryScene nhân đồng hồ hoạt ảnh với 1 + 1,2 · boost */
export function cineBoost(): number {
  if (!run || run.calm) return 0;
  const t = run.t;
  return t < 0.4 ? t / 0.4 : t > FLY ? Math.max(0, 1 - (t - FLY) / (CINE_DUR - FLY)) : 1;
}
export const cineActive = () => !!run;

const ease = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);

/** đường lướt: tuyến dài nhất (sâu nhất → bến), toạ độ thế giới, tối đa 24 điểm */
export function cinePath(lines: { cells: { x: number; y: number; d: number }[] }[], W: number, H: number): { x: number; z: number }[] {
  let best: { x: number; y: number; d: number }[] = [];
  for (const l of lines) if (l.cells.length > best.length) best = l.cells;
  if (!best.length) return [];
  // theo độ sâu giảm dần (nguồn trước); lấy mẫu đều
  const sorted = [...best].sort((a, b) => b.d - a.d);
  const step = Math.max(1, Math.ceil(sorted.length / 24));
  const out: { x: number; z: number }[] = [];
  for (let i = 0; i < sorted.length; i += step) out.push({ x: sorted[i].x + 0.5 - W / 2, z: sorted[i].y + 0.5 - H / 2 });
  const last = sorted[sorted.length - 1];
  out.push({ x: last.x + 0.5 - W / 2, z: last.y + 0.5 - H / 2 });
  return out;
}

/** điểm trên đường gấp khúc theo tham số u ∈ [0, 1] (theo độ dài) */
export function along(path: { x: number; z: number }[], u: number): { x: number; z: number } {
  if (!path.length) return { x: 0, z: 0 };
  if (path.length === 1) return path[0];
  const segs: number[] = [];
  let L = 0;
  for (let i = 1; i < path.length; i++) {
    const d = Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
    segs.push(d);
    L += d;
  }
  let s = Math.max(0, Math.min(1, u)) * L;
  for (let i = 0; i < segs.length; i++) {
    if (s <= segs[i] || i === segs.length - 1) {
      const k = segs[i] > 0 ? Math.min(1, s / segs[i]) : 1;
      return { x: path[i].x + (path[i + 1].x - path[i].x) * k, z: path[i].z + (path[i + 1].z - path[i].z) * k };
    }
    s -= segs[i];
  }
  return path[path.length - 1];
}

/** bắt đầu cinematic (đang chạy thì bỏ qua) */
export function startCine(fx: CineFx, cam: CamLike, W: number, H: number, stars: number, level: string, calm: boolean) {
  if (run) return;
  const lines = fx.lines();
  const path = cinePath(lines, W, H);
  // bến chính = bến của tuyến dài nhất
  let main = lines[0]?.sink ?? { x: W / 2, y: H / 2 };
  let len = -1;
  for (const l of lines)
    if (l.cells.length > len) {
      len = l.cells.length;
      main = l.sink;
    }
  const starAt = fx.cellPos(main.x, main.y, 2.8);
  const fireAt = lines.slice(0, 3).map((l) => {
    const [x, y, z] = fx.cellPos(l.sink.x, l.sink.y, 2.6);
    return { x, y, z };
  });
  run = { t: 0, saved: { tx: cam.tx, tz: cam.tz, dist: cam.dist, yaw: cam.yaw }, path, stars: Math.max(0, Math.min(3, stars)), starAt, fired: 0, fireAt, firesDone: 0, calm };
  useFactoryOutput.setState({ cine: true });
  emitFactoryEvent({ k: "cine-start", stars: run.stars, dur: CINE_DUR, level });
  if (!calm) {
    for (const l of lines) fx.wave(l.cells, 1.3, fx.gold);
    spinUp(1.4);
  }
  // bỏ qua bằng thao tác của người chơi (sau 0,25 s để cú bấm "Chấm" không tự huỷ)
  const t0 = performance.now();
  const abort = (e: Event) => {
    if (performance.now() - t0 < 250) return;
    if (e.type === "keydown" && (e as KeyboardEvent).repeat) return;
    endCine(cam, true);
  };
  const opts = { capture: true, passive: true } as const;
  window.addEventListener("pointerdown", abort, opts);
  window.addEventListener("wheel", abort, opts);
  window.addEventListener("keydown", abort, opts);
  offAbort = () => {
    window.removeEventListener("pointerdown", abort, opts);
    window.removeEventListener("wheel", abort, opts);
    window.removeEventListener("keydown", abort, opts);
  };
}

export function endCine(cam: CamLike | null, aborted: boolean) {
  if (!run) return;
  const r = run;
  run = null;
  offAbort?.();
  offAbort = null;
  if (cam) {
    cam.tx = r.saved.tx;
    cam.tz = r.saved.tz;
    cam.dist = r.saved.dist;
    cam.yaw = r.saved.yaw;
  }
  // sao chưa kịp bật (bỏ qua giữa chừng) → báo cho UI bật nốt
  for (let i = r.fired; i < r.stars; i++) emitFactoryEvent({ k: "cine-star", i, of: r.stars });
  useFactoryOutput.setState({ cine: false });
  emitFactoryEvent({ k: "cine-end", aborted });
}

/** một bước; ghi đè cam (tx, tz, dist, yaw) khi đang lướt. Trả true nếu đang chạy */
export function cineStep(dt: number, fx: CineFx | null, cam: CamLike): boolean {
  if (!run) return false;
  const r = run;
  r.t += Math.min(dt, 0.1);
  const t = r.t;
  if (!r.calm && r.path.length) {
    if (t < FLY) {
      const u = ease(Math.min(1, t / FLY));
      const p = along(r.path, u);
      // lại gần ở giữa (vòng cung khoảng cách), xoay nhẹ quanh trục đứng
      const near = Math.max(6, Math.min(r.saved.dist, cam.fit * 0.55));
      const bump = Math.sin(Math.PI * Math.min(1, t / FLY));
      cam.tx = r.saved.tx + (p.x - r.saved.tx) * Math.min(1, t / 0.5);
      cam.tz = r.saved.tz + (p.z - r.saved.tz) * Math.min(1, t / 0.5);
      cam.dist = r.saved.dist + (near - r.saved.dist) * bump;
      cam.yaw = r.saved.yaw + 0.28 * bump;
    } else {
      const k = ease(Math.min(1, (t - FLY) / (CINE_DUR - FLY)));
      const end = along(r.path, 1);
      cam.tx = end.x + (r.saved.tx - end.x) * k;
      cam.tz = end.z + (r.saved.tz - end.z) * k;
      cam.dist = cam.dist + (r.saved.dist - cam.dist) * k;
      cam.yaw = cam.yaw + (r.saved.yaw - cam.yaw) * k;
    }
  }
  // pháo sáng: 0,9 s · 1,45 s · 2,0 s (≤ 2 chùm / s)
  if (fx && !r.calm && r.fireAt.length) {
    const due = CINE_FIRES;
    while (r.firesDone < due.length && t >= due[r.firesDone]) {
      const a = r.fireAt[r.firesDone % r.fireAt.length];
      const jit = r.firesDone === 1 ? -0.9 : r.firesDone === 2 ? 0.9 : 0;
      fx.firework(a.x + jit, a.y + (r.firesDone % 2) * 0.5, a.z - jit * 0.4, r.firesDone);
      r.firesDone++;
    }
  }
  // sao
  while (r.fired < r.stars && t >= STAR_T0 + r.fired * STAR_DT) {
    const i = r.fired;
    if (fx) {
      const [x, y, z] = r.starAt;
      // xếp ngang theo màn hình (trục phải của máy quay)
      const off = (i - (r.stars - 1) / 2) * 1.45;
      fx.star(x + Math.cos(r.saved.yaw) * off, y + (i === 1 && r.stars === 3 ? 0.25 : 0), z - Math.sin(r.saved.yaw) * off, 0);
    }
    starPing(i);
    emitFactoryEvent({ k: "cine-star", i, of: r.stars });
    r.fired++;
  }
  if (t >= CINE_DUR) endCine(cam, false);
  return true;
}
