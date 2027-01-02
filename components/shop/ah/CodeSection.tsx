"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { redeemGiftCode } from "@/actions/giftcode";
import { MAX_CODE_LENGTH, codeLengthOk, normalizeCode } from "@/lib/game/giftcode-shared";
import { buzz, play } from "@/lib/sound";
import { CoinDot, GemDot, fmt } from "./parts";

type Won = { amount: number; currency: "XU" | "GEM" };

/** Mục "Nhập mã quà": nhập mã thầy phát → hiện ngay phần quà (logic actions/giftcode). Thầy bỏ phần cào 2/1/2027 */
export function CodeSection({ canEarn, onWon }: { canEarn: boolean; onWon?: (won: Won) => void }) {
  const [code, setCode] = useState("");
  const [err, setErr] = useState(false);
  const [won, setWon] = useState<Won | null>(null);
  const [pending, start] = useTransition();
  const clean = normalizeCode(code);
  // Chặn bấm đúp: lượt thứ hai tới khi nút chưa kịp khoá sẽ báo "đã dùng mã này" ngay sau khi vừa nhận quà
  const busy = useRef(false);

  const bad = (msg: string) => {
    setErr(true);
    play("error");
    buzz(60);
    setTimeout(() => setErr(false), 450);
    toast.error(msg);
  };
  const submit = () => {
    if (busy.current) return;
    if (!codeLengthOk(clean)) return bad("Mã chưa đúng, kiểm tra lại nhé.");
    busy.current = true;
    start(async () => {
      play("click");
      let res: Awaited<ReturnType<typeof redeemGiftCode>>;
      try {
        res = await redeemGiftCode(clean);
      } catch {
        busy.current = false;
        return bad("Mạng chập chờn. Tải lại trang xem ví đã cộng chưa rồi hãy nhập lại.");
      }
      busy.current = false;
      if (!res.success) return bad(res.error);
      const w: Won = { amount: res.amount ?? 0, currency: res.currency ?? "GEM" };
      setWon(w);
      play("coin");
      buzz(20);
      setCode("");
      // Server action đã làm mới trang (revalidatePath) → không gọi router.refresh() thêm (dựng lại cả tiệm lần 2)
      onWon?.(w);
    });
  };

  return (
    <section className="ah-panel flex max-w-[620px] flex-col gap-3.5 p-[22px] max-sm:p-4" data-testid="code-section">
      {won ? (
        <div data-testid="giftcode-won" role="status" className="v2-pop flex flex-col items-center gap-3 py-2 text-center">
          <span className="flex items-center gap-3">
            {won.currency === "GEM" ? <GemDot size={30} /> : <CoinDot size={38} />}
            <b className="ah-hand text-[32px] font-bold leading-none">+{fmt(won.amount)} {won.currency === "GEM" ? "ngọc" : "xu"}</b>
          </span>
          <span className="font-bold text-[#2f7a33]">Đã cộng vào ví của bạn.</span>
          <button type="button" onClick={() => setWon(null)} className="ah-btn ah-cream h-11 px-5 text-sm">Nhập mã khác</button>
        </div>
      ) : (
        <>
          <label htmlFor="gc" className="font-bold text-[#6e4722]">Nhập mã thầy phát để nhận xu hoặc ngọc.</label>
          <div className="flex gap-2.5">
            <input
              id="gc"
              data-testid="giftcode-input"
              aria-invalid={err}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => e.key === "Enter" && !pending && canEarn && submit()}
              placeholder="Mã quà"
              maxLength={MAX_CODE_LENGTH + 4}
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="characters"
              className={cn("h-12 min-w-0 flex-1 rounded-full border-[2.5px] border-[#241e1a] bg-[#fffdf8] px-[18px] font-extrabold uppercase tracking-[0.12em] outline-none placeholder:normal-case placeholder:tracking-normal placeholder:font-bold placeholder:text-[#b9a58a]", err && "ah-shake")}
            />
            <button type="button" data-testid="giftcode-submit" disabled={pending || !canEarn || clean.length === 0} onClick={submit} className="ah-btn ah-coral h-12 shrink-0 whitespace-nowrap px-[22px] text-base max-sm:px-4">
              {pending && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}Nhận quà
            </button>
          </div>
          <div className="text-xs font-bold text-[#6e4722]">{canEarn ? "Mỗi mã chỉ nhận được một lần." : "Tài khoản cần được thầy duyệt mới nhập được mã."}</div>
        </>
      )}
    </section>
  );
}
