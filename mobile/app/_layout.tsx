/** Gốc app: nhà cung cấp trạng thái, cache lưu máy, cổng cập nhật / bảo trì, tự tải lại khi app trở lại (PLAN mục 8.2, 9, 10) */
import { useEffect, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";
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
import { registerForPush, setupNotificationHandlers } from "@/lib/push";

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
  useEffect(() => {
    if (!canPush) return;
    registerForPush().catch(() => {});
  }, [canPush]);
  const tokenRef = useRef(auth.token);
  useEffect(() => {
    tokenRef.current = auth.token;
  }, [auth.token]);
  useEffect(() => {
    let off = () => {};
    setupNotificationHandlers((href) => {
      if (tokenRef.current) router.push(href as never);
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
  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: "slide_from_right" }}>
        <Stack.Screen name="scan" options={{ animation: "slide_from_bottom" }} />
        <Stack.Screen name="guide" options={{ animation: "fade", presentation: "transparentModal" }} />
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
