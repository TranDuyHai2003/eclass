/**
 * Trạng thái dữ liệu cho mọi màn (PLAN mục 9): tải lần đầu → khung xương; lỗi chưa có dữ liệu → màn lỗi nói
 * phải làm gì + Thử lại; mất mạng có dữ liệu cũ → dải vàng; làm mới lỗi → dải đỏ; thầy gỡ con → báo cổng.
 */
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { T, Icon, Button, Banner, SkeletonCard, CallTeacher, colors } from "@/ui";
import { isApiError } from "@/api/client";
import { useNetwork } from "@/state/network";
import { useGate } from "@/state/gate";
import { fmtTime } from "@/lib/format";

export function errorText(err: unknown, online: boolean): { title: string; text: string; icon: "wifiOff" | "warning" } {
  if (!online || (isApiError(err) && err.code === "NETWORK")) return { title: "Điện thoại chưa có mạng", text: "Hãy bật Wi-Fi hoặc 4G rồi bấm Thử lại.", icon: "wifiOff" };
  if (isApiError(err) && err.code === "RATE_LIMITED") return { title: "Bạn thao tác hơi nhanh", text: "Hãy thử lại sau ít phút.", icon: "warning" };
  if (isApiError(err) && err.code === "TIMEOUT") return { title: "Máy chủ trả lời quá chậm", text: "Hãy đợi một chút rồi bấm Thử lại.", icon: "warning" };
  return { title: "Chưa lấy được thông tin", text: "Hãy bấm Thử lại. Nếu vẫn không được, gọi thầy.", icon: "warning" };
}

/** Màn lỗi khi chưa có dữ liệu nào để hiện */
export function ErrorState({ error, onRetry, retrying }: { error: unknown; onRetry: () => void; retrying?: boolean }) {
  const { online } = useNetwork();
  const e = errorText(error, online);
  return (
    <View style={st.center} testID="error-state">
      <Icon name={e.icon} size={56} color={colors.muted} />
      <T v="title" center>
        {e.title}
      </T>
      <T center>{e.text}</T>
      <Button title="Thử lại" icon="refresh" onPress={onRetry} busy={retrying} busyTitle="Đang thử lại…" style={{ alignSelf: "stretch" }} />
      <CallTeacher kind="secondary" small />
    </View>
  );
}

export function EmptyState({ text, icon = "info" }: { text: string; icon?: "info" | "circleCheck" | "calendar" | "book" }) {
  return (
    <View style={st.empty} testID="empty-state">
      <Icon name={icon} size={32} color={colors.faint} />
      <T center color={colors.muted}>
        {text}
      </T>
    </View>
  );
}

/** Dải trên cùng: mất mạng (vàng) hoặc làm mới lỗi (đỏ) khi đã có dữ liệu cũ */
export interface StaleQuery {
  data: unknown;
  error: unknown;
  dataUpdatedAt: number;
  refetch: () => unknown;
  isFetching: boolean;
}

export function StaleBanner({ q }: { q: StaleQuery }) {
  const { online } = useNetwork();
  if (!q.data) return null;
  if (!online) return <Banner tone="amber" icon="wifiOff" text={`Không có mạng · đang hiện thông tin lúc ${fmtTime(q.dataUpdatedAt)}`} testID="offline-banner" />;
  if (q.error && !q.isFetching) return <Banner tone="red" text="Chưa lấy được thông tin mới." action="Thử lại" onAction={() => q.refetch()} testID="stale-banner" />;
  return null;
}

/** Báo cổng khi thầy đã gỡ con (CHILD_NOT_FOUND) */
export function useChildNotFound(childId: string | null, error: unknown) {
  const gate = useGate();
  useEffect(() => {
    if (childId && isApiError(error) && error.code === "CHILD_NOT_FOUND") gate.reportChildNotFound(childId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [childId, error]);
}

export function LoadingCards({ n = 3 }: { n?: number }) {
  return (
    <View style={{ gap: 16 }}>
      {Array.from({ length: n }).map((_, i) => (
        <SkeletonCard key={i} lines={i === 0 ? 2 : 3} />
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  center: { alignItems: "center", gap: 14, paddingVertical: 32, paddingHorizontal: 8 },
  empty: { alignItems: "center", gap: 8, paddingVertical: 20 },
});
