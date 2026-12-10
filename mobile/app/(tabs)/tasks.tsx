/**
 * Bài tập (giao diện 3.0, PLAN-ui2 mục 6): ba ô Chưa làm · Chờ chấm · Đã chấm (ô đang chọn tô cam), bên dưới là
 * một danh sách gộp đề trên web + bài tập về nhà của nhóm đó. Mở trang là thấy "Chưa làm" trước.
 */
import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Screen, T, Icon, Card, SectionTitle, colors, pages, shadow } from "@/ui";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState, ErrorState, LoadingCards, StaleBanner, useChildNotFound } from "@/components/DataState";
import { WorkList } from "@/components/WorkList";
import { useGrades, useHomework } from "@/api/queries";
import { useAuth } from "@/state/auth";
import { GROUP_LABEL, countBy, mergeWork, type WorkGroup, type WorkItem } from "@/lib/work";

const P = pages.hw;
const GROUPS: WorkGroup[] = ["todo", "pending", "done"];
const GROUP_ICON = { todo: "clipboard", pending: "hourglass", done: "circleCheck" } as const;
const GROUP_COLOR: Record<WorkGroup, string> = { todo: P.fg, pending: colors.purple, done: colors.green };
const LIST_TITLE: Record<WorkGroup, string> = { todo: "Bài chưa làm", pending: "Bài đang chờ thầy chấm", done: "Bài thầy đã chấm" };
const EMPTY_TEXT: Record<WorkGroup, string> = { todo: "Không còn bài nào chưa làm.", pending: "Không có bài nào đang chờ chấm.", done: "Chưa có bài nào được chấm." };

export default function Tasks() {
  const router = useRouter();
  const auth = useAuth();
  const childId = auth.child?.id ?? null;
  const g = useGrades(childId);
  const h = useHomework(childId);
  useChildNotFound(childId, g.error ?? h.error);
  const [filter, setFilter] = useState<WorkGroup>("todo");
  const items = useMemo(() => mergeWork(g.data?.items ?? [], h.data?.items ?? []), [g.data, h.data]);
  const counts = useMemo(() => countBy(items), [items]);
  const shown = useMemo(() => items.filter((i) => i.group === filter), [items, filter]);
  const loaded = !!g.data && !!h.data;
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

  return (
    <Screen header={<PageHeader page="hw" updatedAt={updatedAt || undefined} fetching={fetching} onRefresh={refetch} />} bg={P.tint} refreshing={fetching && anyData} onRefresh={refetch} top={<StaleBanner q={stale} />} testID="tasks">
      {!anyData && (g.isPending || h.isPending) && !err ? <LoadingCards /> : null}
      {!anyData && err ? <ErrorState error={err} onRetry={refetch} retrying={fetching} /> : null}
      {anyData ? (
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
                  onPress={() => setFilter(k)}
                  style={[st.filter, on && st.filterOn]}
                  testID={`filter-${k}`}
                >
                  <View style={st.filterTop}>
                    <Icon name={GROUP_ICON[k]} size={20} color={on ? "#FFFFFF" : GROUP_COLOR[k]} />
                    <T bold color={on ? "#FFFFFF" : colors.text} style={{ fontSize: 26, lineHeight: 30 }}>
                      {counts[k]}
                    </T>
                  </View>
                  <T v="small" bold color={on ? "#FFFFFF" : colors.text} center>
                    {GROUP_LABEL[k]}
                  </T>
                </Pressable>
              );
            })}
          </View>
          {!loaded && !err ? <T v="small">Đang tải phần còn lại…</T> : null}
          <Card>
            {items.length === 0 ? (
              <EmptyState icon="book" text="Con chưa có bài nào. Khi thầy giao bài, bài sẽ hiện ở đây." />
            ) : shown.length === 0 ? (
              <EmptyState icon="circleCheck" text={EMPTY_TEXT[filter]} />
            ) : (
              <>
                <SectionTitle title={LIST_TITLE[filter]} icon={GROUP_ICON[filter]} iconColor={P.fg} iconBg={P.soft} />
                {/* key theo bộ lọc: đổi nhóm thì đếm "Xem thêm" lại từ đầu */}
                <WorkList key={filter} items={shown} serverTime={serverTime} onOpen={open} step={10} testID="work-list" />
              </>
            )}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const st = StyleSheet.create({
  filters: { flexDirection: "row", gap: 8 },
  filter: { flex: 1, minHeight: 92, borderRadius: 20, borderWidth: 2, borderColor: "#E9EEF6", backgroundColor: colors.card, alignItems: "center", justifyContent: "center", paddingVertical: 8, paddingHorizontal: 4, gap: 2 },
  filterOn: { backgroundColor: P.fg, borderColor: P.fg, ...shadow },
  filterTop: { flexDirection: "row", alignItems: "center", gap: 6 },
});
