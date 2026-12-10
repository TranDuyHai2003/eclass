/** Đầu 3 mục đầu: [A  An · Lớp 12A1  Đổi con ▾]  [⟳ Mới nhất lúc 17:30] (một con thì không có "Đổi con") — PLAN mục 8.2 */
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { T, Icon, Sheet, Button, colors, radius } from "@/ui";
import { useAuth } from "@/state/auth";
import { fmtUpdatedAt, initialOf } from "@/lib/format";
import { useUnread } from "@/api/queries";

export function Avatar({ name, size = 44 }: { name: string; size?: number }) {
  return (
    <View style={[st.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <T bold color="#FFFFFF" style={{ fontSize: size * 0.45, lineHeight: size * 0.6 }}>
        {initialOf(name)}
      </T>
    </View>
  );
}

export function ChildHeader({ updatedAt, fetching, onRefresh, bell = true }: { updatedAt?: number; fetching?: boolean; onRefresh?: () => void; bell?: boolean }) {
  const auth = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const unread = useUnread(bell && !!auth.token);
  const child = auth.child;
  if (!child) return null;
  const many = auth.children.length > 1;
  const n = unread.data?.notifications ?? 0;
  return (
    <View style={st.wrap}>
      <Pressable
        accessibilityRole={many ? "button" : undefined}
        accessibilityLabel={many ? `Đổi con, đang xem ${child.firstName}` : undefined}
        onPress={many ? () => setOpen(true) : undefined}
        style={st.left}
        testID="child-switch"
      >
        <Avatar name={child.name} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T bold numberOfLines={1}>
            {child.firstName}
            {child.className ? ` · ${child.className}` : ""}
          </T>
          {many ? (
            <T v="small" bold color={colors.primary}>
              Đổi con ▾
            </T>
          ) : (
            <T v="small" numberOfLines={1}>
              {child.name}
            </T>
          )}
        </View>
      </Pressable>
      {bell ? (
        <Pressable accessibilityRole="button" accessibilityLabel={n > 0 ? `Thông báo, ${n} chưa đọc` : "Thông báo"} onPress={() => router.push("/notifications")} style={st.bell} testID="bell">
          <Icon name="bell" size={24} color={colors.primary} />
          {n > 0 ? (
            <View style={st.badge} testID="bell-badge">
              <T v="tiny" bold color="#FFFFFF" style={{ fontSize: 11, lineHeight: 14 }}>
                {n > 99 ? "99+" : n}
              </T>
            </View>
          ) : null}
        </Pressable>
      ) : null}
      {onRefresh ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Tải lại" onPress={onRefresh} style={st.refresh} testID="refresh">
          {fetching ? <ActivityIndicator size="small" color={colors.primary} /> : <Icon name="refresh" size={20} color={colors.primary} />}
          <T v="tiny" bold color={colors.primary}>
            {fetching ? "Đang tải…" : updatedAt ? fmtUpdatedAt(updatedAt) : "Tải lại"}
          </T>
        </Pressable>
      ) : null}
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <T v="title">Đang xem con nào?</T>
        {auth.children.map((c) => (
          <Pressable
            key={c.id}
            accessibilityRole="button"
            onPress={() => {
              auth.selectChild(c.id);
              setOpen(false);
            }}
            style={[st.childRow, c.id === child.id && st.childRowOn]}
            testID={`pick-child-${c.id}`}
          >
            <Avatar name={c.name} size={40} />
            <View style={{ flex: 1 }}>
              <T bold>{c.name}</T>
              <T v="small">
                {c.className ? `Lớp ${c.className} · ` : ""}
                {c.studentType === "ONLINE" ? "học online" : "học tại lớp"}
              </T>
            </View>
            {c.id === child.id ? <Icon name="check" size={24} color={colors.primary} /> : null}
          </Pressable>
        ))}
        <Button
          title="Thêm con khác"
          kind="secondary"
          icon="plus"
          onPress={() => {
            setOpen(false);
            router.push("/code?mode=add");
          }}
        />
      </Sheet>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flexDirection: "row", alignItems: "center", gap: 8 },
  left: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48 },
  avatar: { backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  refresh: { alignItems: "center", justifyContent: "center", gap: 2, minHeight: 48, minWidth: 64, paddingHorizontal: 6 },
  bell: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: 4, right: 2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.red, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  childRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: radius.md, minHeight: 56 },
  childRowOn: { backgroundColor: colors.primarySoft },
});
