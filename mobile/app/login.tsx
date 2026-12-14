/**
 * Màn Đăng nhập chung (PLAN-dang-nhap-chung, PLAN-dang-nhap-sdt): màn đầu tiên khi chưa có phiên, không chia phụ huynh / học sinh.
 * Ô "Số điện thoại hoặc email": số điện thoại → phụ huynh, vào ngay không cần mật khẩu (số do thầy thêm trên web; máy từng đăng nhập
 * học sinh thì máy chủ chặn); có @ → hiện ô mật khẩu → tài khoản web (học sinh, thầy) → chế độ học sinh (web trong app).
 * Không còn tạo tài khoản trong app: thầy thêm số phụ huynh trên web.
 */
import { useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Image, StyleSheet, View } from "react-native";
import { Screen, T, Button, Field, Banner, CallTeacher, colors, space } from "@/ui";
import { usePrefs } from "@/state/prefs";
import { api } from "@/api/endpoints";
import { isApiError } from "@/api/client";
import { useAuth } from "@/state/auth";
import type { Child } from "@/shared/parent-api";
import { identifierError, loginKind, normalizePhone } from "@/lib/validate";
import { startStudentSession } from "@/lib/student-session";

export default function Login() {
  const router = useRouter();
  const auth = useAuth();
  const { prefs, setStudentMode } = usePrefs();
  const p = useLocalSearchParams<{ phone?: string; notice?: string }>();
  const [id, setId] = useState(p.phone ?? "");
  const [password, setPassword] = useState("");
  const [errs, setErrs] = useState<{ id?: string | null; password?: string | null; form?: string | null; needTeacher?: boolean }>({});
  const [busy, setBusy] = useState(false);
  const notice = auth.notice ?? p.notice ?? null;
  const { clearNotice } = auth;
  useEffect(() => () => clearNotice(), [clearNotice]);
  const canBack = router.canGoBack();
  const isEmail = loginKind(id.trim()) === "email";

  const parentLogin = async () => {
    const r = await api.login({ phone: normalizePhone(id), deviceName: auth.deviceName });
    await auth.signIn(r);
    let children: Child[];
    try {
      children = (await api.me()).children;
    } catch (ex) {
      // Không biết danh sách con → không được đưa sang màn "chưa có con"; huỷ phiên vừa mở và báo thử lại
      await auth.signOut({ callServer: true });
      throw ex;
    }
    setStudentMode(false);
    auth.setChildren(children);
    if (canBack) router.dismissAll();
    router.replace("/");
    if (children.length > 0 && !prefs.guideSeen) router.push("/guide"); // các thẻ hướng dẫn đè lên trang Lịch học
  };

  const webLogin = async () => {
    const r = await api.webLogin({ email: id.trim(), password });
    await startStudentSession(r);
    setStudentMode(true);
    if (canBack) router.dismissAll();
    router.replace("/student");
  };

  const submit = async () => {
    if (busy) return;
    const e = { id: identifierError(id), password: isEmail && !password ? "Hãy nhập mật khẩu." : null };
    setErrs(e);
    if (e.id || e.password) return;
    setBusy(true);
    try {
      if (isEmail) await webLogin();
      else await parentLogin();
    } catch (ex) {
      const needTeacher = isApiError(ex) && !isEmail && (ex.code === "DEVICE_BLOCKED" || ex.code === "AUTH_INVALID");
      setErrs({ form: isApiError(ex) ? ex.message : "Chưa đăng nhập được. Hãy thử lại.", needTeacher });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen back={canBack} testID="login-screen">
      <View style={st.hero}>
        <Image source={require("../assets/icon.png")} style={st.logo} accessibilityLabel="Thật dễ học Toán" />
        <T v="label" color={colors.primary}>
          THẬT DỄ HỌC TOÁN · TEACHER ĐỨC
        </T>
        <T v="heading" center accessibilityRole="header">
          Đăng nhập
        </T>
      </View>
      {notice ? <Banner tone="blue" text={notice} testID="login-notice" /> : null}
      <Field
        label="Số điện thoại hoặc email"
        value={id}
        onChangeText={(v) => {
          setId(v);
          if (errs.form || errs.id) setErrs({});
        }}
        placeholder="0912 345 678 hoặc ten@gmail.com"
        error={errs.id}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        onSubmitEditing={isEmail ? undefined : submit}
        returnKeyType={isEmail ? "next" : "done"}
        testID="login-id"
      />
      {isEmail ? (
        <Field label="Mật khẩu" value={password} onChangeText={setPassword} password error={errs.password} textContentType="password" onSubmitEditing={submit} returnKeyType="done" testID="password" />
      ) : null}
      {errs.form ? (
        errs.needTeacher ? (
          <Banner tone="red" text={errs.form} testID="login-error" />
        ) : (
          <T v="small" bold color={colors.red} accessibilityRole="alert" testID="login-error">
            {errs.form}
          </T>
        )
      ) : null}
      <Button title="Đăng nhập" onPress={submit} busy={busy} busyTitle="Đang đăng nhập…" testID="login-submit" />
      {/* Số chưa có / máy bị chặn: chỉ thầy gỡ được → nút Gọi thầy to ngay dưới nút Đăng nhập */}
      {errs.needTeacher ? <CallTeacher prefix="Gọi thầy" /> : null}
      <View style={st.help} testID="login-help">
        <T v="small" center>
          Nhập số điện thoại đã đăng ký với thầy, hoặc email tài khoản học trên teacherduc.me.
        </T>
      </View>
      {errs.needTeacher ? null : <CallTeacher prefix="Chưa vào được? Gọi thầy" kind="secondary" small />}
    </Screen>
  );
}

const st = StyleSheet.create({
  hero: { alignItems: "center", gap: space.sm, paddingTop: space.lg },
  logo: { width: 84, height: 84, borderRadius: 22, marginBottom: space.xs },
  help: { gap: space.xs, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
});
