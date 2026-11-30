"use client";
/**
 * Co chữ theo khung (UI lượt 2 — "không bao giờ cuộn"): phần tử đã có chiều cao bị chặn bởi CSS (max-height / flex 1 + min-height 0,
 * overflow hidden). Tìm cỡ chữ lớn nhất trong [min, max] mà nội dung vừa khung; nhỏ nhất vẫn tràn → cắt bằng line-clamp vừa số dòng
 * thấy được và báo `clamped` để giao diện hiện nút "Xem đề đầy đủ". Đo lại khi khung đổi cỡ (xoay máy, đổi khổ) hoặc chữ đổi.
 */
import { useLayoutEffect, useState, type RefObject } from "react";

export function useFitText(ref: RefObject<HTMLElement | null>, key: string, min = 12, max = 17): boolean {
  const [clamped, setClamped] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const fits = () => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1;
    const fit = () => {
      el.style.removeProperty("-webkit-line-clamp");
      el.classList.remove("is-clamped");
      let lo = min;
      let hi = max;
      el.style.fontSize = `${hi}px`;
      if (!fits()) {
        // tìm nhị phân theo bước 0,5 px
        while (hi - lo > 0.5) {
          const mid = Math.round(((lo + hi) / 2) * 2) / 2;
          el.style.fontSize = `${mid}px`;
          if (fits()) lo = mid;
          else hi = mid;
        }
        el.style.fontSize = `${lo}px`;
      }
      const over = !fits();
      if (over) {
        const lh = parseFloat(getComputedStyle(el).lineHeight) || lo * 1.4;
        el.style.setProperty("-webkit-line-clamp", String(Math.max(1, Math.floor((el.clientHeight + 1) / lh))));
        el.classList.add("is-clamped");
      }
      setClamped(over);
    };
    fit();
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(fit);
    });
    ro.observe(el.parentElement ?? el);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [ref, key, min, max]);
  return clamped;
}
