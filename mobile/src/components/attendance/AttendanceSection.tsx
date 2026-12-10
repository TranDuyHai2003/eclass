/** Mục "Điểm danh" (PLAN mục 8.3): chuyển tháng, "Đi học 3 / 4 buổi" + 4 ô đếm, lịch tháng mỗi ô là nút, từng buổi, 6 tháng gần đây */
import { memo, useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { T, Icon, Card, SectionTitle, Row, Divider, Button, StatusBadge, STATUS_UI, colors, pages, radius } from "@/ui";
import { AttendanceBarChart } from "@/components/Charts";
import { useFontScale } from "@/state/prefs";
import type { AttendanceHistory, AttendanceMonth } from "@/shared/parent-api";
import { attendedText, explainDay, leaveText, weekRows, type DayCell } from "@/lib/calendar";
import { WEEKDAY_SHORT, addMonths, formatMonth, formatWeekdayDM, type Weekday } from "@/shared/vn-date";

const COUNT_KEYS = ["PRESENT", "LATE", "ABSENT_EXCUSED", "ABSENT_UNEXCUSED"] as const;

export const AttendanceSection = memo(function AttendanceSection({
  d,
  cells,
  shown,
  canNext,
  loadingMonth,
  onMonth,
  onOpenDay,
  history,
  firstName,
}: {
  d: AttendanceMonth;
  cells: DayCell[];
  shown: string;
  canNext: boolean;
  loadingMonth: boolean;
  onMonth: (m: string) => void;
  onOpenDay: (day: string) => void;
  history: AttendanceHistory | undefined;
  firstName: string;
}) {
  const wide = useFontScale() > 1;
  const weeks = useMemo(() => weekRows(cells, d.month), [cells, d.month]);
  const att = attendedText(d.counts);
  const days = useMemo(() => [...d.days].sort((a, b) => b.day.localeCompare(a.day) || b.slot - a.slot), [d.days]);
  return (
    <>
      <View style={st.monthRow}>
        <Button title={formatMonth(addMonths(shown, -1)).replace("Tháng", "‹ Tháng").replace(/\/\d+$/, "")} kind="secondary" small onPress={() => onMonth(addMonths(shown, -1))} testID="prev-month" />
        <T v="title" center style={{ flex: 1 }} testID="month-title">
          {formatMonth(shown)}
        </T>
        <Button title={formatMonth(addMonths(shown, 1)).replace(/\/\d+$/, "") + " ›"} kind="secondary" small disabled={!canNext} onPress={() => onMonth(addMonths(shown, 1))} testID="next-month" />
      </View>

      <Card>
        {d.days.length === 0 ? (
          <T color={colors.muted} testID="attendance-empty">
            Tháng này chưa có buổi nào được điểm danh.
          </T>
        ) : (
          <>
            <View style={st.attRow}>
              <View style={st.ring}>
                <T v="title" color={colors.greenDark}>
                  {att.attended}
                </T>
                <T v="tiny" color={colors.greenDark}>
                  /{att.total}
                </T>
              </View>
              <View style={{ flex: 1 }}>
                <T v="title" testID="attended">
                  Đi học {att.attended} / {att.total} buổi
                </T>
                <T v="small">{d.counts.unexcused ? `${d.counts.unexcused} buổi nghỉ không phép, hãy xem lại.` : d.counts.late ? `${d.counts.late} buổi đi muộn.` : "Đi học đầy đủ, rất tốt."}</T>
              </View>
            </View>
            <View style={st.counts}>
              {COUNT_KEYS.map((s) => {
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

      <Card>
        <SectionTitle title="Lịch tháng" icon="calendar" iconColor={pages.att.fg} iconBg={pages.att.soft} />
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
              {week.map((c, i) => (c ? <CalendarCell key={c.day} cell={c} onPress={onOpenDay} /> : <View key={`b${wi}-${i}`} style={st.cell} />))}
            </View>
          ))}
        </View>
        <View style={st.legend}>
          <Legend bg={colors.greenSoft} label="Có đi học" />
          <Legend bg={colors.amberSoft} label="Đi muộn / chưa điểm danh" />
          <Legend bg={colors.redSoft} label="Nghỉ" />
          <Legend bg={colors.card} border={colors.primary} label="Buổi sắp tới" />
        </View>
        <T v="small">
          Ngày trống <T v="small" bold>không phải</T> là nghỉ học. Bấm vào ngày để xem chi tiết.
        </T>
      </Card>

      {days.length > 0 ? (
        <Card>
          <SectionTitle title="Từng buổi trong tháng" icon="calendarCheck" iconColor={pages.att.fg} iconBg={pages.att.soft} />
          {days.map((r, i) => (
            <View key={`${r.day}-${r.slot}`}>
              {i > 0 ? <Divider /> : null}
              <Row onPress={() => onOpenDay(r.day)} testID={`day-row-${r.day}`}>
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

      {history && history.months.some((m) => m.markedCount > 0) ? (
        <Card testID="history-card">
          <SectionTitle title="6 tháng gần đây" icon="bars" iconColor={pages.att.fg} iconBg={pages.att.soft} />
          <AttendanceBarChart months={history.months} firstName={firstName} />
        </Card>
      ) : null}
    </>
  );
});

function Legend({ bg, border, label }: { bg: string; border?: string; label: string }) {
  return (
    <View style={st.legendItem}>
      <View style={[st.legendDot, { backgroundColor: bg, borderColor: border ?? bg }]} />
      <T v="tiny">{label}</T>
    </View>
  );
}

const CalendarCell = memo(function CalendarCell({ cell, onPress }: { cell: DayCell; onPress: (day: string) => void }) {
  const u = cell.status ? STATUS_UI[cell.status] : null;
  const extra = !u && cell.sessions.some((s) => s.extra);
  const bg = u ? u.bg : cell.kind === "unmarked" ? colors.amberSoft : cell.kind === "cancelled" ? colors.redSoft : colors.card;
  const border = extra ? colors.green : cell.kind === "future" && cell.sessions.length ? colors.primary : colors.line;
  const label = `${cell.num}: ${u ? u.label : explainDay(cell)}${cell.leave ? `. ${leaveText(cell.leave)}` : ""}`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => onPress(cell.day)} style={[st.cell, { backgroundColor: bg, borderColor: border }]} testID={`cal-${cell.day}`}>
      <T v="small" bold color={u ? u.fg : cell.kind === "cancelled" ? colors.red : colors.text} style={cell.kind === "cancelled" ? { textDecorationLine: "line-through" } : undefined}>
        {cell.num}
      </T>
      {u ? (
        <Icon name={u.icon} size={16} color={u.fg} />
      ) : cell.leave && cell.leave.status !== "REJECTED" ? (
        <Icon name="calendarOff" size={14} color={cell.leave.status === "APPROVED" ? colors.green : colors.amber} />
      ) : cell.kind === "future" && cell.sessions.length ? (
        <View style={[st.dotFuture, extra && { backgroundColor: colors.green }]} />
      ) : null}
    </Pressable>
  );
});

const st = StyleSheet.create({
  monthRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  attRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  ring: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.greenSoft, alignItems: "center", justifyContent: "center", flexDirection: "row" },
  counts: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  count: { flexGrow: 1, alignItems: "center", gap: 2, paddingVertical: 10, paddingHorizontal: 4, borderRadius: radius.md },
  dayLine: { flexDirection: "row", alignItems: "center", gap: 10 },
  grid: { gap: 4 },
  week: { flexDirection: "row", gap: 4 },
  cellHead: { flex: 1, color: colors.muted },
  cell: { flex: 1, aspectRatio: 0.9, borderRadius: 10, borderWidth: 1.5, borderColor: colors.line, alignItems: "center", justifyContent: "center", gap: 2, minHeight: 48 },
  dotFuture: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  legendDot: { width: 14, height: 14, borderRadius: 4, borderWidth: 1.5 },
});
