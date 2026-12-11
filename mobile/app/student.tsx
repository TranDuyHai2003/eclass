/**
 * Chế độ học sinh (PLAN-hoc-sinh.md): toàn màn hình là web teacherduc.me, đăng nhập bằng chính tài khoản web.
 * Lần sau mở app vào thẳng đây. Ở trang đăng nhập / đăng ký của web có lối "Bạn là phụ huynh?" để về phần phụ huynh.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Linking, Platform, Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import { T, Icon, colors } from "@/ui";
import { ErrorState } from "@/components/DataState";
import { WebFrame, type WebFrameHandle } from "@/components/WebFrame";
import { ApiError } from "@/api/client";
import { usePrefs } from "@/state/prefs";
import { WEB_URL, isWebAuthPage } from "@/lib/student-web";

const START = `${WEB_URL}/`; // web tự chuyển khách (chưa đăng nhập) trong app sang /login
const OFFLINE = new ApiError("NETWORK", "Không tải được trang");

export default function Student() {
  const router = useRouter();
  const { setStudentMode } = usePrefs();
  const web = useRef<WebFrameHandle>(null);
  const [url, setUrl] = useState(START);
  const [canBack, setCanBack] = useState(false);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);

  // Android: nút Back lùi trang web trước, hết trang mới thoát app
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!canBack) return false;
      web.current?.goBack();
      return true;
    });
    return () => sub.remove();
  }, [canBack]);

  const onUrl = useCallback((u: string, back: boolean) => {
    setUrl(u);
    setCanBack(back);
  }, []);
  const onExternal = useCallback((u: string) => {
    Linking.openURL(u).catch(() => {});
  }, []);
  const retry = () => {
    setFailed(false);
    setProgress(0);
    web.current?.reload();
  };
  const toParent = () => {
    setStudentMode(false);
    router.replace("/welcome");
  };

  return (
    <SafeAreaView style={st.root} edges={["top", "bottom"]} testID="student">
      <StatusBar style="dark" />
      <View style={st.body}>
        <WebFrame ref={web} uri={START} onUrl={onUrl} onProgress={setProgress} onLoaded={() => setProgress(1)} onFail={() => setFailed(true)} onExternal={onExternal} />
        {progress < 1 && !failed ? <View style={[st.bar, { width: `${Math.max(progress, 0.08) * 100}%` }]} testID="web-progress" /> : null}
        {failed ? (
          <View style={st.cover}>
            <ErrorState error={OFFLINE} onRetry={retry} />
          </View>
        ) : null}
      </View>
      {isWebAuthPage(url) || failed ? (
        <Pressable accessibilityRole="button" onPress={toParent} style={({ pressed }) => [st.parent, pressed && { opacity: 0.7 }]} testID="to-parent">
          <Icon name="users" size={22} color={colors.primary} />
          <T bold color={colors.primary} style={{ flex: 1 }}>
            Bạn là phụ huynh? Mở phần dành cho phụ huynh
          </T>
          <Icon name="chevronRight" size={22} color={colors.primary} />
        </Pressable>
      ) : null}
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  body: { flex: 1 },
  bar: { position: "absolute", top: 0, left: 0, height: 3, backgroundColor: colors.primary, borderTopRightRadius: 2, borderBottomRightRadius: 2 },
  cover: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, justifyContent: "center", padding: 20 },
  parent: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 18, paddingVertical: 14, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: "#F5F8FF" },
});
