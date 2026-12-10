/** Xin nghỉ cho con (đợt 2): chọn ngày trong danh sách ngày có buổi, chọn lý do, ghi thêm (tuỳ chọn) → gửi thầy duyệt */
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { T, Button, Sheet, colors, radius, hit } from "@/ui";
import { api } from "@/api/endpoints";
import { isApiError } from "@/api/client";
import { qk } from "@/api/queries";
import { useFontScale } from "@/state/prefs";
import type { LeaveItem } from "@/shared/parent-api";
import { formatWeekdayDM } from "@/shared/vn-date";
import { fmtRelativeDay } from "@/lib/format";

export const LEAVE_NOTE_MAX = 200;

export function LeaveSheet(p: { visible: boolean; onClose: () => void; childId: string; childFirstName: string; today: string; allowedDays: string[]; reasons: string[]; onCreated: (l: LeaveItem) => void }) {
  const qc = useQueryClient();
  const scale = useFontScale();
  const [day, setDay] = useState<string | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const reset = () => {
    setDay(null);
    setReason(null);
    setNote("");
    setErr(null);
  };
  const submit = async () => {
    if (busy) return;
    if (!day) return void setErr("Hãy chọn ngày nghỉ.");
    if (!reason) return void setErr("Hãy chọn lý do.");
    setBusy(true);
    setErr(null);
    try {
      const r = await api.createLeave(p.childId, { day, reason, note: note.trim() || undefined });
      qc.invalidateQueries({ queryKey: qk.leaves(p.childId) });
      qc.invalidateQueries({ queryKey: qk.summary(p.childId) });
      p.onCreated(r.leave);
      reset();
      p.onClose();
    } catch (ex) {
      setErr(isApiError(ex) ? ex.message : "Chưa gửi được. Hãy thử lại.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      visible={p.visible}
      onClose={() => {
        if (!busy) {
          reset();
          p.onClose();
        }
      }}
    >
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 560 }} contentContainerStyle={{ gap: 14 }} testID="leave-sheet">
        <T v="title">Xin nghỉ cho {p.childFirstName}</T>
        <T v="small">Thầy sẽ duyệt và app báo lại. Chỉ xin được ngày có buổi học tại lớp trong 30 ngày tới.</T>
        <T bold>1. Nghỉ ngày nào?</T>
        {p.allowedDays.length === 0 ? (
          <T color={colors.muted}>Không có buổi nào sắp tới để xin nghỉ. Nếu cần, hãy gọi thầy.</T>
        ) : (
          <View style={st.chips}>
            {p.allowedDays.slice(0, 12).map((d) => {
              const on = day === d;
              const rel = fmtRelativeDay(d, p.today);
              return (
                <Pressable key={d} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={formatWeekdayDM(d)} onPress={() => setDay(d)} style={[st.chip, on && st.chipOn]} testID={`leave-day-${d}`}>
                  <T bold color={on ? "#FFFFFF" : colors.text}>
                    {rel === formatWeekdayDM(d) ? rel : `${rel} · ${formatWeekdayDM(d)}`}
                  </T>
                </Pressable>
              );
            })}
          </View>
        )}
        <T bold>2. Lý do</T>
        <View style={st.chips}>
          {p.reasons.map((r) => {
            const on = reason === r;
            return (
              <Pressable key={r} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => setReason(r)} style={[st.chip, on && st.chipOn]} testID={`leave-reason-${r}`}>
                <T bold color={on ? "#FFFFFF" : colors.text}>
                  {r}
                </T>
              </Pressable>
            );
          })}
        </View>
        <T bold>3. Ghi thêm cho thầy (không bắt buộc)</T>
        <TextInput
          value={note}
          onChangeText={setNote}
          maxLength={LEAVE_NOTE_MAX}
          multiline
          placeholder="Ví dụ: con sốt, đi khám buổi chiều"
          placeholderTextColor={colors.faint}
          accessibilityLabel="Ghi thêm cho thầy"
          style={[st.input, { fontSize: 17 * scale }]}
          testID="leave-note"
        />
        {err ? (
          <T v="small" bold color={colors.red} accessibilityRole="alert">
            {err}
          </T>
        ) : null}
        <Button title="Gửi thầy duyệt" onPress={submit} busy={busy} busyTitle="Đang gửi…" disabled={p.allowedDays.length === 0} testID="leave-submit" />
        <Button title="Không gửi nữa" kind="ghost" onPress={() => (reset(), p.onClose())} disabled={busy} />
      </ScrollView>
    </Sheet>
  );
}

const st = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: hit.min, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.md, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.card, justifyContent: "center" },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  input: { minHeight: 80, borderWidth: 2, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.card, paddingHorizontal: 14, paddingVertical: 10, color: colors.text, textAlignVertical: "top" },
});
