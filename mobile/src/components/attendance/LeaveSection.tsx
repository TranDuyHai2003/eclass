/** Nội dung trang con "Xin nghỉ cho con" (đợt 2; giao diện 3.0 mở từ Lịch học hoặc Thêm): đơn sắp tới / chờ duyệt, nút mở tấm gửi đơn, lịch sử đơn đã xong */
import { memo } from "react";
import { StyleSheet, View } from "react-native";
import { T, Icon, Card, SectionTitle, Divider, Button, colors } from "@/ui";
import type { LeaveItem } from "@/shared/parent-api";
import { leaveText } from "@/lib/calendar";
import { formatWeekdayDM } from "@/shared/vn-date";

const UI: Record<LeaveItem["status"], { icon: "circleCheck" | "x" | "hourglass" | "minus"; color: string }> = {
  APPROVED: { icon: "circleCheck", color: colors.green },
  REJECTED: { icon: "x", color: colors.red },
  PENDING: { icon: "hourglass", color: colors.amber },
  CANCELLED: { icon: "minus", color: colors.faint },
};

export const LeaveSection = memo(function LeaveSection({ items, today, firstName, justSent, onOpen, onCancel }: { items: LeaveItem[]; today: string; firstName: string; justSent: string | null; onOpen: () => void; onCancel: (l: LeaveItem) => void }) {
  const active = items.filter((l) => l.status !== "CANCELLED" && (l.day >= today || l.status === "PENDING"));
  const past = items.filter((l) => !active.includes(l)).slice(0, 10);
  return (
    <>
      <Card testID="leave-card">
        <SectionTitle title={`Gửi đơn xin nghỉ cho ${firstName}`} icon="calendarOff" iconColor={colors.primary} iconBg={colors.primarySoft} />
        <T v="small">Chọn buổi, chọn lý do, thầy duyệt xong app sẽ báo. Chỉ xin được buổi tại lớp trong 30 ngày tới.</T>
        {justSent ? (
          <View style={st.sent} testID="leave-sent">
            <Icon name="circleCheck" size={22} color={colors.greenDark} />
            <T bold color={colors.greenDark} style={{ flex: 1 }}>
              Đã gửi đơn xin nghỉ {formatWeekdayDM(justSent)}. Thầy duyệt xong app sẽ báo.
            </T>
          </View>
        ) : null}
        <Button title="Viết đơn xin nghỉ" kind="primary" icon="calendarCheck" onPress={onOpen} testID="leave-open" />
      </Card>
      <Card>
        <SectionTitle title="Đơn sắp tới" icon="hourglass" iconColor={colors.amber} iconBg={colors.amberSoft} />
        {active.length === 0 ? <T color={colors.muted}>Không có đơn nào đang chờ hay sắp tới.</T> : null}
        {active.map((l, i) => (
          <View key={l.id}>
            {i > 0 ? <Divider /> : null}
            <View style={st.leaveRow} testID={`leave-${l.id}`}>
              <Icon name={UI[l.status].icon} size={22} color={UI[l.status].color} />
              <View style={{ flex: 1 }}>
                <T bold>{formatWeekdayDM(l.day)}</T>
                <T v="small">{leaveText(l)}</T>
              </View>
              {l.status === "PENDING" ? <Button title="Rút đơn" kind="ghost" small onPress={() => onCancel(l)} testID={`leave-cancel-${l.id}`} /> : null}
            </View>
          </View>
        ))}
      </Card>
      {past.length > 0 ? (
        <Card testID="leave-history">
          <SectionTitle title="Đơn đã qua" icon="doc" iconColor={colors.muted} iconBg={colors.slateSoft} />
          {past.map((l, i) => (
            <View key={l.id}>
              {i > 0 ? <Divider /> : null}
              <View style={st.leaveRow}>
                <Icon name={UI[l.status].icon} size={20} color={UI[l.status].color} />
                <View style={{ flex: 1 }}>
                  <T>{formatWeekdayDM(l.day)}</T>
                  <T v="tiny">{leaveText(l)}</T>
                </View>
              </View>
            </View>
          ))}
        </Card>
      ) : null}
    </>
  );
});

const st = StyleSheet.create({
  leaveRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 },
  sent: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.greenSoft, borderRadius: 12, padding: 12 },
});
