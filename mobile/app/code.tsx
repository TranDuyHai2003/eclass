/**
 * (Bước 1 / 3 · Nhập mã của con): hình phiếu thu nhỏ, [Quét mã QR trên phiếu], ô gõ mã chữ 28 tự viết hoa tự thêm gạch, [Tiếp tục].
 * Thêm con khi đã có tài khoản (?mode=add) dùng lại màn này, không ghi "Bước" (PLAN mục 8.3).
 */
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Screen, T, Button, Field, CallTeacher, Banner, colors, space } from "@/ui";
import { api } from "@/api/endpoints";
import { isApiError } from "@/api/client";
import { useAuth } from "@/state/auth";
import { formatLinkCode, linkCodeError, normalizeLinkCode } from "@/lib/validate";

export default function Code() {
  const router = useRouter();
  const auth = useAuth();
  const params = useLocalSearchParams<{ mode?: string; first?: string; scanned?: string; t?: string; notice?: string }>();
  const adding = params.mode === "add";
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(params.notice ?? null);
  const [busy, setBusy] = useState(false);

  // Về từ màn quét QR: nhận mã một lần cho mỗi lần quét (t = mốc quét, để quét lại cùng mã vẫn điền)
  const [applied, setApplied] = useState<string | undefined>();
  const scanned = params.scanned;
  const scanKey = scanned ? `${scanned}|${params.t ?? ""}` : undefined;
  if (scanned && scanKey && scanKey !== applied) {
    setApplied(scanKey);
    setCode(formatLinkCode(scanned));
    setErr(null);
  }

  const submit = async () => {
    if (busy) return;
    const e = linkCodeError(code);
    if (e) return setErr(e);
    setErr(null);
    setBusy(true);
    try {
      const p = await api.preview(normalizeLinkCode(code));
      router.push({
        pathname: "/confirm",
        params: { code: normalizeLinkCode(code), mode: adding ? "add" : "onboard", childFirstName: p.childFirstName, childName: p.childName, className: p.className ?? "", studentType: p.studentType },
      });
    } catch (ex) {
      setErr(isApiError(ex) ? ex.message : "Chưa kiểm tra được mã. Hãy thử lại.");
    } finally {
      setBusy(false);
    }
  };

  const title = adding && params.first ? "Nhập mã của con để bắt đầu" : "Nhập mã của con";
  return (
    <Screen
      title={title}
      back={!(adding && params.first)}
      right={
        !adding ? (
          <T v="small" bold>
            Bước 1 / 3
          </T>
        ) : undefined
      }
      testID="code-screen"
    >
      {adding && params.first ? <Banner tone="blue" text={`Xin chào ${auth.parent?.name ?? ""}. Tài khoản của bạn chưa theo dõi con nào. Hãy nhập mã trên phiếu thầy phát.`} /> : null}
      <View style={st.slip}>
        <T v="tiny" bold color={colors.primaryDark}>
          PHIẾU THEO DÕI VIỆC HỌC
        </T>
        <View style={st.slipRow}>
          <T v="small">Mã của con:</T>
          <View style={st.mark}>
            <T bold style={{ letterSpacing: 2 }}>
              XXXX-XXXX
            </T>
          </View>
        </View>
        <T v="tiny">Mã in trên phiếu thầy phát cho con. Mỗi mã dùng một lần.</T>
      </View>
      <Button title="Quét mã QR trên phiếu" icon="qr" onPress={() => router.push({ pathname: "/scan", params: { mode: adding ? "add" : "onboard", first: params.first ?? "" } })} testID="scan" />
      <T v="small" center>
        hoặc gõ mã 8 ký tự
      </T>
      <Field
        label="Mã trên phiếu"
        big
        value={code}
        onChangeText={(t) => {
          setCode(formatLinkCode(t));
          setErr(null);
        }}
        autoCapitalize="characters"
        placeholder="K7MX-4P2Q"
        maxLength={9}
        error={err}
        returnKeyType="done"
        onSubmitEditing={submit}
        testID="code-input"
      />
      <Button title="Tiếp tục" onPress={submit} busy={busy} busyTitle="Đang kiểm tra mã…" testID="code-next" />
      <View style={{ gap: space.sm }}>
        <CallTeacher prefix="Không có phiếu? Gọi thầy" kind="secondary" small />
        {adding && params.first ? <Button title="Đăng xuất" kind="ghost" small onPress={() => auth.signOut({ callServer: true }).then(() => router.replace("/welcome"))} /> : null}
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  slip: { borderWidth: 2, borderStyle: "dashed", borderColor: colors.faint, borderRadius: 12, padding: 14, gap: 6, backgroundColor: colors.card },
  slipRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  mark: { backgroundColor: colors.yellowMark, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
});
