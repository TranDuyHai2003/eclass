"use client";
/**
 * UI lượt 4 — KHE THÔNG TIN của điện thoại ngang (logic thuần: ./laneLogic.ts). Chỉ bật ở màn thấp (max-height 500 px): thẻ công trình,
 * cảnh báo B1, thẻ "Công cụ mới" và thẻ hướng dẫn dùng chung MỘT khe ở cột trái; lớp ưu tiên cao nhất hiện, lớp khác thành tab chờ dưới
 * khe (bấm tab = đưa lớp đó lên). Điện thoại dọc: không có khe (giữ chỗ của từng thẻ) nhưng vẫn MỘT lớp một lúc giữa thẻ công trình /
 * cảnh báo / công cụ mới (đóng lớp trên thì lớp dưới hiện; hướng dẫn giữ cách né riêng). Máy tính: mọi lớp hiện như cũ.
 * Hình học khe đo theo khung thật mỗi lần HUD đổi cỡ → biến CSS --lane-t / --lane-h / --lane-w trên .w-fc (ui4.css dùng).
 */
import { useEffect, useLayoutEffect, type CSSProperties } from "react";
import { create } from "zustand";
import { AlertTriangle, GraduationCap, Info, Sparkles } from "lucide-react";
import { sfx } from "@/lib/world/sfx";
import { safeInsets } from "./anchor";
import { laneActive, laneAdd, laneBox, laneDrop, laneQueue, laneTabsAt, type LaneId, type LaneWant } from "./laneLogic";

export const LANE_MQ = "(max-height: 500px)";
export const TALL_MQ = "(orientation: portrait) and (max-width: 640px)";

export const useLane = create<{ want: LaneWant; pin: LaneId | null; compact: boolean; tall: boolean; ok: boolean }>(() => ({ want: {}, pin: null, compact: false, tall: false, ok: true }));

/**
 * một lớp xin chỗ khi `on`. Trả `lane` (đang nằm trong khe — điện thoại ngang), `shown` (đến lượt hiện; không xếp hàng → luôn true) và
 * `attr` cho thuộc tính data-lane ("on" / "wait"; không xếp hàng → undefined)
 */
export function useLaneSlot(id: LaneId, on: boolean): { shown: boolean; lane: boolean; attr: "on" | "wait" | undefined } {
  const lane = useLane((s) => s.compact && s.ok);
  const tall = useLane((s) => s.tall);
  const reg = on && (lane || (tall && id !== "coach"));
  useEffect(() => {
    if (!reg) return;
    useLane.setState((s) => ({ want: laneAdd(s.want, id), pin: null }));
    return () => useLane.setState((s) => ({ want: laneDrop(s.want, id), pin: s.pin === id ? null : s.pin }));
  }, [id, reg]);
  const active = useLane((s) => laneActive(s.want, s.pin));
  const shown = !reg || active === id;
  return { lane: lane && on, shown, attr: reg ? (shown ? "on" : "wait") : undefined };
}

/** FactoryUi: theo dõi khổ màn + đo khe (đáy cụm mục tiêu, đỉnh hotbar, cụm thao tác) → biến CSS trên .w-fc */
export function useLaneHost(root: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const mq = window.matchMedia(LANE_MQ);
    const mt = window.matchMedia(TALL_MQ);
    const sync = () => useLane.setState({ compact: mq.matches, tall: mt.matches });
    sync();
    mq.addEventListener("change", sync);
    mt.addEventListener("change", sync);
    return () => {
      mq.removeEventListener("change", sync);
      mt.removeEventListener("change", sync);
    };
  }, []);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    let raf = 0;
    let last = "";
    const measure = () => {
      raf = 0;
      if (!useLane.getState().compact) {
        if (last) {
          for (const k of ["--lane-t", "--lane-h", "--lane-w"]) el.style.removeProperty(k);
          last = "";
        }
        return;
      }
      const r = (sel: string) => {
        const e = el.querySelector<HTMLElement>(sel);
        if (!e || !e.getClientRects().length) return null;
        const b = e.getBoundingClientRect();
        return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
      };
      const sa = safeInsets();
      const left = Math.max(12, sa.l);
      // trên khe = đáy cụm mục tiêu, hoặc đáy băng rôn danh hiệu / dải ĐẠT đang thế chỗ dòng mục tiêu
      const tops = [r(".w-fc__top"), r(".w-fc > .w-fc__ms"), r(".w-fc > .w-fc__cine")].filter((b): b is NonNullable<typeof b> => !!b);
      const top = tops.length ? tops.reduce((a, b) => (b.bottom > a.bottom ? b : a)) : null;
      const hotbar = r(".w-fc__dock .w-hb");
      const box = laneBox({ W: window.innerWidth, H: window.innerHeight, left, bottomInset: Math.max(10, sa.b) + 4, top, hotbar, acts: r(".w-fc__acts") });
      const st = useLane.getState();
      const n = laneQueue(st.want, st.pin).length;
      const tabs = laneTabsAt(n, left, hotbar);
      const key = box ? `${box.top}|${box.height}|${box.width}|${n}|${tabs ? `${tabs.x},${tabs.y}` : "lane"}` : "x";
      if (key === last) return;
      last = key;
      if (box) {
        el.style.setProperty("--lane-t", `${box.top}px`);
        el.style.setProperty("--lane-h", `${box.height}px`);
        el.style.setProperty("--lane-w", `${box.width}px`);
        // tab chờ: cạnh trái hotbar nếu vừa (khe giữ nguyên chiều cao), không thì hàng dưới cùng của khe (thẻ chừa 52 px)
        if (tabs) {
          el.style.setProperty("--lt-x", `${tabs.x}px`);
          el.style.setProperty("--lt-y", `${tabs.y}px`);
        } else {
          el.style.setProperty("--lt-x", `${left}px`);
          el.style.setProperty("--lt-y", `${box.top + box.height - 44}px`);
        }
      }
      if (n && box) el.dataset.lq = tabs ? "row" : "lane";
      else delete el.dataset.lq;
      if (st.ok !== !!box) useLane.setState({ ok: !!box });
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    const ro = new ResizeObserver(kick);
    const watch = () => {
      ro.disconnect();
      ro.observe(el);
      for (const s of [".w-fc__top", ".w-fc__dock", ".w-fc__acts"]) {
        const e = el.querySelector(s);
        if (e) ro.observe(e);
      }
    };
    watch();
    // khối HUD vào / ra (băng rôn thế chỗ dòng mục tiêu, dòng mục tiêu mở rộng…) → đo lại
    const mo = new MutationObserver(kick);
    mo.observe(el, { childList: true, subtree: false });
    const top = el.querySelector(".w-fc__top");
    if (top) mo.observe(top, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    const unsub = useLane.subscribe((s, p) => {
      if (s.compact !== p.compact) last = "-";
      if (s.compact !== p.compact || s.want !== p.want || s.pin !== p.pin) kick();
    });
    window.addEventListener("resize", kick);
    kick();
    return () => {
      ro.disconnect();
      mo.disconnect();
      unsub();
      window.removeEventListener("resize", kick);
      cancelAnimationFrame(raf);
    };
  }, [root]);
}

const META: Record<LaneId, { icon: typeof Info; vi: string; en: string; c: string }> = {
  info: { icon: Info, vi: "Thẻ công trình", en: "Structure card", c: "#ffd84a" },
  alert: { icon: AlertTriangle, vi: "Cảnh báo", en: "Alerts", c: "#ffb266" },
  unlock: { icon: Sparkles, vi: "Công cụ mới", en: "New tools", c: "#58d5e6" },
  coach: { icon: GraduationCap, vi: "Hướng dẫn", en: "Tutorial", c: "#ffd84a" },
};

/** tab chờ dưới khe: mỗi lớp đang chờ một ô 44 px (biểu tượng + chấm màu), bấm = đưa lên khe */
export function LaneTabs({ lang }: { lang: "vi" | "en" }) {
  const lane = useLane((s) => s.compact && s.ok);
  const q = useLane((s) => laneQueue(s.want, s.pin).join(" "));
  const ids = (q ? q.split(" ") : []) as LaneId[];
  if (!lane || !ids.length) return null;
  return (
    <div className="w-lane__tabs" role="group" aria-label={lang === "vi" ? "Thông tin đang chờ" : "Waiting info"} data-label-avoid>
      {ids.map((id, i) => {
        const m = META[id];
        const I = m.icon;
        return (
          <button
            key={id}
            type="button"
            className={`w-lane__tab k-${id}`}
            style={{ "--lc": m.c, "--i": i } as CSSProperties}
            onClick={() => {
              useLane.setState({ pin: id });
              sfx.click();
            }}
            aria-label={`${lang === "vi" ? "Xem" : "Show"}: ${lang === "vi" ? m.vi : m.en}`}
            title={lang === "vi" ? m.vi : m.en}
          >
            <I size={18} aria-hidden />
            <i aria-hidden />
          </button>
        );
      })}
    </div>
  );
}
