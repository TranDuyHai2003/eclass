/**
 * Lịch học — trang mở đầu (giao diện 3.0, PLAN-ui2 mục 6; thay Trang chính): thẻ Hôm nay (giờ học chữ lớn, đếm ngược,
 * nút báo lý do khi vắng) · Lớp về muộn · ba nút Xin nghỉ / Nhắn thầy / Gọi thầy · Lịch hằng tuần · Lớp nghỉ, học bù.
 * Chỉ cần một lần gọi /summary; tải xong thì nạp sẵn dữ liệu các trang khác (prefetchChild).
 */
import { useEffect, useMemo } from "react";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { Screen, Button, pages } from "@/ui";
import { PageHeader } from "@/components/PageHeader";
import { TodayHero } from "@/components/TodayHero";
import { QuickActions } from "@/components/QuickActions";
import { ErrorState, LoadingCards, StaleBanner, useChildNotFound } from "@/components/DataState";
import { PickupCard } from "@/components/PickupCard";
import { ScheduleSection } from "@/components/attendance/ScheduleSection";
import { prefetchChild, useSummary, useUnread } from "@/api/queries";
import { useAuth } from "@/state/auth";
import { useNetwork } from "@/state/network";
import { todayCard } from "@/lib/today";

export default function ScheduleHome() {
  const router = useRouter();
  const auth = useAuth();
  const qc = useQueryClient();
  const { online } = useNetwork();
  const childId = auth.child?.id ?? null;
  const q = useSummary(childId);
  useChildNotFound(childId, q.error);
  const unread = useUnread(!!auth.token);
  const s = q.data;
  // Có dữ liệu + có mạng → nạp sẵn Điểm danh / Điểm số / Bài tập / Xin nghỉ (một lần cho mỗi con)
  useEffect(() => {
    if (childId && s && online) prefetchChild(qc, childId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [childId, !!s, online]);
  const today = useMemo(() => (s ? todayCard(s) : null), [s]);
  const refetch = () => q.refetch();
  return (
    <Screen
      header={<PageHeader page="sched" updatedAt={q.dataUpdatedAt} fetching={q.isFetching} onRefresh={refetch} />}
      bg={pages.sched.tint}
      refreshing={q.isFetching && !!s}
      onRefresh={refetch}
      top={<StaleBanner q={q} />}
      testID="home"
    >
      {!s && q.isPending ? <LoadingCards /> : null}
      {!s && q.error ? <ErrorState error={q.error} onRetry={refetch} retrying={q.isFetching} /> : null}
      {s && today ? (
        <>
          <TodayHero today={today}>
            {today.status === "ABSENT_UNEXCUSED" ? (
              <Button title="Báo lý do nghỉ cho thầy" kind="secondary" icon="chat" onPress={() => router.push(`/absence?day=${s.today}` as never)} testID="home-explain" />
            ) : null}
          </TodayHero>
          {s.pickup && s.pickup.day === s.today ? <PickupCard p={s.pickup} today={s.today} /> : null}
          <QuickActions firstName={s.child.firstName} canLeave={s.child.studentType !== "ONLINE"} unreadMessages={unread.data?.messages ?? 0} />
          <ScheduleSection schedule={s.schedule} today={s.today} firstName={s.child.firstName} />
        </>
      ) : null}
    </Screen>
  );
}
