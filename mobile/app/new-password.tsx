/** (Đặt mật khẩu mới) sau khi thầy cấp mật khẩu tạm: một ô + hiện mật khẩu, [Lưu và vào app] (PLAN mục 8.3) */
import { useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Screen, T, Button, Field, Banner, CallTeacher, colors } from "@/ui";
import { api } from "@/api/endpoints";
import { isApiError } from "@/api/client";
import { useAuth } from "@/state/auth";
import { passwordError } from "@/lib/validate";

export default function NewPassword() {
  const router = useRouter();
  const auth = useAuth();
  const { temp } = useLocalSearchParams<{ temp?: string }>();
  const [oldPassword, setOldPassword] = useState(temp ?? "");
  const [password, setPassword] = useState("");
  const [errs, setErrs] = useState<{ old?: string | null; pw?: string | null; form?: string | null }>({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    const e = { old: oldPassword ? null : "Hãy nhập mật khẩu tạm thầy đã đưa.", pw: passwordError(password) ?? (password === oldPassword ? "Mật khẩu mới cần khác mật khẩu tạm." : null) };
    setErrs(e);
    if (e.old || e.pw) return;
    setBusy(true);
    try {
      await api.changePassword({ oldPassword, newPassword: password });
      auth.setMustChangePassword(false);
      router.replace("/");
    } catch (ex) {
      setErrs({ form: isApiError(ex) ? ex.message : "Chưa đổi được. Hãy thử lại." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Đặt mật khẩu mới" testID="new-password-screen">
      <Banner tone="amber" text="Bạn đang dùng mật khẩu tạm thầy cấp. Hãy đặt mật khẩu của riêng bạn để dùng tiếp." />
      <Field label="Mật khẩu tạm (thầy đưa)" value={oldPassword} onChangeText={setOldPassword} password error={errs.old} testID="old-password" />
      <Field label="Mật khẩu mới (ít nhất 8 ký tự)" value={password} onChangeText={setPassword} password error={errs.pw} textContentType="newPassword" testID="password" />
      <T v="small">Mẹo: ghi mật khẩu vào sổ. Nếu quên, gọi thầy để đặt lại.</T>
      {errs.form ? (
        <T v="small" bold color={colors.red} accessibilityRole="alert">
          {errs.form}
        </T>
      ) : null}
      <Button title="Lưu và vào app" onPress={submit} busy={busy} busyTitle="Đang lưu…" testID="save-password" />
      <CallTeacher kind="secondary" small />
      <Button title="Đăng xuất" kind="ghost" small onPress={() => auth.signOut({ callServer: true }).then(() => router.replace("/welcome"))} />
    </Screen>
  );
}
