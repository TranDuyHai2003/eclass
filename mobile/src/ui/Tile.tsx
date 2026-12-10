/** Ô mục ở Trang chính (PLAN-ui2 mục 1): biểu tượng trong vòng màu, tên to, dòng tóm tắt đổi màu theo tình trạng; bấm mở đúng mục */
import { Pressable, StyleSheet, View } from "react-native";
import { T } from "./Text";
import { Icon, type IconName } from "./Icon";
import { useFontScale } from "@/state/prefs";
import { colors, radius, shadow } from "./theme";

export type TileTone = "green" | "amber" | "red" | "muted" | "blue";
export const TILE_TONE_FG: Record<TileTone, string> = { green: colors.greenDark, amber: colors.amber, red: colors.red, muted: colors.muted, blue: colors.primary };

export interface TileProps {
  title: string;
  sub?: string;
  tone?: TileTone;
  icon: IconName;
  color: string;
  bg: string;
  /** Chấm đỏ góc trên (có việc cần xem) */
  alert?: boolean;
  onPress: () => void;
  testID?: string;
}

export function Tile({ title, sub, tone = "muted", icon, color, bg, alert, onPress, testID }: TileProps) {
  const wide = useFontScale() > 1;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={sub ? `${title}: ${sub}` : title}
      onPress={onPress}
      style={({ pressed }) => [st.tile, { flexBasis: wide ? "100%" : "47%" }, pressed && st.pressed]}
      testID={testID}
    >
      <View style={[st.circle, { backgroundColor: bg }]}>
        <Icon name={icon} size={26} color={color} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T v="body" bold numberOfLines={1}>
          {title}
        </T>
        {sub ? (
          <T v="small" bold={tone !== "muted"} color={TILE_TONE_FG[tone]} numberOfLines={2}>
            {sub}
          </T>
        ) : null}
      </View>
      {alert ? <View style={st.dot} /> : null}
    </Pressable>
  );
}

/** Lưới 2 cột (1 cột khi cỡ chữ lớn) */
export function TileGrid({ children, testID }: { children: React.ReactNode; testID?: string }) {
  return (
    <View style={st.grid} testID={testID}>
      {children}
    </View>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  tile: { flexGrow: 1, minHeight: 96, backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 10, justifyContent: "space-between", ...shadow },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  circle: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  dot: { position: "absolute", top: 12, right: 12, width: 10, height: 10, borderRadius: 5, backgroundColor: colors.red },
});
