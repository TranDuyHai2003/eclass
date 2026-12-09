/** (Cần cập nhật) · (App đang được nâng cấp) · hộp "Thầy đã gỡ An" — hình vẽ, tiêu đề, một câu, một nút chính, kèm Gọi thầy (PLAN mục 8.3, 9) */
import { Linking, Platform, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { T, Icon, Button, CallTeacher, Dialog, colors, space } from "@/ui";
import { useConfig } from "@/state/config";
import { useGate } from "@/state/gate";

const STORE_URL = Platform.select({
  ios: process.env.EXPO_PUBLIC_IOS_STORE_URL || "https://teacherduc.me/p/app",
  default: process.env.EXPO_PUBLIC_ANDROID_STORE_URL || "https://teacherduc.me/p/app",
});

function Frame({ icon, title, text, children }: { icon: "download" | "wrench"; title: string; text: string; children: React.ReactNode }) {
  return (
    <SafeAreaView style={st.safe}>
      <View style={st.body}>
        <View style={st.circle}>
          <Icon name={icon} size={56} color={colors.primary} />
        </View>
        <T v="heading" center accessibilityRole="header">
          {title}
        </T>
        <T center>{text}</T>
        <View style={{ alignSelf: "stretch", gap: space.md, marginTop: space.md }}>{children}</View>
      </View>
    </SafeAreaView>
  );
}

export function UpdateScreen() {
  const { refresh } = useConfig();
  return (
    <Frame icon="download" title="Cần cập nhật app" text="Bản app này đã cũ. Hãy cập nhật lên bản mới trên kho ứng dụng rồi mở lại.">
      <Button title="Cập nhật ngay" icon="download" onPress={() => Linking.openURL(STORE_URL).catch(() => {})} testID="update-now" />
      <Button title="Đã cập nhật xong, mở lại" kind="secondary" onPress={() => refresh()} />
      <CallTeacher prefix="Không làm được? Gọi thầy" />
    </Frame>
  );
}

export function MaintenanceScreen() {
  const { config, refresh } = useConfig();
  const gate = useGate();
  return (
    <Frame icon="wrench" title="App đang được nâng cấp" text={config.maintenanceMessage || "App đang được nâng cấp, hãy quay lại sau ít phút."}>
      <Button title="Thử lại" icon="refresh" onPress={() => refresh()} testID="maintenance-retry" />
      <Button title="Xem thông tin lần trước" kind="secondary" onPress={() => gate.setViewOld(true)} testID="maintenance-view-old" />
      <CallTeacher />
    </Frame>
  );
}

export function RemovedChildDialog() {
  const gate = useGate();
  return (
    <Dialog
      visible={!!gate.removedChild}
      title={`Thầy đã gỡ ${gate.removedChild?.name ?? "con"} khỏi tài khoản của bạn`}
      message="Nếu cần xem lại, hãy gọi thầy để được cấp mã mới."
      confirmText="Đã hiểu"
      onConfirm={gate.ackRemovedChild}
    />
  );
}

const st = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.xl, gap: space.lg },
  circle: { width: 112, height: 112, borderRadius: 56, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
});
