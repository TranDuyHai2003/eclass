import { Pressable, StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from "react-native";
import { T } from "./Text";
import { Icon } from "./Icon";
import { colors, radius, space } from "./theme";

export function Card({ style, children, ...rest }: ViewProps) {
  return (
    <View {...rest} style={[st.card, style]}>
      {children}
    </View>
  );
}

/** Tiêu đề khối (VIẾT HOA nhỏ) kèm nút "Xem hết ›" tuỳ chọn */
export function SectionTitle({ title, action, onAction, color }: { title: string; action?: string; onAction?: () => void; color?: string }) {
  return (
    <View style={st.titleRow}>
      <T v="label" color={color} style={{ flex: 1 }}>
        {title.toUpperCase()}
      </T>
      {action && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={10} style={st.action}>
          <T v="small" bold color={colors.primary}>
            {action}
          </T>
          <Icon name="chevronRight" size={18} color={colors.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Dòng bấm được có mũi tên › bên phải, vùng bấm ≥ 48 */
export function Row({
  children,
  onPress,
  style,
  testID,
  accessibilityLabel,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const inner = (
    <View style={[st.row, style]}>
      <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
      {onPress ? <Icon name="chevronRight" size={22} color={colors.faint} /> : null}
    </View>
  );
  if (!onPress) return inner;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} testID={testID} onPress={onPress} style={({ pressed }) => pressed && { opacity: 0.7 }}>
      {inner}
    </Pressable>
  );
}

export function Divider() {
  return <View style={st.divider} />;
}

const st = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.lg, gap: space.md },
  titleRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  action: { flexDirection: "row", alignItems: "center", minHeight: 40, paddingLeft: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 48, paddingVertical: 6 },
  divider: { height: 1, backgroundColor: colors.line },
});
