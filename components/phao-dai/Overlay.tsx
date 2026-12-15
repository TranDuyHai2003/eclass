"use client";
import { useEffect, useMemo, useRef } from "react";
import { isBoss } from "@/lib/phao-dai/config";
import type { MapTheme } from "@/lib/phao-dai/map";
import { createRng } from "@/lib/world/rng";
import type { Controller } from "./controller";

/**
 * Chữ bay (sát thương trắng, vàng nhận được) vẽ trên một canvas 2D phủ lên cảnh 3D: rẻ hơn nhiều so với chữ 3D,
 * vị trí lấy từ hàm chiếu của camera (Controller.project). Đồ hoạ thấp: chỉ hiện vàng.
 */
export function FloatText({ ctrl, high }: { ctrl: Controller; high: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const g = cv.getContext("2d");
    if (!g) return;
    let raf = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, high ? 1.5 : 1);
    let r = cv.getBoundingClientRect();
    const fit = () => {
      r = cv.getBoundingClientRect();
      cv.width = Math.round(r.width * dpr);
      cv.height = Math.round(r.height * dpr);
    };
    const watch = new ResizeObserver(fit);
    watch.observe(cv);
    /** Khung trước có chữ: mới cần xoá */
    let dirty = false;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (dirty) {
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, r.width, r.height);
        dirty = false;
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.textAlign = "center";
      g.lineJoin = "round";
      let drawn = 0;
      for (let i = ctrl.fx.length - 1; i >= 0 && drawn < 60; i--) {
        const f = ctrl.fx[i];
        const age = ctrl.clock - f.at;
        const e = f.ev;
        let text = "";
        let color = "#ffffff";
        let size = 13;
        let y0 = 1.1;
        let life = 0.7;
        if (e.type === "hit" && high && !e.poison) {
          text = String(e.dmg);
          size = e.dmg >= 60 ? 17 : 13;
        } else if (e.type === "kill") {
          text = `+${e.gold}`;
          color = "#ffd65a";
          size = isBoss(e.kind) ? 22 : 15;
          y0 = 1.5;
          life = 0.9;
        } else if (e.type === "leak") {
          text = `-${e.lives}`;
          color = "#ff5d73";
          size = 22;
          y0 = 3.4;
          life = 1;
        } else continue;
        if (age > life) continue;
        const x = e.type === "leak" ? ctrl.game.map.core.x : e.x;
        const z = e.type === "leak" ? ctrl.game.map.core.z : e.z;
        const p = ctrl.project(x, y0, z);
        if (!p) continue;
        const k = age / life;
        const px = p.x - r.left;
        const py = p.y - r.top - k * 34;
        g.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
        g.font = `900 ${size * (k < 0.15 ? 0.8 + k * 1.4 : 1)}px ui-sans-serif, system-ui, sans-serif`;
        g.lineWidth = 3.5;
        g.strokeStyle = "#1b1f2e";
        g.strokeText(text, px, py);
        g.fillStyle = color;
        g.fillText(text, px, py);
        drawn++;
        dirty = true;
      }
      g.globalAlpha = 1;
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      watch.disconnect();
    };
  }, [ctrl, high]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />;
}

/** Một dải mây bông (SVG): các múi tròn chồng nhau, đỉnh trắng, bụng màu `belly`; hai đầu nối liền để trôi vòng */
function cloudBand(seed: number, n: number, base: number, amp: number) {
  const r = createRng(seed);
  const puffs = Array.from({ length: n }, (_, i) => ({ x: ((i + 0.5 + (r.next() - 0.5) * 0.5) / n) * 1200, y: base - r.next() * amp, r: (1200 / n) * (0.8 + r.next() * 0.4) }));
  return [...puffs, ...puffs.map((p) => ({ ...p, x: p.x + 1200 }))];
}

/** Bầu trời theo bản đồ: dải màu đậm, mặt trời toả tia, mây bông và biển mây trôi chậm; nằm sau canvas trong suốt */
export function Sky({ theme, seed }: { theme: MapTheme; seed: number }) {
  const lava = !!theme.river;
  const bands = useMemo(() => [cloudBand(seed, 11, 150, 60), cloudBand(seed + 5, 9, 170, 70), cloudBand(seed + 9, 7, 200, 60)], [seed]);
  const belly = lava ? ["#8d3a6e", "#b94f6c", "#e27b63"] : theme.mist ? ["#95a3e0", "#aab8ea", "#c5d1f3"] : ["#63bdf3", "#8ad2f8", "#b4e6fc"];
  const top = lava ? ["#c9617f", "#ee8f74", "#ffc08a"] : theme.mist ? ["#c9d3f6", "#dde5fb", "#f2f5ff"] : ["#a6defb", "#d5f2ff", "#ffffff"];
  const sun = lava ? "255,196,120" : theme.mist ? "240,244,255" : "255,250,210";
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" style={{ background: `linear-gradient(180deg, ${theme.skyTop} 0%, ${theme.skyBottom} 78%)` }} aria-hidden>
      <style>{`@keyframes pd-drift{to{transform:translateX(-50%)}}@keyframes pd-rays{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.pd-sky *{animation:none!important}}`}</style>
      <div className="pd-sky absolute inset-0">
        {/* tia nắng */}
        <div className="absolute left-[14%] top-[6%] h-0 w-0">
          <div
            className="absolute -left-[90vmax] -top-[90vmax] h-[180vmax] w-[180vmax] rounded-full"
            style={{
              background: `repeating-conic-gradient(rgba(${sun},0.2) 0deg 7deg, rgba(${sun},0) 12deg 22deg)`,
              maskImage: "radial-gradient(circle, #000 0%, transparent 58%)",
              WebkitMaskImage: "radial-gradient(circle, #000 0%, transparent 58%)",
              animation: "pd-rays 160s linear infinite",
            }}
          />
          <div className="absolute -left-44 -top-44 h-88 w-88 rounded-full" style={{ background: `radial-gradient(circle, rgba(${sun},1) 0%, rgba(${sun},0.9) 16%, rgba(${sun},0.35) 30%, rgba(${sun},0) 68%)` }} />
        </div>
        {bands.map((puffs, i) => (
          <svg
            key={i}
            viewBox="0 0 2400 320"
            preserveAspectRatio="none"
            className="absolute left-0 w-[200%] min-w-[1800px]"
            style={{ bottom: `${[30, 13, -4][i]}%`, height: `${[26, 30, 34][i]}%`, animation: `pd-drift ${[260, 190, 130][i]}s linear infinite` }}
          >
            <defs>
              <linearGradient id={`pd-cl-${seed}-${i}`} x1="0" y1="40" x2="0" y2="320" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor={top[i]} />
                <stop offset="0.75" stopColor={belly[i]} />
              </linearGradient>
            </defs>
            <g fill={`url(#pd-cl-${seed}-${i})`}>
              {puffs.map((p, k) => (
                <ellipse key={k} cx={p.x} cy={p.y + p.r * 0.5} rx={p.r} ry={p.r * 0.78} />
              ))}
              <rect x="0" y={Math.max(...puffs.map((p) => p.y + p.r * 0.5))} width="2400" height="400" />
            </g>
          </svg>
        ))}
      </div>
    </div>
  );
}
