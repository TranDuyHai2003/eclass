import type { ReactNode } from "react";

/** Biểu tượng trên nhãn gáy sách, khung 16x16 */
const line = (d: string) => <path d={d} fill="none" stroke="#2A2F7A" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />;
const ICON: Record<string, ReactNode> = {
  set: <><circle cx="6" cy="8" r="4.2" fill="#EF6A5A" fillOpacity=".75" /><circle cx="10" cy="8" r="4.2" fill="#4B78E6" fillOpacity=".7" /></>,
  parabola: line("M2.5 3q5.5 19 11 0M1.5 13.5h13"),
  triangle: line("M2.5 13L6 3l7.5 10zM6 3v10"),
  vector: line("M2.5 13.5L13 3M8 3h5v5"),
  wave: line("M1.5 8q3.3-9 6.5 0t6.5 0"),
  steps: line("M2 13.5V11h3.5V8H9V5h3.5V2.5M2 13.5h12"),
  limit: line("M1.5 3.5q6 0 6 9.5M14.5 3.5q-5 0-5 9.5M1.5 13.5h13"),
  cube: line("M8 1.8l5.5 3v6.4L8 14.2l-5.5-3V4.8zM2.5 4.8L8 7.8l5.5-3M8 7.8v6.4"),
  slope: line("M2 13q3.5-12 6-6t6-4M1.5 13.5h13"),
  integral: line("M11.5 3.2q-3-2-3.5 2l-1 6q-.6 4-3.5 2"),
  axes: line("M7 9V1.8M7 9h7M7 9l-4.5 4.8"),
  dice: <>{line("M3.5 2.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z")}<circle cx="5.5" cy="5.5" r="1.2" fill="#EF6A5A" /><circle cx="8" cy="8" r="1.2" fill="#EF6A5A" /><circle cx="10.5" cy="10.5" r="1.2" fill="#EF6A5A" /></>,
};
const TOPICS: Record<string, string[]> = {
  "10": ["set", "parabola", "triangle", "vector"],
  "11": ["wave", "steps", "limit", "cube"],
  "12": ["slope", "integral", "axes", "dice"],
};
/** Bốn quyển lớn có nhãn, hai quyển mỏng xen giữa; hai bên soi gương nhau nên kệ luôn cân. [x, rộng, cao, màu, màu đậm, thứ tự nhãn] */
const BOOKS: [number, number, number, string, string, number][] = [
  [16, 30, 92, "#2F9D92", "#227D75", 0], [48, 14, 78, "#FFC24B", "#E39F22", -1], [64, 32, 108, "#EF6A5A", "#CF4D43", 1],
  [224, 32, 108, "#4B78E6", "#345BC0", 2], [258, 14, 78, "#F58AA8", "#D96A8B", -1], [274, 30, 92, "#7B62D6", "#6049B8", 3],
];
const FLOOR = 150;

/** Kệ sổ lỗi: sách dựng dọc hai bên, một quyển nằm ngang ở giữa cho mèo ngủ. Rê chuột thì từng quyển nhô lên */
export function BookShelf({ grade }: { grade: number | null }) {
  const topics = TOPICS[String(grade)] ?? TOPICS["12"];
  return (
    <svg viewBox="0 0 320 150" aria-hidden className="relative mx-auto block w-full max-w-[350px]">
      <ellipse cx="160" cy="96" rx="150" ry="70" fill="#FFF7E2" opacity=".75" />
      {BOOKS.map(([x, w, h, c, d, k], i) => {
        const y = FLOOR - h, mid = y + h / 2;
        return (
          <g key={x} className="transition-transform duration-300 group-hover:-translate-y-[7px]" style={{ transitionDelay: `${(i < 3 ? 2 - i : i - 3) * 60}ms` }}>
            <rect x={x} y={y} width={w} height={h} rx="3.5" fill={c} />
            <path d={`M${x + w - 6} ${y}h2.5a3.5 3.5 0 0 1 3.5 3.5v${h - 7}a3.5 3.5 0 0 1-3.5 3.5h-2.5z`} fill={d} />
            <rect x={x + 3} y={y + 4} width="2" height={h - 8} rx="1" fill="#FFF" opacity=".35" />
            {[y + 9, y + h - 12].map((b) => <rect key={b} x={x} y={b} width={w} height="3" fill="#FFF3D6" opacity=".9" />)}
            {k >= 0 && (
              <>
                <rect x={x + 4} y={mid - 13} width={w - 8} height="26" rx="4" fill="#FFF8E8" />
                <g transform={`translate(${x + w / 2 - 8} ${mid - 8})`}>{ICON[topics[k]]}</g>
              </>
            )}
          </g>
        );
      })}
      {/* quyển nằm ngang: bìa, ruột giấy, gáy tròn bên trái */}
      <path d="M112 122h98a3 3 0 0 1 3 3v22a3 3 0 0 1-3 3h-98a9 9 0 0 1-9-9v-10a9 9 0 0 1 9-9z" fill="#2A2F7A" />
      <path d="M116 126.5h97v19h-97a4 4 0 0 1-4-4v-11a4 4 0 0 1 4-4z" fill="#FFF3DC" />
      <path d="M120 131h93M120 136h93M120 141h93" stroke="#E6CFA6" strokeWidth="1.2" />
      <path d="M170 122h11v35l-5.5-5-5.5 5z" fill="#EF6A5A" />
      <image href="/so-loi/ke/meo-ngu.svg" x="112" y="72" width="94" height="50.2" />
    </svg>
  );
}
