/** Tài khoản (PLAN mục 8.3 + PLAN-ui2): thẻ tôi · Con bạn đang theo dõi · Cỡ chữ · Liên hệ thầy · Xem thêm (học phí, thông báo, nhận xét, mọi thay đổi) · Cài đặt (hướng dẫn, mật khẩu, quyền riêng tư) · Đăng xuất · Xoá tài khoản */
import { useEffect, useState } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Screen, T, Card, SectionTitle, Row, Divider, Button, Dialog, CallTeacher, colors, radius, space } from "@/ui";
import { Avatar } from "@/components/ChildHeader";
import { useAuth } from "@/state/auth";
import { useConfig } from "@/state/config";
import { FONT_LABEL, FONT_SCALE, usePrefs, type FontSize } from "@/state/prefs";
import { api } from "@/api/endpoints";
import { APP_VERSION, isApiError } from "@/api/client";
import { maskPhone } from "@/lib/format";
import { useMe } from "@/api/queries";
import { unregisterPush } from "@/lib/push";

export default function Account() {
  const router = useRouter();
  const auth = useAuth();
  const { config } = useConfig();
  const { prefs, setFontSize } = usePrefs();
  const me = useMe(!!auth.token);
  // Danh sách con mới nhất từ server (thầy gỡ / tên lớp đổi)
  const { setChildren } = auth;
  const meData = me.isFetchedAfterMount ? me.data : undefined; // cache cũ không được ghi đè danh sách vừa thêm/bỏ
  useEffect(() => {
    if (meData) setChildren(meData.children, meData.parent);
  }, [meData, setChildren]);
  const [unlink, setUnlink] = useState<{ id: string; name: string } | null>(null);
  const [logout, setLogout] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const doUnlink = async () => {
    if (!unlink) return;
    setBusy(true);
    setErr(null);
    try {
      await api.removeChild(unlink.id);
      auth.dropChild(unlink.id);
      setUnlink(null);
    } catch (ex) {
      if (isApiError(ex) && ex.code === "CHILD_NOT_FOUND") {
        auth.dropChild(unlink.id);
        setUnlink(null);
      } else setErr(isApiError(ex) ? ex.message : "Chưa bỏ theo dõi được. Hãy thử lại.");
    } finally {
      setBusy(false);
    }
  };
  const doLogout = async () => {
    setBusy(true);
    await unregisterPush(); // máy này không nhận push của tài khoản cũ nữa
    await auth.signOut({ callServer: true });
    setBusy(false);
    setLogout(false);
    router.replace("/welcome");
  };
  const zalo = config.contact.zalo;
  const zaloUrl = zalo ? (zalo.startsWith("http") ? zalo : `https://zalo.me/${zalo.replace(/\D/g, "")}`) : null;

  return (
    <Screen title="Tài khoản" testID="account">
      <Card>
        <View style={st.me}>
          <Avatar name={auth.parent?.name ?? "?"} size={60} color={colors.purple} />
          <View style={{ flex: 1 }}>
            <T v="title" testID="parent-name">
              {auth.parent?.name}
            </T>
            <T v="small">Số điện thoại: {auth.parent ? maskPhone(auth.parent.phone) : ""}</T>
          </View>
        </View>
      </Card>

      <Card>
        <SectionTitle title="Con bạn đang theo dõi" icon="users" iconColor={colors.primary} />
        {auth.children.map((c, i) => (
          <View key={c.id}>
            {i > 0 ? <Divider /> : null}
            <View style={st.childRow} testID={`child-${c.id}`}>
              <Avatar name={c.name} size={40} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T bold>{c.name}</T>
                <T v="small">
                  {c.className ? `Lớp ${c.className} · ` : ""}bạn là {c.relation}
                </T>
              </View>
              <Button title="Bỏ theo dõi" kind="danger" small onPress={() => setUnlink({ id: c.id, name: c.firstName })} testID={`unlink-${c.id}`} />
            </View>
          </View>
        ))}
        <Button title="Thêm con khác" kind="secondary" icon="plus" onPress={() => router.push("/code?mode=add")} testID="add-child" />
      </Card>

      <Card>
        <SectionTitle title="Cỡ chữ trong app" icon="textSize" iconColor={colors.teal} />
        <View style={st.fontRow}>
          {(Object.keys(FONT_LABEL) as FontSize[]).map((k) => {
            const on = prefs.fontSize === k;
            return (
              <Pressable
                key={k}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`Cỡ chữ ${FONT_LABEL[k]}`}
                onPress={() => setFontSize(k)}
                style={[st.font, on && st.fontOn]}
                testID={`font-${k}`}
              >
                <T bold color={on ? "#FFFFFF" : colors.text} style={{ fontSize: 18 * FONT_SCALE[k], lineHeight: 26 * FONT_SCALE[k] }}>
                  Aa
                </T>
                <T v="tiny" bold color={on ? "#FFFFFF" : colors.muted}>
                  {FONT_LABEL[k]}
                </T>
              </Pressable>
            );
          })}
        </View>
        <T v="small">Đổi là thấy ngay. Chữ cũng to lên theo cài đặt cỡ chữ của điện thoại.</T>
      </Card>

      <Card>
        <SectionTitle title="Liên hệ thầy" icon="phone" iconColor={colors.green} />
        <CallTeacher />
        {zaloUrl ? <Button title="Nhắn Zalo cho thầy" kind="secondary" icon="zalo" onPress={() => Linking.openURL(zaloUrl).catch(() => {})} /> : null}
      </Card>

      <Card>
        <SectionTitle title="Xem thêm" />
        {auth.child?.canViewBilling === false ? null : (
          <>
            <Row onPress={() => router.push("/fees")} icon="wallet" iconColor={colors.teal} iconBg={colors.tealSoft} testID="open-fees">
              <T bold>Học phí</T>
              <T v="small">Các khoản theo tháng, cách chuyển khoản</T>
            </Row>
            <Divider />
          </>
        )}
        <Row onPress={() => router.push("/announcements")} icon="megaphone" iconColor={colors.rose} iconBg={colors.roseSoft} testID="open-announcements-account">
          <T bold>Thông báo chung của thầy</T>
        </Row>
        <Divider />
        <Row onPress={() => router.push("/remarks")} icon="star" iconColor={colors.amber} iconBg={colors.amberSoft} testID="open-remarks-account">
          <T bold>Nhận xét của thầy</T>
        </Row>
        <Divider />
        <Row onPress={() => router.push("/notifications")} icon="bell" iconColor={colors.primary} iconBg={colors.primarySoft} testID="open-notifications-account">
          <T bold>Mọi thông báo đã nhận</T>
        </Row>
        <Divider />
        <Row onPress={() => router.push("/activity")} icon="activity" iconColor={colors.sky} iconBg={colors.skySoft} testID="open-activity-account">
          <T bold>Mọi thay đổi gần đây</T>
        </Row>
      </Card>

      <Card>
        <SectionTitle title="Cài đặt" />
        <Row onPress={() => router.push("/guide?review=1")} icon="help" iconColor={colors.primary} iconBg={colors.primarySoft} testID="guide-again">
          <T bold>Xem lại hướng dẫn</T>
        </Row>
        <Divider />
        <Row onPress={() => router.push("/password")} icon="key" iconColor={colors.amber} iconBg={colors.amberSoft} testID="change-password">
          <T bold>Đổi mật khẩu</T>
        </Row>
        <Divider />
        <Row onPress={() => router.push("/privacy")} icon="shield" iconColor={colors.green} iconBg={colors.greenSoft} testID="privacy">
          <T bold>Quyền riêng tư</T>
        </Row>
      </Card>

      <Button title="Đăng xuất" kind="secondary" icon="logout" onPress={() => setLogout(true)} testID="logout" />
      <Pressable accessibilityRole="button" onPress={() => router.push("/delete-account")} style={st.delete} testID="delete-account">
        <T v="small" bold color={colors.red}>
          Xoá tài khoản
        </T>
      </Pressable>
      <T v="tiny" center>
        Thật dễ học Toán · phiên bản {APP_VERSION}
      </T>

      <Dialog
        visible={!!unlink}
        title={`Bỏ theo dõi ${unlink?.name ?? ""}?`}
        message={`Bạn sẽ không xem được việc học của ${unlink?.name ?? "con"} nữa. Muốn xem lại, cần thầy cấp mã mới.`}
        confirmText="Bỏ theo dõi"
        danger
        busy={busy}
        onConfirm={doUnlink}
        onCancel={() => {
          setUnlink(null);
          setErr(null);
        }}
      >
        {err ? (
          <T v="small" bold color={colors.red}>
            {err}
          </T>
        ) : null}
      </Dialog>
      <Dialog visible={logout} title="Đăng xuất khỏi app?" message="Lần sau mở app, bạn cần nhập số điện thoại và mật khẩu." confirmText="Đăng xuất" busy={busy} onConfirm={doLogout} onCancel={() => setLogout(false)} />
    </Screen>
  );
}

const st = StyleSheet.create({
  me: { flexDirection: "row", alignItems: "center", gap: 14 },
  childRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  fontRow: { flexDirection: "row", gap: 8 },
  font: { flex: 1, minHeight: 72, borderRadius: radius.md, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center", gap: 2 },
  fontOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  delete: { alignSelf: "center", minHeight: 48, justifyContent: "center", paddingHorizontal: space.lg },
});
