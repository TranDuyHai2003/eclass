/**
 * Biểu tượng vẽ tay (SVG nội tuyến, màu theo bảng Làng Bến Mây) cho HUD nông trại — công cụ, nông sản, mùa, đồng hồ.
 * Không dùng ảnh ngoài (không thêm tải), sắc nét ở mọi cỡ, có viền tối để đọc được trên nền trời / cỏ.
 */
import type { ReactNode } from "react";
import type { CropId, Tool } from "@/lib/world/farm/farmSim";
import type { Season } from "@/lib/world/farm/farmSeasons";

type P = { size?: number; className?: string };
const S = ({ size = 28, className, children, vb = "0 0 32 32" }: P & { children: ReactNode; vb?: string }) => (
  <svg width={size} height={size} viewBox={vb} className={className} aria-hidden="true" focusable="false">
    {children}
  </svg>
);
const O = "#3b2a20";

export function HoeIcon(p: P) {
  return (
    <S {...p}>
      <path d="M7 27 L22 8" stroke={O} strokeWidth="5" strokeLinecap="round" />
      <path d="M7 27 L22 8" stroke="#c8955b" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M19 5 L28 10 L26 14 L18 9 Z" fill="#9aa3ad" stroke={O} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M20 7 L27 11" stroke="#dfe6ee" strokeWidth="1.2" strokeLinecap="round" />
    </S>
  );
}
export function CanIcon(p: P) {
  return (
    <S {...p}>
      <path d="M8 13 h13 v12 a2 2 0 0 1 -2 2 h-9 a2 2 0 0 1 -2 -2 Z" fill="#5b8fb8" stroke={O} strokeWidth="1.6" />
      <path d="M21 16 L29 10 L30 12 L23 20" fill="#4a7aa0" stroke={O} strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M10 13 a4.5 5 0 0 1 9 0" fill="none" stroke={O} strokeWidth="2" />
      <path d="M10 17 h9" stroke="#9cc6e6" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="29.5" cy="15" r="1.1" fill="#8fd6f0" />
      <circle cx="28" cy="18" r="1" fill="#8fd6f0" />
    </S>
  );
}
export function SeedIcon(p: P) {
  return (
    <S {...p}>
      <path d="M9 12 Q8 26 16 27 Q24 26 23 12 Z" fill="#cfae80" stroke={O} strokeWidth="1.6" />
      <path d="M10 12 Q16 8 22 12" fill="none" stroke={O} strokeWidth="1.6" />
      <path d="M12 10 L16 5 L20 10" fill="#d8c18f" stroke={O} strokeWidth="1.4" strokeLinejoin="round" />
      <ellipse cx="14" cy="19" rx="1.6" ry="2.2" fill="#f1e3c2" />
      <ellipse cx="18.5" cy="21" rx="1.6" ry="2.2" fill="#f1e3c2" />
    </S>
  );
}
export function BasketIcon(p: P) {
  return (
    <S {...p}>
      <path d="M8 14 a8 9 0 0 1 16 0" fill="none" stroke={O} strokeWidth="3.4" />
      <path d="M8 14 a8 9 0 0 1 16 0" fill="none" stroke="#d8bb79" strokeWidth="1.6" />
      <path d="M5 14 h22 l-3 13 h-16 Z" fill="#d8bb79" stroke={O} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M7 18 h18 M8 22 h16" stroke="#b39556" strokeWidth="1.4" />
      <circle cx="12" cy="13" r="3" fill="#e64838" stroke={O} strokeWidth="1.2" />
      <circle cx="19" cy="12" r="3.4" fill="#c3e48a" stroke={O} strokeWidth="1.2" />
    </S>
  );
}
export function HandIcon(p: P) {
  return (
    <S {...p}>
      <path d="M9 17 V9.5 a2 2 0 0 1 4 0 V15 V7.5 a2 2 0 0 1 4 0 V15 V8.5 a2 2 0 0 1 4 0 V16 V12 a2 2 0 0 1 4 0 V19 c0 5 -3.5 9 -8.5 9 c-3.5 0 -5.5 -1.6 -7.3 -4.4 L5.2 19.2 a2 2 0 0 1 3.3 -2.2 Z" fill="#f6d2b0" stroke={O} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M11 21 q3 2 7 0" stroke="#d8a57e" strokeWidth="1.4" fill="none" strokeLinecap="round" />
    </S>
  );
}
/**
 * Công cụ "Thu hái" (id "hand": thu hoạch, nhổ cây chết, bón phân ủ) — củ cải đang được nhổ lên khỏi ụ đất, hai vệt nhấc.
 * Chơi thử mù 1/12 · G6: trước là bàn tay ✋, trùng nghĩa với bong bóng tương tác "✋ Bảng Việc Làng" của thế giới.
 */
export function HarvestIcon(p: P) {
  return (
    <S {...p}>
      <ellipse cx="16" cy="27" rx="11.5" ry="3.4" fill="#9a6a45" stroke={O} strokeWidth="1.5" />
      <path d="M9.5 26 q1.5 -1.6 3 0 M19.5 26 q1.5 -1.6 3 0" stroke="#6b4a33" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <path d="M16 11.5 C22.5 11.5 22.5 19.5 16 25.5 C9.5 19.5 9.5 11.5 16 11.5 Z" fill="#f7f4ec" stroke={O} strokeWidth="1.6" />
      <path d="M16 11.5 C20.6 11.6 21.6 15.6 19.6 19" fill="none" stroke="#e46b9a" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M16 11.5 Q11 3 8.5 5 Q12 8.5 16 11.5 Q16 2 19 2.5 Q18 7.5 16 11.5 Q21.5 4.5 24.5 6.5 Q20 9 16 11.5" fill="#74c24c" stroke={O} strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M5.5 19 V12 M3.4 14 L5.5 11.6 L7.6 14 M26.5 19 V12 M24.4 14 L26.5 11.6 L28.6 14" stroke="#4f9a3a" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </S>
  );
}
export function CoinIcon(p: P) {
  return (
    <S {...p}>
      <circle cx="16" cy="16" r="11" fill="#f2c14e" stroke={O} strokeWidth="1.8" />
      <circle cx="16" cy="16" r="7.5" fill="none" stroke="#c99a12" strokeWidth="1.6" />
      <rect x="13.5" y="13.5" width="5" height="5" rx="0.6" fill="#fff3c4" stroke="#c99a12" strokeWidth="1.2" />
    </S>
  );
}
export function EnergyIcon(p: P) {
  return (
    <S {...p}>
      <path d="M16 4 C26 10 26 22 16 28 C6 22 6 10 16 4 Z" fill="#8fcf5e" stroke={O} strokeWidth="1.6" />
      <path d="M16 7 V26" stroke="#5f9a48" strokeWidth="1.6" />
      <path d="M16 13 l4 -3 M16 18 l-4 -3 M16 22 l4 -3" stroke="#5f9a48" strokeWidth="1.4" strokeLinecap="round" />
    </S>
  );
}
export function DropIcon(p: P & { color?: string }) {
  return (
    <S {...p}>
      <path d="M16 4 C21 12 25 16 25 20 a9 9 0 0 1 -18 0 C7 16 11 12 16 4 Z" fill={p.color ?? "#3d9be0"} stroke={O} strokeWidth="1.6" />
      <path d="M12 19 a4 4 0 0 0 3 5" fill="none" stroke="#cfeeff" strokeWidth="1.8" strokeLinecap="round" />
    </S>
  );
}
export function SunIcon(p: P) {
  return (
    <S {...p}>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
        <path key={a} d="M16 2.5 V7" stroke="#f2a83a" strokeWidth="2.4" strokeLinecap="round" transform={`rotate(${a} 16 16)`} />
      ))}
      <circle cx="16" cy="16" r="7" fill="#ffd46a" stroke={O} strokeWidth="1.6" />
    </S>
  );
}
export function MoonIcon(p: P) {
  return (
    <S {...p}>
      <path d="M21 5 a11 11 0 1 0 6 18 a9 9 0 0 1 -6 -18 Z" fill="#e8e6ff" stroke={O} strokeWidth="1.6" />
      <circle cx="12" cy="17" r="1.6" fill="#c9c6ec" />
      <circle cx="16" cy="23" r="1.2" fill="#c9c6ec" />
    </S>
  );
}
export function StarIcon({ on = true, ...p }: P & { on?: boolean }) {
  return (
    <S {...p}>
      <path d="M16 3 L19.6 11.4 L28.6 12.2 L21.8 18.2 L23.8 27 L16 22.4 L8.2 27 L10.2 18.2 L3.4 12.2 L12.4 11.4 Z" fill={on ? "#f7d64a" : "#6d6350"} stroke={O} strokeWidth="1.6" strokeLinejoin="round" />
    </S>
  );
}
export function CompostIcon(p: P) {
  return (
    <S {...p}>
      <path d="M5 24 Q8 12 16 11 Q24 12 27 24 Z" fill="#6a503b" stroke={O} strokeWidth="1.6" />
      <path d="M11 19 l2 1 M17 16 l2 1 M20 21 l2 -1 M14 23 l1 -1" stroke="#ab8c67" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M16 11 Q15 6 19 4 Q20 8 16 11" fill="#8fcf5e" stroke={O} strokeWidth="1.2" />
    </S>
  );
}
export function CropIcon({ crop, ...p }: P & { crop: CropId }) {
  if (crop === "tomato")
    return (
      <S {...p}>
        <circle cx="16" cy="18" r="10" fill="#e64838" stroke={O} strokeWidth="1.6" />
        <path d="M11 9 L16 12 L21 9 L18 13 L22 14 L16 14.5 L10 14 L14 13 Z" fill="#5daa45" stroke={O} strokeWidth="1.2" strokeLinejoin="round" />
        <ellipse cx="12" cy="17" rx="2" ry="3" fill="#ff9a86" />
      </S>
    );
  if (crop === "cabbage")
    return (
      <S {...p}>
        <circle cx="16" cy="17" r="11" fill="#9fd468" stroke={O} strokeWidth="1.6" />
        <path d="M16 8 Q11 17 16 27 M16 8 Q22 16 19 26 M9 13 Q14 18 12 25" fill="none" stroke="#6faa45" strokeWidth="1.6" />
        <circle cx="16" cy="14" r="5" fill="#e0f2b0" stroke="#6faa45" strokeWidth="1.2" />
      </S>
    );
  return (
    <S {...p}>
      <path d="M16 13 C23 13 23 22 16 29 C9 22 9 13 16 13 Z" fill="#f7f4ec" stroke={O} strokeWidth="1.6" />
      <path d="M16 13 Q10 4 8 6 Q12 10 16 13 Q16 3 19 3 Q18 9 16 13 Q22 5 25 7 Q20 10 16 13" fill="#74c24c" stroke={O} strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M13 17 h2 M17 20 h2" stroke="#d8d0c0" strokeWidth="1.2" strokeLinecap="round" />
    </S>
  );
}
export function SeasonIcon({ season, ...p }: P & { season: Season }) {
  if (season === "summer") return <SunIcon {...p} />;
  if (season === "autumn")
    return (
      <S {...p}>
        <path d="M16 3 L19 10 L26 8 L22 15 L28 18 L20 20 L21 27 L16 22 L11 27 L12 20 L4 18 L10 15 L6 8 L13 10 Z" fill="#e2783f" stroke={O} strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M16 12 V30" stroke={O} strokeWidth="1.6" />
      </S>
    );
  if (season === "winter")
    return (
      <S {...p}>
        {[0, 60, 120].map((a) => (
          <path key={a} d="M16 3 V29 M12 6 L16 9 L20 6 M12 26 L16 23 L20 26" stroke="#7fb4e6" strokeWidth="2.2" fill="none" strokeLinecap="round" transform={`rotate(${a} 16 16)`} />
        ))}
      </S>
    );
  return (
    <S {...p}>
      {[0, 72, 144, 216, 288].map((a) => (
        <ellipse key={a} cx="16" cy="9" rx="4.6" ry="6.4" fill="#ffc9dd" stroke={O} strokeWidth="1.3" transform={`rotate(${a} 16 16)`} />
      ))}
      <circle cx="16" cy="16" r="3" fill="#f7d64a" stroke={O} strokeWidth="1.2" />
    </S>
  );
}
export function ToolIcon({ tool, ...p }: P & { tool: Tool }) {
  if (tool === "hoe") return <HoeIcon {...p} />;
  if (tool === "can") return <CanIcon {...p} />;
  if (tool === "seed") return <SeedIcon {...p} />;
  return <HarvestIcon {...p} />;
}
/** F2 cộng đồng: bó gỗ cành khô buộc dây */
export function WoodIcon(p: P) {
  return (
    <S {...p}>
      <path d="M5 20 L27 13" stroke={O} strokeWidth="6.4" strokeLinecap="round" />
      <path d="M5 20 L27 13" stroke="#a7744a" strokeWidth="4" strokeLinecap="round" />
      <path d="M6 25 L28 19" stroke={O} strokeWidth="6.4" strokeLinecap="round" />
      <path d="M6 25 L28 19" stroke="#c8955b" strokeWidth="4" strokeLinecap="round" />
      <circle cx="27.4" cy="13" r="2.2" fill="#e6c79a" stroke={O} strokeWidth="1.2" />
      <circle cx="28.2" cy="19" r="2.2" fill="#e6c79a" stroke={O} strokeWidth="1.2" />
      <path d="M13 14.5 L15 25" stroke="#d8c18f" strokeWidth="2.2" />
      <path d="M20 12.5 L22 23" stroke="#d8c18f" strokeWidth="2.2" />
      <path d="M11 17.6 q2 -6 7 -8" fill="none" stroke={O} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M17 9.5 q3 -2 5 0 q-3 2 -5 0 Z" fill="#7fbf4f" stroke={O} strokeWidth="1" />
    </S>
  );
}
/** F2 cộng đồng: đèn hoa sen giấy thả nước (màu theo quy luật) — dim = đèn tắt (thả sai nhịp) */
export function LotusLanternIcon({ color = "#ffd35c", dim = false, ...p }: P & { color?: string; dim?: boolean }) {
  const c = dim ? "#59606e" : color;
  return (
    <S {...p}>
      {!dim && <circle cx="16" cy="17" r="13" fill={color} opacity="0.28" />}
      <ellipse cx="16" cy="25.5" rx="10" ry="2.6" fill="#a7744a" stroke={O} strokeWidth="1.3" />
      <path d="M5.5 22 Q8 15 13 20 Z M26.5 22 Q24 15 19 20 Z" fill={c} stroke={O} strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M9.5 23 Q10.5 13 16 18 Q21.5 13 22.5 23 Z" fill={c} stroke={O} strokeWidth="1.3" strokeLinejoin="round" />
      <rect x="12.6" y="9.5" width="6.8" height="9" rx="2.4" fill={dim ? "#8a909c" : "#fffaf0"} stroke={O} strokeWidth="1.3" />
      <path d="M13 12.5 h6 M13 15.5 h6" stroke={c} strokeWidth="1.1" />
      <path d="M14 9.5 h4 v-1.6 h-4 Z" fill="#45302a" />
    </S>
  );
}
export function ItemIcon({ item, ...p }: P & { item: string }) {
  if (item === "compost") return <CompostIcon {...p} />;
  if (item === "wood") return <WoodIcon {...p} />;
  const [a, b] = item.split(":");
  // hạt giống: túi hạt + nông sản nhỏ ở góc (biết ngay là hạt gì — F2: thư lá / khay đổi đồ chỉ có biểu tượng)
  if (a === "seed") {
    const size = p.size ?? 28;
    return (
      <span className={p.className} style={{ position: "relative", display: "inline-block", width: size, height: size, flex: "none" }} aria-hidden="true">
        <SeedIcon size={size} />
        <span style={{ position: "absolute", right: -size * 0.12, bottom: -size * 0.08, lineHeight: 0 }}>
          <CropIcon crop={b as CropId} size={Math.round(size * 0.55)} />
        </span>
      </span>
    );
  }
  return <CropIcon crop={a as CropId} {...p} />;
}
