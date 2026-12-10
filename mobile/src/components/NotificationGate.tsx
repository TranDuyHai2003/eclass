/** Màn chặn "Bật thông báo" (Đợt 4 "Luật 1"): giải thích ngắn, một nút chính; từ chối hẳn → mở Cài đặt; iOS có "Để sau" */
import { Linking, Platform, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { T, Icon, Button, CallTeacher, colors, space } from "@/ui";
import { canSkipGate, type GateMode } from "@/lib/notification-gate";

export function NotificationGate(p: { mode: Exclude<GateMode, "none">; childName: string; busy: boolean; onAsk: () => void; onRecheck: () => void; onSkip: () => void }) {
  const settings = p.mode === "settings";
  return (
    <SafeAreaView style={st.safe} testID="notification-gate">
      <View style={st.body}>
        <View style={st.circle}>
          <Icon name="bell" size={56} color={colors.primary} />
        </View>
        <T v="heading" center accessibilityRole="header">
          Bật thông báo để không lỡ việc của {p.childName}
        </T>
        <T center>App chỉ báo những việc cần biết: {p.childName} vắng học, lớp về muộn, thầy nhắn. Mỗi tuần chỉ vài lần, không báo đêm khuya.</T>
        {settings ? <T center color={colors.muted}>Điện thoại đang tắt thông báo của app. Hãy mở Cài đặt, bật &quot;Thông báo&quot; cho app Thật dễ học Toán rồi quay lại.</T> : null}
        <View style={{ alignSelf: "stretch", gap: space.md, marginTop: space.md }}>
          {settings ? (
            <>
              <Button title="Mở Cài đặt điện thoại" icon="bell" onPress={() => Linking.openSettings().catch(() => {})} testID="gate-settings" />
              <Button title="Tôi đã bật, kiểm tra lại" kind="secondary" icon="refresh" onPress={p.onRecheck} busy={p.busy} testID="gate-recheck" />
            </>
          ) : (
            <Button title="Bật thông báo" icon="bell" onPress={p.onAsk} busy={p.busy} busyTitle="Đang hỏi…" testID="gate-ask" />
          )}
          {canSkipGate(Platform.OS) ? <Button title="Để sau" kind="ghost" small onPress={p.onSkip} testID="gate-skip" /> : null}
          <CallTeacher prefix="Không làm được? Gọi thầy" kind="secondary" />
        </View>
      </View>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.xl, gap: space.md },
  circle: { width: 104, height: 104, borderRadius: 52, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center", marginBottom: space.sm },
});
