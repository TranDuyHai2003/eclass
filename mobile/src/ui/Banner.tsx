/** Dải thông báo (vàng: mất mạng / nhắc; đỏ: lỗi + Thử lại; xanh: thành công) */
import { Pressable, StyleSheet, View } from "react-native";
import { T } from "./Text";
import { Icon, type IconName } from "./Icon";
import { colors, radius } from "./theme";

type Tone = "amber" | "red" | "green" | "blue";
const TONES: Record<Tone, { bg: string; fg: string; icon: IconName }> = {
  amber: { bg: colors.amberSoft, fg: colors.amber, icon: "warning" },
  red: { bg: colors.redSoft, fg: colors.red, icon: "warning" },
  green: { bg: colors.greenSoft, fg: colors.greenDark, icon: "circleCheck" },
  blue: { bg: colors.primarySoft, fg: colors.primaryDark, icon: "info" },
};

export function Banner({ tone, text, action, onAction, icon, testID }: { tone: Tone; text: string; action?: string; onAction?: () => void; icon?: IconName; testID?: string }) {
  const t = TONES[tone];
  return (
    <View style={[st.wrap, { backgroundColor: t.bg }]} accessibilityRole="alert" testID={testID}>
      <Icon name={icon ?? t.icon} size={22} color={t.fg} />
      <T v="small" bold color={t.fg} style={{ flex: 1 }}>
        {text}
      </T>
      {action && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} style={[st.btn, { borderColor: t.fg }]}>
          <T v="small" bold color={t.fg}>
            {action}
          </T>
        </Pressable>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.md, marginHorizontal: 16, marginTop: 8 },
  btn: { borderWidth: 2, borderRadius: 10, paddingHorizontal: 12, minHeight: 40, justifyContent: "center" },
});
