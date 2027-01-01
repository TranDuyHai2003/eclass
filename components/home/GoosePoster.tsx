import { Play } from "lucide-react";

const GAME_URL = "/games/bat-ngong/index.html";
const ART = "/games/bat-ngong/poster-xu.webp";

/**
 * Poster game Bắt Ngỗng, dải ngang ngay dưới "Chinh phục kỳ thi" ở trang chủ (29/12 thầy).
 * Màn nhỏ: tên game ở trên, thanh chữ + nút ở dưới để không che nhân vật. Từ xl: chữ bên trái, hình bên phải.
 * Game là trang tĩnh nên mở tab mới.
 */
export function GoosePoster() {
  return (
    <a
      href={GAME_URL}
      target="_blank"
      rel="noopener"
      data-testid="goose-poster"
      aria-label="Chơi game Bắt Ngỗng nhận xu, trả lời câu hỏi để nâng cấp chống lại đợt tấn công (mở tab mới)"
      className="group/goose relative block h-52 w-full overflow-hidden rounded-2xl border-2 border-[#FEE715] bg-[#0b1446] shadow-[0_5px_0_0_#1e3a8a] outline-none transition-transform hover:-translate-y-0.5 focus-visible:ring-4 focus-visible:ring-sky-300 motion-reduce:transition-none md:h-72 md:rounded-3xl xl:h-64"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img loading="lazy" src={ART} alt="" className="absolute inset-0 hidden h-full w-full scale-110 object-cover opacity-45 blur-md xl:block" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={ART}
        alt=""
        width={1600}
        height={556}
        className="absolute inset-x-0 top-0 h-[calc(100%-3rem)] w-full object-cover object-[50%_100%] transition-transform duration-500 group-hover/goose:scale-[1.03] motion-reduce:transition-none xl:left-auto xl:right-[-3%] xl:h-full xl:w-auto xl:max-w-none xl:[mask-image:linear-gradient(to_right,transparent,black_14%)] min-[106.25rem]:right-0"
      />
      <span
        className="absolute inset-0 flex flex-col items-center justify-between xl:right-auto xl:items-start xl:justify-center xl:gap-3 xl:pl-7"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/games/bat-ngong/poster-chu-mot.webp"
          alt=""
          className="mt-1.5 h-auto w-[84%] max-w-[300px] drop-shadow-lg md:max-w-[440px] xl:hidden min-[106.25rem]:block min-[106.25rem]:w-[600px] min-[106.25rem]:max-w-none"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
      <img loading="lazy" src="/games/bat-ngong/poster-chu-hai.webp" alt="" className="hidden h-28 w-auto drop-shadow-lg xl:block min-[106.25rem]:hidden" />
        <span
          className="flex h-12 w-full items-center justify-between gap-2 border-t-2 border-[#FEE715] bg-[#0b1446] px-3 md:justify-center md:gap-6 xl:h-auto xl:w-auto xl:flex-col xl:items-start xl:gap-3 xl:border-0 xl:bg-transparent xl:px-0"
        >
          <span
            className="text-balance text-sm font-extrabold leading-tight text-white md:text-base xl:max-w-[250px] xl:text-lg min-[106.25rem]:max-w-none min-[106.25rem]:text-2xl"
          >
            Trả lời câu hỏi để nâng cấp, chống lại đợt tấn công!
          </span>
          <span
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#FEE715] px-3 py-1.5 text-sm font-extrabold text-[#0b1446] shadow-[0_3px_0_0_#c2410c] xl:px-6 xl:py-2 xl:text-base"
          >
            <Play className="h-4 w-4 fill-current" /> Chơi ngay
          </span>
        </span>
      </span>
    </a>
  );
}
