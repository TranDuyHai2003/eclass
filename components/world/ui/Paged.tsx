"use client";
/**
 * Khối dựng giao diện "không cuộn" kiểu game (điện thoại ngang 844×390, dọc 390×844, laptop):
 *  - GamePanel: khung bảng toàn màn trên điện thoại (cao cố định → nội dung phải vừa, không cuộn), tiêu đề + nút đóng 44 px
 *  - Pager: chữ dài dàn thành TRANG (CSS columns) — chấm trang, ‹ ›, vuốt ngang, phím ← →; hết trang có thể sang chương kế (onEdge)
 *  - PagedGrid: lưới ô tự tính số cột × hàng vừa khung rồi chia trang (thay danh sách cuộn dài)
 *  - Hint: dòng hướng dẫn chạm-để-tắt (nhớ đã tắt), ẩn hết khi Menu › Hiển thị › "Hiện hướng dẫn" tắt
 * Logic thuần (chia trang, đếm cột): lib/world/uiFit.ts.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { ChevronLeft, ChevronRight, X, type LucideIcon } from "lucide-react";
import { clampPage, columnPages, dotWindow, gridFit, pageCountOf, pageOfIndex, pageSlice } from "@/lib/world/uiFit";
import { useWorld } from "../store";
import { useEscLayer } from "./escStack";
import "./paged.css";

const useVi = () => useWorld((s) => s.lang === "vi");

// ───────────── Khung bảng ─────────────

export function GamePanel({
  title,
  icon: Icon,
  onClose,
  children,
  extra,
  className = "",
  size = "md",
  tone,
}: {
  title: React.ReactNode;
  icon?: LucideIcon;
  onClose?: () => void;
  children: React.ReactNode;
  /** chèn vào thanh tiêu đề (thẻ tab, bộ đếm…) */
  extra?: React.ReactNode;
  className?: string;
  size?: "sm" | "md" | "lg";
  /** màu nhấn (viền, tiêu đề) */
  tone?: string;
}) {
  const vi = useVi();
  // Esc đóng bảng trên cùng (ui/escStack.ts) — không đóng luôn các bảng bên dưới
  useEscLayer(!!onClose, () => onClose?.());
  return (
    <motion.div className="w-gp-wrap pointer-events-auto" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.section
        className={`w-gp w-gp--${size} ${className}`}
        style={tone ? ({ ["--gp" as string]: tone } as React.CSSProperties) : undefined}
        initial={{ y: 14, scale: 0.98, opacity: 0 }}
        animate={{ y: 0, scale: 1, opacity: 1 }}
        exit={{ y: 10, opacity: 0 }}
        transition={{ type: "spring", stiffness: 420, damping: 34 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
      >
        <header className="w-gp__head">
          <b className="w-gp__title">
            {Icon && <Icon />}
            <span>{title}</span>
          </b>
          {extra}
          {onClose && (
            <button type="button" className="w-gp__x" onClick={onClose} aria-label={vi ? "Đóng" : "Close"}>
              <X />
            </button>
          )}
        </header>
        <div className="w-gp__body">{children}</div>
      </motion.section>
    </motion.div>
  );
}

/** thẻ tab trong thanh tiêu đề (≥ 44 px chạm) */
export function GpTabs<T extends string>({ tabs, value, onPick }: { tabs: { id: T; label: string; icon?: LucideIcon; badge?: number }[]; value: T; onPick: (v: T) => void }) {
  return (
    <nav className="w-gp__tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={value === t.id} aria-label={t.label} className={value === t.id ? "is-on" : ""} onClick={() => onPick(t.id)}>
          {t.icon && <t.icon />}
          <span>{t.label}</span>
          {!!t.badge && <i>{t.badge}</i>}
        </button>
      ))}
    </nav>
  );
}

// ───────────── Điều hướng trang ─────────────

export function PageNav({ page, pages, onPage, className = "", label }: { page: number; pages: number; onPage: (p: number) => void; className?: string; label?: string }) {
  const vi = useVi();
  if (pages <= 1) return null;
  return (
    <div className={`w-pgnav ${className}`}>
      <button type="button" className="w-pgnav__btn" disabled={page <= 0} onClick={() => onPage(page - 1)} aria-label={vi ? "Trang trước" : "Previous page"}>
        <ChevronLeft />
      </button>
      <span className="w-pgnav__dots" aria-label={label ?? `${page + 1}/${pages}`}>
        {pages > 9 ? (
          <b>
            {page + 1}/{pages}
          </b>
        ) : (
          dotWindow(page, pages, 9).map((i) => <i key={i} className={i === page ? "is-on" : ""} onClick={() => onPage(i)} />)
        )}
      </span>
      <button type="button" className="w-pgnav__btn" disabled={page >= pages - 1} onClick={() => onPage(page + 1)} aria-label={vi ? "Trang sau" : "Next page"}>
        <ChevronRight />
      </button>
    </div>
  );
}

/** vuốt ngang trên một khung → ‹ / › (chuột kéo cũng được) */
function useSwipe(onDir: (d: 1 | -1) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      start.current = { x: e.clientX, y: e.clientY };
    },
    onPointerUp: (e: React.PointerEvent) => {
      const s = start.current;
      start.current = null;
      if (!s) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.4) onDir(dx < 0 ? 1 : -1);
    },
    onPointerCancel: () => {
      start.current = null;
    },
  };
}

// ───────────── Chữ dài → trang ─────────────

/**
 * Nội dung dài dàn thành trang bằng CSS columns (mỗi cột = một trang rộng đúng khung): KHÔNG cuộn dọc.
 * `k` đổi (sang chương / mục khác) → về trang đầu (hoặc trang cuối nếu start="last"). `onEdge(dir)` khi bấm qua mép.
 */
export function Pager({
  children,
  k,
  className = "",
  onEdge,
  start = "first",
  keys = true,
  gap = 32,
  navClass = "",
  edgeNav,
  minCol,
}: {
  children: React.ReactNode;
  k?: string | number;
  className?: string;
  onEdge?: (dir: 1 | -1) => void;
  start?: "first" | "last";
  keys?: boolean;
  gap?: number;
  navClass?: string;
  /** luôn cho bấm ‹ › kể cả 1 trang (sách nhiều chương: sang chương bên cạnh) */
  edgeNav?: boolean;
  /** nhiều cột mỗi trang khi khung rộng: cột rộng tối thiểu (px) — vd. bảng phím: 2 cột trên máy tính, 1 cột trên điện thoại */
  minCol?: number;
}) {
  const vp = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(0);
  const want = useRef<"first" | "last">(start);
  useLayoutEffect(() => {
    const el = vp.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  // chương / mục mới → về đầu (hoặc cuối khi lùi)
  useLayoutEffect(() => {
    want.current = start;
    setPage(0);
  }, [k, start]);
  const recount = useCallback(() => {
    const el = vp.current;
    if (!el || !w) return;
    const n = columnPages(el.scrollWidth, w, gap);
    setPages(n);
    if (want.current === "last") {
      want.current = "first";
      setPage(n - 1);
    } else setPage((p) => clampPage(p, n));
  }, [w, gap]);
  // đếm lại sau mỗi lần vẽ (rẻ: một lần đọc scrollWidth) + khi ảnh tải xong
  useLayoutEffect(() => {
    recount();
  });
  useEffect(() => {
    const el = vp.current;
    if (!el) return;
    const on = () => recount();
    el.addEventListener("load", on, true);
    return () => el.removeEventListener("load", on, true);
  }, [recount]);
  useLayoutEffect(() => {
    const el = vp.current;
    if (el) el.scrollTo({ left: page * (w + gap), behavior: "smooth" });
  }, [page, w, gap]);
  const go = useCallback(
    (d: 1 | -1) => {
      const p = page + d;
      if (p < 0 || p >= pages) onEdge?.(d);
      else setPage(p);
    },
    [page, pages, onEdge],
  );
  useEffect(() => {
    if (!keys) return;
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("input,textarea")) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") (e.preventDefault(), go(1));
      if (e.key === "ArrowLeft" || e.key === "PageUp") (e.preventDefault(), go(-1));
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [keys, go]);
  const swipe = useSwipe(go);
  const vi = useVi();
  const showNav = pages > 1 || !!edgeNav;
  const cols = minCol && w ? Math.max(1, Math.floor((w + gap) / (minCol + gap))) : 1;
  const colW = cols > 1 ? (w - (cols - 1) * gap) / cols : w;
  return (
    <div className={`w-pg ${className}`}>
      <div className="w-pg__vp" ref={vp} {...swipe}>
        <div className="w-pg__in" style={{ columnWidth: w ? `${colW}px` : undefined, columnGap: `${gap}px` }}>
          {children}
        </div>
      </div>
      {showNav && (
        <div className={`w-pgnav ${navClass}`}>
          <button type="button" className="w-pgnav__btn" disabled={page <= 0 && !onEdge} onClick={() => go(-1)} aria-label={vi ? "Trang trước" : "Previous page"}>
            <ChevronLeft />
          </button>
          <span className="w-pgnav__dots">
            {pages > 9 ? (
              <b>
                {page + 1}/{pages}
              </b>
            ) : (
              dotWindow(page, pages, 9).map((i) => <i key={i} className={i === page ? "is-on" : ""} onClick={() => setPage(i)} />)
            )}
          </span>
          <button type="button" className="w-pgnav__btn" disabled={page >= pages - 1 && !onEdge} onClick={() => go(1)} aria-label={vi ? "Trang sau" : "Next page"}>
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  );
}

// ───────────── Lưới ô chia trang ─────────────

/** đo khung (ResizeObserver) */
export function useBox<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setBox((b) => (b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight }));
    const ro = new ResizeObserver(read);
    ro.observe(el);
    read();
    return () => ro.disconnect();
  }, []);
  return [ref, box] as const;
}

export function PagedGrid<T>({
  items,
  render,
  min,
  rowH,
  aspect,
  gap = 8,
  maxCols,
  rows,
  sel,
  className = "",
  navClass = "",
}: {
  items: readonly T[];
  render: (item: T, i: number) => React.ReactNode;
  /** bề rộng ô tối thiểu (px) */
  min: number;
  /** cao hàng cố định (px) — hoặc tỉ lệ rộng / cao `aspect` */
  rowH?: number;
  aspect?: number;
  gap?: number;
  maxCols?: number;
  /** số hàng cố định (ô giãn đầy chiều cao) */
  rows?: number;
  /** chỉ số mục đang chọn → mở đúng trang chứa nó */
  sel?: number;
  className?: string;
  navClass?: string;
}) {
  const [ref, box] = useBox<HTMLDivElement>();
  const fit = gridFit(box.w, box.h, { min, gap, rowH, aspect, maxCols, rows });
  const pages = pageCountOf(items.length, fit.per);
  const [page, setPage] = useState(0);
  // chọn mục ở trang khác (bàn phím / từ ngoài) → nhảy tới trang đó; khung đổi cỡ → kẹp trang
  useEffect(() => {
    if (sel !== undefined && sel >= 0) setPage(pageOfIndex(sel, fit.per));
  }, [sel, fit.per]);
  const p = clampPage(page, pages);
  const swipe = useSwipe((d) => setPage(clampPage(p + d, pages)));
  return (
    <div className={`w-pgrid ${className}`}>
      <div className="w-pgrid__vp" ref={ref} {...swipe}>
        {box.w > 0 && (
          <div className="w-pgrid__in" style={{ gridTemplateColumns: `repeat(${fit.cols}, minmax(0, 1fr))`, gridAutoRows: `${Math.floor(fit.cellH)}px`, gap: `${gap}px` }}>
            {pageSlice(items, p, fit.per).map((it, j) => render(it, p * fit.per + j))}
          </div>
        )}
      </div>
      <PageNav page={p} pages={pages} onPage={(n) => setPage(clampPage(n, pages))} className={navClass} />
    </div>
  );
}

// ───────────── Dòng hướng dẫn tắt được ─────────────

const HINT_KEY = "world.hintsOff";
function readOff(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(HINT_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** gợi ý `id` đã bị tắt chưa (nhớ trong localStorage "world.hintsOff") + hàm tắt hẳn — dùng chung cho Hint và gợi ý nổi trên HUD */
export function useHintOff(id: string): [boolean, () => void] {
  const [off, setOff] = useState(true);
  useEffect(() => setOff(readOff().includes(id)), [id]);
  const dismiss = useCallback(() => {
    setOff(true);
    try {
      localStorage.setItem(HINT_KEY, JSON.stringify([...new Set([...readOff(), id])]));
    } catch {}
  }, [id]);
  return [off, dismiss];
}

/** Gợi ý một dòng: chạm × để tắt hẳn (nhớ theo id); tắt "Hiện hướng dẫn" thì ẩn mọi gợi ý (lớp .no-guide của .w-root) */
export function Hint({ id, children, className = "", icon: Icon }: { id: string; children: React.ReactNode; className?: string; icon?: LucideIcon }) {
  const [off, dismiss] = useHintOff(id);
  const vi = useVi();
  if (off) return null;
  return (
    <p className={`w-hintline ${className}`}>
      {Icon && <Icon className="w-hintline__ico" />}
      <span>{children}</span>
      <button
        type="button"
        className="w-hintline__x"
        aria-label={vi ? "Ẩn gợi ý" : "Hide hint"}
        onClick={(e) => {
          e.stopPropagation();
          dismiss();
        }}
      >
        <X />
      </button>
    </p>
  );
}

/** màn hẹp / thấp (điện thoại) — bố cục gọn */
export function useCompact(): boolean {
  const [c, setC] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(max-width: 900px), (max-height: 500px)");
    const on = () => setC(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return c;
}

/**
 * Danh sách mục tiêu của khu (Bờ Sóng, Quần đảo Xuyến…): máy tính = danh sách đầy đủ; điện thoại = một dòng "◆ Mục tiêu 2/5",
 * chạm để mở / đóng danh sách (không đè cụm bản đồ / nhiệm vụ).
 */
export function ZoneGoals({ rows, vi }: { rows: [boolean, string][]; vi: boolean }) {
  const compact = useCompact();
  const [open, setOpen] = useState(false);
  const done = rows.filter((r) => r[0]).length;
  if (!compact)
    return (
      <ul className="mt-1.5 space-y-0.5 text-[11px] leading-tight">
        {rows.map(([d, text]) => (
          <li key={text} className={d ? "text-emerald-200/90 line-through decoration-emerald-300/50" : "text-white/90"}>
            <span className="mr-1">{d ? "◆" : "◇"}</span>
            {text}
          </li>
        ))}
      </ul>
    );
  return (
    <button type="button" className="w-objbtn pointer-events-auto" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
      <span>
        ◆ {vi ? "Mục tiêu" : "Goals"} {done}/{rows.length}
      </span>
      <span aria-hidden>{open ? "▴" : "▾"}</span>
      {open && (
        <ul className="w-objbtn__list">
          {rows.map(([d, text]) => (
            <li key={text} className={d ? "is-done" : ""}>
              {d ? "◆" : "◇"} {text}
            </li>
          ))}
        </ul>
      )}
    </button>
  );
}
