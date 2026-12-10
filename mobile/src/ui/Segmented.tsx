/** Thanh chọn mục trong một tab (PLAN-ui2 mục 1): viên thuốc 48 px, mục đang chọn nền xanh chữ trắng; cỡ chữ lớn thì xếp dọc */
import { Pressable, StyleSheet, View } from "react-native";
import { T } from "./Text";
import { Icon, type IconName } from "./Icon";
import { useFontScale } from "@/state/prefs";
import { colors, radius } from "./theme";

export interface Segment<K extends string> {
  key: K;
  label: string;
  icon?: IconName;
  /** Số nhỏ bên cạnh (vd đơn chờ duyệt) */
  badge?: number;
}

export function Segmented<K extends string>({ items, value, onChange, testID = "seg" }: { items: Segment<K>[]; value: K; onChange: (k: K) => void; testID?: string }) {
  const wide = useFontScale() > 1.2 && items.length > 2;
  const showIcon = items.length <= 2 || wide;
  return (
    <View style={[st.wrap, wide && st.wrapCol]} accessibilityRole="tablist" testID={testID}>
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressable
            key={it.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={it.badge ? `${it.label}, ${it.badge}` : it.label}
            onPress={() => onChange(it.key)}
            style={({ pressed }) => [st.item, wide && st.itemCol, on && st.itemOn, pressed && !on && { backgroundColor: colors.slateSoft }]}
            testID={`${testID}-${it.key}`}
          >
            {it.icon && showIcon ? <Icon name={it.icon} size={20} color={on ? "#FFFFFF" : colors.muted} /> : null}
            <T v="small" bold color={on ? "#FFFFFF" : colors.text} numberOfLines={1}>
              {it.label}
            </T>
            {it.badge ? (
              <View style={[st.badge, on && { backgroundColor: "#FFFFFF" }]}>
                <T v="tiny" bold color={on ? colors.primary : "#FFFFFF"} style={{ fontSize: 12, lineHeight: 15 }}>
                  {it.badge > 99 ? "99+" : it.badge}
                </T>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flexDirection: "row", backgroundColor: colors.card, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, padding: 4, gap: 4 },
  wrapCol: { flexDirection: "column" },
  item: { flex: 1, minHeight: 48, borderRadius: 20, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 6 },
  itemCol: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.slateSoft },
  itemOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  badge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.red, alignItems: "center", justifyContent: "center", paddingHorizontal: 5 },
});
