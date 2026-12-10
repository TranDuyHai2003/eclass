/** Đi học (PLAN mục 8.3): lịch hằng tuần, chuyển tháng [‹ Tháng 11] [Tháng 12 ›], "Đi học 3 / 4 buổi", 4 ô đếm, từng buổi, lịch tháng mỗi ô là nút → bảng chi tiết ngày */
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { Screen, T, Icon, Card, SectionTitle, Row, Divider, Button, Sheet, Dialog, StatusBadge, STATUS_UI, colors, space, radius } from "@/ui";
import { ChildHeader } from "@/components/ChildHeader";
import { ErrorState, LoadingCards, StaleBanner, useChildNotFound } from "@/components/DataState";
import { LeaveSheet } from "@/components/LeaveSheet";
import { AttendanceBarChart } from "@/components/Charts";
import { api } from "@/api/endpoints";
import { isApiError } from "@/api/client";
import { qk, useAttendance, useAttendanceHistory, useLeaves } from "@/api/queries";
import { useAuth } from "@/state/auth";
import { useFontScale } from "@/state/prefs";
import type { LeaveItem } from "@/shared/parent-api";
import { attendedText, buildCells, explainDay, leaveText, weekRows, type DayCell } from "@/lib/calendar";
import { fmtNextDay, fmtTime, fmtWeekdays } from "@/lib/format";
import { groupSchedule } from "@/lib/schedule";
import { WEEKDAY_SHORT, addMonths, formatMonth, formatWeekdayDM, vnMonth, type Weekday } from "@/shared/vn-date";

export default function Attendance() {
  const auth = useAuth();
  const childId = auth.child?.id ?? null;
  const params = useLocalSearchParams<{ day?: string; t?: string; leaves?: string }>();
  const [month, setMonth] = useState<string | null>(null);
  const q = useAttendance(childId, month);
  useChildNotFound(childId, q.error);
  const d = q.data;
  const [openDay, setOpenDay] = useState<string | null>(null);
  // Đợt 2: đơn xin nghỉ + biểu đồ 6 tháng
  const qc = useQueryClient();
  const lv = useLeaves(childId);
  const hist = useAttendanceHistory(childId);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [cancelLeave, setCancelLeave] = useState<LeaveItem | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelErr, setCancelErr] = useState<string | null>(null);
  const [justSent, setJustSent] = useState<string | null>(null);
  const [appliedLeaves, setAppliedLeaves] = useState<string | undefined>();
  const leavesKey = params.leaves ? `${params.leaves}|${params.t ?? ""}` : undefined;
  if (leavesKey && leavesKey !== appliedLeaves) {
    setAppliedLeaves(leavesKey);
    setLeaveOpen(false);
  }
  const doCancel = async () => {
    if (!cancelLeave || !childId) return;
    setCancelBusy(true);
    setCancelErr(null);
    try {
      await api.cancelLeave(childId, cancelLeave.id);
      qc.invalidateQueries({ queryKey: qk.leaves(childId) });
      qc.invalidateQueries({ queryKey: qk.attendance(childId, cancelLeave.day.slice(0, 7)) });
      qc.invalidateQueries({ queryKey: qk.summary(childId) });
      setCancelLeave(null);
    } catch (ex) {
      setCancelErr(isApiError(ex) ? ex.message : "Chưa rút được đơn. Hãy thử lại.");
    } finally {
      setCancelBusy(false);
    }
  };
  // Mở từ "Cần chú ý" với ?day= → chọn đúng tháng và mở bảng ngày (một lần cho mỗi giá trị)
  const [appliedDay, setAppliedDay] = useState<string | undefined>();
  const day = params.day;
  const dayKey = day ? `${day}|${params.t ?? ""}` : undefined;
  if (day && dayKey && dayKey !== appliedDay) {
    setAppliedDay(dayKey);
    setMonth(day.slice(0, 7));
    setOpenDay(day);
  }

  const cells = useMemo(() => (d ? buildCells({ ...d, leaves: [...(d.leaves ?? []), ...(lv.data?.items ?? [])] }) : []), [d, lv.data]);
  const cell = cells.find((c) => c.day === openDay) ?? null;
  const currentMonth = d ? d.today.slice(0, 7) : vnMonth();
  const shown = month ?? d?.month ?? currentMonth;
  const loadingMonth = q.isPlaceholderData || (!!d && d.month !== shown);
  const weeks = useMemo(() => (d ? weekRows(cells, d.month) : []), [cells, d]);
  const canNext = shown < currentMonth;
  const online = auth.child?.studentType === "ONLINE";
  const wide = useFontScale() > 1;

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

          {!online ? (
            <Card testID="leave-card">
              <SectionTitle title="Xin nghỉ cho con" />
              {justSent ? (
                <T bold color={colors.greenDark} testID="leave-sent">
                  Đã gửi đơn xin nghỉ {formatWeekdayDM(justSent)}. Thầy duyệt xong app sẽ báo.
                </T>
              ) : null}
              {(lv.data?.items ?? [])
                .filter((l) => l.status !== "CANCELLED" && (l.day >= d.today || l.status === "PENDING"))
                .slice(0, 4)
                .map((l) => (
                  <View key={l.id} style={st.leaveRow} testID={`leave-${l.id}`}>
                    <Icon name={l.status === "APPROVED" ? "circleCheck" : l.status === "REJECTED" ? "x" : "hourglass"} size={22} color={l.status === "APPROVED" ? colors.green : l.status === "REJECTED" ? colors.red : colors.amber} />
                    <View style={{ flex: 1 }}>
                      <T bold>{formatWeekdayDM(l.day)}</T>
                      <T v="small">{leaveText(l)}</T>
                    </View>
                    {l.status === "PENDING" ? <Button title="Rút đơn" kind="ghost" small onPress={() => setCancelLeave(l)} testID={`leave-cancel-${l.id}`} /> : null}
                  </View>
                ))}
              <Button title="Xin nghỉ cho con" kind="secondary" icon="calendarOff" onPress={() => setLeaveOpen(true)} testID="leave-open" />
            </Card>
          ) : null}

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
                        <View key={s} style={[st.count, { backgroundColor: u.bg, flexBasis: wide ? "46%" : "22%" }]} accessibilityLabel={`${u.label}: ${n}`}>
                          <Icon name={u.icon} size={20} color={u.fg} />
                          <T v="tiny" bold color={u.fg} numberOfLines={2} center>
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
              <View style={[st.grid, loadingMonth && { opacity: 0.5 }]} testID="calendar">
                <View style={st.week}>
                  {([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((w) => (
                    <T key={w} v="tiny" bold center style={st.cellHead}>
                      {WEEKDAY_SHORT[w]}
                    </T>
                  ))}
                </View>
                {weeks.map((week, wi) => (
                  <View key={wi} style={st.week}>
                    {week.map((c, i) => (c ? <CalendarCell key={c.day} cell={c} onPress={() => setOpenDay(c.day)} /> : <View key={`b${wi}-${i}`} style={st.cell} />))}
                  </View>
                ))}
              </View>
              <T v="small">
                Ngày trống <T v="small" bold>không phải</T> là nghỉ học. Ngày gạch là lớp nghỉ, ngày viền xanh lá là học bù. Bấm vào ngày để xem chi tiết.
              </T>
            </Card>
          ) : null}

          {!online && hist.data && hist.data.months.some((m) => m.markedCount > 0) ? (
            <Card testID="history-card">
              <SectionTitle title="6 tháng gần đây" />
              <AttendanceBarChart months={hist.data.months} firstName={auth.child?.firstName ?? "con"} />
            </Card>
          ) : null}
        </>
      ) : null}

      {childId && d ? (
        <LeaveSheet
          visible={leaveOpen}
          onClose={() => setLeaveOpen(false)}
          childId={childId}
          childFirstName={auth.child?.firstName ?? "con"}
          today={d.today}
          allowedDays={lv.data?.allowedDays ?? []}
          reasons={lv.data?.reasons ?? ["Con ốm", "Việc gia đình", "Lý do khác"]}
          onCreated={(l) => setJustSent(l.day)}
        />
      ) : null}
      <Dialog
        visible={!!cancelLeave}
        title={`Rút đơn xin nghỉ ${cancelLeave ? formatWeekdayDM(cancelLeave.day) : ""}?`}
        message="Thầy sẽ không thấy đơn này nữa. Bạn có thể gửi lại sau."
        confirmText="Rút đơn"
        danger
        busy={cancelBusy}
        onConfirm={doCancel}
        onCancel={() => {
          setCancelLeave(null);
          setCancelErr(null);
        }}
      >
        {cancelErr ? (
          <T v="small" bold color={colors.red}>
            {cancelErr}
          </T>
        ) : null}
      </Dialog>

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
      {(schedule.overrides ?? [])
        .filter((o) => o.day >= today)
        .slice(0, 3)
        .map((o) => (
          <T key={`${o.day}-${o.kind}`} v="small" bold color={o.kind === "CANCELLED" ? colors.red : colors.greenDark} testID={`override-${o.day}`}>
            {o.kind === "CANCELLED" ? `Lớp nghỉ ${formatWeekdayDM(o.day)}` : `Học bù ${formatWeekdayDM(o.day)} · ${o.startTime} đến ${o.endTime}`}
            {o.note ? ` (${o.note})` : ""}
          </T>
        ))}
    </View>
  );
}

function CalendarCell({ cell, onPress }: { cell: DayCell; onPress: () => void }) {
  const u = cell.status ? STATUS_UI[cell.status] : null;
  const extra = !u && cell.sessions.some((s) => s.extra);
  const bg = u ? u.bg : cell.kind === "unmarked" ? colors.amberSoft : cell.kind === "cancelled" ? colors.redSoft : colors.card;
  const border = extra ? colors.green : cell.kind === "future" && cell.sessions.length ? colors.primary : colors.line;
  const label = `${cell.num}: ${u ? u.label : explainDay(cell)}${cell.leave ? `. ${leaveText(cell.leave)}` : ""}`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[st.cell, { backgroundColor: bg, borderColor: border }]} testID={`cal-${cell.day}`}>
      <T v="small" bold color={u ? u.fg : cell.kind === "cancelled" ? colors.red : colors.text} style={cell.kind === "cancelled" ? { textDecorationLine: "line-through" } : undefined}>
        {cell.num}
      </T>
      {u ? <Icon name={u.icon} size={16} color={u.fg} /> : cell.leave && cell.leave.status !== "REJECTED" ? <Icon name="calendarOff" size={14} color={cell.leave.status === "APPROVED" ? colors.green : colors.amber} /> : cell.kind === "future" && cell.sessions.length ? <View style={[st.dotFuture, extra && { backgroundColor: colors.green }]} /> : null}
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
          {cell.sessions.length ? <T v="small">Giờ học theo lịch: {cell.sessions.map((s) => `${s.startTime} đến ${s.endTime}${s.extra ? " (học bù)" : ""}`).join(", ")}</T> : null}
        </>
      )}
      {cell.leave ? (
        <T bold color={cell.leave.status === "APPROVED" ? colors.greenDark : cell.leave.status === "REJECTED" ? colors.red : colors.amber} testID="day-leave">
          {leaveText(cell.leave)}
        </T>
      ) : null}
      <Button title="Đóng" kind="secondary" onPress={onClose} />
    </View>
  );
}

const st = StyleSheet.create({
  monthRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  counts: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  count: { flexGrow: 1, alignItems: "center", gap: 2, paddingVertical: 10, paddingHorizontal: 4, borderRadius: radius.md },
  dayLine: { flexDirection: "row", alignItems: "center", gap: 10 },
  leaveRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 },
  grid: { gap: 4 },
  week: { flexDirection: "row", gap: 4 },
  cellHead: { flex: 1, color: colors.muted },
  cell: { flex: 1, aspectRatio: 0.9, borderRadius: 10, borderWidth: 1.5, borderColor: colors.line, alignItems: "center", justifyContent: "center", gap: 2, minHeight: 48 },
  dotFuture: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary },
});
