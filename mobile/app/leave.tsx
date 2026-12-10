/**
 * Xin nghỉ cho con — trang con (giao diện 3.0, PLAN-ui2 mục 6), mở từ nút "Xin nghỉ" ở Lịch học hoặc dòng ở trang Thêm:
 * gửi đơn (chọn buổi + lý do), đơn sắp tới (rút đơn đang chờ), đơn đã qua. Con học online thì không xin nghỉ.
 */
import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Screen, T, Card, Dialog, colors, pages } from "@/ui";
import { PageHeader } from "@/components/PageHeader";
import { ErrorState, LoadingCards, StaleBanner, useChildNotFound } from "@/components/DataState";
import { LeaveSheet } from "@/components/LeaveSheet";
import { LeaveSection } from "@/components/attendance/LeaveSection";
import { api } from "@/api/endpoints";
import { isApiError } from "@/api/client";
import { qk, useLeaves } from "@/api/queries";
import { useAuth } from "@/state/auth";
import type { LeaveItem } from "@/shared/parent-api";
import { formatWeekdayDM, vnDay } from "@/shared/vn-date";

export default function Leave() {
  const auth = useAuth();
  const qc = useQueryClient();
  const childId = auth.child?.id ?? null;
  const online = auth.child?.studentType === "ONLINE";
  const firstName = auth.child?.firstName ?? "con";
  const lv = useLeaves(online ? null : childId);
  useChildNotFound(childId, lv.error);
  const d = lv.data;
  const today = vnDay(d?.serverTime ? new Date(d.serverTime) : new Date());
  const [open, setOpen] = useState(false);
  const [cancel, setCancel] = useState<LeaveItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [justSent, setJustSent] = useState<string | null>(null);
  const onOpen = useCallback(() => setOpen(true), []);
  const onCancel = useCallback((l: LeaveItem) => setCancel(l), []);
  const refetch = () => lv.refetch();

  const doCancel = async () => {
    if (!cancel || !childId) return;
    setBusy(true);
    setErr(null);
    try {
      await api.cancelLeave(childId, cancel.id);
      qc.invalidateQueries({ queryKey: qk.leaves(childId) });
      qc.invalidateQueries({ queryKey: qk.attendance(childId, cancel.day.slice(0, 7)) });
      qc.invalidateQueries({ queryKey: qk.summary(childId) });
      setCancel(null);
    } catch (ex) {
      setErr(isApiError(ex) ? ex.message : "Chưa rút được đơn. Hãy thử lại.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      header={<PageHeader page="sched" back title="Xin nghỉ cho con" note="Thầy duyệt xong app sẽ báo" updatedAt={lv.dataUpdatedAt} fetching={lv.isFetching} onRefresh={online ? undefined : refetch} />}
      bg={pages.sched.tint}
      refreshing={lv.isFetching && !!d}
      onRefresh={online ? undefined : refetch}
      top={<StaleBanner q={lv} />}
      testID="leave"
    >
      {online ? (
        <Card testID="leave-online">
          <T color={colors.muted}>{firstName} học online nên không cần xin nghỉ buổi học tại lớp. Có việc cần báo, bạn nhắn hoặc gọi thầy.</T>
        </Card>
      ) : null}
      {!online && !d && lv.isPending ? <LoadingCards /> : null}
      {!online && !d && lv.error ? <ErrorState error={lv.error} onRetry={refetch} retrying={lv.isFetching} /> : null}
      {!online && d ? <LeaveSection items={d.items} today={today} firstName={firstName} justSent={justSent} onOpen={onOpen} onCancel={onCancel} /> : null}
      {!online && childId && d ? (
        <LeaveSheet visible={open} onClose={() => setOpen(false)} childId={childId} childFirstName={firstName} today={today} allowedDays={d.allowedDays} reasons={d.reasons} onCreated={(l) => setJustSent(l.day)} />
      ) : null}
      <Dialog
        visible={!!cancel}
        title={`Rút đơn xin nghỉ ${cancel ? formatWeekdayDM(cancel.day) : ""}?`}
        message="Thầy sẽ không thấy đơn này nữa. Bạn có thể gửi lại sau."
        confirmText="Rút đơn"
        danger
        busy={busy}
        onConfirm={doCancel}
        onCancel={() => {
          setCancel(null);
          setErr(null);
        }}
      >
        {err ? (
          <T v="small" bold color={colors.red}>
            {err}
          </T>
        ) : null}
      </Dialog>
    </Screen>
  );
}
