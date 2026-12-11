/** (Đăng nhập phụ huynh): SĐT · mật khẩu + Hiện · [Đăng nhập] · "Quên mật khẩu? Gọi thầy"; sai → "Còn 3 lần thử"; có mã chờ → thêm con sau khi vào (PLAN mục 8.3); gõ email → nhắc lối học sinh (PLAN-hoc-sinh.md) */
import { useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Pressable } from "react-native";
import { Screen, T, Icon, Button, Field, Banner, CallTeacher, colors } from "@/ui";
import { usePrefs } from "@/state/prefs";
import { api } from "@/api/endpoints";
import { isApiError } from "@/api/client";
import { useAuth } from "@/state/auth";
import type { Child } from "@/shared/parent-api";
import { normalizePhone, phoneError } from "@/lib/validate";

export default function Login() {
  const router = useRouter();
  const auth = useAuth();
  const { setStudentMode } = usePrefs();
  const openStudent = () => {
    setStudentMode(true);
    router.dismissAll();
    router.replace("/student");
  };
  const p = useLocalSearchParams<{ phone?: string; pendingCode?: string; pendingRelation?: string }>();
  const [phone, setPhone] = useState(p.phone ?? "");
  const [password, setPassword] = useState("");
  const [errs, setErrs] = useState<{ phone?: string | null; password?: string | null; form?: string | null }>({});
  const [busy, setBusy] = useState(false);
  const notice = auth.notice;
  const { clearNotice } = auth;
  useEffect(() => () => clearNotice(), [clearNotice]);

  const submit = async () => {
    if (busy) return;
    // Học sinh gõ email tài khoản web vào ô số điện thoại → chỉ lối đúng thay vì báo "số điện thoại sai"
    const e = { phone: phone.includes("@") ? "Đây là ô số điện thoại của phụ huynh. Học sinh bấm \"Bạn là học sinh?\" ở cuối màn này." : phoneError(phone), password: password ? null : "Hãy nhập mật khẩu." };
    setErrs(e);
    if (e.phone || e.password) return;
    setBusy(true);
    try {
      const r = await api.login({ phone: normalizePhone(phone), password, deviceName: auth.deviceName });
      await auth.signIn(r);
      let children: Child[];
      let pendingErr: string | null = null;
      try {
        children = (await api.me()).children;
      } catch (ex) {
        // Không biết danh sách con → không được đưa sang màn "chưa có con"; huỷ phiên vừa mở và báo thử lại
        await auth.signOut({ callServer: true });
        throw ex;
      }
      if (p.pendingCode && p.pendingRelation) {
        try {
          const added = await api.addChild({ code: p.pendingCode, relation: p.pendingRelation as never });
          children = [...children.filter((c) => c.id !== added.child.id), added.child];
        } catch (ex) {
          pendingErr = isApiError(ex) ? ex.message : null;
        }
      }
      auth.setChildren(children);
      router.dismissAll();
      if (pendingErr) {
        router.replace({ pathname: "/code", params: { mode: "add", notice: `Đã đăng nhập, nhưng chưa thêm được con: ${pendingErr}` } });
        return;
      }
      router.replace("/");
    } catch (ex) {
      if (isApiError(ex) && (ex.code === "AUTH_INVALID" || ex.code === "RATE_LIMITED")) setErrs({ form: ex.message });
      else setErrs({ form: isApiError(ex) ? ex.message : "Chưa đăng nhập được. Hãy thử lại." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Đăng nhập" back testID="login-screen">
      {notice ? <Banner tone="blue" text={notice} testID="login-notice" /> : null}
      {p.pendingCode ? <Banner tone="blue" text="Đăng nhập xong, con sẽ được thêm vào tài khoản này." /> : null}
      <Field label="Số điện thoại của bạn" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="Ví dụ: 0912 345 678" error={errs.phone} textContentType="telephoneNumber" testID="phone" />
      <Field label="Mật khẩu" value={password} onChangeText={setPassword} password error={errs.password} textContentType="password" onSubmitEditing={submit} returnKeyType="done" testID="password" />
      {errs.form ? (
        <T v="small" bold color={colors.red} accessibilityRole="alert" testID="login-error">
          {errs.form}
        </T>
      ) : null}
      <Button title="Đăng nhập" onPress={submit} busy={busy} busyTitle="Đang đăng nhập…" testID="login-submit" />
      <CallTeacher prefix="Quên mật khẩu? Gọi thầy" />
      <Pressable accessibilityRole="button" onPress={openStudent} hitSlop={8} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10 }, pressed && { opacity: 0.6 }]} testID="login-student">
        <T bold color={colors.purple}>
          Bạn là học sinh? Vào học bằng tài khoản web
        </T>
        <Icon name="chevronRight" size={20} color={colors.purple} />
      </Pressable>
    </Screen>
  );
}
