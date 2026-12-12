/**
 * Màn Đăng nhập chung (PLAN-dang-nhap-chung): màn đầu tiên khi chưa có phiên, không chia phụ huynh / học sinh.
 * Ô "Số điện thoại hoặc email": có @ → tài khoản web (học sinh, thầy) → chế độ học sinh (web trong app);
 * còn lại → số điện thoại phụ huynh → trang phụ huynh. Sai → "Còn N lần thử". Có mã chờ (đến từ luồng tạo tài khoản) → thêm con sau khi vào.
 * Phụ huynh mới: dòng "Lần đầu dùng app? Tạo tài khoản bằng mã trên phiếu" (học sinh không tạo tài khoản trong app — Apple 5.1.1(v)).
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
  const { setStudentMode } = usePrefs();
  const p = useLocalSearchParams<{ phone?: string; pendingCode?: string; pendingRelation?: string; notice?: string }>();
  const [id, setId] = useState(p.phone ?? "");
  const [password, setPassword] = useState("");
  const [errs, setErrs] = useState<{ id?: string | null; password?: string | null; form?: string | null }>({});
  const [busy, setBusy] = useState(false);
  const notice = auth.notice ?? p.notice ?? null;
  const { clearNotice } = auth;
  useEffect(() => () => clearNotice(), [clearNotice]);
  const canBack = router.canGoBack();

  const parentLogin = async () => {
    const r = await api.login({ phone: normalizePhone(id), password, deviceName: auth.deviceName });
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
    setStudentMode(false);
    auth.setChildren(children);
    if (canBack) router.dismissAll();
    if (pendingErr) {
      router.replace({ pathname: "/code", params: { mode: "add", notice: `Đã đăng nhập, nhưng chưa thêm được con: ${pendingErr}` } });
      return;
    }
    router.replace("/");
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
    const e = { id: identifierError(id), password: password ? null : "Hãy nhập mật khẩu." };
    setErrs(e);
    if (e.id || e.password) return;
    setBusy(true);
    try {
      if (loginKind(id) === "email") await webLogin();
      else await parentLogin();
    } catch (ex) {
      setErrs({ form: isApiError(ex) ? ex.message : "Chưa đăng nhập được. Hãy thử lại." });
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
      {p.pendingCode ? <Banner tone="blue" text="Đăng nhập xong, con sẽ được thêm vào tài khoản này." /> : null}
      <Field
        label="Số điện thoại hoặc email"
        value={id}
        onChangeText={setId}
        placeholder="0912 345 678 hoặc ten@gmail.com"
        error={errs.id}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        testID="login-id"
      />
      <Field label="Mật khẩu" value={password} onChangeText={setPassword} password error={errs.password} textContentType="password" onSubmitEditing={submit} returnKeyType="done" testID="password" />
      {errs.form ? (
        <T v="small" bold color={colors.red} accessibilityRole="alert" testID="login-error">
          {errs.form}
        </T>
      ) : null}
      <Button title="Đăng nhập" onPress={submit} busy={busy} busyTitle="Đang đăng nhập…" testID="login-submit" />
      <CallTeacher prefix="Quên mật khẩu? Gọi thầy" kind="secondary" small />
      {p.pendingCode ? null : (
        <View style={st.first} testID="login-first">
          <T v="small" center>
            Lần đầu dùng app? Có phiếu mã thầy phát cho con thì tạo tài khoản tại đây.
          </T>
          <Button title="Tạo tài khoản bằng mã trên phiếu" kind="ghost" icon="qr" onPress={() => router.push("/code")} testID="login-create" />
        </View>
      )}
    </Screen>
  );
}

const st = StyleSheet.create({
  hero: { alignItems: "center", gap: space.sm, paddingTop: space.lg },
  logo: { width: 84, height: 84, borderRadius: 22, marginBottom: space.xs },
  first: { gap: space.xs, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
});
