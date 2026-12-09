/** Màu và khoảng cách dùng chung (PLAN mục 8.1: nền #EBF3FF, xanh #1D4ED8, chữ to, nút cao 56–62) */
export const colors = {
  bg: "#EBF3FF",
  card: "#FFFFFF",
  text: "#0F172A",
  muted: "#475569",
  faint: "#94A3B8",
  border: "#C7D5EA",
  line: "#E2E8F0",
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
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 20 } as const;
/** Chiều cao nút chính / vùng bấm tối thiểu */
export const hit = { button: 58, min: 48, input: 56 } as const;
