"use client";

import { memo, useEffect, useLayoutEffect, useRef } from "react";
import { sceneSvg } from "./scenes";

/** Phủ cả bốn tranh về cùng một tông xanh pastel (độ sáng của nét vẽ → xanh đậm … gần trắng). Đặt một lần trên trang. */
export function SceneTone() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <filter id="tranh-xanh" colorInterpolationFilters="sRGB">
        <feColorMatrix type="matrix" values=".3 .59 .11 0 0 .3 .59 .11 0 0 .3 .59 .11 0 0 0 0 0 1 0" />
        <feComponentTransfer>
          <feFuncR type="table" tableValues=".28 .45 .68 .86 .97" />
          <feFuncG type="table" tableValues=".48 .64 .80 .92 .99" />
          <feFuncB type="table" tableValues=".93 .98 1 1 1" />
        </feComponentTransfer>
      </filter>
    </svg>
  );
}

const cache: Record<number, string> = {};

/** Khoảng chạy của vật chuyển động (thuyền, tàu, cáp treo, máy bay giấy): điểm đầu theo bề ngang nhìn thấy, điểm cuối cố định */
const WIDE = [[560, 0.5, 930], [780, 0.34, 1130], [590, 0.5, 990], [500, 0.56, 600]] as const;
const PHONE = [[930, 970], [1060, 1160], [930, 1010], [0, 0]] as const;

/** Tranh đầu mỗi phần của phiếu trả lời. `progress` 0..1 = số câu đã làm trong phần → thuyền / tàu / cáp treo tiến dần. */
export const SheetScene = memo(function SheetScene({ index, progress }: { index: number; progress: number }) {
  const scene = index % 4;
  const ref = useRef<SVGSVGElement>(null);
  const place = useRef(() => {});
  place.current = () => {
    const svg = ref.current;
    const mover = svg?.querySelector<SVGGElement>(".xe");
    if (!svg || !mover || !svg.clientHeight) return;
    const visible = Math.min(1200, (svg.clientWidth * 200) / svg.clientHeight);
    const phone = window.innerWidth < 768;
    const [min, k, end] = WIDE[scene];
    const [x0, x1] = phone ? PHONE[scene] : [Math.max(min, 1200 - visible * k), end];
    const x = x0 + (x1 - x0) * progress;
    mover.style.display = phone && x1 === 0 ? "none" : "";
    mover.style.transform = `translate(${x}px, ${Number(mover.dataset.k || 0) * x}px)`;
  };
  useLayoutEffect(() => place.current(), [progress, scene]);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(() => place.current());
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return <svg ref={ref} viewBox="0 0 1200 200" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" dangerouslySetInnerHTML={{ __html: (cache[scene] ??= sceneSvg(scene)) }} />;
});
