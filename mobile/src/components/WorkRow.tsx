/** Một bài trong "Bài và điểm": biểu tượng loại, tên, dòng loại, dòng hạn, bên phải điểm / Đạt / Chờ chấm… (PLAN mục 8.3) */
import { StyleSheet, View } from "react-native";
import { T, Icon, Row, colors } from "@/ui";
import { dueLabel } from "@/lib/format";
import type { WorkItem } from "@/lib/work";
import { useFontScale } from "@/state/prefs";

const RIGHT_COLOR: Record<WorkItem["rightTone"], string> = {
  score: colors.text,
  good: colors.greenDark,
  bad: colors.muted,
  pending: colors.amber,
  todo: colors.red,
};

export function WorkRow({ item, serverTime, onPress }: { item: WorkItem; serverTime: string; onPress: () => void }) {
  const due = dueLabel(item.dueAt, serverTime, item.group !== "todo");
  const wide = useFontScale() > 1;
  const dueColor = due?.tone === "red" ? colors.red : due?.tone === "amber" ? colors.amber : colors.muted;
  return (
    <Row onPress={onPress} testID={`work-${item.key}`} accessibilityLabel={`${item.title}, ${item.right}`}>
      <View style={st.line}>
        <View style={st.iconBox}>
          <Icon name={item.kind === "test" ? "monitor" : "camera"} size={24} color={colors.primary} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T bold numberOfLines={wide ? 3 : 2}>
            {item.title}
          </T>
          <T v="small" numberOfLines={2}>
            {item.typeLine}
          </T>
          {due ? (
            <T v="small" bold={due.tone !== "muted"} color={dueColor}>
              {due.text}
            </T>
          ) : null}
          {item.pendingNew ? (
            <T v="small" color={colors.amber}>
              Lần nộp mới đang chờ thầy chấm
            </T>
          ) : null}
        </View>
        <T v={item.rightTone === "score" ? "title" : "small"} bold color={RIGHT_COLOR[item.rightTone]} style={st.right}>
          {item.right}
        </T>
      </View>
    </Row>
  );
}

const st = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconBox: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  right: { textAlign: "right", maxWidth: 110 },
});
