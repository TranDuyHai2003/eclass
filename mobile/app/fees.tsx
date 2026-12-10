/**
 * Học phí theo tháng (đợt 3 + Đợt 4 "Học phí không ngại"): số buổi đã học, nội dung chuyển khoản, mã VietQR,
 * nút "Tôi vừa chuyển khoản" (khoá 24 giờ, thầy nhận chuông). App không thu tiền; không có tài khoản thì đóng trực tiếp.
 */
import { useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { Screen, T, Icon, Card, Divider, Button, CallTeacher, colors, radius, space, type IconName } from "@/ui";
import { ChildHeader } from "@/components/ChildHeader";
import { EmptyState, ErrorState, LoadingCards, useChildNotFound } from "@/components/DataState";
import { api } from "@/api/endpoints";
import { isApiError } from "@/api/client";
import { qk, useFees } from "@/api/queries";
import { useAuth } from "@/state/auth";
import type { FeeItem, Fees as FeesData } from "@/shared/parent-api";
import { formatDMY, formatMonth, vnDay } from "@/shared/vn-date";

export const fmtVnd = (n: number) => `${n.toLocaleString("vi-VN")} đ`;
/** Sau khi bấm "Tôi vừa chuyển khoản", nút khoá 24 giờ (trùng CLAIM_LOCK_MS phía web) */
export const CLAIM_LOCK_MS = 24 * 3_600_000;

export const FEE_UI: Record<FeeItem["status"], { label: string; bg: string; fg: string; icon: IconName }> = {
  paid: { label: "Đã đóng", bg: colors.greenSoft, fg: colors.greenDark, icon: "circleCheck" },
  due_soon: { label: "Sắp tới hạn", bg: colors.amberSoft, fg: colors.amber, icon: "hourglass" },
  overdue: { label: "Quá hạn", bg: colors.redSoft, fg: colors.red, icon: "warning" },
  unpaid: { label: "Chưa đóng", bg: colors.slateSoft, fg: colors.muted, icon: "wallet" },
};

export function claimLocked(f: Pick<FeeItem, "claimedAt">, now: number) {
  return !!f.claimedAt && now - Date.parse(f.claimedAt) < CLAIM_LOCK_MS;
}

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
              {d.unpaidTotal > 0 ? (d.bank ? "Chuyển khoản theo mã bên dưới hoặc đóng trực tiếp cho thầy. App không thu tiền." : "Đóng trực tiếp cho thầy hoặc theo hướng dẫn thầy nhắn. App không thu tiền.") : "Gia đình đã đóng đủ. Cảm ơn!"}
            </T>
          </Card>
          {d.bank ? (
            <Card testID="fees-bank">
              <T v="label">TÀI KHOẢN NHẬN HỌC PHÍ</T>
              <T v="title">{d.bank.holder}</T>
              <T>
                {d.bank.bankCode} · {d.bank.account}
              </T>
              <T v="small" color={colors.muted}>
                Chỉ chuyển vào đúng tài khoản này. Thầy không bao giờ nhắn đổi số tài khoản.
              </T>
            </Card>
          ) : null}
          {d.items.length === 0 ? <EmptyState text="Thầy chưa ghi khoản học phí nào." /> : null}
          {d.items.map((f) => (
            <FeeCard key={f.id} f={f} childId={childId!} bank={d.bank ?? null} now={Date.parse(d.serverTime)} />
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

function FeeCard({ f, childId, bank, now }: { f: FeeItem; childId: string; bank: FeesData["bank"]; now: number }) {
  const qc = useQueryClient();
  const u = FEE_UI[f.status];
  const remaining = Math.max(0, f.amount - f.paidAmount);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [claimed, setClaimed] = useState<string | null>(f.claimedAt ?? null);
  const locked = claimLocked({ claimedAt: claimed }, now);
  const claim = async () => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await api.claimFee(childId, f.id);
      setClaimed(res.fee.claimedAt ?? new Date().toISOString());
      qc.invalidateQueries({ queryKey: qk.fees(childId) });
    } catch (ex) {
      setErr(isApiError(ex) ? ex.message : "Chưa báo được. Hãy thử lại hoặc gọi thầy.");
    } finally {
      setBusy(false);
    }
  };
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
      {f.status !== "paid" && bank && f.transferContent ? (
        <>
          <Divider />
          <T v="label">NỘI DUNG CHUYỂN KHOẢN</T>
          <View style={st.content} testID={`fee-${f.month}-content`}>
            <T v="title" center selectable>
              {f.transferContent}
            </T>
          </View>
          <T v="small" color={colors.muted}>
            Ghi đúng dòng này khi chuyển để thầy nhận ra ngay. Hoặc quét mã dưới bằng app ngân hàng, mọi thứ đã điền sẵn.
          </T>
          {f.qrUrl ? <Image source={{ uri: f.qrUrl }} style={st.qr} resizeMode="contain" accessibilityLabel="Mã QR chuyển khoản" testID={`fee-${f.month}-qr`} /> : null}
        </>
      ) : null}
      {f.status !== "paid" ? (
        <>
          <Divider />
          {locked ? (
            <View style={st.claimed} testID={`fee-${f.month}-claimed`}>
              <Icon name="circleCheck" size={22} color={colors.greenDark} />
              <T bold color={colors.greenDark} style={{ flex: 1 }}>
                Đã báo thầy lúc {new Date(claimed!).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}. Thầy sẽ kiểm tra và ghi nhận, không cần báo lại.
              </T>
            </View>
          ) : (
            <Button title="Tôi vừa chuyển khoản" icon="check" onPress={claim} busy={busy} testID={`fee-${f.month}-claim`} />
          )}
          {err ? (
            <T color={colors.red} bold>
              {err}
            </T>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  badge: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.md },
  content: { backgroundColor: colors.yellowMark, borderRadius: radius.md, padding: space.md },
  qr: { width: "100%", aspectRatio: 1, maxHeight: 360, alignSelf: "center", borderRadius: radius.md, backgroundColor: colors.card },
  claimed: { flexDirection: "row", alignItems: "center", gap: 8 },
});
