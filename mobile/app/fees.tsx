/**
 * Học phí theo tháng: chỉ xem (số tiền, hạn, đã đóng, số buổi đã học). Thầy tự ghi trên web, app không có phần thanh toán
 * (tài khoản nhận, mã QR, "Tôi vừa chuyển khoản" của Đợt 4 đã bỏ 15/12/2026).
 */
import { StyleSheet, View } from "react-native";
import { Screen, T, Icon, Card, CallTeacher, colors, radius, type IconName } from "@/ui";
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
      {d?.hidden ? (
        <Card testID="fees-hidden">
          <T bold>Phần học phí do người khác trong gia đình theo dõi.</T>
          <T>Nếu cần xem, hãy nói thầy bật cho số điện thoại này.</T>
          <CallTeacher kind="secondary" />
        </Card>
      ) : d ? (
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
          {d.items.map((f) => (
            <FeeCard key={f.id} f={f} />
          ))}
          <View style={{ gap: 8 }}>
            <T center>Thắc mắc về học phí?</T>
            <CallTeacher kind="secondary" />
          </View>
        </>
      ) : null}
    </Screen>
  );
}

function FeeCard({ f }: { f: FeeItem }) {
  const u = FEE_UI[f.status];
  const remaining = Math.max(0, f.amount - f.paidAmount);
  return (
    <Card accessibilityLabel={`${formatMonth(f.month)}: ${fmtVnd(f.amount)}, ${u.label}`} testID={`fee-${f.month}`}>
      <View style={st.row}>
        <View style={{ flex: 1, gap: 2 }}>
          <T bold>{formatMonth(f.month)}</T>
          <T v="title">{fmtVnd(f.amount)}</T>
          {f.sessions != null && f.sessions > 0 ? (
            <T v="small" testID={`fee-${f.month}-sessions`}>
              Đã học {f.attended ?? 0}/{f.sessions} buổi
            </T>
          ) : null}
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
    </Card>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  badge: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.md },
});
