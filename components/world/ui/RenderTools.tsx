"use client";
/**
 * Công cụ render đặt TRONG Canvas (không vẽ gì):
 *  • FrameCap — giới hạn FPS (Cài đặt › Đồ hoạ): frameloop "demand" + invalidate() theo nhịp (lib/world/gfxPresets.capTick).
 *    Không dùng "never" + advance(): R3F khi đó ghi đè clock.oldTime bằng giây → trả lại "always" sẽ ra một khung dt khổng lồ.
 *  • ShotTaker — chụp ảnh PNG: toBlob NGAY trong useFrame chạy sau EffectComposer (ưu tiên 2 > 1) → bộ đệm vẽ vẫn còn ảnh
 *    vừa hoàn tất, không cần preserveDrawingBuffer (đắt trên GPU tích hợp).
 *  • PerfSampler — bảng hiệu năng: thời gian JS của khung (từ useFrame đầu tới cuối, gồm lệnh vẽ của hậu kỳ), lệnh vẽ, tam giác,
 *    số lượt render, DPR — cập nhật 2 lần / giây vào usePerfStats (HUD đọc ngoài Canvas).
 */
import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { create } from "zustand";
import { useGfx } from "../gfx";
import { capTick } from "@/lib/world/gfxPresets";

export function FrameCap() {
  const cap = useGfx((s) => s.fpsCap);
  const setFrameloop = useThree((s) => s.setFrameloop);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!cap) {
      setFrameloop("always");
      return;
    }
    setFrameloop("demand");
    let due = 0;
    let raf = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const r = capTick(t, due, cap);
      due = r.due;
      if (r.draw) invalidate();
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      setFrameloop("always");
    };
  }, [cap, setFrameloop, invalidate]);
  return null;
}

// ───────────── Chụp ảnh ─────────────
const SHOT = { want: false, cb: null as null | ((ok: boolean) => void) };
let invalidateRef: (() => void) | null = null;
/** xin chụp khung kế tiếp; cb(ok) khi tệp đã lưu */
export function requestShot(cb?: (ok: boolean) => void) {
  SHOT.want = true;
  SHOT.cb = cb ?? null;
  invalidateRef?.();
}
function stamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
export function ShotTaker() {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    invalidateRef = invalidate;
    return () => {
      if (invalidateRef === invalidate) invalidateRef = null;
    };
  }, [invalidate]);
  useFrame(() => {
    if (!SHOT.want) return;
    SHOT.want = false;
    const cb = SHOT.cb;
    SHOT.cb = null;
    try {
      // cùng tác vụ với lượt vẽ của hậu kỳ → ảnh đúng khung này
      gl.domElement.toBlob((blob) => {
        if (!blob) return cb?.(false);
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `the-gioi-toan-${stamp()}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        cb?.(true);
      }, "image/png");
    } catch {
      cb?.(false);
    }
  }, 2);
  return null;
}

// ───────────── Bảng hiệu năng ─────────────
export interface PerfStats {
  fps: number;
  cpuMs: number;
  calls: number;
  tris: number;
  renders: number;
  dpr: number;
  w: number;
  h: number;
}
export const usePerfStats = create<PerfStats>(() => ({ fps: 0, cpuMs: 0, calls: 0, tris: 0, renders: 0, dpr: 1, w: 0, h: 0 }));

export function PerfSampler() {
  const on = useGfx((s) => s.perf);
  return on ? <PerfSamplerOn /> : null;
}
function PerfSamplerOn() {
  const get = useThree((s) => s.get);
  const acc = useRef({ t0: 0, start: 0, frames: 0, cpu: 0, calls: 0, tris: 0, renders: 0 });
  useEffect(() => {
    const gl = get().gl;
    const render = gl.render;
    // đếm số lượt gl.render mỗi khung (cảnh chính + hậu kỳ + lượt phụ: phản chiếu, cổng…)
    gl.render = (...a: Parameters<typeof render>) => {
      acc.current.renders++;
      return render.apply(gl, a);
    };
    return () => {
      gl.render = render;
      gl.info.autoReset = true;
    };
  }, [get]);
  // đầu khung: gom số liệu của MỌI lượt vẽ trong khung (mặc định three xoá sau mỗi gl.render)
  useFrame(({ gl }) => {
    gl.info.autoReset = false;
    gl.info.reset();
    acc.current.start = performance.now();
  }, -1000);
  // cuối khung (sau EffectComposer)
  useFrame(({ gl }) => {
    const A = acc.current;
    const now = performance.now();
    A.frames++;
    A.cpu += now - A.start;
    A.calls += gl.info.render.calls;
    A.tris += gl.info.render.triangles;
    if (!A.t0) A.t0 = now;
    if (now - A.t0 >= 500) {
      const n = Math.max(1, A.frames);
      const c = gl.domElement;
      usePerfStats.setState({ fps: Math.round((A.frames * 1000) / (now - A.t0)), cpuMs: Math.round((A.cpu / n) * 10) / 10, calls: Math.round(A.calls / n), tris: Math.round(A.tris / n), renders: Math.round((A.renders / n) * 10) / 10, dpr: Math.round(gl.getPixelRatio() * 100) / 100, w: c.width, h: c.height });
      Object.assign(A, { t0: now, frames: 0, cpu: 0, calls: 0, tris: 0, renders: 0 });
    }
  }, 1000);
  return null;
}

/** Mọi công cụ trong một thẻ (đặt trong <Canvas>) */
export function RenderTools() {
  return (
    <>
      <FrameCap />
      <ShotTaker />
      <PerfSampler />
    </>
  );
}
