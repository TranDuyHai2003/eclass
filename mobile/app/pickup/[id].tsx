/** Lớp về muộn (Đợt 4 "Đón con êm ái"): giờ ra cổng mới thật to + 2 nút một chạm "Đã biết" / "Xe đang đợi ở cổng" */
import { useLocalSearchParams, useRouter } from "expo-router";
import { Screen, T, Card, Button, CallTeacher, colors, space } from "@/ui";
import { ErrorState, LoadingCards } from "@/components/DataState";
import { PickupCard } from "@/components/PickupCard";
import { usePickup } from "@/api/queries";

export default function Pickup() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const q = usePickup(id ?? null);
  return (
    <Screen title="Lớp về muộn" back refreshing={q.isFetching && !!q.data} onRefresh={() => q.refetch()} testID="pickup">
      {!q.data && q.isPending ? <LoadingCards n={1} /> : null}
      {!q.data && q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} retrying={q.isFetching} /> : null}
      {q.data ? (
        <>
          <PickupCard p={q.data.pickup} today={q.data.serverTime.slice(0, 10)} big />
          <Card>
            <T color={colors.muted}>Thầy sẽ thấy câu trả lời của {`gia đình`} ngay trên bảng điểm danh. Nếu cần gấp, hãy gọi thầy.</T>
            <CallTeacher kind="secondary" />
          </Card>
          <Button title="Về Trang chính" kind="ghost" onPress={() => router.replace("/")} style={{ marginTop: space.sm }} />
        </>
      ) : null}
    </Screen>
  );
}
