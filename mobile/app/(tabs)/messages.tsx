/** Thầy nhắn (đợt 3): một cuộc trò chuyện với thầy, tin thầy bên trái, tin mình bên phải; hỏi máy chủ mỗi 15 giây khi đang mở */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { Screen, T, Icon, Button, CallTeacher, colors, radius, hit } from "@/ui";
import { ErrorState, LoadingCards, StaleBanner } from "@/components/DataState";
import { api } from "@/api/endpoints";
import { isApiError } from "@/api/client";
import { qk, useMessages, useUnread } from "@/api/queries";
import { useAuth } from "@/state/auth";
import { useFontScale } from "@/state/prefs";
import type { MessageItem } from "@/shared/parent-api";
import { fmtTime, fmtRelativeDay } from "@/lib/format";
import { vnDay } from "@/shared/vn-date";

const MAX = 2000;

export default function Messages() {
  const router = useRouter();
  const auth = useAuth();
  const qc = useQueryClient();
  const [focused, setFocused] = useState(false);
  const q = useMessages(!!auth.token, focused ? 15_000 : false);
  const unread = useUnread(!!auth.token);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<MessageItem[]>([]);
  const list = useRef<FlatList<Row>>(null);

  // Mở màn → đã đọc; rời màn → ngừng hỏi định kỳ
  const markRead = useCallback(() => {
    api
      .readMessages()
      .then(() => qc.invalidateQueries({ queryKey: qk.me }))
      .catch(() => {});
  }, [qc]);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      q.refetch();
      return () => setFocused(false);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );
  // Đánh dấu đã đọc khi mở màn và mỗi khi có tin mới của thầy (không dựa vào số chưa đọc để không gọi lặp)
  const lastTeacher = q.data?.pages[0]?.items.find((m) => m.from === "TEACHER")?.id;
  const hasUnreadTeacher = !!q.data?.pages[0]?.items.some((m) => m.from === "TEACHER" && !m.read) || (unread.data?.messages ?? 0) > 0;
  useEffect(() => {
    if (focused && lastTeacher && hasUnreadTeacher) markRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, lastTeacher, markRead]);

  const items = useMemo(() => {
    const fromServer = q.data?.pages.flatMap((p) => p.items) ?? [];
    const ids = new Set(fromServer.map((m) => m.id));
    return [...sent.filter((m) => !ids.has(m.id)), ...fromServer]; // mới nhất trước (FlatList inverted)
  }, [q.data, sent]);
  const serverTime = q.data?.pages[0]?.serverTime;
  const today = vnDay(serverTime ? new Date(serverTime) : new Date());

  const send = async () => {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    setErr(null);
    try {
      const r = await api.sendMessage(t);
      setSent((s) => [r.message, ...s]);
      setText("");
      q.refetch();
    } catch (ex) {
      setErr(isApiError(ex) ? ex.message : "Chưa gửi được. Hãy thử lại.");
    } finally {
      setSending(false);
    }
  };

  const scale = useFontScale();
  const rows: Row[] = withDayLabels(items, today);
  return (
    <Screen scroll={false} top={<StaleBanner q={{ data: q.data, error: q.error, dataUpdatedAt: q.dataUpdatedAt, refetch: q.refetch, isFetching: q.isFetching }} />} testID="messages">
      <View style={st.head}>
        <View style={{ flex: 1 }}>
          <T v="heading" accessibilityRole="header">
            Thầy nhắn
          </T>
          <T v="small">Nhắn cho thầy việc của con. Thầy trả lời trong giờ làm việc.</T>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Thông báo chung của thầy" onPress={() => router.push("/announcements")} style={st.annBtn} testID="open-announcements">
          <Icon name="megaphone" size={22} color={colors.primary} />
          <T v="tiny" bold color={colors.primary}>
            Thông báo chung
          </T>
        </Pressable>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={90}>
        {!q.data && q.isPending ? <LoadingCards /> : null}
        {!q.data && q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} retrying={q.isFetching} /> : null}
        {q.data ? (
          <FlatList
            ref={list}
            inverted
            data={rows}
            keyExtractor={(r) => r.key}
            style={{ flex: 1 }}
            contentContainerStyle={st.listContent}
            keyboardShouldPersistTaps="handled"
            onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
            onEndReachedThreshold={0.4}
            initialNumToRender={16}
            maxToRenderPerBatch={12}
            windowSize={7}
            removeClippedSubviews={Platform.OS === "android"}
            ListEmptyComponent={
              <View style={st.empty} testID="messages-empty">
                <Icon name="chat" size={40} color={colors.faint} />
                <T center color={colors.muted}>
                  Chưa có tin nào. Gõ vài chữ ở ô dưới rồi bấm Gửi. Việc gấp thì gọi thầy.
                </T>
                <CallTeacher kind="secondary" small />
              </View>
            }
            ListFooterComponent={q.isFetchingNextPage ? <T v="small" center>Đang tải tin cũ…</T> : undefined}
            renderItem={renderRow}
            testID="message-list"
          />
        ) : null}
        {err ? (
          <T v="small" bold color={colors.red} accessibilityRole="alert">
            {err}
          </T>
        ) : null}
        <View style={st.composer}>
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            maxLength={MAX}
            placeholder="Nhắn cho thầy…"
            placeholderTextColor={colors.faint}
            accessibilityLabel="Nội dung tin nhắn"
            style={[st.input, { fontSize: 17 * scale }]}
            testID="message-input"
          />
          <Button title="Gửi" icon="send" small onPress={send} busy={sending} busyTitle="Đang gửi…" disabled={!text.trim()} testID="message-send" />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

type Row = { kind: "label"; key: string; text: string } | { kind: "msg"; key: string; m: MessageItem };
/** Danh sách đảo (mới nhất trước) + nhãn ngày đặt SAU nhóm tin của ngày đó (vì inverted hiện nhãn ở trên) */
export function withDayLabels(items: MessageItem[], today: string): Row[] {
  const out: Row[] = [];
  for (let i = 0; i < items.length; i++) {
    const m = items[i];
    out.push({ kind: "msg", key: m.id, m });
    const day = vnDay(new Date(m.at));
    const next = items[i + 1];
    if (!next || vnDay(new Date(next.at)) !== day) out.push({ kind: "label", key: `d-${day}`, text: fmtRelativeDay(day, today) });
  }
  return out;
}

const renderRow = ({ item }: { item: Row }) =>
  item.kind === "label" ? (
    <T v="tiny" bold center style={st.dayLabel}>
      {item.text}
    </T>
  ) : (
    <Bubble m={item.m} />
  );

const Bubble = memo(function Bubble({ m }: { m: MessageItem }) {
  const mine = m.from === "PARENT";
  return (
    <View style={[st.bubbleWrap, mine ? st.right : st.left]} accessibilityLabel={`${mine ? "Bạn" : "Thầy"} nhắn lúc ${fmtTime(m.at)}: ${m.text}`} testID={`msg-${m.from}`}>
      {!mine ? (
        <T v="tiny" bold color={colors.primary}>
          Thầy
        </T>
      ) : null}
      <View style={[st.bubble, mine ? st.bubbleMine : st.bubbleTeacher]}>
        <T color={mine ? "#FFFFFF" : colors.text} selectable>
          {m.text}
        </T>
      </View>
      <T v="tiny">
        {fmtTime(m.at)}
        {mine && m.read ? " · thầy đã xem" : ""}
      </T>
    </View>
  );
});

const st = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  annBtn: { alignItems: "center", justifyContent: "center", gap: 2, minHeight: 56, minWidth: 92, paddingHorizontal: 8, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  listContent: { paddingVertical: 8, gap: 6, flexGrow: 1 },
  empty: { alignItems: "center", gap: 10, paddingVertical: 24, transform: [{ scaleY: -1 }] },
  bubbleWrap: { maxWidth: "85%", gap: 2 },
  left: { alignSelf: "flex-start" },
  right: { alignSelf: "flex-end", alignItems: "flex-end" },
  bubble: { borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 10 },
  bubbleMine: { backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  bubbleTeacher: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderBottomLeftRadius: 4 },
  dayLabel: { marginVertical: 8 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingTop: 8 },
  input: { flex: 1, minHeight: hit.input, maxHeight: 140, borderWidth: 2, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.card, paddingHorizontal: 14, paddingVertical: 12, color: colors.text },
});
