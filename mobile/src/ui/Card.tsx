import { Pressable, StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from "react-native";
import { T } from "./Text";
import { Icon, type IconName } from "./Icon";
import { colors, radius, shadow, space } from "./theme";

export function Card({ style, children, ...rest }: ViewProps) {
  return (
    <View {...rest} style={[st.card, style]}>
      {children}
    </View>
  );
}

/** Tiêu đề khối (chữ thường đậm, có thể kèm biểu tượng) + nút "Xem hết ›" tuỳ chọn */
/** `iconBg`: vẽ biểu tượng trong ô màu bo góc (giao diện 3.0: tên mục nào cũng có ô biểu tượng màu của trang) */
export function SectionTitle({ title, action, onAction, color, icon, iconColor, iconBg, right }: { title: string; action?: string; onAction?: () => void; color?: string; icon?: IconName; iconColor?: string; iconBg?: string; right?: React.ReactNode }) {
  return (
    <View style={st.titleRow}>
      {icon && iconBg ? (
        <View style={[st.titleIcon, { backgroundColor: iconBg }]}>
          <Icon name={icon} size={19} color={iconColor ?? colors.primary} />
        </View>
      ) : icon ? (
        <Icon name={icon} size={22} color={iconColor ?? colors.primary} />
      ) : null}
      <T v="section" color={color} style={{ flex: 1 }} accessibilityRole="header">
        {title}
      </T>
      {right}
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

/** Dòng bấm được có mũi tên › bên phải, vùng bấm ≥ 48; `icon` vẽ biểu tượng trong ô màu bên trái */
export function Row({
  children,
  onPress,
  style,
  testID,
  accessibilityLabel,
  icon,
  iconColor,
  iconBg,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
  icon?: IconName;
  iconColor?: string;
  iconBg?: string;
}) {
  const inner = (
    <View style={[st.row, style]}>
      {icon ? (
        <View style={[st.iconBox, { backgroundColor: iconBg ?? colors.primarySoft }]}>
          <Icon name={icon} size={22} color={iconColor ?? colors.primary} />
        </View>
      ) : null}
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
  card: { backgroundColor: colors.card, borderRadius: radius.card, borderWidth: 1, borderColor: "#E9EEF6", padding: space.lg, gap: space.md, ...shadow },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  titleIcon: { width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  action: { flexDirection: "row", alignItems: "center", minHeight: 40, paddingLeft: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 52, paddingVertical: 6 },
  iconBox: { width: 42, height: 42, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  divider: { height: 1, backgroundColor: colors.line },
});
