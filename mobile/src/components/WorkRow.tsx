/** Một bài trong "Bài và điểm": biểu tượng loại, tên, dòng loại, dòng hạn, bên phải điểm / Đạt / Chờ chấm… (PLAN mục 8.3). Memo để danh sách dài không vẽ lại. */
import { memo } from "react";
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

export const WorkRow = memo(function WorkRow({ item, serverTime, onPress }: { item: WorkItem; serverTime: string; onPress: (w: WorkItem) => void }) {
  const due = dueLabel(item.dueAt, serverTime, item.group !== "todo");
  const wide = useFontScale() > 1;
  const dueColor = due?.tone === "red" ? colors.red : due?.tone === "amber" ? colors.amber : colors.muted;
  const score = item.rightTone === "score";
  return (
    <Row onPress={() => onPress(item)} testID={`work-${item.key}`} accessibilityLabel={`${item.title}, ${item.right}`}>
      <View style={st.line}>
        <View style={[st.iconBox, item.kind === "homework" && { backgroundColor: colors.amberSoft }]}>
          <Icon name={item.kind === "test" ? "monitor" : "camera"} size={22} color={item.kind === "test" ? colors.primary : colors.amber} />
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
        {score ? (
          <View style={st.scoreBox}>
            <T v="title" bold color={colors.text}>
              {item.right}
            </T>
          </View>
        ) : (
          <T v="small" bold color={RIGHT_COLOR[item.rightTone]} style={st.right}>
            {item.right}
          </T>
        )}
      </View>
    </Row>
  );
});

const st = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconBox: { width: 42, height: 42, borderRadius: 13, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  right: { textAlign: "right", maxWidth: 110 },
  scoreBox: { minWidth: 56, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: colors.slateSoft, alignItems: "center" },
});
