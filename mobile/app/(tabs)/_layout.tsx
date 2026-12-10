/** Thanh dưới 5 mục, chữ 12 (tối đa ×1,12 kẻo cắt chữ ở màn 390) + biểu tượng 26: Trang chính · Đi học · Bài và điểm · Thầy nhắn (có số chưa đọc) · Tài khoản */
import { Redirect, Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, T, colors, type IconName } from "@/ui";
import { useFontScale } from "@/state/prefs";
import { useAuth } from "@/state/auth";
import { useUnread } from "@/api/queries";

const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: "index", title: "Trang chính", icon: "home" },
  { name: "attendance", title: "Đi học", icon: "calendar" },
  { name: "work", title: "Bài và điểm", icon: "book" },
  { name: "messages", title: "Thầy nhắn", icon: "chat" },
  { name: "account", title: "Tài khoản", icon: "user" },
];

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const scale = useFontScale();
  const auth = useAuth();
  const unread = useUnread(!!auth.token && auth.children.length > 0);
  if (!auth.token) return <Redirect href="/welcome" />;
  if (auth.parent?.mustChangePassword) return <Redirect href="/new-password" />;
  if (auth.children.length === 0) return <Redirect href="/code?mode=add&first=1" />;
  const msgs = unread.data?.messages ?? 0;
  // Nhãn tab tự vẽ: 12 px (tối đa ×1,12), được xuống 2 dòng thay vì cắt "Trang chí…" ở màn 390
  const labelScale = Math.min(scale, 1.12);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        // Cao đủ cho biểu tượng (~30) + nhãn 2 dòng (2×15×hệ số) + lề
        tabBarStyle: { height: 48 + 34 * labelScale + insets.bottom, paddingTop: 6, paddingBottom: insets.bottom + 4, backgroundColor: colors.card, borderTopColor: colors.border, borderTopWidth: 1 },
        tabBarItemStyle: { minHeight: 48, paddingHorizontal: 0 },
        sceneStyle: { backgroundColor: colors.bg },
        lazy: true,
        // Tab không mở thì "đóng băng" (không render lại khi dữ liệu đổi) → chuyển tab mượt hơn trên máy yếu
        freezeOnBlur: true,
      }}
    >
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarAccessibilityLabel: t.name === "messages" && msgs > 0 ? `${t.title}, ${msgs} tin chưa đọc` : t.title,
            tabBarButtonTestID: `tab-${t.name}`,
            tabBarIcon: ({ color }) => <Icon name={t.icon} size={26} color={String(color ?? colors.muted)} />,
            tabBarLabel: ({ color }) => (
              <T v="tiny" bold center numberOfLines={2} color={String(color ?? colors.muted)} style={{ fontSize: 12 * labelScale, lineHeight: 15 * labelScale, marginTop: 2, paddingHorizontal: 2 }}>
                {t.title}
              </T>
            ),
            ...(t.name === "messages" && msgs > 0 ? { tabBarBadge: msgs > 99 ? "99+" : msgs, tabBarBadgeStyle: { backgroundColor: colors.red, color: "#FFFFFF", fontWeight: "700" } } : {}),
          }}
        />
      ))}
    </Tabs>
  );
}
