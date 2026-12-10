/** Ba việc phụ huynh hay làm nhất, đặt ngay trang mở đầu (giao diện 3.1): Xin nghỉ · Nhắn thầy · Gọi thầy */
import { memo } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { T, Icon, colors, shadow, type IconName } from "@/ui";
import { telUrl } from "@/ui/CallTeacher";
import { useConfig } from "@/state/config";

export const QuickActions = memo(function QuickActions({ firstName, canLeave, unreadMessages }: { firstName: string; canLeave: boolean; unreadMessages: number }) {
  const router = useRouter();
  const { config } = useConfig();
  const phone = config.contact.phone;
  const items: { key: string; label: string; aria: string; icon: IconName; color: string; badge?: number; onPress: () => void }[] = [
    ...(canLeave ? [{ key: "leave", label: "Xin nghỉ", aria: `Xin nghỉ cho ${firstName}`, icon: "calendarOff" as const, color: "#E11D48", onPress: () => router.push("/leave") }] : []),
    { key: "message", label: "Nhắn thầy", aria: unreadMessages > 0 ? `Nhắn thầy, ${unreadMessages} tin mới` : "Nhắn tin cho thầy", icon: "chat", color: "#1D4ED8", badge: unreadMessages, onPress: () => router.push("/messages") },
    { key: "call", label: "Gọi thầy", aria: `Gọi thầy ${phone}`, icon: "phone", color: "#15803D", onPress: () => Linking.openURL(telUrl(phone)).catch(() => {}) },
  ];
  return (
    <View style={st.row} testID="quick-actions">
      {items.map((it) => (
        <Pressable key={it.key} accessibilityRole="button" accessibilityLabel={it.aria} onPress={it.onPress} style={({ pressed }) => [st.item, pressed && { opacity: 0.75 }]} testID={`quick-${it.key}`}>
          <View style={[st.circle, { backgroundColor: it.color }]}>
            <Icon name={it.icon} size={24} color="#FFFFFF" />
            {it.badge ? (
              <View style={st.badge} testID={`quick-${it.key}-badge`}>
                <T v="tiny" bold color="#FFFFFF" style={{ fontSize: 12, lineHeight: 15 }}>
                  {it.badge > 99 ? "99+" : it.badge}
                </T>
              </View>
            ) : null}
          </View>
          <T v="small" bold color={colors.text} center numberOfLines={2}>
            {it.label}
          </T>
        </Pressable>
      ))}
    </View>
  );
});

const st = StyleSheet.create({
  row: { flexDirection: "row", gap: 10 },
  item: { flex: 1, minHeight: 96, alignItems: "center", justifyContent: "center", gap: 7, paddingVertical: 10, paddingHorizontal: 4, borderRadius: 22, borderWidth: 1, borderColor: "#E9EEF6", backgroundColor: colors.card, ...shadow },
  circle: { width: 50, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: -4, right: -6, minWidth: 22, height: 22, borderRadius: 11, backgroundColor: "#DC2626", borderWidth: 2, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
});
