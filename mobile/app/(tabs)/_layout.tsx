/**
 * Thanh dưới 5 trang ngang hàng (giao diện 3.0, PLAN-ui2 mục 6): Lịch học · Điểm danh · Điểm số · Bài tập · Thêm.
 * Không còn Trang chính: mở app là vào Lịch học. Trang đang xem tô màu của chính trang đó (ô bo tròn sau biểu tượng).
 * Số đỏ: Bài tập = số bài chưa làm; Thêm = tin thầy nhắn chưa đọc + thông báo chung chưa xem.
 */
import { Redirect, Tabs } from "expo-router";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, T, colors, pages, type IconName, type PageKey } from "@/ui";
import { useFontScale } from "@/state/prefs";
import { useAuth } from "@/state/auth";
import { useSummary, useUnread } from "@/api/queries";

export const TABS: { name: string; title: string; icon: IconName; page: PageKey }[] = [
  { name: "index", title: "Lịch học", icon: "calendar", page: "sched" },
  { name: "attendance", title: "Điểm danh", icon: "calendarCheck", page: "att" },
  { name: "work", title: "Điểm số", icon: "award", page: "grades" },
  { name: "tasks", title: "Bài tập", icon: "clipboard", page: "hw" },
  { name: "account", title: "Thêm", icon: "grid", page: "more" },
];
const INACTIVE = "#64748B";

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const scale = useFontScale();
  const auth = useAuth();
  const ok = !!auth.token && auth.children.length > 0;
  const unread = useUnread(ok);
  // Cùng khoá cache với trang Lịch học → không gọi thêm API
  const sum = useSummary(ok ? (auth.child?.id ?? null) : null);
  if (!auth.token) return <Redirect href="/welcome" />;
  if (auth.parent?.mustChangePassword) return <Redirect href="/new-password" />;
  if (auth.children.length === 0) return <Redirect href="/code?mode=add&first=1" />;
  const s = sum.data;
  const badges: Record<string, number> = {
    tasks: s ? s.grades.notDoneCount + s.homework.notSubmittedCount : 0,
    account: (unread.data?.messages ?? 0) + (s?.announcement && !s.announcement.read ? 1 : 0),
  };
  // Nhãn tự vẽ: 12,5 px (tối đa ×1,12), được xuống 2 dòng thay vì cắt chữ ở màn 390
  const labelScale = Math.min(scale, 1.12);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarInactiveTintColor: INACTIVE,
        // Cao đủ cho ô biểu tượng 32 + nhãn 2 dòng + lề
        tabBarStyle: { height: 52 + 34 * labelScale + insets.bottom, paddingTop: 8, paddingBottom: insets.bottom + 4, backgroundColor: colors.card, borderTopColor: "#E9EEF6", borderTopWidth: 1 },
        tabBarItemStyle: { minHeight: 48, paddingHorizontal: 0 },
        sceneStyle: { backgroundColor: colors.bg },
        lazy: true,
        // Trang không mở thì "đóng băng" (không render lại khi dữ liệu đổi) → chuyển trang mượt hơn trên máy yếu
        freezeOnBlur: true,
      }}
    >
      {TABS.map((t) => {
        const n = badges[t.name] ?? 0;
        const c = pages[t.page];
        return (
          <Tabs.Screen
            key={t.name}
            name={t.name}
            options={{
              title: t.title,
              tabBarActiveTintColor: c.fg,
              tabBarAccessibilityLabel: n > 0 ? `${t.title}, ${n} ${t.name === "tasks" ? "bài chưa làm" : "mục mới"}` : t.title,
              tabBarButtonTestID: `tab-${t.name}`,
              tabBarIcon: ({ focused }) => (
                <View style={{ width: 58, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: focused ? c.soft : "transparent" }}>
                  <Icon name={t.icon} size={24} color={focused ? c.fg : INACTIVE} />
                </View>
              ),
              tabBarLabel: ({ focused }) => (
                <T v="tiny" bold={focused} center numberOfLines={2} color={focused ? c.fg : INACTIVE} style={{ fontSize: 12.5 * labelScale, lineHeight: 15 * labelScale, marginTop: 3, paddingHorizontal: 2, fontWeight: focused ? "800" : "600" }}>
                  {t.title}
                </T>
              ),
              ...(n > 0 ? { tabBarBadge: n > 99 ? "99+" : n, tabBarBadgeStyle: { backgroundColor: "#DC2626", color: "#FFFFFF", fontWeight: "700" } } : {}),
            }}
          />
        );
      })}
    </Tabs>
  );
}
