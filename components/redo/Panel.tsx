"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

/** Khung mở trên kệ: đầy màn hình ở điện thoại, giữa màn hình ở máy tính. `side` = cột bìa sách bên trái */
export function Panel({ title, kicker, side, small = false, foot, onClose, children }: { title: string; kicker?: React.ReactNode; side?: React.ReactNode; small?: boolean; foot?: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const before = document.body.style.overflow, from = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    box.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".ks.hoi, [data-testid=full-view]")) close.current(); };
    addEventListener("keydown", key);
    return () => { document.body.style.overflow = before; removeEventListener("keydown", key); from?.focus?.({ preventScroll: true }); };
  }, []);
  return createPortal(
    <div className="ks phu" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={small || !side ? "mo mot" : "mo"} ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} data-testid="panel">
        {side && <aside className="trai">{side}</aside>}
        <div className="phai">
          <div className="dau"><div>{kicker && <small>{kicker}</small>}<h2>{title}</h2></div><button type="button" className="x" onClick={onClose} aria-label="Đóng" data-testid="panel-close"><X size={22} strokeWidth={3} aria-hidden /></button></div>
          {children}
          {foot && <div className="chan">{foot}</div>}
        </div>
      </div>
    </div>, document.body);
}
