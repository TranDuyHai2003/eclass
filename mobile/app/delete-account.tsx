/** Xoá tài khoản (PLAN mục 8.3): liệt kê hậu quả, nhập mật khẩu, ☐ "Tôi hiểu…", [Xoá hẳn tài khoản] / [Không xoá nữa] */
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Screen, T, Icon, Button, Field, Card, colors } from "@/ui";
import { api } from "@/api/endpoints";
import { isApiError } from "@/api/client";
import { useAuth } from "@/state/auth";

export default function DeleteAccount() {
  const router = useRouter();
  const auth = useAuth();
  const [password, setPassword] = useState("");
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    if (!password) return setErr("Hãy nhập mật khẩu để xác nhận.");
    if (!agree) return setErr("Hãy đánh dấu ô 'Tôi hiểu' trước khi xoá.");
    setErr(null);
    setBusy(true);
    try {
      await api.deleteMe(password);
      await auth.signOut();
      router.dismissAll();
      router.replace("/welcome");
    } catch (ex) {
      setErr(isApiError(ex) && ex.code === "AUTH_INVALID" ? "Mật khẩu chưa đúng." : isApiError(ex) ? ex.message : "Chưa xoá được. Hãy thử lại.");
      setBusy(false);
    }
  };

  return (
    <Screen title="Xoá tài khoản" back testID="delete-screen">
      <Card>
        <T bold color={colors.red}>
          Sau khi xoá:
        </T>
        {["Bạn không xem được việc học của con trên app nữa.", "Mọi điện thoại đang đăng nhập đều bị đăng xuất.", "Muốn dùng lại phải nhờ thầy cấp mã mới và tạo tài khoản mới.", "Điểm, điểm danh và bài của con trên web vẫn còn nguyên."].map((t) => (
          <View key={t} style={st.li}>
            <Icon name="minus" size={18} color={colors.muted} />
            <T style={{ flex: 1 }}>{t}</T>
          </View>
        ))}
      </Card>
      <Field label="Mật khẩu của bạn" value={password} onChangeText={setPassword} password testID="password" />
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: agree }} onPress={() => setAgree((v) => !v)} style={st.check} testID="agree">
        <View style={[st.box, agree && st.boxOn]}>{agree ? <Icon name="check" size={18} color="#FFFFFF" /> : null}</View>
        <T style={{ flex: 1 }}>Tôi hiểu tài khoản sẽ bị xoá hẳn.</T>
      </Pressable>
      {err ? (
        <T v="small" bold color={colors.red} accessibilityRole="alert">
          {err}
        </T>
      ) : null}
      <Button title="Xoá hẳn tài khoản" kind="danger" onPress={submit} busy={busy} busyTitle="Đang xoá…" testID="delete-confirm" />
      <Button title="Không xoá nữa" onPress={() => router.back()} testID="delete-cancel" />
    </Screen>
  );
}

const st = StyleSheet.create({
  li: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  check: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: colors.red, borderColor: colors.red },
});
