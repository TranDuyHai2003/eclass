/** Thông báo chung thầy soạn (đợt 2): ghim lên đầu, chưa xem có chấm đỏ; bấm mở rộng = đã xem */
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { Screen, T, Icon, Card, colors, radius, space } from "@/ui";
import { EmptyState, ErrorState, LoadingCards } from "@/components/DataState";
import { api } from "@/api/endpoints";
import { qk, useAnnouncements } from "@/api/queries";
import { useAuth } from "@/state/auth";
import { fmtDateTime } from "@/lib/format";

export default function Announcements() {
  const auth = useAuth();
  const qc = useQueryClient();
  const q = useAnnouncements(!!auth.token);
  const { open } = useLocalSearchParams<{ open?: string }>();
  const [opened, setOpened] = useState<Set<string>>(() => new Set(open ? [open] : []));
  const [seen, setSeen] = useState<Set<string>>(() => new Set());
  const items = q.data?.items ?? [];
  const markRead = (id: string) => {
    if (seen.has(id)) return;
    setSeen((s) => new Set(s).add(id));
    api
      .readAnnouncement(id)
      .then(() => {
        qc.invalidateQueries({ queryKey: qk.announcements });
        qc.invalidateQueries({ queryKey: qk.me });
      })
      .catch(() => {});
  };
  const toggle = (id: string) => {
    setOpened((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
    markRead(id);
  };
  // Mở từ thông báo đẩy với ?open= → đánh dấu đã xem ngay
  const target = items.find((a) => a.id === open);
  if (target && !target.read && !seen.has(target.id)) markRead(target.id);

  return (
    <Screen title="Thông báo chung" back refreshing={q.isFetching && !!q.data} onRefresh={() => q.refetch()} testID="announcements">
      {!q.data && q.isPending ? <LoadingCards /> : null}
      {!q.data && q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} retrying={q.isFetching} /> : null}
      {q.data && items.length === 0 ? <EmptyState text="Thầy chưa gửi thông báo chung nào." /> : null}
      {items.map((a) => {
        const isOpen = opened.has(a.id);
        const unread = !a.read && !seen.has(a.id);
        return (
          <Pressable key={a.id} accessibilityRole="button" accessibilityState={{ expanded: isOpen }} onPress={() => toggle(a.id)} testID={`ann-${a.id}`}>
            <Card style={[a.pinned && st.pinned]}>
              <View style={st.head}>
                {a.pinned ? <Icon name="star" size={20} color={colors.amber} /> : <Icon name="megaphone" size={20} color={colors.primary} />}
                <T bold style={{ flex: 1 }}>
                  {a.title}
                </T>
                {unread ? <View style={st.dot} /> : null}
              </View>
              <T v="tiny">
                {fmtDateTime(a.at)}
                {a.className ? ` · Lớp ${a.className}` : " · Tất cả lớp"}
                {a.pinned ? " · Ghim" : ""}
              </T>
              <T numberOfLines={isOpen ? undefined : 2} selectable={isOpen}>
                {a.body}
              </T>
              {!isOpen && a.body.length > 90 ? (
                <T v="small" bold color={colors.primary}>
                  Bấm để đọc hết
                </T>
              ) : null}
            </Card>
          </Pressable>
        );
      })}
    </Screen>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  pinned: { borderColor: colors.amberLine, backgroundColor: "#FFFBEB", borderRadius: radius.lg },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.red, marginLeft: space.xs },
});
