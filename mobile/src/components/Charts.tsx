/**
 * Biểu đồ đơn giản bằng SVG (PLAN-dot2-3 mục 3.5): cột đi học 6 tháng, đường điểm theo thời gian.
 * Luôn kèm câu chữ tóm tắt để người không quen đọc biểu đồ vẫn hiểu; số liệu thuần tách ra để test.
 * Lưu ý: trong <Svg> chỉ được bọc bằng <G>, bọc bằng <View> thì cột / điểm / nhãn không vẽ (lỗi đã gặp 10/12).
 */
import { StyleSheet, View } from "react-native";
import Svg, { Circle, G, Line, Polyline, Rect, Text as SvgText } from "react-native-svg";
import type { AttendanceHistory, GradeItem } from "@/shared/parent-api";
import { formatDM } from "@/shared/vn-date";
import { T, colors, radius } from "@/ui";
import { fmtScore } from "@/lib/format";

export interface AttendanceBar {
  month: string;
  label: string;
  attended: number;
  total: number;
  pct: number | null;
}
export function attendanceBars(months: AttendanceHistory["months"]): AttendanceBar[] {
  return months.map((m) => {
    const total = m.counts.present + m.counts.late + m.counts.excused + m.counts.unexcused;
    const attended = m.counts.present + m.counts.late;
    return { month: m.month, label: `T${Number(m.month.slice(5))}`, attended, total, pct: total ? Math.round((attended / total) * 100) : null };
  });
}
/** Câu tóm tắt: "6 tháng qua con đi 23/26 buổi (88%). Tháng 11 thấp nhất: 3/5." */
export function attendanceSummaryText(bars: AttendanceBar[], firstName: string): string {
  const withData = bars.filter((b) => b.total > 0);
  if (withData.length === 0) return "Chưa có buổi nào được điểm danh trong 6 tháng qua.";
  const attended = withData.reduce((s, b) => s + b.attended, 0);
  const total = withData.reduce((s, b) => s + b.total, 0);
  const lowest = [...withData].sort((a, b) => a.pct! - b.pct!)[0];
  const base = `${withData.length} tháng qua ${firstName} đi ${attended}/${total} buổi (${Math.round((attended / total) * 100)}%).`;
  return withData.length > 1 && lowest.pct! < 100 ? `${base} Tháng ${Number(lowest.month.slice(5))} thấp nhất: ${lowest.attended}/${lowest.total}.` : base;
}

export function AttendanceBarChart({ months, firstName }: { months: AttendanceHistory["months"]; firstName: string }) {
  const bars = attendanceBars(months);
  const W = 320;
  const H = 150;
  const padB = 26;
  const padT = 18;
  const bw = W / bars.length;
  return (
    <View style={{ gap: 8 }} accessibilityLabel={attendanceSummaryText(bars, firstName)} testID="attendance-chart">
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {bars.map((b, i) => {
          const h = b.pct == null ? 0 : ((H - padB - padT) * b.pct) / 100;
          const x = i * bw + bw * 0.2;
          const fill = b.pct == null ? colors.line : b.pct >= 90 ? colors.green : b.pct >= 70 ? colors.amberLine : colors.red;
          return (
            <G key={b.month}>
              <Rect x={x} y={H - padB - h} width={bw * 0.6} height={Math.max(h, b.pct == null ? 3 : 0)} rx={6} fill={fill} />
              <SvgText x={x + bw * 0.3} y={H - padB - h - 5} fontSize={13} fontWeight="700" fill={colors.text} textAnchor="middle">
                {b.pct == null ? "–" : `${b.attended}/${b.total}`}
              </SvgText>
              <SvgText x={x + bw * 0.3} y={H - 8} fontSize={13} fill={colors.muted} textAnchor="middle">
                {b.label}
              </SvgText>
            </G>
          );
        })}
      </Svg>
      <T v="small">{attendanceSummaryText(bars, firstName)}</T>
    </View>
  );
}

export interface ScorePoint {
  at: string;
  score: number;
  title: string;
}
/** Điểm cao nhất của từng bài đã chấm, theo thời gian nộp (tối đa 12 bài gần nhất) */
export function scorePoints(items: GradeItem[], limit = 12): ScorePoint[] {
  return items
    .filter((g) => g.state === "graded" && g.bestScore != null && g.latestSubmittedAt)
    .map((g) => ({ at: g.latestSubmittedAt!, score: g.bestScore!, title: g.title }))
    .sort((a, b) => a.at.localeCompare(b.at))
    .slice(-limit);
}
/** "12 bài gần đây: trung bình 7,8; cao nhất 9,5; 3 bài gần nhất đang lên." */
export function scoreSummaryText(points: ScorePoint[]): string {
  if (points.length === 0) return "Chưa có bài nào được chấm.";
  const avg = points.reduce((s, p) => s + p.score, 0) / points.length;
  const max = Math.max(...points.map((p) => p.score));
  let trend = "";
  if (points.length >= 3) {
    const last3 = points.slice(-3);
    const first = last3[0].score;
    const last = last3[2].score;
    trend = last - first >= 0.5 ? " 3 bài gần nhất đang lên." : first - last >= 0.5 ? " 3 bài gần nhất đang xuống, hãy để ý." : " 3 bài gần nhất giữ đều.";
  }
  return `${points.length} bài gần đây: trung bình ${fmtScore(avg)}, cao nhất ${fmtScore(max)}.${trend}`;
}

export function ScoreLineChart({ items }: { items: GradeItem[] }) {
  const pts = scorePoints(items);
  if (pts.length === 0) return <T v="small">{scoreSummaryText(pts)}</T>;
  const W = 320;
  const H = 150;
  const padL = 24;
  const padR = 10;
  const padT = 14;
  const padB = 24;
  const x = (i: number) => padL + (pts.length === 1 ? (W - padL - padR) / 2 : (i * (W - padL - padR)) / (pts.length - 1));
  const y = (s: number) => padT + (H - padT - padB) * (1 - s / 10);
  return (
    <View style={{ gap: 8 }} accessibilityLabel={scoreSummaryText(pts)} testID="score-chart">
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {[0, 5, 10].map((v) => (
          <G key={v}>
            <Line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} stroke={colors.line} strokeWidth={1} />
            <SvgText x={padL - 6} y={y(v) + 4} fontSize={11} fill={colors.muted} textAnchor="end">
              {v}
            </SvgText>
          </G>
        ))}
        <Polyline points={pts.map((p, i) => `${x(i)},${y(p.score)}`).join(" ")} fill="none" stroke={colors.primary} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
        {pts.map((p, i) => (
          <G key={`${p.at}-${i}`}>
            <Circle cx={x(i)} cy={y(p.score)} r={5} fill={p.score >= 8 ? colors.green : p.score >= 5 ? colors.primary : colors.red} />
            <SvgText x={x(i)} y={y(p.score) - 9} fontSize={12} fontWeight="700" fill={colors.text} textAnchor={pts.length > 1 && i === 0 ? "start" : pts.length > 1 && i === pts.length - 1 ? "end" : "middle"}>
              {fmtScore(p.score)}
            </SvgText>
            {(i === 0 || i === pts.length - 1) && (
              <SvgText x={x(i)} y={H - 6} fontSize={11} fill={colors.muted} textAnchor={i === 0 ? "start" : "end"}>
                {formatDM(p.at.slice(0, 10))}
              </SvgText>
            )}
          </G>
        ))}
      </Svg>
      <T v="small">{scoreSummaryText(pts)}</T>
    </View>
  );
}

export const chartStyles = StyleSheet.create({ box: { borderRadius: radius.md, backgroundColor: colors.slateSoft, padding: 8 } });
