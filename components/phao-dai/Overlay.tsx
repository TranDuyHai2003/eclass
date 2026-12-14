"use client";
import { useEffect, useMemo, useRef } from "react";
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
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = cv.getBoundingClientRect();
      const w = Math.round(r.width * dpr);
      const h = Math.round(r.height * dpr);
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, r.width, r.height);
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
        if (e.type === "hit" && high) {
          text = String(e.dmg);
          size = e.dmg >= 60 ? 17 : 13;
        } else if (e.type === "kill") {
          text = `+${e.gold}`;
          color = "#ffd65a";
          size = e.kind === "boss" ? 22 : 15;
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
      }
      g.globalAlpha = 1;
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [ctrl, high]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />;
}

/** Bầu trời theo bản đồ: dải màu + mặt trời + hai lớp núi xa (SVG vẽ theo seed), nằm sau canvas trong suốt */
export function Sky({ theme, seed }: { theme: MapTheme; seed: number }) {
  const ridges = useMemo(() => {
    const r = createRng(seed);
    const ridge = (base: number, amp: number, n: number) => {
      const pts: string[] = [`0,${base + amp}`];
      for (let i = 0; i <= n; i++) pts.push(`${(i / n) * 100},${base - r.next() * amp}`);
      pts.push("100,100", "0,100");
      return pts.join(" ");
    };
    return [ridge(42, 16, 9), ridge(54, 12, 14)];
  }, [seed]);
  return (
    <div className="pointer-events-none absolute inset-0" style={{ background: `linear-gradient(180deg, ${theme.skyTop} 0%, ${theme.skyBottom} 70%)` }} aria-hidden>
      <div
        className="absolute left-[12%] top-[8%] h-24 w-24 rounded-full blur-[2px]"
        style={{ background: theme.river ? "radial-gradient(circle,#fff3c4 0%,#ffb36b 55%,#ffb36b00 72%)" : "radial-gradient(circle,#ffffff 0%,#fff7d6 50%,#fff7d600 72%)" }}
      />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        <polygon points={ridges[0]} fill={theme.mountains} opacity={0.45} />
        <polygon points={ridges[1]} fill={theme.mountains} opacity={0.75} />
      </svg>
    </div>
  );
}
