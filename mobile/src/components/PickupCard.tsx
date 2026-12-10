/** Thẻ "Lớp về muộn" dùng ở trang Lịch học và màn /pickup/[id]: giờ ra cổng mới + 2 nút một chạm (bấm lại thì đổi) */
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { T, Icon, Button, colors, radius, space } from "@/ui";
import { api } from "@/api/endpoints";
import { isApiError } from "@/api/client";
import { qk } from "@/api/queries";
import { useAuth } from "@/state/auth";
import type { PickupItem, PickupReply } from "@/shared/parent-api";
import { pronouns, cap } from "@/shared/pronouns";
import { vnDay } from "@/shared/vn-date";

export const REPLY_LABEL: Record<PickupReply, string> = { OK: "Đã biết, con cứ học nốt", WAITING: "Xe đang đợi sẵn ở cổng" };

export function PickupCard({ p, today, big }: { p: PickupItem; today?: string; big?: boolean }) {
  const qc = useQueryClient();
  const auth = useAuth();
  const [reply, setReply] = useState<PickupReply | null>(p.myReply);
  const [busy, setBusy] = useState<PickupReply | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const w = pronouns(auth.child?.relation);
  const past = p.day !== (today ?? vnDay());
  const send = async (r: PickupReply) => {
    if (busy) return;
    setBusy(r);
    setErr(null);
    try {
      const res = await api.replyPickup(p.id, r);
      setReply(res.pickup.myReply);
      qc.setQueryData(qk.pickup(p.id), res);
      if (auth.child) qc.invalidateQueries({ queryKey: qk.summary(auth.child.id) });
    } catch (ex) {
      setErr(isApiError(ex) ? ex.message : "Chưa gửi được. Hãy thử lại.");
    } finally {
      setBusy(null);
    }
  };
  return (
    <View style={st.card} testID="pickup-card" accessibilityLabel={`Lớp ${p.className} về muộn ${p.minutes} phút, tan lúc ${p.endTime}`}>
      <View style={st.head}>
        <Icon name="clock" size={24} color={colors.amber} />
        <T v="label" color={colors.amber}>
          LỚP {p.className.toUpperCase()} VỀ MUỘN {p.minutes} PHÚT
        </T>
      </View>
      <T v={big ? "big" : "heading"} color={colors.text} testID="pickup-end">
        Tan lúc {p.endTime}
      </T>
      <T>
        Thay vì {p.originalEndTime}. {p.childFirstName} sẽ ra cổng ngay sau đó.{p.note ? ` Thầy ghi: ${p.note}.` : ""}
      </T>
      {past ? (
        <T v="small" color={colors.muted}>
          Buổi học này đã qua.
        </T>
      ) : reply ? (
        <View style={st.replied} testID="pickup-replied">
          <Icon name="circleCheck" size={22} color={colors.greenDark} />
          <T bold color={colors.greenDark} style={{ flex: 1 }}>
            {cap(w.you)} đã trả lời: {REPLY_LABEL[reply]}. Thầy đã nhận.
          </T>
        </View>
      ) : null}
      {!past ? (
        <View style={{ gap: space.sm }}>
          <Button title={REPLY_LABEL.OK} kind={reply === "OK" ? "primary" : "secondary"} icon="check" onPress={() => send("OK")} busy={busy === "OK"} disabled={busy !== null} testID="pickup-ok" />
          <Button title={REPLY_LABEL.WAITING} kind={reply === "WAITING" ? "primary" : "secondary"} icon="phone" onPress={() => send("WAITING")} busy={busy === "WAITING"} disabled={busy !== null} testID="pickup-waiting" />
        </View>
      ) : null}
      {err ? (
        <T color={colors.red} bold>
          {err}
        </T>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: colors.amberSoft, borderRadius: radius.lg, padding: space.lg, gap: space.sm, borderWidth: 2, borderColor: colors.amberLine },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  replied: { flexDirection: "row", alignItems: "center", gap: 8 },
});
