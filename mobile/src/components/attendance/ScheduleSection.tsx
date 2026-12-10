/** Phần lịch của trang Lịch học (giao diện 3.0): dải 7 thứ (ngày có buổi tô xanh đậm, hôm nay viền cam), dòng "Buổi tới", lớp nghỉ / học bù dạng tờ lịch. Lời thầy nhắn về lịch đã nằm ở thẻ Hôm nay ngay phía trên nên không lặp lại ở đây. */
import { memo, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { T, Icon, Card, SectionTitle, colors, pages, radius } from "@/ui";
import type { Schedule } from "@/shared/parent-api";
import { WEEKDAY_SHORT, formatWeekdayDM, weekdayOf, type Weekday } from "@/shared/vn-date";
import { fmtNextDay, fmtWeekdays } from "@/lib/format";
import { groupSchedule } from "@/lib/schedule";

const WEEK: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

export const ScheduleSection = memo(function ScheduleSection({ schedule, today, firstName }: { schedule: Schedule; today: string; firstName: string }) {
  const groups = useMemo(() => groupSchedule(schedule.items), [schedule.items]);
  const byDay = useMemo(() => {
    const m = new Map<Weekday, Schedule["items"]>();
    for (const it of schedule.items) m.set(it.weekday as Weekday, [...(m.get(it.weekday as Weekday) ?? []), it]);
    return m;
  }, [schedule.items]);
  const todayWd = weekdayOf(today);
  const upcoming = (schedule.overrides ?? []).filter((o) => o.day >= today).slice(0, 5);
  const next = schedule.next;
  return (
    <>
      <Card testID="schedule-card">
        <SectionTitle title="Lịch hằng tuần" icon="calendar" iconColor={P.fg} iconBg={P.soft} />
        {schedule.items.length === 0 ? (
          <T color={colors.muted}>Chưa có lịch học. Khi thầy xếp lịch, app sẽ hiện ở đây.</T>
        ) : (
          <>
            <View style={st.week} accessibilityLabel={groups.map((g) => `${fmtWeekdays(g.weekdays)} ${g.startTime} đến ${g.endTime}`).join(". ")}>
              {WEEK.map((w) => {
                const items = byDay.get(w) ?? [];
                const on = items.length > 0;
                const isToday = w === todayWd;
                return (
                  <View key={w} style={[st.dayRing, isToday && st.dayRingOn]}>
                    <View style={[st.day, on && st.dayOn]} testID={`week-${w}`} accessibilityState={{ selected: on }}>
                      <T v="tiny" bold color={on ? "#FFFFFF" : colors.faint} center style={{ fontSize: 14, lineHeight: 18 }}>
                        {WEEKDAY_SHORT[w]}
                      </T>
                      {on ? (
                        items.map((it) => (
                          <T key={it.startTime} v="tiny" bold color="#FFFFFF" center style={{ fontSize: 11.5, lineHeight: 14 }}>
                            {it.startTime}
                          </T>
                        ))
                      ) : (
                        <T v="tiny" color={colors.faint} center>
                          –
                        </T>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
            <View style={{ gap: 6 }}>
              {groups.map((g) => (
                <View key={`${g.startTime}-${g.endTime}-${g.mode}`} style={st.groupRow}>
                  <Icon name={g.mode === "ONLINE" ? "monitor" : "users"} size={20} color={colors.muted} />
                  <T style={{ flex: 1 }}>
                    <T bold>{fmtWeekdays(g.weekdays)}</T> · {g.startTime} đến {g.endTime} · {g.mode === "ONLINE" ? "học online" : "học tại lớp"}
                  </T>
                </View>
              ))}
            </View>
            {next ? (
              <View style={st.next} testID="next-session-card">
                <Icon name="clock" size={20} color={colors.primaryDark} />
                <T bold color={colors.primaryDark} style={{ flex: 1 }} testID="next-session">
                  {next.ongoing ? `Đang học: hôm nay, ${next.startTime} đến ${next.endTime}` : `Buổi tới: ${fmtNextDay(next.date, today)} lúc ${next.startTime}`}
                </T>
              </View>
            ) : null}
            <T v="tiny">Ô xanh đậm là ngày có buổi học. Ô viền cam là hôm nay.</T>
          </>
        )}
      </Card>
      <Card testID="overrides-card">
        <SectionTitle title="Lớp nghỉ · học bù sắp tới" icon="calendarOff" iconColor={colors.rose} iconBg={colors.roseSoft} />
        {upcoming.length === 0 ? (
          <T color={colors.muted}>Không có thay đổi lịch nào sắp tới. {firstName} học theo lịch hằng tuần.</T>
        ) : (
          upcoming.map((o) => {
            const off = o.kind === "CANCELLED";
            return (
              <View key={`${o.day}-${o.kind}`} style={[st.ov, { backgroundColor: off ? "#FEF2F2" : "#F0FDF4" }]} accessibilityLabel={`${off ? "Lớp nghỉ" : "Học bù"} ${formatWeekdayDM(o.day)}${o.note ? `, ${o.note}` : ""}`}>
                <View style={st.leaf}>
                  <View style={[st.leafTop, { backgroundColor: off ? "#DC2626" : "#16A34A" }]}>
                    <T v="tiny" bold color="#FFFFFF" center style={{ fontSize: 12, lineHeight: 16 }}>
                      {WEEKDAY_SHORT[weekdayOf(o.day)]}
                    </T>
                  </View>
                  <T bold center style={{ fontSize: 22, lineHeight: 30 }}>
                    {o.day.slice(8, 10)}
                  </T>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T bold color={off ? colors.red : colors.green} testID={`override-${o.day}`}>
                    {off ? "Lớp nghỉ" : "Học bù"}
                  </T>
                  <T v="small" bold color={colors.text}>
                    {formatWeekdayDM(o.day)}
                    {!off && o.startTime && o.endTime ? ` · ${o.startTime} đến ${o.endTime}` : ""}
                  </T>
                  {o.note ? <T v="tiny">{o.note}</T> : null}
                </View>
              </View>
            );
          })
        )}
      </Card>
    </>
  );
});

const P = pages.sched;
const st = StyleSheet.create({
  week: { flexDirection: "row", gap: 3 },
  dayRing: { flex: 1, borderRadius: 18, borderWidth: 2.5, borderColor: "transparent", padding: 1.5 },
  dayRingOn: { borderColor: "#F59E0B" },
  day: { minHeight: 60, borderRadius: 14, backgroundColor: colors.slateSoft, alignItems: "center", justifyContent: "center", paddingVertical: 6, gap: 2 },
  dayOn: { backgroundColor: P.fg },
  groupRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 },
  next: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#EFF6FF", borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10 },
  ov: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: radius.lg },
  leaf: { width: 54, borderRadius: 14, overflow: "hidden", backgroundColor: colors.card, borderWidth: 1, borderColor: "#E9EEF6" },
  leafTop: { paddingVertical: 2 },
});
