/** Học phí theo tháng (đợt 3): chỉ xem và nhắc, đóng trực tiếp cho thầy */
import { StyleSheet, View } from "react-native";
import { Screen, T, Icon, Card, Divider, CallTeacher, colors, radius, type IconName } from "@/ui";
import { ChildHeader } from "@/components/ChildHeader";
import { EmptyState, ErrorState, LoadingCards, useChildNotFound } from "@/components/DataState";
import { useFees } from "@/api/queries";
import { useAuth } from "@/state/auth";
import type { FeeItem } from "@/shared/parent-api";
import { formatDMY, formatMonth, vnDay } from "@/shared/vn-date";

export const fmtVnd = (n: number) => `${n.toLocaleString("vi-VN")} đ`;

export const FEE_UI: Record<FeeItem["status"], { label: string; bg: string; fg: string; icon: IconName }> = {
  paid: { label: "Đã đóng", bg: colors.greenSoft, fg: colors.greenDark, icon: "circleCheck" },
  due_soon: { label: "Sắp tới hạn", bg: colors.amberSoft, fg: colors.amber, icon: "hourglass" },
  overdue: { label: "Quá hạn", bg: colors.redSoft, fg: colors.red, icon: "warning" },
  unpaid: { label: "Chưa đóng", bg: colors.slateSoft, fg: colors.muted, icon: "wallet" },
};

export default function Fees() {
  const auth = useAuth();
  const childId = auth.child?.id ?? null;
  const q = useFees(childId);
  useChildNotFound(childId, q.error);
  const d = q.data;
  return (
    <Screen title="Học phí" back refreshing={q.isFetching && !!d} onRefresh={() => q.refetch()} testID="fees">
      <ChildHeader />
      {!d && q.isPending ? <LoadingCards /> : null}
      {!d && q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} retrying={q.isFetching} /> : null}
      {d ? (
        <>
          <Card style={{ backgroundColor: d.unpaidTotal > 0 ? colors.amberSoft : colors.greenSoft, borderColor: d.unpaidTotal > 0 ? colors.amberLine : colors.greenSoft }}>
            <T v="label" color={d.unpaidTotal > 0 ? colors.amber : colors.greenDark}>
              CÒN PHẢI ĐÓNG
            </T>
            <T v="big" color={d.unpaidTotal > 0 ? colors.amber : colors.greenDark} testID="fees-unpaid">
              {fmtVnd(d.unpaidTotal)}
            </T>
            <T v="small" color={d.unpaidTotal > 0 ? colors.amber : colors.greenDark}>
              {d.unpaidTotal > 0 ? "Đóng trực tiếp cho thầy hoặc theo hướng dẫn thầy nhắn. App không thu tiền." : "Gia đình đã đóng đủ. Cảm ơn!"}
            </T>
          </Card>
          {d.items.length === 0 ? <EmptyState text="Thầy chưa ghi khoản học phí nào." /> : null}
          {d.items.length > 0 ? (
            <Card>
              {d.items.map((f, i) => (
                <View key={f.id}>
                  {i > 0 ? <Divider /> : null}
                  <FeeRow f={f} />
                </View>
              ))}
            </Card>
          ) : null}
          <View style={{ gap: 8 }}>
            <T center>Thắc mắc về học phí?</T>
            <CallTeacher kind="secondary" />
          </View>
        </>
      ) : null}
    </Screen>
  );
}

function FeeRow({ f }: { f: FeeItem }) {
  const u = FEE_UI[f.status];
  const remaining = Math.max(0, f.amount - f.paidAmount);
  return (
    <View style={st.row} accessibilityLabel={`${formatMonth(f.month)}: ${fmtVnd(f.amount)}, ${u.label}`} testID={`fee-${f.month}`}>
      <View style={{ flex: 1, gap: 2 }}>
        <T bold>{formatMonth(f.month)}</T>
        <T v="title">{fmtVnd(f.amount)}</T>
        {f.status === "paid" && f.paidAt ? <T v="small">Thầy ghi nhận ngày {formatDMY(vnDay(new Date(f.paidAt)))}</T> : null}
        {f.status !== "paid" && f.dueDay ? <T v="small">Hạn đóng: {formatDMY(f.dueDay)}</T> : null}
        {f.status !== "paid" && f.paidAmount > 0 ? <T v="small">Đã đóng {fmtVnd(f.paidAmount)} · còn {fmtVnd(remaining)}</T> : null}
        {f.note ? <T v="small">Thầy ghi: {f.note}</T> : null}
      </View>
      <View style={[st.badge, { backgroundColor: u.bg }]}>
        <Icon name={u.icon} size={18} color={u.fg} />
        <T v="small" bold color={u.fg}>
          {u.label}
        </T>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  badge: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.md },
});
