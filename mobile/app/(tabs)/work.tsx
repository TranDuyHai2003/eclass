/**
 * Bài và điểm (PLAN mục 8.3 + PLAN-ui2 mục 1): hai mục riêng — Điểm số (điểm TB, biểu đồ, bài đã chấm theo khoá)
 * · Bài tập (Chưa làm / Chờ chấm / Đã chấm, một danh sách gộp đề web + BTVN). `?tab=grades|homework` chọn mục.
 */
import { memo, useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Screen, T, Icon, Card, SectionTitle, Divider, Segmented, type Segment, colors, radius } from "@/ui";
import { ChildHeader } from "@/components/ChildHeader";
import { EmptyState, ErrorState, LoadingCards, StaleBanner, useChildNotFound } from "@/components/DataState";
import { ScoreBlock } from "@/components/ScoreBlock";
import { ScoreLineChart } from "@/components/Charts";
import { WorkRow } from "@/components/WorkRow";
import { useGrades, useHomework } from "@/api/queries";
import { useAuth } from "@/state/auth";
import { GROUP_LABEL, countBy, mergeWork, type WorkGroup, type WorkItem } from "@/lib/work";

export type WorkTab = "grades" | "homework";
const isWorkTab = (v: unknown): v is WorkTab => v === "grades" || v === "homework";
const GROUPS: WorkGroup[] = ["todo", "pending", "done"];
const GROUP_COLOR: Record<WorkGroup, string> = { todo: colors.red, pending: colors.amber, done: colors.greenDark };
const GROUP_ICON = { todo: "clipboard", pending: "hourglass", done: "circleCheck" } as const;

export default function Work() {
  const router = useRouter();
  const auth = useAuth();
  const childId = auth.child?.id ?? null;
  const params = useLocalSearchParams<{ tab?: string; t?: string }>();
  const [tab, setTab] = useState<WorkTab>(isWorkTab(params.tab) ? params.tab : "grades");
  const [appliedTab, setAppliedTab] = useState<string | undefined>();
  const tabKey = params.tab ? `${params.tab}|${params.t ?? ""}` : undefined;
  if (tabKey && tabKey !== appliedTab) {
    setAppliedTab(tabKey);
    if (isWorkTab(params.tab)) setTab(params.tab);
  }
  const g = useGrades(childId);
  const h = useHomework(childId);
  useChildNotFound(childId, g.error ?? h.error);
  const [filter, setFilter] = useState<WorkGroup | null>(null);
  const items = useMemo(() => mergeWork(g.data?.items ?? [], h.data?.items ?? []), [g.data, h.data]);
  const counts = useMemo(() => countBy(items), [items]);
  const shown = useMemo(() => (filter ? items.filter((i) => i.group === filter) : items), [items, filter]);
  const loaded = !!g.data && !!h.data;
  const anyData = !!g.data || !!h.data;
  const err = g.error ?? h.error;
  const refetch = () => {
    g.refetch();
    h.refetch();
  };
  const serverTime = g.data?.serverTime ?? h.data?.serverTime ?? new Date().toISOString();
  const fetching = g.isFetching || h.isFetching;
  const stale = { data: anyData ? items : undefined, error: err, dataUpdatedAt: Math.max(g.dataUpdatedAt, h.dataUpdatedAt), refetch, isFetching: fetching };
  const open = useCallback((w: WorkItem) => router.push((w.kind === "test" ? `/test/${w.id}` : `/homework/${w.id}`) as never), [router]);
  const todoCount = counts.todo;
  const segments: Segment<WorkTab>[] = [
    { key: "grades", label: "Điểm số", icon: "award" },
    { key: "homework", label: "Bài tập", icon: "clipboard", badge: todoCount },
  ];

  return (
    <Screen refreshing={fetching && anyData} onRefresh={refetch} top={<StaleBanner q={stale} />} testID="work">
      <ChildHeader updatedAt={stale.dataUpdatedAt || undefined} fetching={fetching} onRefresh={refetch} />
      <Segmented items={segments} value={tab} onChange={setTab} testID="seg" />
      {!anyData && (g.isPending || h.isPending) && !err ? <LoadingCards /> : null}
      {!anyData && err ? <ErrorState error={err} onRetry={refetch} retrying={fetching} /> : null}
      {anyData && tab === "grades" ? <GradesSection average={g.data?.average ?? null} gradedCount={g.data?.gradedCount ?? 0} pendingCount={g.data?.pendingCount ?? 0} gradeItems={g.data?.items ?? []} items={items} serverTime={serverTime} onOpen={open} /> : null}
      {anyData && tab === "homework" ? (
        <>
          <View style={st.filters} accessibilityRole="tablist">
            {GROUPS.map((k) => {
              const on = filter === k;
              return (
                <Pressable
                  key={k}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${GROUP_LABEL[k]} ${counts[k]} bài`}
                  onPress={() => setFilter(on ? null : k)}
                  style={[st.filter, on && { backgroundColor: GROUP_COLOR[k], borderColor: GROUP_COLOR[k] }]}
                  testID={`filter-${k}`}
                >
                  <Icon name={GROUP_ICON[k]} size={20} color={on ? "#FFFFFF" : GROUP_COLOR[k]} />
                  <T v="small" bold color={on ? "#FFFFFF" : GROUP_COLOR[k]} center>
                    {GROUP_LABEL[k]}
                  </T>
                  <T v="title" color={on ? "#FFFFFF" : colors.text} center>
                    {counts[k]}
                  </T>
                  <T v="tiny" color={on ? "#FFFFFF" : colors.muted} center>
                    bài
                  </T>
                </Pressable>
              );
            })}
          </View>
          {!loaded && !err ? <T v="small">Đang tải phần còn lại…</T> : null}
          <Card>
            {shown.length === 0 ? (
              <EmptyState
                icon={filter ? "circleCheck" : "book"}
                text={
                  filter === "todo"
                    ? "Không còn bài nào chưa làm."
                    : filter === "pending"
                      ? "Không có bài nào đang chờ chấm."
                      : filter === "done"
                        ? "Chưa có bài nào được chấm."
                        : "Con chưa có bài nào. Khi thầy giao bài, bài sẽ hiện ở đây."
                }
              />
            ) : (
              <WorkList items={shown} serverTime={serverTime} onOpen={open} />
            )}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const WorkList = memo(function WorkList({ items, serverTime, onOpen }: { items: WorkItem[]; serverTime: string; onOpen: (w: WorkItem) => void }) {
  return (
    <>
      {items.map((w, i) => (
        <View key={w.key}>
          {i > 0 ? <Divider /> : null}
          <WorkRow item={w} serverTime={serverTime} onPress={onOpen} />
        </View>
      ))}
    </>
  );
});

/** Mục Điểm số: điểm TB + biểu đồ, rồi bài đã chấm gom theo khoá học (đề web có điểm, BTVN Đạt / Chưa đạt) */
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
  gradeItems: Parameters<typeof ScoreLineChart>[0]["items"];
  items: WorkItem[];
  serverTime: string;
  onOpen: (w: WorkItem) => void;
}) {
  const done = useMemo(() => items.filter((w) => w.group === "done"), [items]);
  const byCourse = useMemo(() => {
    const m = new Map<string, WorkItem[]>();
    for (const w of done) m.set(w.courseTitle, [...(m.get(w.courseTitle) ?? []), w]);
    return [...m.entries()];
  }, [done]);
  return (
    <>
      <Card testID="grades-summary">
        <ScoreBlock average={average} gradedCount={gradedCount} />
        {gradedCount >= 2 ? <ScoreLineChart items={gradeItems} /> : null}
        {pendingCount > 0 ? (
          <View style={st.pendingRow}>
            <Icon name="hourglass" size={20} color={colors.amber} />
            <T v="small" color={colors.amber} style={{ flex: 1 }}>
              {pendingCount} bài đang chờ thầy chấm. Có điểm app sẽ báo.
            </T>
          </View>
        ) : null}
      </Card>
      {done.length === 0 ? (
        <Card>
          <EmptyState icon="book" text="Chưa có bài nào được chấm. Bài có điểm sẽ xếp ở đây theo từng khoá học." />
        </Card>
      ) : (
        byCourse.map(([course, list]) => (
          <Card key={course} testID={`course-${course}`}>
            <SectionTitle title={course} icon="book" iconColor={colors.purple} />
            <WorkList items={list} serverTime={serverTime} onOpen={onOpen} />
          </Card>
        ))
      )}
    </>
  );
});

const st = StyleSheet.create({
  filters: { flexDirection: "row", gap: 8 },
  filter: { flex: 1, minHeight: 96, borderRadius: radius.lg, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center", paddingVertical: 8, paddingHorizontal: 4, gap: 2 },
  pendingRow: { flexDirection: "row", alignItems: "center", gap: 8 },
});
