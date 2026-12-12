/**
 * Chế độ học sinh (PLAN-dang-nhap-chung): toàn màn hình là web teacherduc.me.
 * Vào từ màn Đăng nhập chung: WebView POST vé chuyển phiên → web đặt cookie phiên (30 ngày, tự gia hạn) → trang chủ.
 * Lần sau mở app vào thẳng đây bằng cookie. Web về trang /login (đăng xuất / hết phiên) → gỡ máy nhận thông báo,
 * về màn Đăng nhập chung. Bấm thông báo của học sinh → mở đúng trang (?open=/đường-dẫn).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Linking, Platform, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors } from "@/ui";
import { ErrorState } from "@/components/DataState";
import { WebFrame, type WebFrameHandle } from "@/components/WebFrame";
import { ApiError } from "@/api/client";
import { usePrefs } from "@/state/prefs";
import { HANDOFF_URL, WEB_URL, isWebAuthPage } from "@/lib/student-web";
import { endStudentSession, registerStudentPush, takeHandoff } from "@/lib/student-session";

const START = `${WEB_URL}/`;
const OFFLINE = new ApiError("NETWORK", "Không tải được trang");
type Source = { uri: string; postBody?: string };

/** Chỉ nhận đường dẫn trong web (bắt đầu bằng một dấu /) */
const safePath = (p: string | undefined) => (typeof p === "string" && p.startsWith("/") && !p.startsWith("//") ? p : null);

export default function Student() {
  const router = useRouter();
  const { setStudentMode } = usePrefs();
  const params = useLocalSearchParams<{ open?: string }>();
  const web = useRef<WebFrameHandle>(null);
  const [source, setSource] = useState<Source>(() => {
    const t = takeHandoff();
    if (t) return { uri: HANDOFF_URL, postBody: `t=${encodeURIComponent(t)}` };
    const open = safePath(params.open);
    return { uri: open ? `${WEB_URL}${open}` : START };
  });
  const [canBack, setCanBack] = useState(false);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);
  const seenPage = useRef(false);
  const leaving = useRef(false);

  // Bấm thông báo khi app đang mở ở màn này → mở trang được báo
  const opened = useRef(params.open);
  useEffect(() => {
    const open = safePath(params.open);
    if (!open || opened.current === params.open) return;
    opened.current = params.open;
    setSource({ uri: `${WEB_URL}${open}` });
  }, [params.open]);

  // Nhận thông báo đẩy của học sinh (hỏi quyền một lần; từ chối thì thôi, không chặn như phụ huynh)
  useEffect(() => {
    registerStudentPush().catch(() => {});
  }, []);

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

  const toLogin = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    const notice = seenPage.current ? "Bạn đã đăng xuất khỏi tài khoản học." : "Phiên đăng nhập đã hết. Hãy đăng nhập lại.";
    endStudentSession().catch(() => {});
    setStudentMode(false);
    router.replace({ pathname: "/login", params: { notice } });
  }, [router, setStudentMode]);

  const onUrl = useCallback(
    (u: string, back: boolean) => {
      setCanBack(back);
      if (isWebAuthPage(u)) toLogin();
      else if (!u.startsWith(HANDOFF_URL)) seenPage.current = true;
    },
    [toLogin],
  );
  const onExternal = useCallback((u: string) => {
    Linking.openURL(u).catch(() => {});
  }, []);
  const retry = () => {
    setFailed(false);
    setProgress(0);
    // Vé chỉ dùng được một lần: tải lại trang chủ (cookie đã có thì vào học, chưa có thì web về /login → màn Đăng nhập)
    if (source.postBody) setSource({ uri: START });
    else web.current?.reload();
  };

  return (
    <SafeAreaView style={st.root} edges={["top", "bottom"]} testID="student">
      <StatusBar style="dark" />
      <View style={st.body}>
        <WebFrame ref={web} uri={source.uri} postBody={source.postBody} onUrl={onUrl} onProgress={setProgress} onLoaded={() => setProgress(1)} onFail={() => setFailed(true)} onExternal={onExternal} />
        {progress < 1 && !failed ? <View style={[st.bar, { width: `${Math.max(progress, 0.08) * 100}%` }]} testID="web-progress" /> : null}
        {failed ? (
          <View style={st.cover}>
            <ErrorState error={OFFLINE} onRetry={retry} />
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  body: { flex: 1 },
  bar: { position: "absolute", top: 0, left: 0, height: 3, backgroundColor: colors.primary, borderTopRightRadius: 2, borderBottomRightRadius: 2 },
  cover: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, justifyContent: "center", padding: 20 },
});
