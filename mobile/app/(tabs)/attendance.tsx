/**
 * Điểm danh (giao diện 3.0, PLAN-ui2 mục 6): một trang riêng — vòng tròn tỉ lệ đi học, lịch tháng, từng buổi, 6 tháng gần đây.
 * `?day=` mở bảng chi tiết ngày (từ thông báo). Lịch học nằm ở trang mở đầu, Xin nghỉ là trang con `/leave`.
 */
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Screen, T, Icon, Card, Button, Sheet, StatusBadge, colors, pages, space } from "@/ui";
import { PageHeader } from "@/components/PageHeader";
import { ErrorState, LoadingCards, StaleBanner, useChildNotFound } from "@/components/DataState";
import { AttendanceSection } from "@/components/attendance/AttendanceSection";
import { useAttendance, useAttendanceHistory, useLeaves } from "@/api/queries";
import { useAuth } from "@/state/auth";
import { buildCells, explainDay, leaveText, type DayCell } from "@/lib/calendar";
import { fmtTime } from "@/lib/format";
import { formatWeekdayDM, vnMonth } from "@/shared/vn-date";

export default function Attendance() {
  const auth = useAuth();
  const childId = auth.child?.id ?? null;
  const online = auth.child?.studentType === "ONLINE";
  const params = useLocalSearchParams<{ day?: string; t?: string }>();
  const [month, setMonth] = useState<string | null>(null);
  const q = useAttendance(childId, month);
  useChildNotFound(childId, q.error);
  const d = q.data;
  const [openDay, setOpenDay] = useState<string | null>(null);
  const lv = useLeaves(childId);
  const hist = useAttendanceHistory(childId);

  // ?day= (mỗi giá trị áp dụng một lần; &t= để bấm lại cùng ngày vẫn mở) → sang đúng tháng + mở bảng ngày
  const [appliedDay, setAppliedDay] = useState<string | undefined>();
  const day = params.day;
  const dayKey = day ? `${day}|${params.t ?? ""}` : undefined;
  if (day && dayKey && dayKey !== appliedDay) {
    setAppliedDay(dayKey);
    setMonth(day.slice(0, 7));
    setOpenDay(day);
  }

  const leaves = lv.data?.items;
  const cells = useMemo(() => (d ? buildCells({ ...d, leaves: [...(d.leaves ?? []), ...(leaves ?? [])] }) : []), [d, leaves]);
  const cell = cells.find((c) => c.day === openDay) ?? null;
  const currentMonth = d ? d.today.slice(0, 7) : vnMonth();
  const shown = month ?? d?.month ?? currentMonth;
  const loadingMonth = q.isPlaceholderData || (!!d && d.month !== shown);
  const canNext = shown < currentMonth;
  const onOpenDay = useCallback((dd: string) => setOpenDay(dd), []);
  const firstName = auth.child?.firstName ?? "con";
  const refetch = () => q.refetch();

  return (
    <Screen
      header={<PageHeader page="att" updatedAt={q.dataUpdatedAt} fetching={q.isFetching} onRefresh={refetch} />}
      bg={pages.att.tint}
      refreshing={q.isFetching && !!d}
      onRefresh={refetch}
      top={<StaleBanner q={q} />}
      testID="attendance"
    >
      {!d && q.isPending ? <LoadingCards /> : null}
      {!d && q.error ? <ErrorState error={q.error} onRetry={refetch} retrying={q.isFetching} /> : null}
      {d ? (
        online ? (
          <Card testID="attendance-online">
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ width: 46, height: 46, borderRadius: 15, backgroundColor: pages.att.soft, alignItems: "center", justifyContent: "center" }}>
                <Icon name="monitor" size={24} color={pages.att.fg} />
              </View>
              <T color={colors.muted} style={{ flex: 1 }}>
                {firstName} học online nên không có điểm danh tại lớp. Bài làm và điểm của con vẫn xem ở trang Điểm số và Bài tập.
              </T>
            </View>
          </Card>
        ) : (
          <AttendanceSection d={d} cells={cells} shown={shown} canNext={canNext} loadingMonth={loadingMonth} onMonth={setMonth} onOpenDay={onOpenDay} history={hist.data} firstName={firstName} />
        )
      ) : null}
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

