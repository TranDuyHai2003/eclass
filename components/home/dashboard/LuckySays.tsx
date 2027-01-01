"use client";

import { useEffect, useState } from "react";

const hourVN = () => Number(new Date().toLocaleString("en-US", { timeZone: "Asia/Ho_Chi_Minh", hour: "numeric", hourCycle: "h23" }));
const hello = (h: number) => (h < 4 || h >= 22 ? "Khuya rồi, ngủ sớm nhé!" : h < 11 ? "Chào buổi sáng!" : h < 13 ? "Chào buổi trưa!" : h < 18 ? "Chào buổi chiều!" : "Chào buổi tối!");
const LINES = ["Ghé tiệm chơi nhé!", "Hôm nay học vui không?", "Tích xu đổi quà nhé!", "Gâu gâu, nhớ bạn quá!", "Nhớ uống nước nhé!", "Bạn thích món nào?"];

/** Bóng nói của chó Lucky ở cửa tiệm (thầy dặn 01/01/2027): chào theo buổi trước, rồi cứ 7 giây đổi một câu, khớp nhịp chú chó ngó ra */
export function LuckySays({ className }: { className: string }) {
  const [line, setLine] = useState("");
  useEffect(() => {
    let i = Math.floor(Math.random() * LINES.length);
    let greet = true;
    const next = () => {
      setLine(greet ? hello(hourVN()) : LINES[i++ % LINES.length]);
      greet = !greet && i % LINES.length === 0;
    };
    next();
    const t = setInterval(next, 7000);
    return () => clearInterval(t);
  }, []);
  if (!line) return null;
  return (
    <span key={line} aria-hidden data-testid="lucky-says" className={`${className} text-balance rounded-[13px] bg-white px-2.5 pb-1.5 pt-1 text-left text-[12.5px] font-bold leading-[1.3] text-[#2A2F7A]`}>
      <b className="block text-[11px] font-extrabold text-[#D2483A]">Lucky</b>
      {line}
    </span>
  );
}
