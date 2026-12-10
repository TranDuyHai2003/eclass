/** Trang chính (PLAN mục 8.3): câu Hôm nay · Cần chú ý · Bài đã chấm gần đây · Đi học tháng này · Mọi thay đổi gần đây · Gọi thầy */
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Screen, T, Icon, Card, SectionTitle, Row, Divider, Button, CallTeacher, StatusBadge, STATUS_UI, colors, space, radius } from "@/ui";
import { ChildHeader } from "@/components/ChildHeader";
import { AttentionList } from "@/components/AttentionList";
import { ErrorState, LoadingCards, StaleBanner, useChildNotFound } from "@/components/DataState";
import { WorkRow } from "@/components/WorkRow";
import { PickupCard } from "@/components/PickupCard";
import { summaryLines, type SummaryLine } from "@/lib/summary-lines";
import { useSummary } from "@/api/queries";
import { useAuth } from "@/state/auth";
import { useFontScale } from "@/state/prefs";
import { todayCard, type TodayTone } from "@/lib/today";
import { fmtScore } from "@/lib/format";
import { fromGrade, fromHomework } from "@/lib/work";
import { attendedText } from "@/lib/calendar";
import { formatDMY, formatMonth } from "@/shared/vn-date";
import { FEE_UI, fmtVnd } from "../fees";

const LINE_FG: Record<SummaryLine["tone"], string> = { green: colors.greenDark, amber: colors.amber, red: colors.red, muted: colors.muted };
const TONE_BG: Record<TodayTone, { bg: string; fg: string }> = {
  green: { bg: colors.greenSoft, fg: colors.greenDark },
  amber: { bg: colors.amberSoft, fg: colors.amber },
  blue: { bg: colors.primarySoft, fg: colors.primaryDark },
  red: { bg: colors.redSoft, fg: colors.red },
  muted: { bg: colors.slateSoft, fg: colors.muted },
};

export default function Home() {
  const router = useRouter();
  const auth = useAuth();
  const childId = auth.child?.id ?? null;
  const q = useSummary(childId);
  useChildNotFound(childId, q.error);
  const s = q.data;
  const done = s
    ? [...s.grades.latest.map(fromGrade), ...s.homework.latest.map(fromHomework)]
        .filter((w) => w.group === "done")
        .sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""))
        .slice(0, 3)
    : [];
  const today = s ? todayCard(s) : null;
  const tone = today ? TONE_BG[today.tone] : null;

  return (
    <Screen refreshing={q.isFetching && !!s} onRefresh={() => q.refetch()} top={<StaleBanner q={q} />} testID="home">
      <ChildHeader updatedAt={q.dataUpdatedAt} fetching={q.isFetching} onRefresh={() => q.refetch()} />
      {!s && q.isPending ? <LoadingCards /> : null}
      {!s && q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} retrying={q.isFetching} /> : null}
      {s && today && tone ? (
        <>
          <View style={[st.today, { backgroundColor: tone.bg }]} testID="today-card" accessibilityLabel={`${today.heading}. ${today.title}`}>
            <View style={st.todayHead}>
              {today.status ? <Icon name={STATUS_UI[today.status].icon} size={22} color={tone.fg} /> : <Icon name="calendar" size={22} color={tone.fg} />}
              <T v="label" color={tone.fg}>
                {today.heading.toUpperCase()}
              </T>
            </View>
            <T v="title" color={tone.fg}>
              {today.title}
            </T>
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

          <Card testID="home-lines">
            {summaryLines(s).map((l, i) => (
              <View key={l.key}>
                {i > 0 ? <Divider /> : null}
                <Row onPress={() => router.push(l.href as never)} testID={`home-line-${l.key}`}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T v="label">{l.label.toUpperCase()}</T>
                    <T bold color={LINE_FG[l.tone]}>
                      {l.value}
                    </T>
                  </View>
                  <Icon name="chevronRight" size={22} color={colors.faint} />
                </Row>
              </View>
            ))}
          </Card>

          <Card>
            <SectionTitle title="Cần chú ý" />
            <AttentionList items={s.attention} />
          </Card>

          {s.announcement ? (
            <Card style={!s.announcement.read ? { borderColor: colors.primary } : undefined} testID="home-announcement">
              <SectionTitle title={s.announcement.read ? "Thông báo chung" : "Thông báo mới của thầy"} action="Xem hết" onAction={() => router.push("/announcements")} />
              <Row onPress={() => router.push(`/announcements?open=${encodeURIComponent(s.announcement!.id)}` as never)}>
                <View style={st.lineRow}>
                  <Icon name="megaphone" size={24} color={colors.primary} />
                  <View style={{ flex: 1 }}>
                    <T bold>{s.announcement.title}</T>
                    <T v="small" numberOfLines={2}>
                      {s.announcement.body}
                    </T>
                  </View>
                </View>
              </Row>
            </Card>
          ) : null}

          {s.remark ? (
            <Card testID="home-remark">
              <SectionTitle title={`Thầy nhận xét ${formatMonth(s.remark.period).toLowerCase()}`} action="Các tháng trước" onAction={() => router.push("/remarks")} />
              <View style={st.lineRow}>
                <Icon name="star" size={24} color={colors.amber} />
                <T style={{ flex: 1 }} numberOfLines={6}>
                  {s.remark.content}
                </T>
              </View>
            </Card>
          ) : null}

          <Card>
            <SectionTitle title="Bài đã chấm gần đây" action="Xem hết" onAction={() => router.push("/work")} />
            {s.grades.latest.length === 0 && s.homework.latest.length === 0 ? (
              <T color={colors.muted}>Con chưa có bài nào. Khi thầy giao bài, bài sẽ hiện ở đây.</T>
            ) : (
              <>
                {done.map((w, i) => (
                  <View key={w.key}>
                    {i > 0 ? <Divider /> : null}
                    <WorkRow item={w} serverTime={s.serverTime} onPress={() => router.push((w.kind === "test" ? `/test/${w.id}` : `/homework/${w.id}`) as never)} />
                  </View>
                ))}
                {done.length === 0 ? <T color={colors.muted}>Chưa có bài nào được chấm.</T> : null}
                <Divider />
                <View style={st.avgRow}>
                  <T>Điểm trung bình (bài trên web)</T>
                  <T v="title" testID="home-average">
                    {s.grades.average == null ? "—" : fmtScore(s.grades.average)}
                  </T>
                </View>
                {s.grades.pendingCount > 0 ? <T v="small">{s.grades.pendingCount} bài đang chờ thầy chấm.</T> : null}
              </>
            )}
          </Card>

          <Card>
            <SectionTitle title={`Đi học ${s.attendance ? formatMonth(s.attendance.month).toLowerCase() : "tháng này"}`} action="Xem hết" onAction={() => router.push("/attendance")} />
            {!s.attendance ? (
              <T color={colors.muted}>{s.child.firstName} học online nên không có điểm danh tại lớp.</T>
            ) : s.attendance.markedCount === 0 ? (
              <T color={colors.muted}>Tháng này chưa có buổi nào được điểm danh.</T>
            ) : (
              <>
                <T v="title" testID="home-attended">
                  Đi học {attendedText(s.attendance.counts).attended} / {attendedText(s.attendance.counts).total} buổi
                </T>
                <View style={st.counts}>
                  <Count status="PRESENT" n={s.attendance.counts.present} />
                  <Count status="LATE" n={s.attendance.counts.late} />
                  <Count status="ABSENT_EXCUSED" n={s.attendance.counts.excused} />
                  <Count status="ABSENT_UNEXCUSED" n={s.attendance.counts.unexcused} />
                </View>
                {s.attendance.last ? (
                  <Row onPress={() => router.push(`/attendance?day=${s.attendance!.last!.day}` as never)}>
                    <T v="small">Buổi gần nhất</T>
                    <StatusBadge status={s.attendance.last.status} size="sm" />
                  </Row>
                ) : null}
              </>
            )}
          </Card>

          {s.fee && s.child.canViewBilling !== false ? (
            <Card testID="home-fee">
              <SectionTitle title={`Học phí ${formatMonth(s.fee.month).toLowerCase()}`} action="Chi tiết" onAction={() => router.push("/fees")} />
              <Row onPress={() => router.push("/fees")}>
                <View style={st.lineRow}>
                  <Icon name={FEE_UI[s.fee.status].icon} size={24} color={FEE_UI[s.fee.status].fg} />
                  <View style={{ flex: 1 }}>
                    <T bold>
                      {fmtVnd(s.fee.amount)} · {FEE_UI[s.fee.status].label}
                    </T>
                    {s.fee.status !== "paid" && s.fee.dueDay ? <T v="small">Hạn đóng {formatDMY(s.fee.dueDay)} · bấm để xem cách chuyển khoản</T> : null}
                  </View>
                </View>
              </Row>
            </Card>
          ) : null}

          <Button title="Xem mọi thay đổi gần đây" kind="secondary" onPress={() => router.push("/activity")} testID="see-activity" />
          <View style={{ gap: space.sm }}>
            <T center>Có thắc mắc về việc học?</T>
            <CallTeacher />
          </View>
        </>
      ) : null}
    </Screen>
  );
}

function Count({ status, n }: { status: keyof typeof STATUS_UI; n: number }) {
  const u = STATUS_UI[status];
  const wide = useFontScale() > 1;
  return (
    <View style={[st.count, { backgroundColor: u.bg, flexBasis: wide ? "46%" : "22%" }]} accessibilityLabel={`${u.label}: ${n}`}>
      <Icon name={u.icon} size={18} color={u.fg} />
      <T v="tiny" bold color={u.fg} numberOfLines={2} center>
        {u.short}
      </T>
      <T bold color={u.fg}>
        {n}
      </T>
    </View>
  );
}

const st = StyleSheet.create({
  today: { borderRadius: radius.lg, padding: space.lg, gap: 6 },
  todayHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  avgRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  lineRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  counts: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  count: { flexGrow: 1, alignItems: "center", gap: 2, paddingVertical: 8, paddingHorizontal: 4, borderRadius: radius.md },
});
