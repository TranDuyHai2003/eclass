/** Đầu các trang con nền sáng (Học phí, Nhận xét, Thay đổi gần đây…): [A  An · Lớp 12A1  Đổi con ▾] [🔔] [⟳ Mới nhất lúc 17:30]. Năm trang chính dùng PageHeader (dải màu có tên trang). Ở đây còn có Avatar và lời chào theo xưng hô (PLAN mục 8.2, PLAN-ui2). */
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { T, Icon, Sheet, Button, colors, radius } from "@/ui";
import { useAuth } from "@/state/auth";
import { fmtUpdatedAt, initialOf } from "@/lib/format";
import { useUnread } from "@/api/queries";
import { pronouns, cap } from "@/shared/pronouns";

export function Avatar({ name, size = 44, color = colors.primary }: { name: string; size?: number; color?: string }) {
  return (
    <View style={[st.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: color }]}>
      <T bold color="#FFFFFF" style={{ fontSize: size * 0.45, lineHeight: size * 0.6 }}>
        {initialOf(name)}
      </T>
    </View>
  );
}

/** "Chào chị Hoa" — tên gọi phụ huynh + xưng hô theo quan hệ với con đang xem */
export function greeting(parentName: string | undefined, relation: string | undefined): string {
  const first = (parentName ?? "").trim().split(/\s+/).pop() ?? "";
  const w = pronouns(relation);
  return `Chào ${w.you}${first ? ` ${first}` : ""}`;
}

export function ChildHeader({ updatedAt, fetching, onRefresh, bell = true, greet }: { updatedAt?: number; fetching?: boolean; onRefresh?: () => void; bell?: boolean; greet?: boolean }) {
  const auth = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const unread = useUnread(bell && !!auth.token);
  const child = auth.child;
  if (!child) return null;
  const many = auth.children.length > 1;
  const n = unread.data?.notifications ?? 0;
  return (
    <View style={{ gap: 4 }}>
      {greet ? (
        <T v="small" testID="greeting">
          {cap(greeting(auth.parent?.name, child.relation))}
        </T>
      ) : null}
      <View style={st.wrap}>
        <Pressable
          accessibilityRole={many ? "button" : undefined}
          accessibilityLabel={many ? `Đổi con, đang xem ${child.firstName}` : undefined}
          onPress={many ? () => setOpen(true) : undefined}
          style={st.left}
          testID="child-switch"
        >
          <Avatar name={child.name} size={48} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T v="title" numberOfLines={1} style={{ fontSize: 20, lineHeight: 26 }}>
              {child.firstName}
            </T>
            <T v="small" numberOfLines={1} bold={many} color={many ? colors.primary : colors.muted}>
              {many ? "Đổi con ▾" : ""}
              {many && child.className ? " · " : ""}
              {child.className ? (
                <T v="small" bold={false} color={colors.muted}>
                  Lớp {child.className}
                </T>
              ) : many ? null : (
                child.name
              )}
            </T>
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
            <T v="tiny" bold color={colors.primary} numberOfLines={1} style={{ fontSize: 12, lineHeight: 15 }}>
              {fetching ? "Đang tải…" : updatedAt ? fmtUpdatedAt(updatedAt).replace("Mới nhất lúc ", "") : "Tải lại"}
            </T>
          </Pressable>
        ) : null}
      </View>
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
  left: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  avatar: { alignItems: "center", justifyContent: "center" },
  refresh: { alignItems: "center", justifyContent: "center", gap: 2, minHeight: 48, minWidth: 48, maxWidth: 96, paddingHorizontal: 4 },
  bell: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: 2, right: 0, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.red, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  childRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: radius.md, minHeight: 56 },
  childRowOn: { backgroundColor: colors.primarySoft },
});
