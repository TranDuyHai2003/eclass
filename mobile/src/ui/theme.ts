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

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 14, lg: 18, xl: 24 } as const;
/** Chiều cao nút chính / vùng bấm tối thiểu */
export const hit = { button: 58, min: 48, input: 56 } as const;

/** Bóng nhẹ cho thẻ (iOS bóng, Android elevation, web box-shadow) */
export const shadow: ViewStyle = Platform.select({
  ios: { shadowColor: "#1E3A8A", shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  android: { elevation: 1.5 },
  default: { boxShadow: "0 4px 14px rgba(30,58,138,0.06)" } as ViewStyle,
}) as ViewStyle;
