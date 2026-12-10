/**
 * Đi học (PLAN mục 8.3 + PLAN-ui2 mục 1): ba mục riêng — Lịch học · Điểm danh · Xin nghỉ — chọn bằng thanh trên cùng.
 * `?tab=` chọn mục; `?day=` mở bảng chi tiết ngày (mục Điểm danh); `?leaves=1` sang mục Xin nghỉ.
 */
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { Screen, T, Card, Button, Sheet, Dialog, StatusBadge, Segmented, type Segment, colors, space } from "@/ui";
import { ChildHeader } from "@/components/ChildHeader";
import { ErrorState, LoadingCards, StaleBanner, useChildNotFound } from "@/components/DataState";
import { LeaveSheet } from "@/components/LeaveSheet";
import { ScheduleSection } from "@/components/attendance/ScheduleSection";
import { AttendanceSection } from "@/components/attendance/AttendanceSection";
import { LeaveSection } from "@/components/attendance/LeaveSection";
import { api } from "@/api/endpoints";
import { isApiError } from "@/api/client";
import { qk, useAttendance, useAttendanceHistory, useLeaves } from "@/api/queries";
import { useAuth } from "@/state/auth";
import type { LeaveItem } from "@/shared/parent-api";
import { buildCells, explainDay, leaveText, type DayCell } from "@/lib/calendar";
import { fmtTime } from "@/lib/format";
import { formatWeekdayDM, vnMonth } from "@/shared/vn-date";

export type AttendanceTab = "schedule" | "attendance" | "leave";
const TABS: AttendanceTab[] = ["schedule", "attendance", "leave"];
export const isAttendanceTab = (v: unknown): v is AttendanceTab => TABS.includes(v as AttendanceTab);

export default function Attendance() {
  const auth = useAuth();
  const childId = auth.child?.id ?? null;
  const online = auth.child?.studentType === "ONLINE";
  const params = useLocalSearchParams<{ tab?: string; day?: string; t?: string; leaves?: string }>();
  const [tab, setTab] = useState<AttendanceTab>(isAttendanceTab(params.tab) ? params.tab : "attendance");
  const [month, setMonth] = useState<string | null>(null);
  const q = useAttendance(childId, month);
  useChildNotFound(childId, q.error);
  const d = q.data;
  const [openDay, setOpenDay] = useState<string | null>(null);
  const qc = useQueryClient();
  const lv = useLeaves(childId);
  const hist = useAttendanceHistory(childId);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [cancelLeave, setCancelLeave] = useState<LeaveItem | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelErr, setCancelErr] = useState<string | null>(null);
  const [justSent, setJustSent] = useState<string | null>(null);

  // Tham số mở màn (mỗi giá trị áp dụng một lần): ?tab= → chọn mục; ?leaves= → mục Xin nghỉ; ?day= → mục Điểm danh + bảng ngày
  const [appliedTab, setAppliedTab] = useState<string | undefined>();
  const tabKey = params.tab ? `${params.tab}|${params.t ?? ""}` : undefined;
  if (tabKey && tabKey !== appliedTab) {
    setAppliedTab(tabKey);
    if (isAttendanceTab(params.tab)) setTab(params.tab);
  }
  const [appliedLeaves, setAppliedLeaves] = useState<string | undefined>();
  const leavesKey = params.leaves ? `${params.leaves}|${params.t ?? ""}` : undefined;
  if (leavesKey && leavesKey !== appliedLeaves) {
    setAppliedLeaves(leavesKey);
    setLeaveOpen(false);
    setTab("leave");
  }
  const [appliedDay, setAppliedDay] = useState<string | undefined>();
  const day = params.day;
  const dayKey = day ? `${day}|${params.t ?? ""}` : undefined;
  if (day && dayKey && dayKey !== appliedDay) {
    setAppliedDay(dayKey);
    setMonth(day.slice(0, 7));
    setOpenDay(day);
    setTab("attendance");
  }

  const doCancel = async () => {
    if (!cancelLeave || !childId) return;
    setCancelBusy(true);
    setCancelErr(null);
    try {
      await api.cancelLeave(childId, cancelLeave.id);
      qc.invalidateQueries({ queryKey: qk.leaves(childId) });
      qc.invalidateQueries({ queryKey: qk.attendance(childId, cancelLeave.day.slice(0, 7)) });
      qc.invalidateQueries({ queryKey: qk.summary(childId) });
      setCancelLeave(null);
    } catch (ex) {
      setCancelErr(isApiError(ex) ? ex.message : "Chưa rút được đơn. Hãy thử lại.");
    } finally {
      setCancelBusy(false);
    }
  };

  const leaves = lv.data?.items;
  const cells = useMemo(() => (d ? buildCells({ ...d, leaves: [...(d.leaves ?? []), ...(leaves ?? [])] }) : []), [d, leaves]);
  const cell = cells.find((c) => c.day === openDay) ?? null;
  const currentMonth = d ? d.today.slice(0, 7) : vnMonth();
  const shown = month ?? d?.month ?? currentMonth;
  const loadingMonth = q.isPlaceholderData || (!!d && d.month !== shown);
  const canNext = shown < currentMonth;
  const pendingLeaves = (leaves ?? []).filter((l) => l.status === "PENDING").length;
  const onOpenDay = useCallback((dd: string) => setOpenDay(dd), []);
  const onCancel = useCallback((l: LeaveItem) => setCancelLeave(l), []);
  const onLeaveOpen = useCallback(() => setLeaveOpen(true), []);
  const firstName = auth.child?.firstName ?? "con";

  const segments: Segment<AttendanceTab>[] = [
    { key: "schedule", label: "Lịch học", icon: "calendar" },
    { key: "attendance", label: "Điểm danh", icon: "calendarCheck" },
    ...(online ? [] : [{ key: "leave" as const, label: "Xin nghỉ", icon: "calendarOff" as const, badge: pendingLeaves }]),
  ];
  const shownTab: AttendanceTab = online && tab === "leave" ? "attendance" : tab;

  return (
    <Screen refreshing={q.isFetching && !!d} onRefresh={() => q.refetch()} top={<StaleBanner q={q} />} testID="attendance">
      <ChildHeader updatedAt={q.dataUpdatedAt} fetching={q.isFetching} onRefresh={() => q.refetch()} />
      <Segmented items={segments} value={shownTab} onChange={setTab} testID="seg" />
      {!d && q.isPending ? <LoadingCards /> : null}
      {!d && q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} retrying={q.isFetching} /> : null}
      {d && shownTab === "schedule" ? <ScheduleSection schedule={d.schedule} today={d.today} firstName={firstName} /> : null}
      {d && shownTab === "attendance" ? (
        online ? (
          <Card>
            <T color={colors.muted}>{firstName} học online nên không có điểm danh tại lớp.</T>
          </Card>
        ) : (
          <AttendanceSection d={d} cells={cells} shown={shown} canNext={canNext} loadingMonth={loadingMonth} onMonth={setMonth} onOpenDay={onOpenDay} history={hist.data} firstName={firstName} />
        )
      ) : null}
      {d && shownTab === "leave" ? <LeaveSection items={leaves ?? []} today={d.today} firstName={firstName} justSent={justSent} onOpen={onLeaveOpen} onCancel={onCancel} /> : null}

      {childId && d ? (
        <LeaveSheet
          visible={leaveOpen}
          onClose={() => setLeaveOpen(false)}
          childId={childId}
          childFirstName={firstName}
          today={d.today}
          allowedDays={lv.data?.allowedDays ?? []}
          reasons={lv.data?.reasons ?? ["Con ốm", "Việc gia đình", "Lý do khác"]}
          onCreated={(l) => setJustSent(l.day)}
        />
      ) : null}
      <Dialog
        visible={!!cancelLeave}
        title={`Rút đơn xin nghỉ ${cancelLeave ? formatWeekdayDM(cancelLeave.day) : ""}?`}
        message="Thầy sẽ không thấy đơn này nữa. Bạn có thể gửi lại sau."
        confirmText="Rút đơn"
        danger
        busy={cancelBusy}
        onConfirm={doCancel}
        onCancel={() => {
          setCancelLeave(null);
          setCancelErr(null);
        }}
      >
        {cancelErr ? (
          <T v="small" bold color={colors.red}>
            {cancelErr}
          </T>
        ) : null}
      </Dialog>

      <Sheet visible={!!cell} onClose={() => setOpenDay(null)}>
        {cell ? <DayDetail cell={cell} onClose={() => setOpenDay(null)} /> : null}
      </Sheet>
    </Screen>
  );
}

function DayDetail({ cell, onClose }: { cell: DayCell; onClose: () => void }) {
  return (
    <View style={{ gap: space.md }} testID="day-detail">
      <T v="title">{formatWeekdayDM(cell.day)}</T>
      {cell.records.length ? (
        cell.records.map((r) => (
          <View key={r.slot} style={{ gap: 6 }}>
            <StatusBadge status={r.status} />
            {cell.sessions[r.slot - 1] ? <T v="small">Giờ học: {cell.sessions[r.slot - 1].startTime} đến {cell.sessions[r.slot - 1].endTime}</T> : null}
            <T v="small">Thầy điểm danh lúc {fmtTime(r.markedAt)}</T>
            {r.note ? <T>Thầy ghi: {r.note}</T> : null}
          </View>
        ))
      ) : (
        <>
          <T>{explainDay(cell)}</T>
          {cell.sessions.length ? <T v="small">Giờ học theo lịch: {cell.sessions.map((s) => `${s.startTime} đến ${s.endTime}${s.extra ? " (học bù)" : ""}`).join(", ")}</T> : null}
        </>
      )}
      {cell.leave ? (
        <T bold color={cell.leave.status === "APPROVED" ? colors.greenDark : cell.leave.status === "REJECTED" ? colors.red : colors.amber} testID="day-leave">
          {leaveText(cell.leave)}
        </T>
      ) : null}
      <Button title="Đóng" kind="secondary" onPress={onClose} />
    </View>
  );
}

