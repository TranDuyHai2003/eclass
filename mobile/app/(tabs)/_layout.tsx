/** Thanh dưới 4 mục, chữ 14 + biểu tượng 26: Trang chính · Đi học · Bài và điểm · Tài khoản (PLAN mục 8.2) */
import { Redirect, Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, colors, type IconName } from "@/ui";
import { useFontScale } from "@/state/prefs";
import { useAuth } from "@/state/auth";

const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: "index", title: "Trang chính", icon: "home" },
  { name: "attendance", title: "Đi học", icon: "calendar" },
  { name: "work", title: "Bài và điểm", icon: "book" },
  { name: "account", title: "Tài khoản", icon: "user" },
];

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const scale = useFontScale();
  const auth = useAuth();
  if (!auth.token) return <Redirect href="/welcome" />;
  if (auth.parent?.mustChangePassword) return <Redirect href="/new-password" />;
  if (auth.children.length === 0) return <Redirect href="/code?mode=add&first=1" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 14 * scale, lineHeight: 18 * scale, fontWeight: "700", marginTop: 2 },
        // Cao đủ cho biểu tượng (~30) + chữ (18×hệ số) + lề; 64 làm nhãn bị ép còn 11 px và cắt mất nửa chữ
        tabBarStyle: { height: 58 + 20 * scale + insets.bottom, paddingTop: 6, paddingBottom: insets.bottom + 6, backgroundColor: colors.card, borderTopColor: colors.border },
        tabBarItemStyle: { minHeight: 48 },
        sceneStyle: { backgroundColor: colors.bg },
        lazy: true,
      }}
    >
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarAccessibilityLabel: t.title,
            tabBarButtonTestID: `tab-${t.name}`,
            tabBarIcon: ({ color }) => <Icon name={t.icon} size={26} color={String(color ?? colors.muted)} />,
          }}
        />
      ))}
    </Tabs>
  );
}
