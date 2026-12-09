/** Chi tiết bài tập về nhà (PLAN mục 8.3): Thầy chấm Đạt / Chưa đạt, khoá, hạn, giờ nộp, chữa bài, khối Thầy nhận xét, số ảnh đã nộp (Đợt 1 không hiện ảnh) */
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Screen, T, Card, SectionTitle, Divider, colors, radius, space } from "@/ui";
import { ErrorState, LoadingCards, StaleBanner, useChildNotFound } from "@/components/DataState";
import { useHomework } from "@/api/queries";
import { useAuth } from "@/state/auth";
import { dueLabel, fmtDateTime } from "@/lib/format";
import { fromHomework } from "@/lib/work";

const REVIEW: Record<"NONE" | "PARTIAL" | "FULL", string> = { NONE: "Chưa chữa trên lớp", PARTIAL: "Đã chữa một phần trên lớp", FULL: "Đã chữa cả bài trên lớp" };

export default function HomeworkDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const auth = useAuth();
  const childId = auth.child?.id ?? null;
  const q = useHomework(childId);
  useChildNotFound(childId, q.error);
  const h = q.data?.items.find((x) => x.lessonId === id);
  const w = h ? fromHomework(h) : null;
  const due = h && q.data ? dueLabel(h.dueAt, q.data.serverTime, !!h.submittedAt) : null;
  const headColor = w?.rightTone === "good" ? colors.greenDark : w?.rightTone === "pending" ? colors.amber : w?.rightTone === "todo" ? colors.red : colors.text;

  return (
    <Screen title={h?.title ?? "Bài tập về nhà"} back top={<StaleBanner q={q} />} refreshing={q.isFetching && !!q.data} onRefresh={() => q.refetch()} testID="homework-detail">
      {!q.data && q.isPending ? <LoadingCards n={2} /> : null}
      {!q.data && q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} retrying={q.isFetching} /> : null}
      {q.data && !h ? <T color={colors.muted}>Không tìm thấy bài này. Có thể thầy đã gỡ bài.</T> : null}
      {h && w ? (
        <>
          <View style={st.hero}>
            <T v="label">{w.group === "done" ? "THẦY CHẤM" : "TRẠNG THÁI"}</T>
            <T v="big" color={headColor} testID="homework-result">
              {w.right}
            </T>
          </View>
          <Card>
            <Line k="Loại" v="Bài tập về nhà · nộp ảnh" />
            <Divider />
            <Line k="Khoá học" v={h.courseTitle} />
            <Divider />
            <Line k="Hạn nộp" v={due ? due.text.replace(/^Hạn nộp: /, "") : "Không có hạn"} color={due?.tone === "red" ? colors.red : due?.tone === "amber" ? colors.amber : undefined} />
            <Divider />
            <Line k="Giờ nộp" v={h.submittedAt ? `${fmtDateTime(h.submittedAt)}${h.onTime == null ? "" : h.onTime ? " · đúng hạn" : " · trễ hạn"}` : "Chưa nộp"} />
            {h.review ? (
              <>
                <Divider />
                <Line k="Chữa bài" v={REVIEW[h.review]} />
              </>
            ) : null}
          </Card>
          <Card>
            <SectionTitle title="Thầy nhận xét" />
            {h.feedback ? <T>{h.feedback}</T> : <T color={colors.muted}>{w.group === "done" ? "Thầy không ghi nhận xét cho bài này." : "Khi thầy chấm xong, nhận xét sẽ hiện ở đây."}</T>}
          </Card>
          {h.attachmentCount > 0 ? (
            <Card>
              <T>
                Con đã nộp {h.attachmentCount} ảnh bài làm cho thầy.
              </T>
              <T v="small">App chưa hiện ảnh bài làm; con xem được trên web.</T>
            </Card>
          ) : null}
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
});
