/** Bài và điểm (PLAN mục 8.3): điểm trung bình, ba nút Chưa làm / Chờ chấm / Đã chấm có đếm, một danh sách gộp đề web + BTVN */
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Screen, T, Card, Divider, colors, radius } from "@/ui";
import { ChildHeader } from "@/components/ChildHeader";
import { EmptyState, ErrorState, LoadingCards, StaleBanner, useChildNotFound } from "@/components/DataState";
import { ScoreBlock } from "@/components/ScoreBlock";
import { ScoreLineChart } from "@/components/Charts";
import { WorkRow } from "@/components/WorkRow";
import { useGrades, useHomework } from "@/api/queries";
import { useAuth } from "@/state/auth";
import { GROUP_LABEL, countBy, mergeWork, type WorkGroup } from "@/lib/work";

const GROUPS: WorkGroup[] = ["todo", "pending", "done"];
const GROUP_COLOR: Record<WorkGroup, string> = { todo: colors.red, pending: colors.amber, done: colors.greenDark };

export default function Work() {
  const router = useRouter();
  const auth = useAuth();
  const childId = auth.child?.id ?? null;
  const g = useGrades(childId);
  const h = useHomework(childId);
  useChildNotFound(childId, g.error ?? h.error);
  const [filter, setFilter] = useState<WorkGroup | null>(null);
  const items = useMemo(() => mergeWork(g.data?.items ?? [], h.data?.items ?? []), [g.data, h.data]);
  const counts = countBy(items);
  const shown = filter ? items.filter((i) => i.group === filter) : items;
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

  return (
    <Screen refreshing={fetching && anyData} onRefresh={refetch} top={<StaleBanner q={stale} />} testID="work">
      <ChildHeader updatedAt={stale.dataUpdatedAt || undefined} fetching={fetching} onRefresh={refetch} />
      {!anyData && (g.isPending || h.isPending) && !err ? <LoadingCards /> : null}
      {!anyData && err ? <ErrorState error={err} onRetry={refetch} retrying={fetching} /> : null}
      {anyData ? (
        <>
          <Card>
            <ScoreBlock average={g.data?.average ?? null} gradedCount={g.data?.gradedCount ?? 0} />
            {g.data && g.data.gradedCount >= 2 ? <ScoreLineChart items={g.data.items} /> : null}
          </Card>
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
              shown.map((w, i) => (
                <View key={w.key}>
                  {i > 0 ? <Divider /> : null}
                  <WorkRow item={w} serverTime={serverTime} onPress={() => router.push((w.kind === "test" ? `/test/${w.id}` : `/homework/${w.id}`) as never)} />
                </View>
              ))
            )}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const st = StyleSheet.create({
  filters: { flexDirection: "row", gap: 8 },
  filter: { flex: 1, minHeight: 84, borderRadius: radius.lg, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center", paddingVertical: 8, paddingHorizontal: 4 },
});
