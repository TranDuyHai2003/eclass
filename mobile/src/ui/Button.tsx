/** Nút to (56–62), khoá và đổi chữ "Đang…" khi chờ để không bấm hai lần (PLAN mục 8.1) */
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { T } from "./Text";
import { Icon, type IconName } from "./Icon";
import { colors, hit, radius } from "./theme";

type Kind = "primary" | "secondary" | "call" | "danger" | "ghost";

export interface ButtonProps {
  title: string;
  onPress?: () => void;
  kind?: Kind;
  icon?: IconName;
  busy?: boolean;
  busyTitle?: string;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const STYLES: Record<Kind, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.primary, fg: "#FFFFFF", border: colors.primary },
  secondary: { bg: "#FFFFFF", fg: colors.primary, border: colors.primary },
  call: { bg: colors.call, fg: "#FFFFFF", border: colors.call },
  danger: { bg: "#FFFFFF", fg: colors.red, border: colors.red },
  ghost: { bg: "transparent", fg: colors.primary, border: "transparent" },
};

export function Button({ title, onPress, kind = "primary", icon, busy, busyTitle, disabled, small, style, testID }: ButtonProps) {
  const s = STYLES[kind];
  const off = disabled || busy;
  const label = busy ? busyTitle || "Đang xử lý…" : title;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      accessibilityLabel={label}
      testID={testID}
      onPress={off ? undefined : onPress}
      disabled={off}
      style={({ pressed }) => [
        st.base,
        { backgroundColor: s.bg, borderColor: s.border, minHeight: small ? hit.min : hit.button },
        pressed && !off && st.pressed,
        off && st.off,
        style,
      ]}
    >
      <View style={st.row}>
        {busy ? <ActivityIndicator color={s.fg} /> : icon ? <Icon name={icon} size={small ? 20 : 24} color={s.fg} /> : null}
        <T v="body" bold color={s.fg} center style={{ fontSize: small ? 16 : 18, flexShrink: 1 }}>
          {label}
        </T>
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  base: { borderRadius: radius.lg, borderWidth: 2, paddingHorizontal: 18, paddingVertical: 10, justifyContent: "center", alignItems: "center" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  pressed: { opacity: 0.85 },
  off: { opacity: 0.55 },
});
