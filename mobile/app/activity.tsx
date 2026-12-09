/** (Mọi thay đổi gần đây): 30 ngày gần nhất theo ngày — điểm danh, nộp bài, có điểm, BTVN được chấm, quá hạn (PLAN mục 8.3) */
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import type { ActivityItem } from "@/shared/parent-api";
import { Screen, T, Icon, Card, Row, Divider, Button, colors, type IconName } from "@/ui";
import { ChildHeader } from "@/components/ChildHeader";
import { EmptyState, ErrorState, LoadingCards, useChildNotFound } from "@/components/DataState";
import { refHref } from "@/components/AttentionList";
import { useActivity } from "@/api/queries";
import { useAuth } from "@/state/auth";
import { fmtRelativeDay, fmtTime } from "@/lib/format";
import { vnDay } from "@/shared/vn-date";

const ICON: Record<ActivityItem["type"], { icon: IconName; color: string }> = {
  attendance: { icon: "calendar", color: colors.primary },
  graded: { icon: "circleCheck", color: colors.greenDark },
  pending: { icon: "hourglass", color: colors.amber },
  homework_result: { icon: "camera", color: colors.greenDark },
  homework_submitted: { icon: "camera", color: colors.primary },
  overdue: { icon: "warning", color: colors.red },
};

export default function Activity() {
  const router = useRouter();
  const auth = useAuth();
  const childId = auth.child?.id ?? null;
  const q = useActivity(childId);
  useChildNotFound(childId, q.error);
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const serverTime = q.data?.pages[0]?.serverTime;
  const today = vnDay(serverTime ? new Date(serverTime) : new Date());
  const byDay = new Map<string, ActivityItem[]>();
  for (const it of items) {
    const d = vnDay(new Date(it.at));
    byDay.set(d, [...(byDay.get(d) ?? []), it]);
  }

  return (
    <Screen title="Mọi thay đổi gần đây" back refreshing={q.isFetching && !!q.data} onRefresh={() => q.refetch()} testID="activity">
      <ChildHeader />
      {!q.data && q.isPending ? <LoadingCards /> : null}
      {!q.data && q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} retrying={q.isFetching} /> : null}
      {q.data && items.length === 0 ? <EmptyState text="30 ngày qua chưa có thay đổi nào. Khi thầy điểm danh, chấm bài hay con nộp bài, app sẽ ghi ở đây." /> : null}
      {[...byDay.entries()].map(([day, list]) => (
        <Card key={day}>
          <T v="label">{fmtRelativeDay(day, today).toUpperCase()}</T>
          {list.map((it, i) => {
            const u = ICON[it.type];
            return (
              <View key={`${it.at}-${it.type}-${i}`}>
                {i > 0 ? <Divider /> : null}
                <Row onPress={it.ref ? () => router.push(refHref(it.ref!) as never) : undefined}>
                  <View style={st.line}>
                    <Icon name={u.icon} size={24} color={u.color} />
                    <View style={{ flex: 1 }}>
                      <T bold>{it.title}</T>
                      <T v="small">
                        {fmtTime(it.at)}
                        {it.detail ? ` · ${it.detail}` : ""}
                      </T>
                    </View>
                  </View>
                </Row>
              </View>
            );
          })}
        </Card>
      ))}
      {q.hasNextPage ? <Button title="Xem thêm" kind="secondary" onPress={() => q.fetchNextPage()} busy={q.isFetchingNextPage} busyTitle="Đang tải…" /> : null}
    </Screen>
  );
}

const st = StyleSheet.create({ line: { flexDirection: "row", alignItems: "center", gap: 12 } });
