/**
 * Điểm số (giao diện 3.0, PLAN-ui2 mục 6): điểm trung bình trong ô tím + ba ô Cao nhất / Thấp nhất / Chờ chấm,
 * biểu đồ điểm, bài đã chấm gom theo khoá học, nhận xét mới nhất của thầy ở cuối trang.
 */
import { memo, useCallback, useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Screen, T, Icon, Card, SectionTitle, colors, pages, radius } from "@/ui";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState, ErrorState, LoadingCards, StaleBanner, useChildNotFound } from "@/components/DataState";
import { ScoreLineChart } from "@/components/Charts";
import { WorkList } from "@/components/WorkList";
import { useGrades, useHomework, useSummary } from "@/api/queries";
import { useAuth } from "@/state/auth";
import { fmtScore } from "@/lib/format";
import { mergeWork, type WorkItem } from "@/lib/work";
import type { GradeItem } from "@/shared/parent-api";
import { formatMonth } from "@/shared/vn-date";

const P = pages.grades;

/** Ba ô số nhỏ dưới điểm trung bình (thuần, có test) */
export function gradeStats(items: GradeItem[], pendingCount: number): { key: string; label: string; value: string; bg: string; fg: string }[] {
  const scores = items.filter((g) => g.state === "graded" && g.bestScore != null).map((g) => g.bestScore as number);
  if (scores.length === 0) return [];
  return [
    { key: "max", label: "Cao nhất", value: fmtScore(Math.max(...scores)), bg: "#DCFCE7", fg: "#166534" },
    { key: "min", label: "Thấp nhất", value: fmtScore(Math.min(...scores)), bg: "#FEF3C7", fg: "#92400E" },
    { key: "pending", label: "Chờ chấm", value: String(pendingCount), bg: P.soft, fg: "#5B21B6" },
  ];
}

export default function Grades() {
  const router = useRouter();
  const auth = useAuth();
  const childId = auth.child?.id ?? null;
  const g = useGrades(childId);
  const h = useHomework(childId);
  const sum = useSummary(childId); // đã có trong cache từ trang Lịch học → lấy nhận xét mới nhất, không gọi thêm API
  useChildNotFound(childId, g.error ?? h.error);
  const items = useMemo(() => mergeWork(g.data?.items ?? [], h.data?.items ?? []), [g.data, h.data]);
  const anyData = !!g.data || !!h.data;
  const err = g.error ?? h.error;
  const refetch = () => {
    g.refetch();
    h.refetch();
  };
  const serverTime = g.data?.serverTime ?? h.data?.serverTime ?? new Date().toISOString();
  const fetching = g.isFetching || h.isFetching;
  const updatedAt = Math.max(g.dataUpdatedAt, h.dataUpdatedAt);
  const stale = { data: anyData ? items : undefined, error: err, dataUpdatedAt: updatedAt, refetch, isFetching: fetching };
  const open = useCallback((w: WorkItem) => router.push((w.kind === "test" ? `/test/${w.id}` : `/homework/${w.id}`) as never), [router]);
  const remark = sum.data?.remark ?? null;

  return (
    <Screen header={<PageHeader page="grades" updatedAt={updatedAt || undefined} fetching={fetching} onRefresh={refetch} />} bg={P.tint} refreshing={fetching && anyData} onRefresh={refetch} top={<StaleBanner q={stale} />} testID="work">
      {!anyData && (g.isPending || h.isPending) && !err ? <LoadingCards /> : null}
      {!anyData && err ? <ErrorState error={err} onRetry={refetch} retrying={fetching} /> : null}
      {anyData ? <GradesSection average={g.data?.average ?? null} gradedCount={g.data?.gradedCount ?? 0} pendingCount={g.data?.pendingCount ?? 0} gradeItems={g.data?.items ?? EMPTY} items={items} serverTime={serverTime} onOpen={open} /> : null}
      {anyData && remark ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Thầy nhận xét ${formatMonth(remark.period).toLowerCase()}. Bấm để xem các tháng trước`} onPress={() => router.push("/remarks")} testID="grades-remark">
          <Card>
            <SectionTitle title={`Thầy nhận xét ${formatMonth(remark.period).toLowerCase()}`} icon="star" iconColor={P.fg} iconBg={P.soft} right={<Icon name="chevronRight" size={22} color={colors.faint} />} />
            <View style={st.quote}>
              <T numberOfLines={6}>{remark.content}</T>
            </View>
          </Card>
        </Pressable>
      ) : null}
    </Screen>
  );
}
const EMPTY: GradeItem[] = [];

/** Điểm TB + ba ô số + biểu đồ, rồi bài đã chấm gom theo khoá học (đề web có điểm, BTVN Đạt / Chưa đạt) */
const GradesSection = memo(function GradesSection({
  average,
  gradedCount,
  pendingCount,
  gradeItems,
  items,
  serverTime,
  onOpen,
}: {
  average: number | null;
  gradedCount: number;
  pendingCount: number;
  gradeItems: GradeItem[];
  items: WorkItem[];
  serverTime: string;
  onOpen: (w: WorkItem) => void;
}) {
  const byCourse = useMemo(() => {
    const m = new Map<string, WorkItem[]>();
    for (const w of items) if (w.group === "done") m.set(w.courseTitle, [...(m.get(w.courseTitle) ?? []), w]);
    return [...m.entries()];
  }, [items]);
  const stats = useMemo(() => gradeStats(gradeItems, pendingCount), [gradeItems, pendingCount]);
  return (
    <>
      <Card testID="grades-summary">
        <View style={st.avgRow}>
          <View style={[st.avgBox, average == null && { backgroundColor: colors.slateSoft }]}>
            <T bold color={average == null ? colors.faint : "#FFFFFF"} style={{ fontSize: 36, lineHeight: 42 }} testID="average">
              {average == null ? "—" : fmtScore(average)}
            </T>
            <T v="tiny" bold color={average == null ? colors.muted : "#FFFFFF"}>
              trên 10
            </T>
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T v="section">Điểm trung bình</T>
            <T v="small">{gradedCount > 0 ? `${gradedCount} bài trên web có điểm. Con làm nhiều lần thì lấy điểm cao nhất.` : "Chưa có bài nào trên web được chấm điểm."}</T>
          </View>
        </View>
        {stats.length ? (
          <View style={st.stats} testID="grade-stats">
            {stats.map((x) => (
              <View key={x.key} style={[st.stat, { backgroundColor: x.bg }]} accessibilityLabel={`${x.label}: ${x.value}`}>
                <T bold color={x.fg} center style={{ fontSize: 20, lineHeight: 26 }}>
                  {x.value}
                </T>
                <T v="tiny" bold color={x.fg} center>
                  {x.label}
                </T>
              </View>
            ))}
          </View>
        ) : pendingCount > 0 ? (
          <View style={st.pendingRow}>
            <Icon name="hourglass" size={20} color={colors.amber} />
            <T v="small" color={colors.amber} style={{ flex: 1 }}>
              {pendingCount} bài đang chờ thầy chấm. Có điểm app sẽ báo.
            </T>
          </View>
        ) : null}
      </Card>
      {gradedCount >= 2 ? (
        <Card testID="grades-chart">
          <SectionTitle title="Điểm các bài gần đây" icon="bars" iconColor={P.fg} iconBg={P.soft} />
          <ScoreLineChart items={gradeItems} />
        </Card>
      ) : null}
      {byCourse.length === 0 ? (
        <Card>
          <EmptyState icon="book" text="Chưa có bài nào được chấm. Bài có điểm sẽ xếp ở đây theo từng khoá học." />
        </Card>
      ) : (
        byCourse.map(([course, list]) => (
          <Card key={course} testID={`course-${course}`}>
            <SectionTitle
              title={course}
              icon="book"
              iconColor={P.fg}
              iconBg={P.soft}
              right={
                <View style={st.count}>
                  <T v="tiny" bold>
                    {list.length} bài
                  </T>
                </View>
              }
            />
            <WorkList items={list} serverTime={serverTime} onOpen={onOpen} step={5} />
          </Card>
        ))
      )}
    </>
  );
});

const st = StyleSheet.create({
  avgRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  avgBox: { minWidth: 100, paddingVertical: 12, paddingHorizontal: 10, borderRadius: 22, backgroundColor: P.fg, alignItems: "center" },
  stats: { flexDirection: "row", gap: 8 },
  stat: { flex: 1, paddingVertical: 8, paddingHorizontal: 4, borderRadius: 16, alignItems: "center" },
  pendingRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  count: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.slateSoft },
  quote: { backgroundColor: "#F5F3FF", borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 12 },
});
