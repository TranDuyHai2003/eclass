/** Trạng thái điểm danh: màu + chữ + biểu tượng vẽ, lời đời thường (PLAN mục 8.1) */
import { StyleSheet, View } from "react-native";
import { T } from "./Text";
import { Icon, type IconName } from "./Icon";
import { colors } from "./theme";
import type { AttendanceStatus } from "@/lib/format";

export const STATUS_UI: Record<AttendanceStatus, { label: string; short: string; icon: IconName; fg: string; bg: string }> = {
  PRESENT: { label: "Có đi học", short: "Có đi học", icon: "check", fg: colors.greenDark, bg: colors.greenSoft },
  LATE: { label: "Đi muộn", short: "Đi muộn", icon: "clock", fg: colors.amber, bg: colors.amberSoft },
  ABSENT_EXCUSED: { label: "Nghỉ có phép", short: "Có phép", icon: "doc", fg: colors.primaryDark, bg: colors.primarySoft },
  ABSENT_UNEXCUSED: { label: "Nghỉ không phép", short: "Không phép", icon: "x", fg: colors.red, bg: colors.redSoft },
};

export function StatusBadge({ status, size = "md" }: { status: AttendanceStatus; size?: "sm" | "md" }) {
  const u = STATUS_UI[status];
  const sm = size === "sm";
  return (
    <View style={[st.badge, { backgroundColor: u.bg, paddingVertical: sm ? 3 : 6, paddingHorizontal: sm ? 8 : 12 }]}>
      <Icon name={u.icon} size={sm ? 16 : 20} color={u.fg} />
      <T v={sm ? "tiny" : "small"} bold color={u.fg}>
        {u.label}
      </T>
    </View>
  );
}

const st = StyleSheet.create({ badge: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, alignSelf: "flex-start" } });
