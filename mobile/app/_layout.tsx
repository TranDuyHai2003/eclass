/** Gốc app: nhà cung cấp trạng thái, cache lưu máy, cổng cập nhật / bảo trì, tự tải lại khi app trở lại (PLAN mục 8.2, 9, 10) */
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform, type AppStateStatus } from "react-native";
import { Stack, useRouter } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { focusManager } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { makeQueryClient, persister, DAY_MS } from "@/api/queries";
import { PrefsProvider, usePrefs } from "@/state/prefs";
import { NetworkProvider } from "@/state/network";
import { ConfigProvider } from "@/state/config";
import { AuthProvider, useAuth } from "@/state/auth";
import { GateProvider, useGate } from "@/state/gate";
import { MaintenanceScreen, RemovedChildDialog, UpdateScreen } from "@/components/GateScreens";
import { colors } from "@/ui";
import { getPushPermission, registerForPush, requestPushPermission, setupNotificationHandlers, type PermState } from "@/lib/push";
import { notificationGate } from "@/lib/notification-gate";
import { NotificationGate } from "@/components/NotificationGate";
import { pronouns } from "@/shared/pronouns";

SplashScreen.preventAutoHideAsync().catch(() => {});
const queryClient = makeQueryClient();

function Root() {
  const prefs = usePrefs();
  const auth = useAuth();
  const gate = useGate();
  const router = useRouter();
  const ready = prefs.ready && auth.ready;
  // Có phiên và có con → đăng ký nhận push (không có projectId / Expo Go thì bỏ qua êm)
  const canPush = !!auth.token && auth.children.length > 0 && !auth.parent?.mustChangePassword;
  // Đợt 4 "Luật 1": kiểm quyền thông báo mỗi lần có phiên và mỗi lần app quay lại; chưa cấp → màn chặn
  const [perm, setPerm] = useState<PermState | null>(null);
  const [permBusy, setPermBusy] = useState(false);
  const recheck = useCallback(() => {
    getPushPermission()
      .then(setPerm)
      .catch(() => setPerm("unavailable"));
  }, []);
  useEffect(() => {
    if (!canPush) return;
    recheck();
    const sub = AppState.addEventListener("change", (s: AppStateStatus) => {
      if (s === "active") recheck();
    });
    return () => sub.remove();
  }, [canPush, recheck]);
  useEffect(() => {
    if (!canPush || perm !== "granted") return;
    registerForPush().catch(() => {});
  }, [canPush, perm]);
  const ask = async () => {
    setPermBusy(true);
    try {
      setPerm(await requestPushPermission());
    } finally {
      setPermBusy(false);
    }
  };
  const pushGate = notificationGate({ state: perm, platform: Platform.OS, canPush, skipped: prefs.prefs.pushSkipped });
  // Ông bà chưa tự chọn cỡ chữ → mặc định Rất lớn (Luật 5)
  const senior = auth.children.some((c) => pronouns(c.relation).senior);
  const { fontSizeChosen } = prefs.prefs;
  const { setFontSize } = prefs;
  useEffect(() => {
    if (senior && !fontSizeChosen) setFontSize("xlarge", false);
  }, [senior, fontSizeChosen, setFontSize]);
  const tokenRef = useRef(auth.token);
  const studentRef = useRef(prefs.prefs.studentMode);
  useEffect(() => {
    tokenRef.current = auth.token;
    studentRef.current = prefs.prefs.studentMode;
  }, [auth.token, prefs.prefs.studentMode]);
  useEffect(() => {
    let off = () => {};
    setupNotificationHandlers((target) => {
      // Thông báo của học sinh → trang web trong chế độ học sinh; của phụ huynh → màn trong app (chỉ khi còn phiên tương ứng)
      if ("student" in target) {
        if (studentRef.current && !tokenRef.current) router.replace({ pathname: "/student", params: { open: target.student } });
      } else if (tokenRef.current) router.push(target.href as never);
    }).then((fn) => (off = fn));
    return () => off();
  }, [router]);
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  // App trở lại màn hình chính → TanStack Query tải lại các truy vấn đã cũ
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s: AppStateStatus) => focusManager.setFocused(s === "active"));
    return () => sub.remove();
  }, []);
  if (!ready) return null;
  if (gate.gate === "update") return <UpdateScreen />;
  if (gate.gate === "maintenance" && !gate.viewOld) return <MaintenanceScreen />;
  if (pushGate !== "none") {
    return <NotificationGate mode={pushGate} childName={auth.child?.firstName ?? "con"} busy={permBusy} onAsk={ask} onRecheck={recheck} onSkip={() => prefs.setPushSkipped(true)} />;
  }
  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: "slide_from_right" }}>
        <Stack.Screen name="scan" options={{ animation: "slide_from_bottom" }} />
        <Stack.Screen name="guide" options={{ animation: "fade", presentation: "transparentModal" }} />
        <Stack.Screen name="student" options={{ animation: "fade", gestureEnabled: false }} />
      </Stack>
      <RemovedChildDialog />
    </>
  );
}

export default function Layout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <PrefsProvider>
        <NetworkProvider>
          <PersistQueryClientProvider client={queryClient} persistOptions={{ persister, maxAge: 7 * DAY_MS, buster: "v1" }}>
            <ConfigProvider>
              <AuthProvider>
                <GateProvider>
                  <Root />
                </GateProvider>
              </AuthProvider>
            </ConfigProvider>
          </PersistQueryClientProvider>
        </NetworkProvider>
      </PrefsProvider>
    </SafeAreaProvider>
  );
}
