"use client";
/**
 * Trạm điều hành — tấm phủ duy nhất cho mọi bảng phụ của nhà máy (D1 · "gom các panel rải rác về một ngôn ngữ thiết kế").
 * Cột tab biểu tượng (trái; điện thoại dọc: hàng trên), nội dung bên phải. Đóng: Esc / tay cầm Ⓑ / phím B / vuốt xuống ở đầu tấm /
 * nút ✕. Bảng cũ (ScienceHub, bản đồ / hợp đồng / tình hình, co-op…) render bên trong, CSS bỏ khung + nút đóng riêng của chúng.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { sfx } from "@/lib/world/sfx";
import { useEscLayer } from "../../ui/escStack";
import { closeTerm, openTerm, termTab, useTermTab, type TermTab } from "./termStore";

export interface TermDef {
  id: TermTab;
  icon: ReactNode;
  label: string;
  /** số nhỏ trên tab (đơn đang chạy, cảnh báo…) */
  badge?: number;
  render: () => ReactNode;
}

/** tab tự quản Esc (bảng bên trong đã có useEscLayer riêng) */
const SELF_ESC = new Set<TermTab>(["sci", "map", "board", "b1"]);

export function Terminal({ tabs, title }: { tabs: TermDef[]; title: string }) {
  const cur = useTermTab();
  const drag = useRef<{ y: number; id: number } | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const tab = tabs.find((t) => t.id === cur);
  // đóng có hoạt ảnh ra (dur-3) rồi mới đóng thật; tab đổi / mở lại giữa chừng = huỷ
  const [outFor, setOutFor] = useState<TermTab | null>(null);
  const out = !!cur && outFor === cur;
  const outT = useRef(0);
  useEffect(() => () => window.clearTimeout(outT.current), []);
  const close = () => {
    if (out) return;
    sfx.uiBack();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return closeTerm();
    setOutFor(cur);
    window.clearTimeout(outT.current);
    outT.current = window.setTimeout(() => {
      setOutFor(null);
      // chỉ đóng nếu vẫn là tab đã bấm đóng (đổi tab giữa chừng = huỷ)
      if (termTab() === cur) closeTerm();
    }, 200);
  };
  useEscLayer(!!tab && !SELF_ESC.has(tab.id), close);
  if (!tab) return null;
  // vuốt xuống ở đầu tấm (điện thoại) = đóng
  const onDown = (e: React.PointerEvent) => {
    if ((e.target as Element).closest("button")) return;
    drag.current = { y: e.clientY, id: e.pointerId };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !sheet.current) return;
    const dy = Math.max(0, e.clientY - d.y);
    sheet.current.style.transform = dy ? `translateY(${dy}px)` : "";
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (sheet.current) sheet.current.style.transform = "";
    if (d && e.clientY - d.y > 70) close();
  };
  return (
    <div className={`w-term ${out ? "is-out" : ""}`} role="dialog" aria-modal="false" aria-label={title} data-padnav data-overlay-ok>
      <div className="w-term__sheet" ref={sheet}>
        <div className="w-term__head" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <i className="w-term__grip" aria-hidden />
          <b className="w-term__ttl">
            <span>{title}</span> / {tab.label}
          </b>
          <button type="button" className="w-term__x" onClick={close} aria-label="Esc">
            <X size={18} />
            <kbd>Esc</kbd>
          </button>
        </div>
        <nav className="w-term__rail" role="tablist" aria-label={title}>
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={t.id === cur}
              className={`w-term__tab ${t.id === cur ? "is-on" : ""}`}
              onClick={() => {
                if (t.id !== cur) {
                  openTerm(t.id);
                  sfx.click();
                }
              }}
              title={t.label}
            >
              {t.icon}
              <span>{t.label}</span>
              {!!t.badge && <b className="w-term__badge">{t.badge}</b>}
            </button>
          ))}
        </nav>
        <div key={tab.id} className={`w-term__body is-${tab.id}`} data-scroll-ok>
          {tab.render()}
        </div>
      </div>
    </div>
  );
}
