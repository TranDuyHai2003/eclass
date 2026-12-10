/**
 * Trang chính (PLAN mục 8.3 + PLAN-ui2 mục 1): lời chào + câu Hôm nay · lưới 6 ô mục (mỗi mục một chỗ, mỗi ô một dòng tóm tắt)
 * · Lớp về muộn · Cần chú ý · Thông báo mới · Nhận xét · Mới chấm gần đây · Mọi thay đổi · Gọi thầy.
 * Tải xong thì nạp sẵn dữ liệu các tab khác (prefetchChild).
 */
import { useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { Screen, T, Icon, Card, SectionTitle, Row, Divider, Button, CallTeacher, STATUS_UI, Tile, TileGrid, colors, space, radius } from "@/ui";
import { ChildHeader } from "@/components/ChildHeader";
import { AttentionList } from "@/components/AttentionList";
import { ErrorState, LoadingCards, StaleBanner, useChildNotFound } from "@/components/DataState";
import { WorkRow } from "@/components/WorkRow";
import { PickupCard } from "@/components/PickupCard";
import { homeTiles } from "@/lib/summary-lines";
import { prefetchChild, useSummary } from "@/api/queries";
import { useAuth } from "@/state/auth";
import { useNetwork } from "@/state/network";
import { todayCard, type TodayTone } from "@/lib/today";
import { fromGrade, fromHomework } from "@/lib/work";
import { formatMonth } from "@/shared/vn-date";

const TONE_BG: Record<TodayTone, { bg: string; fg: string; border: string }> = {
  green: { bg: colors.greenSoft, fg: colors.greenDark, border: "#BBF7D0" },
  amber: { bg: colors.amberSoft, fg: colors.amber, border: colors.amberLine },
  blue: { bg: colors.primarySoft, fg: colors.primaryDark, border: "#BFDBFE" },
  red: { bg: colors.redSoft, fg: colors.red, border: "#FECACA" },
  muted: { bg: colors.card, fg: colors.muted, border: colors.border },
};

/** Đường dẫn có ?tab= thêm &t= để bấm lại cùng ô vẫn nhảy đúng mục (màn tab giữ tham số cũ) */
export const openHref = (href: string) => (href.includes("?tab=") ? `${href}&t=${Date.now()}` : href);

export default function Home() {
  const router = useRouter();
  const auth = useAuth();
  const qc = useQueryClient();
  const { online } = useNetwork();
  const childId = auth.child?.id ?? null;
  const q = useSummary(childId);
  useChildNotFound(childId, q.error);
  const s = q.data;
  // Có dữ liệu + có mạng → nạp sẵn các tab khác (một lần cho mỗi con)
  useEffect(() => {
    if (childId && s && online) prefetchChild(qc, childId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [childId, !!s, online]);
  const done = useMemo(
    () =>
      s
        ? [...s.grades.latest.map(fromGrade), ...s.homework.latest.map(fromHomework)]
            .filter((w) => w.group === "done")
            .sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""))
            .slice(0, 3)
        : [],
    [s],
  );
  const tiles = useMemo(() => (s ? homeTiles(s) : []), [s]);
  const today = s ? todayCard(s) : null;
  const tone = today ? TONE_BG[today.tone] : null;

  return (
    <Screen refreshing={q.isFetching && !!s} onRefresh={() => q.refetch()} top={<StaleBanner q={q} />} testID="home">
      <ChildHeader greet updatedAt={q.dataUpdatedAt} fetching={q.isFetching} onRefresh={() => q.refetch()} />
      {!s && q.isPending ? <LoadingCards /> : null}
      {!s && q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} retrying={q.isFetching} /> : null}
      {s && today && tone ? (
        <>
          <View style={[st.today, { backgroundColor: tone.bg, borderColor: tone.border }]} testID="today-card" accessibilityLabel={`${today.heading}. ${today.title}`}>
            <View style={st.todayHead}>
              <View style={[st.todayIcon, { backgroundColor: colors.card }]}>
                <Icon name={today.status ? STATUS_UI[today.status].icon : "calendar"} size={24} color={tone.fg} />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T v="small" bold color={tone.fg}>
                  {today.heading}
                </T>
                <T v="title" color={tone.fg}>
                  {today.title}
                </T>
              </View>
            </View>
            {today.sub ? <T color={tone.fg}>{today.sub}</T> : null}
            {today.notice ? (
              <T v="small" bold color={tone.fg}>
                Thầy nhắn: {today.notice}
              </T>
            ) : null}
            {today.status === "ABSENT_UNEXCUSED" ? (
              <Button title="Báo lý do nghỉ cho thầy" kind="secondary" icon="chat" onPress={() => router.push(`/absence?day=${s.today}` as never)} testID="home-explain" />
            ) : null}
          </View>

          {s.pickup && s.pickup.day === s.today ? <PickupCard p={s.pickup} today={s.today} /> : null}

          <TileGrid testID="home-tiles">
            {tiles.map((t) => (
              <Tile key={t.key} title={t.title} sub={t.sub} tone={t.tone} icon={t.icon} color={t.color} bg={t.bg} alert={t.alert} onPress={() => router.push(openHref(t.href) as never)} testID={`home-tile-${t.key}`} />
            ))}
          </TileGrid>

          <Card>
            <SectionTitle title="Cần chú ý" icon="warning" iconColor={s.attention.length ? colors.red : colors.green} />
            <AttentionList items={s.attention} />
          </Card>

          {s.announcement && !s.announcement.read ? (
            <Card style={{ borderColor: "#FDA4AF" }} testID="home-announcement">
              <SectionTitle title="Thông báo mới của thầy" icon="megaphone" iconColor={colors.rose} action="Xem hết" onAction={() => router.push("/announcements")} />
              <Row onPress={() => router.push(`/announcements?open=${encodeURIComponent(s.announcement!.id)}` as never)}>
                <T bold>{s.announcement.title}</T>
                <T v="small" numberOfLines={2}>
                  {s.announcement.body}
                </T>
              </Row>
            </Card>
          ) : null}

          {s.remark ? (
            <Card testID="home-remark">
              <SectionTitle title={`Thầy nhận xét ${formatMonth(s.remark.period).toLowerCase()}`} icon="star" iconColor={colors.amber} action="Các tháng trước" onAction={() => router.push("/remarks")} />
              <T numberOfLines={6}>{s.remark.content}</T>
            </Card>
          ) : null}

          <Card>
            <SectionTitle title="Mới chấm gần đây" icon="circleCheck" iconColor={colors.green} action="Điểm số" onAction={() => router.push("/work?tab=grades" as never)} />
            {s.grades.latest.length === 0 && s.homework.latest.length === 0 ? (
              <T color={colors.muted}>Con chưa có bài nào. Khi thầy giao bài, bài sẽ hiện ở đây.</T>
            ) : done.length === 0 ? (
              <T color={colors.muted}>Chưa có bài nào được chấm.{s.grades.pendingCount > 0 ? ` ${s.grades.pendingCount} bài đang chờ thầy chấm.` : ""}</T>
            ) : (
              done.map((w, i) => (
                <View key={w.key}>
                  {i > 0 ? <Divider /> : null}
                  <WorkRow item={w} serverTime={s.serverTime} onPress={() => router.push((w.kind === "test" ? `/test/${w.id}` : `/homework/${w.id}`) as never)} />
                </View>
              ))
            )}
          </Card>

          <Row onPress={() => router.push("/activity")} icon="activity" iconColor={colors.sky} iconBg={colors.skySoft} style={st.activity} testID="see-activity">
            <T bold>Mọi thay đổi gần đây</T>
            <T v="small">Điểm danh, nộp bài, có điểm trong 30 ngày</T>
          </Row>
          <View style={{ gap: space.sm, marginTop: space.sm }}>
            <T center color={colors.muted}>
              Có thắc mắc về việc học?
            </T>
            <CallTeacher />
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const st = StyleSheet.create({
  today: { borderRadius: radius.xl, borderWidth: 1, padding: space.lg, gap: 10 },
  todayHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  todayIcon: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  activity: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14 },
});
