/** Thẻ "Hôm nay" ở đầu trang Lịch học (giao diện 3.0): nhãn ngày + đếm ngược, giờ học chữ lớn, một câu tình trạng */
import { memo } from "react";
import { StyleSheet, View } from "react-native";
import { T, Icon, STATUS_UI, colors, radius, shadow } from "@/ui";
import type { TodayCard, TodayTone } from "@/lib/today";

export const TONE_UI: Record<TodayTone, { bg: string; fg: string }> = {
  green: { bg: colors.greenSoft, fg: colors.greenDark },
  amber: { bg: colors.amberSoft, fg: colors.amber },
  blue: { bg: colors.primarySoft, fg: colors.primaryDark },
  red: { bg: colors.redSoft, fg: colors.red },
  muted: { bg: colors.slateSoft, fg: colors.muted },
};

export const TodayHero = memo(function TodayHero({ today, children }: { today: TodayCard; children?: React.ReactNode }) {
  const tone = TONE_UI[today.tone];
  return (
    <View style={st.card} testID="today-card" accessibilityLabel={`${today.heading}. ${today.title}${today.time ? `, ${today.time.start} đến ${today.time.end}` : ""}`}>
      <View style={st.pills}>
        <View style={[st.pill, { backgroundColor: tone.bg }]}>
          <T v="tiny" bold color={tone.fg}>
            {today.heading}
          </T>
        </View>
        {today.badge ? (
          <View style={[st.pill, st.badge]} testID="today-badge">
            <Icon name="clock" size={14} color="#92400E" />
            <T v="tiny" bold color="#92400E">
              {today.badge}
            </T>
          </View>
        ) : null}
      </View>
      {today.time ? (
        <View style={st.timeRow} testID="today-time">
          <T bold color={tone.fg} style={st.start}>
            {today.time.start}
          </T>
          <View style={st.track}>
            <View style={[st.dot, { backgroundColor: tone.fg }]} />
            <View style={[st.line, { backgroundColor: tone.fg }]} />
            <View style={st.dotEnd} />
          </View>
          <T bold color="#64748B" style={st.end}>
            {today.time.end}
          </T>
        </View>
      ) : null}
      <View style={st.body}>
        <View style={[st.icon, { backgroundColor: tone.bg }]}>
          <Icon name={today.status ? STATUS_UI[today.status].icon : "calendar"} size={24} color={tone.fg} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T v="section">{today.title}</T>
          {today.sub ? <T v="small">{today.sub}</T> : null}
        </View>
      </View>
      {today.notice ? (
        <T v="small" bold color={colors.amber}>
          Thầy nhắn: {today.notice}
        </T>
      ) : null}
      {children}
    </View>
  );
});

const st = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 26, borderWidth: 1, borderColor: "#E9EEF6", padding: 16, gap: 12, ...shadow },
  pills: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  pill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 11, paddingVertical: 4, borderRadius: 999 },
  badge: { backgroundColor: "#FEF3C7" },
  timeRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  start: { fontSize: 38, lineHeight: 44, letterSpacing: -1 },
  end: { fontSize: 26, lineHeight: 32, letterSpacing: -0.5 },
  track: { flex: 1, minWidth: 16, flexDirection: "row", alignItems: "center" },
  dot: { width: 9, height: 9, borderRadius: 5 },
  line: { flex: 1, height: 3, opacity: 0.45 },
  dotEnd: { width: 9, height: 9, borderRadius: 5, borderWidth: 2, borderColor: "#94A3B8" },
  body: { flexDirection: "row", alignItems: "center", gap: 12 },
  icon: { width: 46, height: 46, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
});
