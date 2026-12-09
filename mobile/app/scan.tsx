/** (Quét mã QR): khung camera 4 góc vàng, tự nhận khi thấy; từ chối quyền thì về gõ mã, không kẹt (PLAN mục 8.3) */
import { useRef, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Screen, T, Button, Icon, colors, space } from "@/ui";
import { codeFromQr } from "@/lib/validate";

export default function Scan() {
  const router = useRouter();
  const { mode, first } = useLocalSearchParams<{ mode?: string; first?: string }>();
  const [permission, requestPermission] = useCameraPermissions();
  const [bad, setBad] = useState(false);
  const done = useRef(false);

  const backToType = (scanned?: string) => {
    // Về màn gõ mã (đã có trong ngăn xếp) và đưa mã quét được
    router.dismissTo({ pathname: "/code", params: { mode: mode ?? "", first: first ?? "", scanned: scanned ?? "", t: String(Date.now()) } });
  };

  const onScanned = ({ data }: { data: string }) => {
    if (done.current) return;
    const code = codeFromQr(data);
    if (!code) {
      setBad(true);
      return;
    }
    done.current = true;
    backToType(code);
  };

  if (!permission) {
    return (
      <Screen title="Quét mã QR" back onBack={() => backToType()}>
        <T v="small">Đang hỏi quyền máy ảnh…</T>
      </Screen>
    );
  }
  if (!permission.granted) {
    return (
      <Screen title="Quét mã QR trên phiếu" back onBack={() => backToType()} testID="scan-permission">
        <View style={st.ask}>
          <Icon name="camera" size={56} color={colors.primary} />
          <T center>App cần dùng máy ảnh để quét mã QR trên phiếu thầy phát. Khi điện thoại hỏi, hãy bấm Cho phép.</T>
        </View>
        {permission.canAskAgain ? (
          <Button title="Cho phép dùng máy ảnh" icon="camera" onPress={() => requestPermission()} testID="ask-camera" />
        ) : (
          <Button title="Mở cài đặt để cho phép máy ảnh" icon="camera" onPress={() => Linking.openSettings().catch(() => {})} />
        )}
        <Button title="Không quét được? Gõ mã" kind="secondary" onPress={() => backToType()} testID="type-instead" />
      </Screen>
    );
  }
  return (
    <Screen title="Quét mã QR trên phiếu" back onBack={() => backToType()} scroll={false} testID="scan-screen">
      <View style={st.frame}>
        <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={onScanned} />
        <View style={[st.corner, st.tl]} />
        <View style={[st.corner, st.tr]} />
        <View style={[st.corner, st.bl]} />
        <View style={[st.corner, st.br]} />
      </View>
      <T center bold>
        Đưa mã QR trên phiếu vào giữa khung
      </T>
      {bad ? (
        <T center color={colors.red} accessibilityRole="alert">
          Mã này không phải mã trên phiếu của thầy. Hãy thử lại hoặc gõ mã.
        </T>
      ) : (
        <T v="small" center>
          App tự nhận khi thấy mã, không cần bấm gì.
        </T>
      )}
      <Button title="Không quét được? Gõ mã" kind="secondary" onPress={() => backToType()} testID="type-instead" />
    </Screen>
  );
}

const C = 28;
const st = StyleSheet.create({
  ask: { alignItems: "center", gap: space.md, paddingVertical: space.xl },
  frame: { flex: 1, minHeight: 260, borderRadius: 16, overflow: "hidden", backgroundColor: "#000" },
  corner: { position: "absolute", width: C, height: C, borderColor: "#FACC15", borderWidth: 0 },
  tl: { top: 16, left: 16, borderTopWidth: 5, borderLeftWidth: 5, borderTopLeftRadius: 8 },
  tr: { top: 16, right: 16, borderTopWidth: 5, borderRightWidth: 5, borderTopRightRadius: 8 },
  bl: { bottom: 16, left: 16, borderBottomWidth: 5, borderLeftWidth: 5, borderBottomLeftRadius: 8 },
  br: { bottom: 16, right: 16, borderBottomWidth: 5, borderRightWidth: 5, borderBottomRightRadius: 8 },
});
