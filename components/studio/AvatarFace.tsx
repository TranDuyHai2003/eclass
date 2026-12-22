import type { AvatarConfig } from "@/lib/game/avatar";
import { paintedLook, presetIndexOf } from "@/lib/game/presets";
import { Chibi } from "@/components/avatar/Chibi";
import { cn } from "@/lib/utils";
import { faceStyle } from "./Sprite";
import { EYE_GEO } from "@/lib/game/painted-data";

const PAINT_CELL = 332;

/** % bề ngang ô (vuông) cần dịch nhân vật vẽ tay để giữa hai mắt của ô đầu `index` nằm giữa ô */
export function faceCenterDx(index: number): string {
  const eyeX = EYE_GEO[index]?.[0];
  return eyeX === undefined ? "0" : (((PAINT_CELL / 2 - eyeX) / PAINT_CELL) * (144 / 140) * 100).toFixed(2);
}

/**
 * Khuôn mặt nhân vật trong vòng ảnh đại diện (canvas: hồ sơ, thẻ cấp độ, Bảng Vàng).
 * Trùng mẫu → cắt mặt từ tranh của design; đổi màu tóc/mắt trên tranh hoặc tự chỉnh khác mẫu → phóng to phần đầu nhân vật.
 */
export function AvatarFace({ config, className, bg = "#fffdf8", title }: { config: AvatarConfig; className?: string; bg?: string; title?: string }) {
  const idx = presetIndexOf(config);
  const look = paintedLook(config);
  // Đầu của tranh mẫu nằm thấp hơn và to hơn đầu nhân vật SVG.
  // Căn ngang theo GIỮA HAI MẮT của từng ô đầu (02/12/2026 thầy báo mặt lệch trái so với khung: đầu nữ vẽ lệch 11px / ô 332,
  // phóng 1,75 lần → lệch ~6% vòng mặt). Ô tranh 332px vẽ rộng 144 đơn vị trong khung nhân vật 120×140, khung đó đặt vừa ô vuông
  // theo chiều cao → 1 đơn vị = 1/140 bề ngang ô.
  const zoom = look ? `scale(1.75) translate(${faceCenterDx(look.index)}%, 13%)` : "scale(1.9) translateY(18%)";
  return (
    <span role="img" aria-label={title ?? "Avatar nhân vật"} data-testid="avatar-face" data-preset={idx} className={cn("block overflow-hidden rounded-full", className)} style={idx >= 0 ? { backgroundColor: bg, ...faceStyle(idx) } : { backgroundColor: bg }}>
      {idx < 0 && (
        <span className="block h-full w-full" style={{ transform: zoom }}>
          <Chibi config={{ ...config, background: null, frame: null, effect: null }} size={64} className="h-full w-full" fullBody={false} />
        </span>
      )}
    </span>
  );
}
