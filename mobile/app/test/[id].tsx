/** Chi tiết bài trên web (PLAN mục 8.3): trạng thái + điểm to, khoá, hạn, từng lần nộp; KHÔNG hiện câu hỏi hay đáp án */
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Screen, T, Card, SectionTitle, Divider, colors, radius, space } from "@/ui";
import { ErrorState, LoadingCards, StaleBanner, useChildNotFound } from "@/components/DataState";
import { useGrades } from "@/api/queries";
import { useAuth } from "@/state/auth";
import { dueLabel, fmtDateTime, fmtScore } from "@/lib/format";
import { fromGrade } from "@/lib/work";

export default function TestDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const auth = useAuth();
  const childId = auth.child?.id ?? null;
  const q = useGrades(childId);
  useChildNotFound(childId, q.error);
  const g = q.data?.items.find((x) => x.testId === id);
  const w = g ? fromGrade(g) : null;
  const due = g && q.data ? dueLabel(g.dueAt, q.data.serverTime, g.state !== "not_done" && g.state !== "overdue") : null;

  return (
    <Screen title={g?.title ?? "Bài trên web"} back top={<StaleBanner q={q} />} refreshing={q.isFetching && !!q.data} onRefresh={() => q.refetch()} testID="test-detail">
      {!q.data && q.isPending ? <LoadingCards n={2} /> : null}
      {!q.data && q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} retrying={q.isFetching} /> : null}
      {q.data && !g ? <T color={colors.muted}>Không tìm thấy bài này. Có thể thầy đã gỡ bài.</T> : null}
      {g && w ? (
        <>
          <View style={st.hero}>
            <T v="label">{w.group === "done" ? "ĐIỂM CAO NHẤT" : w.group === "pending" ? "TRẠNG THÁI" : "TRẠNG THÁI"}</T>
            <T v="big" color={w.group === "done" ? colors.text : w.group === "pending" ? colors.amber : colors.red} testID="test-score">
              {w.group === "done" ? fmtScore(g.bestScore) : w.right}
            </T>
            {g.pendingNew ? (
              <T v="small" color={colors.amber}>
                Lần nộp mới đang chờ thầy chấm.
              </T>
            ) : null}
          </View>
          <Card>
            <Line k="Loại" v={g.kind === "EXAM" ? "Bài kiểm tra trên web" : "Bài làm trên web"} />
            <Divider />
            <Line k="Khoá học" v={g.courseTitle} />
            <Divider />
            <Line k="Hạn nộp" v={due ? due.text.replace(/^Hạn nộp: /, "") : "Không có hạn"} color={due?.tone === "red" ? colors.red : due?.tone === "amber" ? colors.amber : undefined} />
            <Divider />
            <Line k="Số lần làm" v={g.attempts ? `${g.attempts} lần` : "Chưa làm"} />
          </Card>
          {g.submissions.length ? (
            <Card>
              <SectionTitle title="Từng lần nộp" />
              {[...g.submissions].reverse().map((s, i) => (
                <View key={s.at}>
                  {i > 0 ? <Divider /> : null}
                  <View style={st.sub}>
                    <View style={{ flex: 1 }}>
                      <T bold>{fmtDateTime(s.at)}</T>
                      {s.onTime != null ? (
                        <T v="small" color={s.onTime ? colors.greenDark : colors.amber}>
                          {s.onTime ? "Nộp đúng hạn" : "Nộp trễ hạn"}
                        </T>
                      ) : null}
                    </View>
                    <T v="title" color={s.score == null ? colors.amber : colors.text}>
                      {s.score == null ? "Chờ chấm" : fmtScore(s.score)}
                    </T>
                  </View>
                </View>
              ))}
              <T v="small">Con làm nhiều lần thì lấy điểm cao nhất, giống bảng điểm của thầy.</T>
            </Card>
          ) : (
            <Card>
              <T color={colors.muted}>{auth.child?.firstName} chưa làm bài này trên web.</T>
            </Card>
          )}
        </>
      ) : null}
    </Screen>
  );
}

function Line({ k, v, color }: { k: string; v: string; color?: string }) {
  return (
    <View style={st.line}>
      <T v="small" style={{ width: 110 }}>
        {k}
      </T>
      <T bold color={color} style={{ flex: 1 }}>
        {v}
      </T>
    </View>
  );
}

const st = StyleSheet.create({
  hero: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.lg, alignItems: "center", gap: 4 },
  line: { flexDirection: "row", alignItems: "flex-start", gap: 8, paddingVertical: 4 },
  sub: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
});
