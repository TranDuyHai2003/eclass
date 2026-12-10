/**
 * Chữ dùng chung: nhân hệ số Cỡ chữ trong app (Vừa / Lớn / Rất lớn) vào cỡ chữ hệ thống (PLAN mục 8.1, 10).
 * Mọi chữ trong app đều đi qua đây; không dùng Text của react-native trực tiếp.
 */
import { Text as RNText, type TextProps, type TextStyle, StyleSheet } from "react-native";
import { useFontScale } from "@/state/prefs";
import { colors } from "./theme";

type Variant = "body" | "small" | "tiny" | "title" | "section" | "heading" | "big" | "label";

const BASE: Record<Variant, TextStyle> = {
  body: { fontSize: 17, lineHeight: 24, color: colors.text },
  small: { fontSize: 15, lineHeight: 21, color: colors.muted },
  tiny: { fontSize: 13, lineHeight: 18, color: colors.muted },
  label: { fontSize: 14, lineHeight: 18, fontWeight: "700", color: colors.muted, letterSpacing: 0.4 },
  /** Tiêu đề khối: chữ thường đậm (dễ đọc hơn VIẾT HOA với người lớn tuổi) */
  section: { fontSize: 19, lineHeight: 25, fontWeight: "800", color: colors.text },
  title: { fontSize: 22, lineHeight: 28, fontWeight: "800", color: colors.text },
  heading: { fontSize: 26, lineHeight: 32, fontWeight: "800", color: colors.text },
  big: { fontSize: 34, lineHeight: 40, fontWeight: "800", color: colors.text },
};

export interface TProps extends TextProps {
  v?: Variant;
  bold?: boolean;
  color?: string;
  center?: boolean;
}

export function T({ v = "body", bold, color, center, style, ...rest }: TProps) {
  const scale = useFontScale();
  const base = BASE[v];
  const flat = StyleSheet.flatten(style) as TextStyle | undefined;
  const fontSize = (flat?.fontSize ?? base.fontSize ?? 17) * scale;
  const lineHeight = (flat?.lineHeight ?? base.lineHeight ?? fontSize * 1.4) * scale;
  return (
    <RNText
      maxFontSizeMultiplier={1.6}
      {...rest}
      style={[base, bold && { fontWeight: "800" }, color ? { color } : null, center && { textAlign: "center" }, flat, { fontSize, lineHeight }]}
    />
  );
}
