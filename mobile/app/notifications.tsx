/** Thông báo (chuông): mọi thông báo thầy / hệ thống đã gửi tới máy, chưa đọc đậm; bấm → mở đúng màn */
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { Screen, T, Icon, Card, Row, Divider, Button, colors, type IconName } from "@/ui";
import { EmptyState, ErrorState, LoadingCards } from "@/components/DataState";
import { api } from "@/api/endpoints";
import { qk, useNotifications } from "@/api/queries";
import { useAuth } from "@/state/auth";
import { hrefOf, type PushData } from "@/lib/push";
import { fmtRelativeDay, fmtTime } from "@/lib/format";
import { vnDay } from "@/shared/vn-date";

const ICON: Record<string, { icon: IconName; color: string }> = {
  attendance: { icon: "calendar", color: colors.primary },
  graded: { icon: "circleCheck", color: colors.greenDark },
  homework_result: { icon: "camera", color: colors.greenDark },
  announcement: { icon: "megaphone", color: colors.primary },
  remark: { icon: "star", color: colors.amber },
  leave: { icon: "calendarOff", color: colors.primary },
  schedule: { icon: "calendar", color: colors.amber },
  fee: { icon: "wallet", color: colors.amber },
  pickup: { icon: "clock", color: colors.amber },
  digest: { icon: "star", color: colors.primary },
  message: { icon: "chat", color: colors.primary },
  due_soon: { icon: "hourglass", color: colors.amber },
};

export default function Notifications() {
  const router = useRouter();
  const auth = useAuth();
  const qc = useQueryClient();
  const q = useNotifications(!!auth.token);
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const serverTime = q.data?.pages[0]?.serverTime;
  const today = vnDay(serverTime ? new Date(serverTime) : new Date());
  const hasUnread = items.some((i) => !i.read);
  // Mở màn là coi như đã xem hết (chuông về 0); dòng vẫn hiện đậm tới lần tải sau
  useEffect(() => {
    if (!hasUnread) return;
    api
      .readNotifications("all")
      .then(() => qc.invalidateQueries({ queryKey: qk.me }))
      .catch(() => {});
  }, [hasUnread, qc]);
  const byDay = new Map<string, typeof items>();
  for (const it of items) {
    const d = vnDay(new Date(it.at));
    byDay.set(d, [...(byDay.get(d) ?? []), it]);
  }
  const children = new Map(auth.children.map((c) => [c.id, c]));
  return (
    <Screen title="Thông báo" back refreshing={q.isFetching && !!q.data} onRefresh={() => q.refetch()} testID="notifications">
      {!q.data && q.isPending ? <LoadingCards /> : null}
      {!q.data && q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} retrying={q.isFetching} /> : null}
      {q.data && items.length === 0 ? <EmptyState text="Chưa có thông báo nào. Khi thầy điểm danh, chấm bài, nhắn tin hay báo lịch, app sẽ ghi ở đây." /> : null}
      {[...byDay.entries()].map(([day, list]) => (
        <Card key={day}>
          <T v="label">{fmtRelativeDay(day, today).toUpperCase()}</T>
          {list.map((it, i) => {
            const u = ICON[it.type] ?? { icon: "info" as IconName, color: colors.muted };
            const c = it.studentId ? children.get(it.studentId) : null;
            return (
              <View key={it.id}>
                {i > 0 ? <Divider /> : null}
                <Row
                  onPress={() => {
                    if (c && c.id !== auth.child?.id) auth.selectChild(c.id);
                    router.push(hrefOf(it.data as PushData) as never);
                  }}
                  testID={`notif-${it.id}`}
                >
                  <View style={st.line}>
                    <Icon name={u.icon} size={24} color={u.color} />
                    <View style={{ flex: 1 }}>
                      <T bold={!it.read}>{it.title}</T>
                      <T v="small" numberOfLines={it.type === "digest" ? undefined : 3}>
                        {it.body}
                      </T>
                      <T v="tiny">
                        {fmtTime(it.at)}
                        {c && auth.children.length > 1 ? ` · ${c.firstName}` : ""}
                      </T>
                    </View>
                    {!it.read ? <View style={st.dot} /> : null}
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

const st = StyleSheet.create({ line: { flexDirection: "row", alignItems: "center", gap: 12 }, dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.red } });
