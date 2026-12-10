/**
 * Sau buổi vắng (Đợt 4 "Luật 3"): mở từ thông báo "chưa đến lớp" → 3 nút to: Con ốm / Nhà có việc → thầy ghi nghỉ có phép ngay;
 * Nhắn với thầy → khung chat. Không hỏi thêm gì.
 */
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { Screen, T, Icon, Card, Button, CallTeacher, colors, space, radius } from "@/ui";
import { ChildHeader } from "@/components/ChildHeader";
import { api } from "@/api/endpoints";
import { isApiError } from "@/api/client";
import { qk } from "@/api/queries";
import { useAuth } from "@/state/auth";
import { pronouns, cap } from "@/shared/pronouns";
import { formatWeekdayDM } from "@/shared/vn-date";

const REASONS = [
  { reason: "Con ốm", title: (n: string) => `${n} bị ốm ở nhà`, icon: "warning" as const },
  { reason: "Việc gia đình", title: () => "Nhà có việc bận", icon: "home" as const },
];

export default function Absence() {
  const router = useRouter();
  const qc = useQueryClient();
  const auth = useAuth();
  const { day } = useLocalSearchParams<{ day?: string }>();
  const child = auth.child;
  const name = child?.firstName ?? "con";
  const w = pronouns(child?.relation);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const pick = async (reason: string) => {
    if (!child || !day || busy) return;
    setBusy(reason);
    setErr(null);
    try {
      await api.explainAbsence(child.id, { day, reason });
      qc.invalidateQueries({ queryKey: qk.summary(child.id) });
      qc.invalidateQueries({ queryKey: qk.attendance(child.id, day.slice(0, 7)) });
      qc.invalidateQueries({ queryKey: qk.leaves(child.id) });
      setDone(reason);
    } catch (ex) {
      setErr(isApiError(ex) ? ex.message : "Chưa gửi được. Hãy thử lại hoặc gọi thầy.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen title="Hôm nay con nghỉ học" back testID="absence">
      <ChildHeader />
      {!day ? (
        <Card>
          <T>Không rõ buổi nào. Hãy mở từ thông báo của thầy hoặc xem trang Điểm danh.</T>
          <Button title="Xem điểm danh" kind="secondary" onPress={() => router.replace("/attendance")} />
        </Card>
      ) : done ? (
        <Card style={{ backgroundColor: colors.greenSoft, borderColor: colors.greenSoft }} testID="absence-done">
          <View style={st.doneRow}>
            <Icon name="circleCheck" size={32} color={colors.greenDark} />
            <T v="title" color={colors.greenDark} style={{ flex: 1 }}>
              Thầy đã ghi {name} nghỉ có phép {formatWeekdayDM(day)}
            </T>
          </View>
          <T color={colors.greenDark}>Lý do: {done}. {cap(w.you)} không cần làm gì thêm. Khi {name} đi học lại, thầy sẽ hướng dẫn bù bài.</T>
          <Button title="Xong, về Lịch học" onPress={() => router.replace("/")} testID="absence-home" />
        </Card>
      ) : (
        <>
          <View style={st.hero} testID="absence-hero">
            <Icon name="calendarOff" size={30} color={colors.primaryDark} />
            <T v="title" color={colors.primaryDark} style={{ flex: 1 }}>
              {cap(w.you)} ơi, hôm nay thầy chưa thấy {name} ở lớp ({formatWeekdayDM(day)})
            </T>
          </View>
          <T>Nếu {name} nghỉ vì một trong hai lý do dưới đây, {w.you} bấm chọn để thầy ghi &quot;nghỉ có phép&quot; ngay, không cần gọi hay nhắn.</T>
          <View style={{ gap: space.md }}>
            {REASONS.map((r) => (
              <Button key={r.reason} title={r.title(name)} icon={r.icon} onPress={() => pick(r.reason)} busy={busy === r.reason} disabled={busy !== null} testID={`absence-${r.reason}`} />
            ))}
            <Button title="Nhắn với thầy" kind="secondary" icon="chat" onPress={() => router.push("/messages")} disabled={busy !== null} testID="absence-message" />
          </View>
          {err ? (
            <T color={colors.red} bold testID="absence-error">
              {err}
            </T>
          ) : null}
          <View style={{ gap: space.sm }}>
            <T center color={colors.muted}>
              Nếu có nhầm lẫn (con có đi học), hãy gọi thầy.
            </T>
            <CallTeacher kind="secondary" />
          </View>
        </>
      )}
    </Screen>
  );
}

const st = StyleSheet.create({
  hero: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.primarySoft, borderRadius: radius.lg, padding: space.lg },
  doneRow: { flexDirection: "row", alignItems: "center", gap: 12 },
});
