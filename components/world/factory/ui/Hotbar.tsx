"use client";
/**
 * Hotbar công cụ kiểu game (D1): ô vuông cố định ở cạnh dưới, số phím 1–9 trên góc, công cụ đang cầm nổi lên + gạch vàng,
 * nhóm nhiều loại (tay gắp / vượt / điện / lưu chất…) mở BÁNH XE chọn loại xoè hình cung phía trên ô — chạm lại ô, hoặc giữ
 * ~⅓ s rồi trượt tới loại cần (thả tay = chọn). Ô của công cụ chưa từng dùng gắn nhãn "MỚI" (lộ dần theo màn).
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ITEMS } from "@/lib/world/factory/defs";
import { sfx } from "@/lib/world/sfx";
import { useFactory, type Tool } from "../factoryState";
import { TOOL_COST } from "@/lib/world/factory/toolNames";
import { TOOL_META } from "./toolMeta";
import { safeInsets } from "./anchor";
import { wheelRows } from "./laneLogic";
import { ptr } from "./coarse";

export type Slot = { id: string; tools: Tool[]; vi?: string; en?: string };
type Lang = "vi" | "en";

const USED_KEY = "world.factory.used.v1";
function loadUsed(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(USED_KEY) || "[]");
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

export function Hotbar({
  slots,
  tool,
  current,
  wheel,
  setWheel,
  onSlot,
  onPick,
  lang,
  label,
  glow = [],
}: {
  slots: Slot[];
  tool: Tool;
  /** loại đang hiện trên ô (đang cầm / dùng gần nhất của nhóm) */
  current: (s: Slot) => Tool;
  wheel: string | null;
  setWheel: (id: string | null) => void;
  onSlot: (s: Slot) => void;
  onPick: (t: Tool) => void;
  lang: Lang;
  label: string;
  /** công cụ vừa mở khoá (Lượt Vui · sự kiện unlock): ô của nó loé sáng */
  glow?: Tool[];
}) {
  const vi = lang === "vi";
  const [used, setUsed] = useState<Set<string> | null>(null);
  useEffect(() => setUsed(loadUsed()), []);
  useEffect(() => {
    if (!used || tool === "view" || tool === "remove" || used.has(tool)) return;
    const n = new Set(used).add(tool);
    setUsed(n);
    try {
      localStorage.setItem(USED_KEY, JSON.stringify([...n]));
    } catch {}
  }, [tool, used]);
  const filterItem = useFactory((s) => s.filterItem);
  const hold = useRef<{ t: number; id: string; fired: boolean } | null>(null);

  // giữ để mở bánh xe; thả trên một loại = chọn
  useEffect(() => {
    const up = (e: PointerEvent) => {
      const h = hold.current;
      if (!h) return;
      window.clearTimeout(h.t);
      if (h.fired) {
        const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-wheel-tool]");
        if (el?.dataset.wheelTool) {
          onPick(el.dataset.wheelTool as Tool);
          setWheel(null);
        }
      }
      // click sau khi giữ không tính là chạm
      window.setTimeout(() => (hold.current = null), 0);
    };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [onPick, setWheel]);

  const wheelSlot = wheel ? slots.find((s) => s.id === wheel && s.tools.length > 1) : undefined;
  return (
    <div className="w-hb__wrap">
    <div className="w-hb" role="toolbar" aria-label={label}>
      {slots.map((slot, i) => {
        const active = slot.tools.includes(tool);
        const cur = current(slot);
        const m = TOOL_META[cur];
        const Icon = m.icon;
        const multi = slot.tools.length > 1;
        const key = slot.id === "remove" ? "X" : i < 9 ? String(i + 1) : "";
        const fresh = !!used && slot.id !== "view" && slot.id !== "remove" && !slot.tools.some((t) => used.has(t));
        // ô luôn ghi tên CÔNG CỤ đang hiện trên ô (loại đang cầm / dùng gần nhất của nhóm) — cùng tên với thẻ "Công cụ mới", thẻ công
        // trình, chữ hướng dẫn (lib/world/factory/toolNames.ts). Trước: ô nhóm chưa cầm ghi tên NHÓM ("Sà lan") còn thẻ ghi "Luồng"
        // (chơi thử mù 1/12). Tên nhóm vẫn ở title; góc ◢ báo ô có nhiều loại.
        const name = vi ? m.vi : m.en;
        const group = multi && slot.vi ? ` · ${vi ? slot.vi : slot.en}` : "";
        return (
          <button
            key={slot.id}
            type="button"
            data-tools={slot.tools.join(" ")}
            className={`w-hb__slot ${active ? "is-on" : ""} ${slot.id === "remove" ? "is-rm" : ""} ${multi ? "has-sub" : ""} ${wheel === slot.id ? "is-wheel" : ""} ${slot.tools.some((t) => glow.includes(t)) ? "is-glow" : ""}`}
            onPointerDown={(e) => {
              if (!multi || e.button > 0) return;
              const h = { t: 0, id: slot.id, fired: false };
              h.t = window.setTimeout(() => {
                h.fired = true;
                setWheel(slot.id);
                sfx.uiOpen();
              }, 340);
              hold.current = h;
            }}
            onClick={() => {
              if (hold.current?.fired) return;
              onSlot(slot);
            }}
            onContextMenu={(e) => {
              if (multi) e.preventDefault();
            }}
            aria-pressed={active}
            aria-label={`${vi ? m.vi : m.en}${key ? ` (${key})` : ""}`}
            title={`${vi ? m.vi : m.en}${group}${key ? ` (${key})` : ""}${multi ? ptr(vi ? " · chạm lại / giữ để chọn" : " · tap again / hold for variants") : ""}`}
          >
            {key && <kbd className="w-hb__key">{key}</kbd>}
            {fresh && <em className="w-hb__new">{vi ? "MỚI" : "NEW"}</em>}
            <Icon size={21} strokeWidth={2.1} aria-hidden />
            <span className="w-hb__name">{name}</span>
            {cur === "filterInserter" && <i className="w-hb__dot" style={{ background: ITEMS[filterItem]?.color }} />}
            {multi && <i className="w-hb__more" aria-hidden />}
          </button>
        );
      })}
    </div>
      {/* bánh xe nằm NGOÀI .w-hb (clip-path góc vát của thanh cắt mất mọi thứ tràn ra ngoài) */}
      {wheelSlot && <Wheel slot={wheelSlot} tool={tool} lang={lang} onPick={onPick} onClose={() => setWheel(null)} />}
    </div>
  );
}

/** bánh xe loại: các loại xoè thành cung phía trên ô của nhóm (điện thoại: một hàng); chạm ngoài để đóng */
function Wheel({ slot, tool, lang, onPick, onClose }: { slot: Slot; tool: Tool; lang: Lang; onPick: (t: Tool) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; bx: number; W: number; row: boolean; up: number; lo: number; hi: number } | null>(null);
  useLayoutEffect(() => {
    const el = document.querySelector<HTMLElement>(`.w-hb__slot[data-tools="${slot.tools.join(" ")}"]`);
    const bar = box.current?.parentElement;
    if (!el || !bar) return;
    const r = el.getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    // màn thấp / hẹp (điện thoại): MỘT hàng ngay trên hotbar thay vì cung (cung cao chạm thanh thế giới mở / thẻ hướng dẫn);
    // cụm thao tác nằm ngay trên hotbar (điện thoại dọc) → hàng nâng lên trên cụm đó
    const row = window.innerHeight < 501 || window.innerWidth < 641;
    const acts = document.querySelector(".w-fc__acts")?.getBoundingClientRect();
    const up = acts && acts.bottom <= r.top + 4 && acts.top < r.top ? r.top - acts.top : 0;
    // UI lượt 4: hàng ô nằm giữa mép an toàn trái và cụm thao tác bên phải (điện thoại ngang: cụm cao ngang hàng ô — trước: ô "Kho"
    // đè cụm thao tác 54 px ở 667 px)
    const W = window.innerWidth;
    const sa = safeInsets();
    const lo = Math.max(12, sa.l);
    let hi = W - Math.max(12, sa.r);
    if (acts && !up && acts.top < r.top - 14 && acts.left > r.left) hi = Math.min(hi, acts.left - 8);
    setPos({ x: r.left + r.width / 2 - b.left, y: r.top - b.top, bx: b.left, W, row, up, lo, hi });
  }, [slot]);
  useEffect(() => {
    const h = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t?.closest?.(".w-hb__wheel") && !t?.closest?.(".w-hb__slot.is-wheel")) onClose();
    };
    window.addEventListener("pointerdown", h, true);
    return () => window.removeEventListener("pointerdown", h, true);
  }, [onClose]);
  const n = slot.tools.length;
  // bề ngang thật của từng ô (đo sau lần vẽ đầu) — UI lượt 3: hai ô "Tháp ổn định 30 xu" / "Lọc nhiễu 20 xu" từng đè nhau 54 px
  const [ws, setWs] = useState<number[] | null>(null);
  // cao thật của ô (UI lượt 5: điện thoại ngang ô 44 px một hàng biểu tượng + chữ — trước 54 px, hàng cách 60 px cố định)
  const [wh, setWh] = useState(54);
  useLayoutEffect(() => {
    const els = box.current?.querySelectorAll<HTMLElement>(".w-hb__wi");
    if (els && els.length === n) {
      setWs([...els].map((e) => e.offsetWidth));
      setWh(els[0].offsetHeight || 54);
    }
  }, [n, lang, slot]);
  // cung phía trên; bán kính nới đủ để hai ô kề nhau không chạm (dây cung ≥ bề ngang ô lớn nhất + 8 px)
  const span = n <= 2 ? 70 : n <= 3 ? 110 : 150;
  const step = n > 1 ? ((span / (n - 1)) * Math.PI) / 180 : Math.PI;
  const maxW = ws ? Math.max(...ws) : 66;
  const R = Math.max(n <= 2 ? 62 : n <= 3 ? 72 : 86, (maxW + 8) / (2 * Math.sin(step / 2)));
  const pts =
    pos?.row && ws
      ? // xếp hàng trong [lo, hi]; không vừa thì xuống thêm hàng (hàng trên cùng xa hotbar nhất) — laneLogic.wheelRows (có test)
        wheelRows(ws, pos.bx + pos.x, pos.lo, pos.hi).map((p) => ({ dx: p.x - pos.bx - pos.x, dy: -(wh / 2 + 9) - pos.up - p.row * (wh + 6) }))
      : slot.tools.map((_, k) => {
          const a = ((-90 - span / 2 + (n === 1 ? span / 2 : (span * k) / (n - 1))) * Math.PI) / 180;
          return { dx: Math.cos(a) * R, dy: Math.sin(a) * R - 8 };
        });
  // giữ trong màn hình: dời CẢ cung (dời từng ô làm các ô dồn vào nhau) — hàng (điện thoại) đã kẹp trong wheelRows
  if (pos && ws && !pos.row) {
    const lo = Math.min(...pts.map((p, k) => pos.bx + pos.x + p.dx - ws[k] / 2));
    const hi = Math.max(...pts.map((p, k) => pos.bx + pos.x + p.dx + ws[k] / 2));
    const shift = lo < 8 ? 8 - lo : hi > pos.W - 8 ? pos.W - 8 - hi : 0;
    for (const p of pts) p.dx += shift;
  }
  return (
    <div ref={box} className="w-hb__wheel" style={pos && ws ? { left: pos.x, top: pos.y } : { left: pos?.x ?? 0, top: pos?.y ?? 0, visibility: "hidden" }} role="menu" aria-label={lang === "vi" ? "Chọn loại" : "Choose a variant"}>
      <i className="w-hb__hub" aria-hidden data-audit-skip />
      {slot.tools.map((t, k) => {
        const { dx, dy } = pts[k];
        const m = TOOL_META[t];
        const Icon = m.icon;
        return (
          <button
            key={t}
            type="button"
            role="menuitemradio"
            aria-checked={tool === t}
            data-wheel-tool={t}
            className={`w-hb__wi ${tool === t ? "is-on" : ""}`}
            style={{ transform: `translate(calc(${dx.toFixed(1)}px - 50%), calc(${dy.toFixed(1)}px - 50%))`, transitionDelay: `${k * 18}ms` }}
            onClick={() => {
              onPick(t);
              onClose();
            }}
          >
            <Icon size={18} aria-hidden />
            <span>{lang === "vi" ? m.vi : m.en}</span>
            {TOOL_COST[t] && <small className="w-hb__cost">{TOOL_COST[t]![lang]}</small>}
          </button>
        );
      })}
    </div>
  );
}
