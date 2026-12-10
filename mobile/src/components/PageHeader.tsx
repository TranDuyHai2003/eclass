/**
 * Dải đầu trang (giao diện 3.0, PLAN-ui2 mục 6): mỗi trang một màu, TÊN TRANG chữ lớn + một dòng giải thích + chuông;
 * hàng dưới là ô "con đang xem" (bấm để đổi con) và nút Tải lại. Trang con (Thầy nhắn, Xin nghỉ) có nút "‹ Quay lại".
 * Nằm ngoài vùng cuộn nên phụ huynh luôn biết mình đang ở trang nào.
 */
import { memo, useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { setStatusBarStyle } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { T, Icon, Sheet, Button, pages, radius, type IconName, type PageKey } from "@/ui";
import { useAuth } from "@/state/auth";
import { useUnread } from "@/api/queries";
import { fmtUpdatedAt, initialOf } from "@/lib/format";

export const PAGE_INFO: Record<PageKey, { title: string; note: string; icon: IconName }> = {
  sched: { title: "Lịch học", note: "Thời khoá biểu, lớp nghỉ, học bù", icon: "calendar" },
  att: { title: "Điểm danh", note: "Con đi học, đi muộn hay nghỉ buổi nào", icon: "calendarCheck" },
  grades: { title: "Điểm số", note: "Điểm trung bình và điểm từng bài", icon: "award" },
  hw: { title: "Bài tập", note: "Bài chưa làm, chờ chấm, đã chấm", icon: "clipboard" },
  more: { title: "Thêm", note: "Nhắn thầy, xin nghỉ, học phí, tài khoản", icon: "grid" },
};

const GLASS = "rgba(255,255,255,0.16)";
const GLASS_LINE = "rgba(255,255,255,0.3)";

export interface PageHeaderProps {
  page: PageKey;
  /** Trang con: tên + dòng giải thích riêng, có nút Quay lại */
  title?: string;
  note?: string;
  back?: boolean;
  onBack?: () => void;
  /** Ô con đang xem + nút Tải lại (mặc định có) */
  showChild?: boolean;
  updatedAt?: number;
  fetching?: boolean;
  onRefresh?: () => void;
}

export const PageHeader = memo(function PageHeader({ page, title, note, back, onBack, showChild = true, updatedAt, fetching, onRefresh }: PageHeaderProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const auth = useAuth();
  const [open, setOpen] = useState(false);
  const unread = useUnread(!!auth.token);
  const c = pages[page];
  const info = PAGE_INFO[page];
  const child = auth.child;
  const many = auth.children.length > 1;
  const n = unread.data?.notifications ?? 0;
  // Dải màu đậm → chữ thanh trạng thái màu sáng; rời trang (mở màn con nền trắng) thì trả lại màu tối
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle("light");
      return () => setStatusBarStyle("dark");
    }, []),
  );
  return (
    <View style={{ backgroundColor: c.tint }} testID={`page-head-${page}`}>
      <View style={[st.band, { paddingTop: insets.top + 10, backgroundColor: c.to }]}>
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={`ph-${page}`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={c.from} />
              <Stop offset="1" stopColor={c.to} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#ph-${page})`} />
        </Svg>
        <View style={st.blobA} />
        <View style={st.blobB} />
        <View style={st.row}>
          {back ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Quay lại" onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace("/")))} hitSlop={6} style={st.back} testID="page-back">
              <Icon name="chevronLeft" size={22} color="#FFFFFF" />
              <T v="small" bold color="#FFFFFF">
                Quay lại
              </T>
            </Pressable>
          ) : (
            <View style={st.iconBox}>
              <Icon name={info.icon} size={26} color="#FFFFFF" />
            </View>
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <T v={back ? "title" : "heading"} color="#FFFFFF" accessibilityRole="header" testID="page-title">
              {title ?? info.title}
            </T>
            <T v="tiny" color="rgba(255,255,255,0.92)" numberOfLines={2} style={{ fontSize: 14, lineHeight: 18 }}>
              {note ?? info.note}
            </T>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={n > 0 ? `Thông báo, ${n} chưa đọc` : "Thông báo"} onPress={() => router.push("/notifications")} style={st.bell} testID="bell">
            <Icon name="bell" size={24} color="#FFFFFF" />
            {n > 0 ? (
              <View style={st.badge} testID="bell-badge">
                <T v="tiny" bold color="#FFFFFF" style={{ fontSize: 12, lineHeight: 15 }}>
                  {n > 99 ? "99+" : n}
                </T>
              </View>
            ) : null}
          </Pressable>
        </View>
        {showChild && child ? (
          <View style={st.row2}>
            <Pressable
              accessibilityRole={many ? "button" : undefined}
              accessibilityLabel={many ? `Đổi con, đang xem ${child.firstName}` : undefined}
              onPress={many ? () => setOpen(true) : undefined}
              style={st.chip}
              testID="child-switch"
            >
              <View style={st.avatar}>
                <T bold color={c.fg} style={{ fontSize: 19, lineHeight: 24 }}>
                  {initialOf(child.name)}
                </T>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T bold color="#FFFFFF" numberOfLines={1}>
                  {child.firstName}
                  {child.className ? ` · Lớp ${child.className}` : ""}
                </T>
                {many ? (
                  <T v="tiny" bold color="rgba(255,255,255,0.92)" numberOfLines={1}>
                    Bấm để đổi con ▾
                  </T>
                ) : null}
              </View>
            </Pressable>
            {onRefresh ? (
              <Pressable accessibilityRole="button" accessibilityLabel={updatedAt ? `Tải lại. ${fmtUpdatedAt(updatedAt)}` : "Tải lại"} onPress={onRefresh} style={st.refresh} testID="refresh">
                {fetching ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Icon name="refresh" size={20} color="#FFFFFF" />}
                <T v="tiny" bold color="#FFFFFF" numberOfLines={1}>
                  {fetching ? "Đang tải" : "Tải lại"}
                </T>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <T v="title">Đang xem con nào?</T>
        {auth.children.map((k) => (
          <Pressable
            key={k.id}
            accessibilityRole="button"
            onPress={() => {
              auth.selectChild(k.id);
              setOpen(false);
            }}
            style={[st.childRow, k.id === child?.id && { backgroundColor: c.soft }]}
            testID={`pick-child-${k.id}`}
          >
            <View style={[st.avatar, { backgroundColor: c.fg }]}>
              <T bold color="#FFFFFF" style={{ fontSize: 19, lineHeight: 24 }}>
                {initialOf(k.name)}
              </T>
            </View>
            <View style={{ flex: 1 }}>
              <T bold>{k.name}</T>
              <T v="small">
                {k.className ? `Lớp ${k.className} · ` : ""}
                {k.studentType === "ONLINE" ? "học online" : "học tại lớp"}
              </T>
            </View>
            {k.id === child?.id ? <Icon name="check" size={24} color={c.fg} /> : null}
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
});

const st = StyleSheet.create({
  band: { paddingHorizontal: 16, paddingBottom: 16, gap: 12, borderBottomLeftRadius: 26, borderBottomRightRadius: 26, overflow: "hidden" },
  blobA: { position: "absolute", right: -46, top: -36, width: 180, height: 180, borderRadius: 90, backgroundColor: "rgba(255,255,255,0.09)" },
  blobB: { position: "absolute", right: 70, top: 96, width: 110, height: 110, borderRadius: 55, backgroundColor: "rgba(255,255,255,0.06)" },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  row2: { flexDirection: "row", alignItems: "stretch", gap: 8 },
  iconBox: { width: 46, height: 46, borderRadius: 15, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" },
  back: { flexDirection: "row", alignItems: "center", minHeight: 46, paddingLeft: 6, paddingRight: 12, borderRadius: 15, backgroundColor: GLASS, borderWidth: 1, borderColor: GLASS_LINE },
  bell: { width: 48, height: 48, borderRadius: 24, backgroundColor: GLASS, borderWidth: 1, borderColor: GLASS_LINE, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: -4, right: -4, minWidth: 22, height: 22, borderRadius: 11, backgroundColor: "#DC2626", borderWidth: 2, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  chip: { flex: 1, minWidth: 0, minHeight: 54, flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 6, paddingRight: 12, paddingVertical: 5, borderRadius: 17, backgroundColor: GLASS, borderWidth: 1, borderColor: GLASS_LINE },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  refresh: { minWidth: 68, alignItems: "center", justifyContent: "center", gap: 1, paddingHorizontal: 8, borderRadius: 17, backgroundColor: GLASS, borderWidth: 1, borderColor: GLASS_LINE },
  childRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: radius.md, minHeight: 56 },
});
