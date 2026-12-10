/** Nhận xét của thầy theo tháng (đợt 2) */
import { StyleSheet, View } from "react-native";
import { Screen, T, Icon, Card, colors } from "@/ui";
import { ChildHeader } from "@/components/ChildHeader";
import { EmptyState, ErrorState, LoadingCards, useChildNotFound } from "@/components/DataState";
import { useRemarks } from "@/api/queries";
import { useAuth } from "@/state/auth";
import { fmtDateTime } from "@/lib/format";
import { formatMonth } from "@/shared/vn-date";

export default function Remarks() {
  const auth = useAuth();
  const childId = auth.child?.id ?? null;
  const q = useRemarks(childId);
  useChildNotFound(childId, q.error);
  const items = q.data?.items ?? [];
  return (
    <Screen title="Nhận xét của thầy" back refreshing={q.isFetching && !!q.data} onRefresh={() => q.refetch()} testID="remarks">
      <ChildHeader />
      {!q.data && q.isPending ? <LoadingCards /> : null}
      {!q.data && q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} retrying={q.isFetching} /> : null}
      {q.data && items.length === 0 ? <EmptyState text={`Thầy chưa viết nhận xét cho ${auth.child?.firstName ?? "con"}. Thường thầy nhận xét vào cuối tháng.`} /> : null}
      {items.map((r) => (
        <Card key={r.id} testID={`remark-${r.id}`}>
          <View style={st.head}>
            <Icon name="star" size={22} color={colors.amber} />
            <T v="title" style={{ flex: 1 }}>
              {formatMonth(r.period)}
            </T>
          </View>
          <T selectable>{r.content}</T>
          <T v="tiny">Thầy viết {fmtDateTime(r.updatedAt)}</T>
        </Card>
      ))}
    </Screen>
  );
}

const st = StyleSheet.create({ head: { flexDirection: "row", alignItems: "center", gap: 8 } });
