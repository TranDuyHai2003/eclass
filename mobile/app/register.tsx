/** (Bước 3 / 3 · Tạo tài khoản): họ tên · SĐT · mật khẩu + Hiện · mẹo ghi sổ · ☑ chính sách · [Xong — xem việc học của An]; số đã có → [Đăng nhập bằng số này] (PLAN mục 8.3) */
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Screen, T, Button, Field, Icon, colors, space, radius } from "@/ui";
import { api } from "@/api/endpoints";
import { isApiError } from "@/api/client";
import { useAuth } from "@/state/auth";
import { usePrefs } from "@/state/prefs";
import { nameError, normalizePhone, passwordError, phoneError } from "@/lib/validate";

export default function Register() {
  const router = useRouter();
  const auth = useAuth();
  const { prefs } = usePrefs();
  const p = useLocalSearchParams<{ code: string; relation: string; childFirstName: string }>();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [agree, setAgree] = useState(true);
  const [errs, setErrs] = useState<{ name?: string | null; phone?: string | null; password?: string | null; form?: string | null }>({});
  const [taken, setTaken] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    const e = { name: nameError(name), phone: phoneError(phone), password: passwordError(password), form: agree ? null : "Hãy đánh dấu đồng ý chính sách quyền riêng tư." };
    setErrs(e);
    if (e.name || e.phone || e.password || e.form) return;
    setBusy(true);
    setTaken(false);
    try {
      const r = await api.register({
        name: name.trim(),
        phone: normalizePhone(phone),
        password,
        deviceName: auth.deviceName,
        linkCode: p.code,
        relation: p.relation as never,
      });
      await auth.signIn(r);
      router.dismissAll();
      router.replace("/(tabs)");
      if (!prefs.guideSeen) router.push("/guide"); // các thẻ hướng dẫn đè lên trang Lịch học
    } catch (ex) {
      if (isApiError(ex) && ex.code === "PHONE_TAKEN") {
        setTaken(true);
        setErrs({ phone: "Số này đã có tài khoản. Hãy đăng nhập bằng số này, con sẽ được thêm vào tài khoản đó." });
      } else if (isApiError(ex) && ex.code === "LINK_CODE_INVALID") {
        setErrs({ form: `${ex.message} Hãy quay lại nhập mã.` });
      } else setErrs({ form: isApiError(ex) ? ex.message : "Chưa tạo được tài khoản. Hãy thử lại." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      title="Tạo tài khoản"
      back
      right={
        <T v="small" bold>
          Bước 3 / 3
        </T>
      }
      testID="register-screen"
    >
      <T>Để lần sau mở app là xem được ngay việc học của {p.childFirstName}, không phải nhập mã lại.</T>
      <Field label="Họ tên của bạn" value={name} onChangeText={setName} autoCapitalize="words" placeholder="Ví dụ: Nguyễn Thị Hoa" error={errs.name} textContentType="name" testID="name" />
      <Field label="Số điện thoại" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="Ví dụ: 0912 345 678" error={errs.phone} textContentType="telephoneNumber" testID="phone" />
      {taken ? <Button title="Đăng nhập bằng số này" kind="secondary" onPress={() => router.push({ pathname: "/login", params: { phone: normalizePhone(phone), pendingCode: p.code, pendingRelation: p.relation } })} testID="login-with-phone" /> : null}
      <Field label="Đặt mật khẩu (ít nhất 8 ký tự)" value={password} onChangeText={setPassword} password placeholder="Ít nhất 8 ký tự" error={errs.password} textContentType="newPassword" testID="password" />
      <View style={st.tip}>
        <Icon name="info" size={22} color={colors.amber} />
        <T v="small" color={colors.amber} style={{ flex: 1 }}>
          Mẹo: ghi mật khẩu vào sổ. Nếu quên, gọi thầy để đặt lại.
        </T>
      </View>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: agree }} onPress={() => setAgree((v) => !v)} style={st.check} testID="agree">
        <View style={[st.box, agree && st.boxOn]}>{agree ? <Icon name="check" size={18} color="#FFFFFF" /> : null}</View>
        <T v="small" style={{ flex: 1 }}>
          Tôi đồng ý với{" "}
          <T v="small" bold color={colors.primary} onPress={() => router.push("/privacy")}>
            chính sách quyền riêng tư
          </T>
          .
        </T>
      </Pressable>
      {errs.form ? (
        <T v="small" bold color={colors.red} accessibilityRole="alert">
          {errs.form}
        </T>
      ) : null}
      <Button title={`Xong — xem việc học của ${p.childFirstName}`} onPress={submit} busy={busy} busyTitle="Đang tạo tài khoản…" testID="register-submit" />
    </Screen>
  );
}

const st = StyleSheet.create({
  tip: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.amberSoft, borderRadius: radius.md, padding: 12 },
  check: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  gap: { gap: space.md },
});
