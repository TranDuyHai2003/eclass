import { Play } from "lucide-react";
import { cn } from "@/lib/utils";

const GAME_URL = "/games/bat-ngong/index.html";

/**
 * Poster game Bắt Ngỗng (29/12 thầy).
 * - "slot": khung nhỏ nằm giữa dải đếm ngược của giáo viên
 * - "strip": dải ngang ở trang chủ học sinh; điện thoại thì gọn lại như "slot"
 * Game là trang tĩnh nên mở tab mới.
 */
export function GoosePoster({ variant = "slot", className }: { variant?: "slot" | "strip"; className?: string }) {
  const strip = variant === "strip";
  return (
    <a
      href={GAME_URL}
      target="_blank"
      rel="noopener"
      data-testid="goose-poster"
      aria-label="Chơi game Bắt Ngỗng, giải Toán để biến hình (mở tab mới)"
      className={cn(
        "group/goose relative block h-44 w-full overflow-hidden rounded-2xl border-2 border-[#FEE715] bg-[#0b1446] shadow-[0_5px_0_0_#1e3a8a] outline-none transition-transform hover:-translate-y-0.5 focus-visible:ring-4 focus-visible:ring-sky-300 motion-reduce:transition-none",
        strip && "md:h-48 md:rounded-3xl xl:h-56",
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/games/bat-ngong/poster.webp"
        alt=""
        width={1600}
        height={556}
        className={cn(
          "absolute inset-y-0 right-0 h-full w-full object-cover object-[50%_60%] transition-transform duration-500 group-hover/goose:scale-[1.03] motion-reduce:transition-none",
          strip && "md:aspect-[1600/556] md:w-auto md:[mask-image:linear-gradient(to_right,transparent,black_22%)]",
        )}
      />
      <span
        aria-hidden
        className={cn(
          "absolute inset-0 bg-gradient-to-t from-[#0b1446]/85 via-transparent to-[#0b1446]/45",
          strip && "md:bg-none",
        )}
      />
      <span
        className={cn(
          "absolute inset-0 flex flex-col items-center justify-between px-3 pb-2.5 pt-1.5",
          strip && "md:right-auto md:w-[40%] md:max-w-md md:items-start md:justify-center md:gap-2.5 md:p-7",
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/games/bat-ngong/poster-chu.webp" alt="" className={cn("h-11 w-auto drop-shadow-lg", strip && "md:h-16 xl:h-20")} />
        {strip && (
          <span className="hidden text-sm font-bold text-sky-100 md:block xl:text-base">Giải Toán đúng để biến hình, hạ trùm ngỗng. Có đủ lớp 10, 11, 12.</span>
        )}
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEE715] px-4 py-1.5 text-sm font-black text-[#0b1446] shadow-[0_3px_0_0_#c2410c]">
          <Play className="h-4 w-4 fill-current" /> Chơi ngay
        </span>
      </span>
    </a>
  );
}
