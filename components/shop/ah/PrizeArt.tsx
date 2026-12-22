"use client";
import "./theme.css";
import type { AvatarConfig } from "@/lib/game/avatar";
import type { Outcome } from "@/lib/game/gacha-shared";
import { CoinDot, GemDot, ItemArt, itemById } from "./parts";
import { RewardPic } from "./RewardArt";

/**
 * Hình món trúng từ rương, dùng chung cho Hộp bí ẩn trong tiệm, trang Vòng quay (/rewards/gacha) và hộp thoại cũ (22/12/2026):
 * đồ trang trí vẽ đúng theo ô (thú cưng, khung, nền, bảng tên… — trước đây trang Vòng quay chỉ mặc thử lên nhân vật nên các ô này
 * bị trống), gói xu / ngọc, quà hiện vật (ảnh quà thầy đăng hoặc tranh tiệm theo tên).
 */
export function PrizeArt({ outcome, avatar }: { outcome: Outcome; avatar: AvatarConfig }) {
  if (outcome.kind === "item") {
    const it = itemById(outcome.itemId);
    if (it)
      return (
        <span className="relative flex h-[80%] w-[80%] items-center justify-center" data-prize="item">
          <ItemArt it={it} avatar={avatar} withFace />
        </span>
      );
  }
  if (outcome.kind === "physical")
    return (
      <span className="relative flex h-[80%] w-[80%] items-center justify-center" data-prize="physical">
        <RewardPic title={outcome.title} kind="PHYSICAL" imageUrl={outcome.imageUrl} className="h-full w-auto max-w-full object-contain" />
      </span>
    );
  return (
    <span className="relative flex flex-col items-center gap-1" data-prize={outcome.kind}>
      {outcome.kind === "gem" ? <GemDot size={64} /> : <CoinDot size={88} />}
      {(outcome.kind === "gem" || outcome.kind === "xu") && (
        <span className="ah-hand rounded-full border-2 border-[#241e1a] bg-white px-3 text-lg font-bold text-[#241e1a]">
          +{outcome.amount.toLocaleString("vi-VN")} {outcome.kind === "xu" ? "xu" : "ngọc"}
        </span>
      )}
    </span>
  );
}
