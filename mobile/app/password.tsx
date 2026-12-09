/** Đổi mật khẩu (từ Tài khoản): mật khẩu hiện tại + mật khẩu mới, các máy khác bị đăng xuất */
import { useState } from "react";
import { useRouter } from "expo-router";
import { Screen, T, Button, Field, Banner, CallTeacher, colors } from "@/ui";
import { api } from "@/api/endpoints";
import { isApiError } from "@/api/client";
import { passwordError } from "@/lib/validate";

export default function Password() {
  const router = useRouter();
  const [oldPassword, setOld] = useState("");
  const [password, setPw] = useState("");
  const [errs, setErrs] = useState<{ old?: string | null; pw?: string | null; form?: string | null }>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (busy) return;
    const e = { old: oldPassword ? null : "Hãy nhập mật khẩu hiện tại.", pw: passwordError(password) ?? (password === oldPassword ? "Mật khẩu mới cần khác mật khẩu cũ." : null) };
    setErrs(e);
    if (e.old || e.pw) return;
    setBusy(true);
    try {
      await api.changePassword({ oldPassword, newPassword: password });
      setDone(true);
    } catch (ex) {
      setErrs({ form: isApiError(ex) && ex.code === "AUTH_INVALID" ? "Mật khẩu hiện tại chưa đúng." : isApiError(ex) ? ex.message : "Chưa đổi được. Hãy thử lại." });
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <Screen title="Đổi mật khẩu" back testID="password-done">
        <Banner tone="green" text="Đã đổi mật khẩu. Các điện thoại khác đang đăng nhập sẽ phải đăng nhập lại." />
        <Button title="Xong" onPress={() => router.back()} />
      </Screen>
    );
  }
  return (
    <Screen title="Đổi mật khẩu" back testID="password-screen">
      <Field label="Mật khẩu hiện tại" value={oldPassword} onChangeText={setOld} password error={errs.old} testID="old-password" />
      <Field label="Mật khẩu mới (ít nhất 8 ký tự)" value={password} onChangeText={setPw} password error={errs.pw} textContentType="newPassword" testID="password" />
      <T v="small">Mẹo: ghi mật khẩu vào sổ. Nếu quên, gọi thầy để đặt lại.</T>
      {errs.form ? (
        <T v="small" bold color={colors.red} accessibilityRole="alert">
          {errs.form}
        </T>
      ) : null}
      <Button title="Lưu mật khẩu mới" onPress={submit} busy={busy} busyTitle="Đang lưu…" testID="save-password" />
      <CallTeacher prefix="Quên mật khẩu? Gọi thầy" kind="secondary" small />
    </Screen>
  );
}
