/** Điểm trung bình chữ 34 + "5 bài trên web có điểm" */
import { StyleSheet, View } from "react-native";
import { T, colors } from "@/ui";
import { fmtScore } from "@/lib/format";

export function ScoreBlock({ average, gradedCount }: { average: number | null; gradedCount: number }) {
  return (
    <View style={st.wrap}>
      <View style={st.left}>
        <T v="label">ĐIỂM TRUNG BÌNH</T>
        <T v="big" color={average == null ? colors.faint : colors.text} testID="average">
          {average == null ? "—" : fmtScore(average)}
        </T>
      </View>
      <T v="small" style={{ flex: 1 }}>
        {gradedCount > 0 ? `${gradedCount} bài trên web có điểm. Con làm nhiều lần thì lấy điểm cao nhất.` : "Chưa có bài nào trên web được chấm điểm."}
      </T>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flexDirection: "row", alignItems: "center", gap: 16 },
  left: { minWidth: 110 },
});
