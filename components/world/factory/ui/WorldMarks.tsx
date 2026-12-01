"use client";
/**
 * Dấu DOM bám cảnh (D1): nhịp phản hồi khi đặt / nối / bị từ chối, và dấu của hướng dẫn trong cảnh (vòng chỉ ô, bóng ma bố cục
 * mẫu có mũi tên hướng, nhiều ô "chỗ đặt"). Vẽ bằng SVG phủ toàn màn (pointer-events: none) theo `anchor.ts` — không đụng FactoryScene.
 * Chơi thử mù 1/12 (F8): đang cầm công cụ Sà lan → viền ngọc các ô nước trống sát luồng (chỗ đặt sà lan chạy được — placeHint.ts);
 * chưa có luồng → nhắc kéo luồng trước.
 */
import { useEffect, useRef, useState } from "react";
import { DX, DY, KIND, TER } from "@/lib/world/factory/defs";
import { bargeSpots } from "@/lib/world/factory/placeHint";
import { outIssue } from "@/lib/world/factory/diag";
import { sfx } from "@/lib/world/sfx";
import { qolToast } from "../../ui/notes";
import { useLang } from "../../store";
import { cursor } from "../FactoryScene";
import { live, mirrorMap, useFactory } from "../factoryState";
import { tileCenter, tilePx, tileQuad } from "./anchor";
import { onFx, type FxKind } from "./feedback";
import { useCoach } from "./coachStore";

/** ô nước trống sát luồng / bến / đèn trên gương lưới hiện tại (tối đa 80 ô) */
function bargeSpotsLive(): [number, number][] {
  const W = live.W;
  const tf = live.layout?.tflags;
  return bargeSpots(W, live.H, (c) => (tf ? !!(tf[c] & TER.WATER) : !live.land[c]), (c) => live.grid.get(c)?.kind ?? -1)
    .slice(0, 80)
    .map((c) => [c % W, Math.floor(c / W)] as [number, number]);
}

type Pulse = { id: number; k: FxKind; x: number; y: number; s: number };
let pid = 0;

export function WorldMarks() {
  const [pulses, setPulses] = useState<Pulse[]>([]);
  const svg = useRef<SVGSVGElement>(null);
  const target = useCoach((s) => s.target);
  const tool = useFactory((s) => s.tool);
  const phase = useFactory((s) => s.phase);
  const lang = useLang();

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

  // dấu hướng dẫn trong cảnh + chỗ đặt sà lan (cập nhật theo khung — máy quay trượt)
  useEffect(() => {
    const hintBarge = tool === "barge" && phase === "build";
    const tgt = target && !("ui" in target) ? target : null;
    if (!tgt && !hintBarge) {
      if (svg.current) svg.current.innerHTML = "";
      return;
    }
    // cầm Sà lan mà chưa có luồng nào → nói rõ phải làm gì trước (thay vì để người chơi chạm thử rồi gặp lỗi)
    if (hintBarge && !bargeSpotsLive().length)
      qolToast(lang === "vi" ? "Kéo luồng trước. Sà lan đặt ở ô nước TRỐNG sát luồng." : "Drag a lane first. Barges go on an EMPTY water tile next to a lane.", { key: "factory-barge-hint", ms: 3200 });
    let raf = 0;
    let rev = -1;
    let spots: [number, number][] = [];
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const el = svg.current;
      if (!el) return;
      // tấm lớn đang mở (thẻ kết quả / dự đoán / Bài Sâu / bản đồ chọn màn / Trạm): không vẽ dấu cảnh đè lên nó
      if (document.querySelector(".w-fc__card--res, .w-qc, .w-dq, .w-lm, .w-term")) {
        if (el.innerHTML) el.innerHTML = "";
        return;
      }
      if (hintBarge) {
        const r = useFactory.getState().rev;
        if (r !== rev) {
          rev = r;
          spots = bargeSpotsLive();
        }
      }
      const t = performance.now() / 1000;
      const bob = Math.sin(t * 4) * 4;
      let html = "";
      // chỗ đặt (ngọc, nét đứt chạy) — sà lan đang cầm và/hoặc đích "spots" của hướng dẫn
      const sp = hintBarge ? spots : [];
      const own = new Set(sp.map(([x, y]) => y * live.W + x));
      const tSpots = tgt && "spots" in tgt ? tgt.spots.filter(([x, y]) => !own.has(y * live.W + x)) : [];
      for (const [x, y] of [...sp, ...tSpots]) {
        const q = tileQuad(x, y, 0.06, 0.1);
        if (q) html += `<polygon points="${q}" class="s"/>`;
      }
      if (tgt && !("spots" in tgt)) {
        const cells: [number, number][] = "cell" in tgt ? [tgt.cell] : tgt.ghost;
        for (const [x, y] of cells) {
          const q = tileQuad(x, y, 0.08, "ghost" in tgt ? 0.08 : 0.02);
          if (!q) continue;
          const filled = "ghost" in tgt && !!live.grid.get(y * live.W + x);
          html += `<polygon points="${q}" class="${"ghost" in tgt ? (filled ? "g-ok" : "g") : "c"}"/>`;
          if ("ghost" in tgt && !filled) {
            const a = tileCenter(x, y, 0.1);
            const b = tileCenter(x + DX[tgt.dir] * 0.32, y + DY[tgt.dir] * 0.32, 0.1);
            if (a && b) html += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" class="ga" marker-end="url(#w-wm-arr)"/>`;
          }
        }
      }
      // mũi tên nhún: ô đầu của đích hướng dẫn; chỉ có chỗ đặt sà lan → ô gần giữa màn nhất
      const head: [number, number] | undefined = tgt ? ("cell" in tgt ? tgt.cell : "ghost" in tgt ? tgt.ghost[0] : nearestMid(tgt.spots)) : nearestMid(sp);
      if (head) {
        const top = tileCenter(head[0], head[1], 0.9);
        if (top) html += `<path d="M${top.x - 11},${top.y - 24 + bob} L${top.x + 11},${top.y - 24 + bob} L${top.x},${top.y - 8 + bob} Z" class="chev"/>`;
      }
      el.innerHTML = `<defs><marker id="w-wm-arr" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#ffd84a"/></marker></defs>${html}`;
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [target, tool, phase, lang]);

  return (
    <>
      <svg ref={svg} className="w-wm" aria-hidden />
      {pulses.map((p) => (
        <i key={p.id} className={`w-wm__pulse k-${p.k}`} style={{ left: p.x, top: p.y, width: p.s, height: p.s }} aria-hidden />
      ))}
    </>
  );
}

/** ô (trong danh sách) có tâm gần giữa màn nhất — chỗ đặt mũi tên nhún khi chỉ nhiều ô */
function nearestMid(cells: readonly [number, number][]): [number, number] | undefined {
  let best: [number, number] | undefined;
  let bd = Infinity;
  const mx = window.innerWidth / 2;
  const my = window.innerHeight / 2;
  for (const c of cells) {
    const p = tileCenter(c[0], c[1], 0.2);
    if (!p || !p.vis) continue;
    const d = Math.hypot(p.x - mx, p.y - my);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}
