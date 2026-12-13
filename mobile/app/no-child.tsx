/**
 * Tài khoản phụ huynh chưa gắn con nào (thầy gỡ hết, hoặc số mới chưa gắn): không còn nhập mã trong app (PLAN-dang-nhap-sdt) →
 * báo rõ phải làm gì: gọi thầy; thầy gắn xong bấm "Tải lại". Có nút đăng xuất để học sinh / người khác đăng nhập trên máy này.
 */
import { useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { Screen, T, Button, Card, CallTeacher, Icon, colors } from "@/ui";
import { api } from "@/api/endpoints";
import { isApiError } from "@/api/client";
import { useAuth } from "@/state/auth";

export default function NoChild() {
  const router = useRouter();
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (!auth.token) return <Redirect href="/login" />;
  if (auth.children.length > 0) return <Redirect href="/(tabs)" />;

  const reload = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const me = await api.me();
      auth.setChildren(me.children);
      if (me.children.length === 0) setMsg("Thầy chưa gắn con nào vào số này. Hãy gọi thầy.");
      else router.replace("/");
    } catch (ex) {
      setMsg(isApiError(ex) ? ex.message : "Chưa tải được. Hãy thử lại.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Chưa có con nào" testID="no-child-screen">
      <Card>
        <Icon name="users" size={32} color={colors.primary} />
        <T bold>Số {auth.parent?.phone ?? ""} chưa được thầy gắn với học sinh nào.</T>
        <T>Gọi thầy để thầy gắn con vào số này trên web, rồi bấm Tải lại.</T>
      </Card>
      {msg ? (
        <T v="small" bold color={colors.red} accessibilityRole="alert" testID="no-child-msg">
          {msg}
        </T>
      ) : null}
      <Button title="Tải lại" icon="refresh" onPress={reload} busy={busy} busyTitle="Đang tải…" testID="no-child-reload" />
      <CallTeacher />
      <Button
        title="Đăng xuất"
        kind="ghost"
        onPress={async () => {
          await auth.signOut({ callServer: true });
          router.replace("/login");
        }}
        testID="no-child-logout"
      />
    </Screen>
  );
}
