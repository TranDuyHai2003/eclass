/**
 * Màu và khoảng cách dùng chung (PLAN mục 8.1 + PLAN-ui2 mục 2): nền xám xanh rất nhạt, thẻ trắng viền mờ + bóng nhẹ,
 * xanh thương hiệu #1D4ED8, chữ to, nút cao 56–62. Bộ màu ô mục (tile) mỗi mục một màu để người lớn tuổi nhận ra ngay.
 */
import { Platform, type ViewStyle } from "react-native";

export const colors = {
  bg: "#F4F7FC",
  card: "#FFFFFF",
  text: "#0F172A",
  muted: "#475569",
  faint: "#94A3B8",
  border: "#E4EAF4",
  line: "#EEF2F7",
  primary: "#1D4ED8",
  primaryDark: "#1E3A8A",
  primarySoft: "#DBEAFE",
  green: "#15803D",
  greenSoft: "#DCFCE7",
  greenDark: "#166534",
  amber: "#B45309",
  amberSoft: "#FEF3C7",
  amberLine: "#FCD34D",
  red: "#B91C1C",
  redSoft: "#FEE2E2",
  slateSoft: "#F1F5F9",
  yellowMark: "#FEF08A",
  call: "#15803D",
  // Màu ô mục
  purple: "#6D28D9",
  purpleSoft: "#EDE9FE",
  teal: "#0F766E",
  tealSoft: "#CCFBF1",
  rose: "#BE123C",
  roseSoft: "#FFE4E6",
  sky: "#0369A1",
  skySoft: "#E0F2FE",
} as const;

/**
 * Giao diện 3.0 (PLAN-ui2 mục 6): mỗi trang một màu nhận diện. `from`→`to`: dải đầu trang (chữ trắng, tương phản ≥ 4,5),
 * `fg`: màu chữ / biểu tượng của trang, `soft`: nền ô biểu tượng, `tint`: nền cả trang (rất nhạt, thẻ trắng nổi lên).
 */
export type PageKey = "sched" | "att" | "grades" | "hw" | "more";
export const pages: Record<PageKey, { from: string; to: string; fg: string; soft: string; tint: string }> = {
  sched: { from: "#1E3A8A", to: "#2563EB", fg: "#1D4ED8", soft: "#DBEAFE", tint: "#EAF1FE" },
  att: { from: "#064E3B", to: "#047857", fg: "#047857", soft: "#D1FAE5", tint: "#E6F6EF" },
  grades: { from: "#4C1D95", to: "#6D28D9", fg: "#6D28D9", soft: "#EDE9FE", tint: "#F0EBFD" },
  hw: { from: "#9A3412", to: "#C2410C", fg: "#C2410C", soft: "#FFEDD5", tint: "#FDEFE5" },
  more: { from: "#312E81", to: "#4338CA", fg: "#4338CA", soft: "#E0E7FF", tint: "#ECEDFB" },
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 14, lg: 18, xl: 24, card: 22 } as const;
/** Chiều cao nút chính / vùng bấm tối thiểu */
export const hit = { button: 58, min: 48, input: 56 } as const;

/** Bóng nhẹ cho thẻ (iOS bóng, Android elevation, web box-shadow) */
export const shadow: ViewStyle = Platform.select({
  ios: { shadowColor: "#102A5E", shadowOpacity: 0.07, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
  android: { elevation: 2 },
  default: { boxShadow: "0 1px 2px rgba(16,42,94,0.04), 0 10px 28px rgba(16,42,94,0.07)" } as ViewStyle,
}) as ViewStyle;
