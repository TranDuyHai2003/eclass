/** "Cần chú ý": đỏ lên đầu (nghỉ không phép, bài quá hạn), vàng (sắp hết hạn); không có gì → "✓ Không có gì cần chú ý" */
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import type { AttentionItem } from "@/shared/parent-api";
import { T, Icon, Row, Divider, colors, type IconName } from "@/ui";

const ICON: Record<AttentionItem["type"], IconName> = {
  absent: "x",
  late_today: "clock",
  overdue_test: "warning",
  overdue_homework: "warning",
  due_soon_test: "hourglass",
  due_soon_homework: "hourglass",
  fee_overdue: "wallet",
  fee_due_soon: "wallet",
  leave_pending: "hourglass",
};

export function refHref(ref: { kind: "test" | "homework" | "attendance" | "fee" | "leave"; id: string }): string {
  if (ref.kind === "test") return `/test/${encodeURIComponent(ref.id)}`;
  if (ref.kind === "homework") return `/homework/${encodeURIComponent(ref.id)}`;
  if (ref.kind === "fee") return "/fees";
  if (ref.kind === "leave") return `/attendance?leaves=1&t=${Date.now()}`;
  return `/attendance?day=${encodeURIComponent(ref.id)}&t=${Date.now()}`; // t: bấm lại cùng ngày vẫn mở
}

export function AttentionList({ items }: { items: AttentionItem[] }) {
  const router = useRouter();
  if (items.length === 0) {
    return (
      <View style={st.none} testID="attention-none">
        <Icon name="circleCheck" size={26} color={colors.green} />
        <T bold color={colors.greenDark}>
          Không có gì cần chú ý
        </T>
      </View>
    );
  }
  return (
    <View testID="attention-list">
      {items.map((it, i) => {
        const fg = it.level === "red" ? colors.red : colors.amber;
        return (
          <View key={`${it.type}-${it.ref.id}`}>
            {i > 0 ? <Divider /> : null}
            <Row onPress={() => router.push(refHref(it.ref) as never)} accessibilityLabel={`${it.title}${it.detail ? `, ${it.detail}` : ""}`}>
              <View style={st.line}>
                <Icon name={ICON[it.type]} size={24} color={fg} />
                <View style={{ flex: 1 }}>
                  <T bold color={fg}>
                    {it.title}
                  </T>
                  {it.detail ? <T v="small">{it.detail}</T> : null}
                </View>
              </View>
            </Row>
          </View>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  none: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  line: { flexDirection: "row", alignItems: "center", gap: 12 },
});
