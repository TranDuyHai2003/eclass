"use client";
/**
 * Nút XOAY TRƯỚC KHI ĐẶT trên màn cảm ứng (chơi thử mù đợt 5: cửa phóng / máy / kho phải đặt xong rồi chạm → Xoay mới đổi hướng được,
 * vì không có con trỏ lơ lửng để thấy bóng ma). Cầm công cụ có hướng (toolNames.turnable) → nút tròn 52 px cạnh cụm thao tác: mũi tên
 * chỉ hướng đặt THEO MÀN HÌNH, quay 90° có hoạt cảnh mỗi lần chạm (tiếng "tách" xoay có sẵn — FactoryScene.rotateKey), đồng thời bóng
 * ma xem trước hiện ở ô trống gần tâm màn và quay theo (FactoryScene.turnPlacement). Máy tính: giữ phím R (nút ẩn khi dùng chuột).
 */
import { useState } from "react";
import { ArrowRight, RotateCw } from "lucide-react";
import { ARROWS, screenDir } from "@/lib/world/factory/facing";
import { turnable } from "@/lib/world/factory/toolNames";
import { turnPlacement } from "../FactoryScene";
import { useFactory } from "../factoryState";
import { useCoarse } from "./coarse";
import { spinDeg } from "./spin";

export function TurnButton({ T }: { T: (vi: string, en: string) => string }) {
  const coarse = useCoarse();
  const tool = useFactory((s) => s.tool);
  const phase = useFactory((s) => s.phase);
  const dir = useFactory((s) => s.dir);
  const viewQ = useFactory((s) => s.viewQ);
  const bp = useFactory((s) => s.bp);
  const sd = screenDir(dir, viewQ);
  // mẫu "giá trị từ lần vẽ trước" của React: đổi hướng → cộng dồn góc (CSS chuyển động mượt giữa hai góc)
  const [spin, setSpin] = useState({ sd, deg: sd * 90, n: 0 });
  if (spin.sd !== sd) setSpin({ sd, deg: spinDeg(spin.deg, spin.sd, sd), n: spin.n + 1 });
  if (!coarse || phase !== "build" || !turnable(tool) || bp) return null;
  return (
    <button
      type="button"
      className="w-fc__turn"
      data-tut="turn"
      onClick={() => turnPlacement()}
      aria-label={`${T("Xoay trước khi đặt", "Rotate before placing")} — ${T("đang chỉ", "facing")} ${ARROWS[sd]}`}
      title={T("Xoay trước khi đặt", "Rotate before placing")}
    >
      <span className="w-fc__turnarr" style={{ transform: `rotate(${spin.deg}deg)` }} aria-hidden>
        <ArrowRight size={24} strokeWidth={2.75} />
      </span>
      <RotateCw className="w-fc__turnbadge" size={13} strokeWidth={2.75} aria-hidden />
      {/* vòng loé mỗi lần xoay (key đổi → chạy lại hoạt cảnh) */}
      {spin.n > 0 && <i key={spin.n} className="w-fc__turnfx" aria-hidden />}
    </button>
  );
}
