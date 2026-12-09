/** Đi học (PLAN mục 8.3): lịch hằng tuần, chuyển tháng [‹ Tháng 11] [Tháng 12 ›], "Đi học 3 / 4 buổi", 4 ô đếm, từng buổi, lịch tháng mỗi ô là nút → bảng chi tiết ngày */
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Screen, T, Icon, Card, SectionTitle, Row, Divider, Button, Sheet, StatusBadge, STATUS_UI, colors, space, radius } from "@/ui";
import { ChildHeader } from "@/components/ChildHeader";
import { ErrorState, LoadingCards, StaleBanner, useChildNotFound } from "@/components/DataState";
import { useAttendance } from "@/api/queries";
import { useAuth } from "@/state/auth";
import { attendedText, buildCells, explainDay, leadingBlanks, type DayCell } from "@/lib/calendar";
import { fmtNextDay, fmtTime, fmtWeekdays } from "@/lib/format";
import { groupSchedule } from "@/lib/schedule";
import { WEEKDAY_SHORT, addMonths, formatMonth, formatWeekdayDM, vnMonth, type Weekday } from "@/shared/vn-date";

export default function Attendance() {
  const auth = useAuth();
  const childId = auth.child?.id ?? null;
  const params = useLocalSearchParams<{ day?: string }>();
  const [month, setMonth] = useState<string | null>(null);
  const q = useAttendance(childId, month);
  useChildNotFound(childId, q.error);
  const d = q.data;
  const [openDay, setOpenDay] = useState<string | null>(null);
  // Mở từ "Cần chú ý" với ?day= → chọn đúng tháng và mở bảng ngày (một lần cho mỗi giá trị)
  const [appliedDay, setAppliedDay] = useState<string | undefined>();
  if (params.day && params.day !== appliedDay) {
    setAppliedDay(params.day);
    setMonth(params.day.slice(0, 7));
    setOpenDay(params.day);
  }

  const cells = useMemo(() => (d ? buildCells(d) : []), [d]);
  const cell = cells.find((c) => c.day === openDay) ?? null;
  const currentMonth = d ? d.today.slice(0, 7) : vnMonth();
  const shown = d?.month ?? month ?? currentMonth;
  const canNext = shown < currentMonth;
  const online = auth.child?.studentType === "ONLINE";

  return (
    <Screen refreshing={q.isFetching && !!d} onRefresh={() => q.refetch()} top={<StaleBanner q={q} />} testID="attendance">
      <ChildHeader updatedAt={q.dataUpdatedAt} fetching={q.isFetching} onRefresh={() => q.refetch()} />
      {!d && q.isPending ? <LoadingCards /> : null}
      {!d && q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} retrying={q.isFetching} /> : null}
      {d ? (
        <>
          <Card testID="schedule-card">
            <SectionTitle title="Lịch học hằng tuần" />
            <ScheduleText schedule={d.schedule} today={d.today} />
          </Card>

          <View style={st.monthRow}>
            <Button title={formatMonth(addMonths(shown, -1)).replace("Tháng", "‹ Tháng").replace(/\/\d+$/, "")} kind="secondary" small onPress={() => setMonth(addMonths(shown, -1))} testID="prev-month" />
            <T v="title" center style={{ flex: 1 }} testID="month-title">
              {formatMonth(shown)}
            </T>
            <Button
              title={formatMonth(addMonths(shown, 1)).replace(/\/\d+$/, "") + " ›"}
              kind="secondary"
              small
              disabled={!canNext}
              onPress={() => setMonth(addMonths(shown, 1))}
              testID="next-month"
            />
          </View>

          {online ? (
            <Card>
              <T color={colors.muted}>{auth.child?.firstName} học online nên không có điểm danh tại lớp.</T>
            </Card>
          ) : (
            <Card>
              {d.days.length === 0 ? (
                <T color={colors.muted} testID="attendance-empty">
                  Tháng này chưa có buổi nào được điểm danh.
                </T>
              ) : (
                <>
                  <T v="title" testID="attended">
                    Đi học {attendedText(d.counts).attended} / {attendedText(d.counts).total} buổi
                  </T>
                  <View style={st.counts}>
                    {(["PRESENT", "LATE", "ABSENT_EXCUSED", "ABSENT_UNEXCUSED"] as const).map((s) => {
                      const u = STATUS_UI[s];
                      const n = s === "PRESENT" ? d.counts.present : s === "LATE" ? d.counts.late : s === "ABSENT_EXCUSED" ? d.counts.excused : d.counts.unexcused;
                      return (
                        <View key={s} style={[st.count, { backgroundColor: u.bg }]} accessibilityLabel={`${u.label}: ${n}`}>
                          <Icon name={u.icon} size={20} color={u.fg} />
                          <T v="tiny" bold color={u.fg} numberOfLines={1}>
                            {u.short}
                          </T>
                          <T v="title" color={u.fg}>
                            {n}
                          </T>
                        </View>
                      );
                    })}
                  </View>
                </>
              )}
            </Card>
          )}

          {!online && d.days.length > 0 ? (
            <Card>
              <SectionTitle title="Từng buổi" />
              {[...d.days]
                .sort((a, b) => b.day.localeCompare(a.day) || b.slot - a.slot)
                .map((r, i) => (
                  <View key={`${r.day}-${r.slot}`}>
                    {i > 0 ? <Divider /> : null}
                    <Row onPress={() => setOpenDay(r.day)} testID={`day-row-${r.day}`}>
                      <View style={st.dayLine}>
                        <View style={{ flex: 1 }}>
                          <T bold>{formatWeekdayDM(r.day)}</T>
                          {r.note ? <T v="small">Thầy ghi: {r.note}</T> : null}
                        </View>
                        <StatusBadge status={r.status} size="sm" />
                      </View>
                    </Row>
                  </View>
                ))}
            </Card>
          ) : null}

          {!online ? (
            <Card>
              <SectionTitle title="Lịch tháng" />
              <View style={st.grid} testID="calendar">
                {([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((w) => (
                  <T key={w} v="tiny" bold center style={st.cellHead}>
                    {WEEKDAY_SHORT[w]}
                  </T>
                ))}
                {Array.from({ length: leadingBlanks(shown) }).map((_, i) => (
                  <View key={`b${i}`} style={st.cell} />
                ))}
                {cells.map((c) => (
                  <CalendarCell key={c.day} cell={c} onPress={() => setOpenDay(c.day)} />
                ))}
              </View>
              <T v="small">
                Ngày trống <T v="small" bold>không phải</T> là nghỉ học. Bấm vào ngày để xem chi tiết.
              </T>
            </Card>
          ) : null}
        </>
      ) : null}

      <Sheet visible={!!cell} onClose={() => setOpenDay(null)}>
        {cell ? <DayDetail cell={cell} onClose={() => setOpenDay(null)} /> : null}
      </Sheet>
    </Screen>
  );
}

function ScheduleText({ schedule, today }: { schedule: NonNullable<ReturnType<typeof useAttendance>["data"]>["schedule"]; today: string }) {
  if (schedule.items.length === 0) return <T color={colors.muted}>Chưa có lịch học. Khi thầy xếp lịch, app sẽ hiện ở đây.</T>;
  const groups = groupSchedule(schedule.items);
  return (
    <View style={{ gap: 6 }}>
      {groups.map((g) => (
        <T key={`${g.startTime}-${g.endTime}-${g.mode}`}>
          <T bold>{fmtWeekdays(g.weekdays)}</T> · {g.startTime} đến {g.endTime} · {g.mode === "ONLINE" ? "học online" : "học tại lớp"}
        </T>
      ))}
      {schedule.next ? (
        <T bold color={colors.primary} testID="next-session">
          Buổi tới: {fmtNextDay(schedule.next.date, today)} lúc {schedule.next.startTime}
          {schedule.next.ongoing ? " (đang học)" : ""}
        </T>
      ) : null}
      {schedule.notice ? (
        <T v="small" bold color={colors.amber}>
          Thầy nhắn: {schedule.notice}
        </T>
      ) : null}
    </View>
  );
}

function CalendarCell({ cell, onPress }: { cell: DayCell; onPress: () => void }) {
  const u = cell.status ? STATUS_UI[cell.status] : null;
  const bg = u ? u.bg : cell.kind === "unmarked" ? colors.amberSoft : colors.card;
  const border = cell.kind === "future" && cell.sessions.length ? colors.primary : colors.line;
  const label = `${cell.num}: ${u ? u.label : explainDay(cell)}`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[st.cell, { backgroundColor: bg, borderColor: border }]} testID={`cal-${cell.day}`}>
      <T v="small" bold color={u ? u.fg : colors.text}>
        {cell.num}
      </T>
      {u ? <Icon name={u.icon} size={16} color={u.fg} /> : cell.kind === "future" && cell.sessions.length ? <View style={st.dotFuture} /> : null}
    </Pressable>
  );
}

function DayDetail({ cell, onClose }: { cell: DayCell; onClose: () => void }) {
  return (
    <View style={{ gap: space.md }} testID="day-detail">
      <T v="title">{formatWeekdayDM(cell.day)}</T>
      {cell.records.length ? (
        cell.records.map((r) => (
          <View key={r.slot} style={{ gap: 6 }}>
            <StatusBadge status={r.status} />
            {cell.sessions[r.slot - 1] ? <T v="small">Giờ học: {cell.sessions[r.slot - 1].startTime} đến {cell.sessions[r.slot - 1].endTime}</T> : null}
            <T v="small">Thầy điểm danh lúc {fmtTime(r.markedAt)}</T>
            {r.note ? <T>Thầy ghi: {r.note}</T> : null}
          </View>
        ))
      ) : (
        <>
          <T>{explainDay(cell)}</T>
          {cell.sessions.length ? <T v="small">Giờ học theo lịch: {cell.sessions.map((s) => `${s.startTime} đến ${s.endTime}`).join(", ")}</T> : null}
        </>
      )}
      <Button title="Đóng" kind="secondary" onPress={onClose} />
    </View>
  );
}

const st = StyleSheet.create({
  monthRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  counts: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  count: { flexGrow: 1, flexBasis: "22%", alignItems: "center", gap: 2, paddingVertical: 10, paddingHorizontal: 4, borderRadius: radius.md },
  dayLine: { flexDirection: "row", alignItems: "center", gap: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  cellHead: { width: "13.2%", color: colors.muted },
  cell: { width: "13.2%", aspectRatio: 0.9, borderRadius: 10, borderWidth: 1.5, borderColor: colors.line, alignItems: "center", justifyContent: "center", gap: 2, minHeight: 48 },
  dotFuture: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary },
});
