"use client";
/**
 * Dấu DOM bám cảnh (D1): nhịp phản hồi khi đặt / nối / bị từ chối, và dấu của hướng dẫn trong cảnh (vòng chỉ ô, bóng ma bố cục
 * mẫu có mũi tên hướng). Vẽ bằng SVG phủ toàn màn (pointer-events: none) theo `anchor.ts` — không đụng FactoryScene.
 */
import { useEffect, useRef, useState } from "react";
import { DX, DY, KIND } from "@/lib/world/factory/defs";
import { outIssue } from "@/lib/world/factory/diag";
import { sfx } from "@/lib/world/sfx";
import { cursor } from "../FactoryScene";
import { live, mirrorMap, useFactory } from "../factoryState";
import { tileCenter, tilePx, tileQuad } from "./anchor";
import { onFx, type FxKind } from "./feedback";
import { useCoach } from "./coachStore";

type Pulse = { id: number; k: FxKind; x: number; y: number; s: number };
let pid = 0;

export function WorldMarks() {
  const [pulses, setPulses] = useState<Pulse[]>([]);
  const svg = useRef<SVGSVGElement>(null);
  const target = useCoach((s) => s.target);

  // nhịp phản hồi
  useEffect(() => {
    const add = (k: FxKind, x: number, y: number) => {
      const c = tileCenter(x, y, 0.15);
      if (!c || !c.vis) return;
      const p: Pulse = { id: ++pid, k, x: c.x, y: c.y, s: Math.max(18, Math.min(90, tilePx(x, y))) };
      setPulses((a) => [...a.slice(-14), p]);
      window.setTimeout(() => setPulses((a) => a.filter((q) => q.id !== p.id)), 760);
    };
    const offFx = onFx((f) => {
      const h = f.x !== undefined && f.y !== undefined ? { x: f.x, y: f.y } : (cursor.hover ?? live.hover);
      if (h) add(f.k, h.x, h.y);
    });
    // đặt / nối: so bố cục trước – sau mỗi lần rev đổi (một bước hoàn tác có thể đặt nhiều ô — nét kéo băng)
    let prev = new Set<number>();
    let lvl = useFactory.getState().level;
    const snapKeys = () => {
      const s = new Set<number>();
      for (const [k, e] of live.grid) if (!e.locked) s.add(k);
      return s;
    };
    prev = snapKeys();
    const off = useFactory.subscribe((s, p) => {
      if (s.rev === p.rev) return;
      const now = snapKeys();
      if (s.level !== lvl) {
        lvl = s.level;
        prev = now;
        return;
      }
      const added = [...now].filter((k) => !prev.has(k));
      prev = now;
      // nạp bố cục / chạy lại / dán lớn: không nháy cả màn
      if (!added.length || added.length > 40) return;
      let link: { x: number; y: number } | null = null;
      const m = mirrorMap();
      for (const k of added.slice(-12)) {
        const e = live.grid.get(k);
        if (!e) continue;
        add("place", e.x, e.y);
        if (link) continue;
        // nối: băng mới đổ vào một công trình nhận được (không phải băng), hoặc công trình mới đã có hàng đổ vào
        if (e.kind === KIND.BELT) {
          const t = live.grid.get((e.y + DY[e.dir]) * live.W + e.x + DX[e.dir]);
          if (t && t.kind !== KIND.BELT && !outIssue(m, e)) link = { x: t.x, y: t.y };
        }
      }
      if (link) {
        add("link", link.x, link.y);
        sfx.pickup(false);
      }
    });
    return () => {
      offFx();
      off();
    };
  }, []);

  // dấu hướng dẫn trong cảnh (cập nhật theo khung — máy quay trượt)
  useEffect(() => {
    if (!target || "ui" in target) {
      if (svg.current) svg.current.innerHTML = "";
      return;
    }
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const el = svg.current;
      if (!el) return;
      const t = performance.now() / 1000;
      const bob = Math.sin(t * 4) * 4;
      let html = "";
      const cells: [number, number][] = "cell" in target ? [target.cell] : target.ghost;
      for (const [x, y] of cells) {
        const q = tileQuad(x, y, 0.08, "ghost" in target ? 0.08 : 0.02);
        if (!q) continue;
        const filled = "ghost" in target && !!live.grid.get(y * live.W + x);
        html += `<polygon points="${q}" class="${"ghost" in target ? (filled ? "g-ok" : "g") : "c"}"/>`;
        if ("ghost" in target && !filled) {
          const a = tileCenter(x, y, 0.1);
          const b = tileCenter(x + DX[target.dir] * 0.32, y + DY[target.dir] * 0.32, 0.1);
          if (a && b) html += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" class="ga" marker-end="url(#w-wm-arr)"/>`;
        }
      }
      const [hx, hy] = cells[0] ?? [0, 0];
      const top = tileCenter(hx, hy, 0.9);
      if (top) html += `<path d="M${top.x - 11},${top.y - 24 + bob} L${top.x + 11},${top.y - 24 + bob} L${top.x},${top.y - 8 + bob} Z" class="chev"/>`;
      el.innerHTML = `<defs><marker id="w-wm-arr" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#ffd84a"/></marker></defs>${html}`;
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [target]);

  return (
    <>
      <svg ref={svg} className="w-wm" aria-hidden />
      {pulses.map((p) => (
        <i key={p.id} className={`w-wm__pulse k-${p.k}`} style={{ left: p.x, top: p.y, width: p.s, height: p.s }} aria-hidden />
      ))}
    </>
  );
}
