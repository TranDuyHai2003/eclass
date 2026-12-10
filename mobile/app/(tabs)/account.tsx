/**
 * Thêm (giao diện 3.0, PLAN-ui2 mục 6): mọi mục còn lại, mỗi dòng có biểu tượng + một câu tình trạng + số đỏ khi có việc mới.
 * Thẻ hồ sơ → Tài khoản và cài đặt · Liên lạc với thầy (Thầy nhắn, Xin nghỉ, Thông báo chung, Nhận xét)
 * · Học phí và thông báo (Học phí, Thông báo đã nhận, Thay đổi gần đây) · Gọi thầy / Zalo.
 */
import { useEffect } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Screen, T, Icon, Card, SectionTitle, Divider, Button, CallTeacher, colors, pages, type IconName } from "@/ui";
import { PageHeader } from "@/components/PageHeader";
import { greeting } from "@/components/ChildHeader";
import { useAuth } from "@/state/auth";
import { useConfig } from "@/state/config";
import { useLeaves, useMe, useSummary, useUnread } from "@/api/queries";
import { summaryLines } from "@/lib/summary-lines";
import { cap } from "@/shared/pronouns";
import { formatMonth } from "@/shared/vn-date";
import { initialOf } from "@/lib/format";

const P = pages.more;
const TONE_FG = { green: colors.green, amber: colors.amber, red: colors.red, muted: colors.muted } as const;

interface Item {
  key: string;
  label: string;
  sub: string;
  subColor?: string;
  icon: IconName;
  color: string;
  bg: string;
  pill?: string;
  href: string;
}

export default function More() {
  const router = useRouter();
  const auth = useAuth();
  const { config } = useConfig();
  const me = useMe(!!auth.token);
  // Danh sách con mới nhất từ server (thầy gỡ / tên lớp đổi)
  const { setChildren } = auth;
  const meData = me.isFetchedAfterMount ? me.data : undefined; // cache cũ không được ghi đè danh sách vừa thêm/bỏ
  useEffect(() => {
    if (meData) setChildren(meData.children, meData.parent);
  }, [meData, setChildren]);
  const child = auth.child;
  const childId = child?.id ?? null;
  const online = child?.studentType === "ONLINE";
  const sum = useSummary(childId); // cùng cache với Lịch học
  const unread = useUnread(!!auth.token);
  const lv = useLeaves(online ? null : childId);
  const s = sum.data;
  const msgs = unread.data?.messages ?? 0;
  const notifs = unread.data?.notifications ?? 0;
  const pending = (lv.data?.items ?? []).filter((l) => l.status === "PENDING").length;
  const ann = s?.announcement && !s.announcement.read ? s.announcement : null;
  const fee = s ? summaryLines(s).find((l) => l.key === "fee") : undefined;
  const firstName = child?.firstName ?? "con";

  const contact: Item[] = [
    { key: "messages", label: "Thầy nhắn", sub: msgs ? `${msgs} tin mới của thầy` : "Nhắn cho thầy việc của con", subColor: msgs ? colors.red : undefined, icon: "chat", color: colors.primary, bg: colors.primarySoft, pill: msgs ? String(msgs) : undefined, href: "/messages" },
    ...(online ? [] : [{ key: "leave", label: `Xin nghỉ cho ${firstName}`, sub: pending ? `${pending} đơn đang chờ thầy duyệt` : "Con ốm hay nhà có việc", subColor: pending ? colors.amber : undefined, icon: "calendarOff" as const, color: colors.rose, bg: colors.roseSoft, pill: pending ? String(pending) : undefined, href: "/leave" }]),
    { key: "announcements", label: "Thông báo chung", sub: ann ? `Mới: ${ann.title}` : "Thông báo thầy gửi cả lớp", subColor: ann ? colors.primary : undefined, icon: "megaphone", color: colors.amber, bg: colors.amberSoft, pill: ann ? "Mới" : undefined, href: ann ? `/announcements?open=${encodeURIComponent(ann.id)}` : "/announcements" },
    { key: "remarks", label: "Nhận xét của thầy", sub: s?.remark ? `Mới nhất: ${formatMonth(s.remark.period).toLowerCase()}` : "Thầy nhận xét việc học từng tháng", icon: "star", color: colors.purple, bg: colors.purpleSoft, href: "/remarks" },
  ];
  const other: Item[] = [
    ...(child?.canViewBilling === false ? [] : [{ key: "fees", label: "Học phí", sub: fee ? fee.value : "Các khoản theo tháng, cách chuyển khoản", subColor: fee ? TONE_FG[fee.tone] : undefined, icon: "wallet" as const, color: colors.teal, bg: colors.tealSoft, href: "/fees" }]),
    { key: "notifications", label: "Thông báo đã nhận", sub: notifs ? `${notifs} thông báo chưa đọc` : "Mọi thông báo app đã gửi", subColor: notifs ? colors.red : undefined, icon: "bell", color: colors.primary, bg: colors.primarySoft, pill: notifs ? String(notifs) : undefined, href: "/notifications" },
    { key: "activity", label: "Thay đổi gần đây", sub: "Điểm danh, điểm, bài nộp trong 30 ngày", icon: "activity", color: colors.sky, bg: colors.skySoft, href: "/activity" },
  ];
  const zalo = config.contact.zalo;
  const zaloUrl = zalo ? (zalo.startsWith("http") ? zalo : `https://zalo.me/${zalo.replace(/\D/g, "")}`) : null;
  const group = (items: Item[]) =>
    items.map((it, i) => (
      <View key={it.key}>
        {i > 0 ? <Divider /> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={`${it.label}. ${it.sub}`} onPress={() => router.push(it.href as never)} style={({ pressed }) => [st.row, pressed && { opacity: 0.7 }]} testID={`open-${it.key}`}>
          <View style={[st.iconBox, { backgroundColor: it.bg }]}>
            <Icon name={it.icon} size={24} color={it.color} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T bold>{it.label}</T>
            <T v="small" bold={!!it.subColor} color={it.subColor} numberOfLines={2} testID={`sub-${it.key}`}>
              {it.sub}
            </T>
          </View>
          {it.pill ? (
            <View style={st.pill} testID={`pill-${it.key}`}>
              <T v="tiny" bold color="#FFFFFF">
                {it.pill}
              </T>
            </View>
          ) : null}
          <Icon name="chevronRight" size={22} color={colors.faint} />
        </Pressable>
      </View>
    ));

  return (
    <Screen header={<PageHeader page="more" updatedAt={sum.dataUpdatedAt} fetching={sum.isFetching} onRefresh={() => sum.refetch()} />} bg={P.tint} testID="more">
      <Pressable accessibilityRole="button" accessibilityLabel="Tài khoản và cài đặt" onPress={() => router.push("/settings")} testID="open-settings">
        <Card style={st.me}>
          <View style={st.avatar}>
            <T bold color="#FFFFFF" style={{ fontSize: 25, lineHeight: 32 }}>
              {initialOf(auth.parent?.name ?? "?")}
            </T>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T v="small" testID="greeting">
              {cap(greeting(auth.parent?.name, child?.relation))}
            </T>
            <T v="section" numberOfLines={1} testID="parent-name">
              {auth.parent?.name}
            </T>
            <T v="small" bold color={P.fg}>
              Tài khoản và cài đặt ›
            </T>
          </View>
        </Card>
      </Pressable>

      <SectionTitle title="Liên lạc với thầy" icon="chat" iconColor={P.fg} iconBg={P.soft} />
      <Card style={st.group}>{group(contact)}</Card>

      <SectionTitle title="Học phí và thông báo" icon="wallet" iconColor={P.fg} iconBg={P.soft} />
      <Card style={st.group}>{group(other)}</Card>

      <Card style={st.call}>
        <T bold color={colors.greenDark}>
          Có thắc mắc về việc học của con?
        </T>
        <CallTeacher />
        {zaloUrl ? <Button title="Nhắn Zalo cho thầy" kind="secondary" icon="zalo" onPress={() => Linking.openURL(zaloUrl).catch(() => {})} testID="zalo" /> : null}
      </Card>
    </Screen>
  );
}

const st = StyleSheet.create({
  me: { flexDirection: "row", alignItems: "center", gap: 14 },
  avatar: { width: 58, height: 58, borderRadius: 29, backgroundColor: P.fg, alignItems: "center", justifyContent: "center" },
  group: { paddingVertical: 4, paddingHorizontal: 14, gap: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 70, paddingVertical: 10 },
  iconBox: { width: 46, height: 46, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  pill: { minWidth: 26, height: 26, borderRadius: 13, paddingHorizontal: 8, backgroundColor: "#DC2626", alignItems: "center", justifyContent: "center" },
  call: { backgroundColor: "#F0FDF4", borderColor: "#BBF7D0" },
});
