/** Mục "Lịch học" (PLAN-ui2): dải 7 thứ trong tuần tô ngày có buổi, buổi tới nổi bật, lớp nghỉ / học bù sắp tới, lời thầy nhắn */
import { memo, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { T, Icon, Card, SectionTitle, Divider, colors, radius } from "@/ui";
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
      {next ? (
        <View style={[st.next, next.ongoing && st.nextOn]} testID="next-session-card">
          <View style={st.nextIcon}>
            <Icon name="clock" size={26} color={colors.primary} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T v="small" bold color={colors.primaryDark}>
              {next.ongoing ? "Đang học" : "Buổi tới"}
            </T>
            <T v="title" color={colors.primaryDark} testID="next-session">
              {next.ongoing ? `Hôm nay, ${next.startTime} đến ${next.endTime}` : `${fmtNextDay(next.date, today)} lúc ${next.startTime}`}
            </T>
            <T v="small" color={colors.primaryDark}>
              {next.startTime} đến {next.endTime} · {next.mode === "ONLINE" ? "học online" : "học tại lớp"}
            </T>
          </View>
        </View>
      ) : null}
      <Card testID="schedule-card">
        <SectionTitle title="Lịch hằng tuần" icon="calendar" iconColor={colors.sky} />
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
                  <View key={w} style={[st.day, on && st.dayOn, isToday && st.dayToday]} testID={`week-${w}`}>
                    <T v="tiny" bold color={on ? colors.primaryDark : colors.faint} center>
                      {WEEKDAY_SHORT[w]}
                    </T>
                    {on ? (
                      items.map((it) => (
                        <T key={it.startTime} v="tiny" bold color={colors.primaryDark} center style={{ fontSize: 12, lineHeight: 15 }}>
                          {it.startTime}
                        </T>
                      ))
                    ) : (
                      <T v="tiny" color={colors.faint} center>
                        –
                      </T>
                    )}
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
          </>
        )}
        {schedule.notice ? (
          <>
            <Divider />
            <View style={st.notice}>
              <Icon name="megaphone" size={20} color={colors.amber} />
              <T v="small" bold color={colors.amber} style={{ flex: 1 }}>
                Thầy nhắn: {schedule.notice}
              </T>
            </View>
          </>
        ) : null}
      </Card>
      <Card testID="overrides-card">
        <SectionTitle title="Lớp nghỉ · học bù sắp tới" icon="calendarOff" iconColor={colors.rose} />
        {upcoming.length === 0 ? (
          <T color={colors.muted}>Không có thay đổi lịch nào sắp tới. {firstName} học theo lịch hằng tuần.</T>
        ) : (
          upcoming.map((o, i) => (
            <View key={`${o.day}-${o.kind}`}>
              {i > 0 ? <Divider /> : null}
              <View style={st.groupRow}>
                <View style={[st.ovIcon, { backgroundColor: o.kind === "CANCELLED" ? colors.redSoft : colors.greenSoft }]}>
                  <Icon name={o.kind === "CANCELLED" ? "x" : "plus"} size={20} color={o.kind === "CANCELLED" ? colors.red : colors.greenDark} />
                </View>
                <View style={{ flex: 1 }}>
                  <T bold color={o.kind === "CANCELLED" ? colors.red : colors.greenDark} testID={`override-${o.day}`}>
                    {o.kind === "CANCELLED" ? `Lớp nghỉ ${formatWeekdayDM(o.day)}` : `Học bù ${formatWeekdayDM(o.day)} · ${o.startTime} đến ${o.endTime}`}
                    {o.note ? ` (${o.note})` : ""}
                  </T>
                </View>
              </View>
            </View>
          ))
        )}
      </Card>
    </>
  );
});

const st = StyleSheet.create({
  next: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.primarySoft, borderRadius: radius.xl, padding: 16, borderWidth: 1, borderColor: "#BFDBFE" },
  nextOn: { backgroundColor: colors.greenSoft, borderColor: "#BBF7D0" },
  nextIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  week: { flexDirection: "row", gap: 4 },
  day: { flex: 1, minHeight: 56, borderRadius: radius.sm, backgroundColor: colors.slateSoft, alignItems: "center", justifyContent: "center", paddingVertical: 6, gap: 2, borderWidth: 1.5, borderColor: "transparent" },
  dayOn: { backgroundColor: colors.primarySoft },
  dayToday: { borderColor: colors.primary },
  groupRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 },
  notice: { flexDirection: "row", alignItems: "center", gap: 8 },
  ovIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
});
