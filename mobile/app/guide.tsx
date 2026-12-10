/** (Hướng dẫn nhanh): 5 thẻ, mỗi thẻ một biểu tượng + một câu; [Tiếp] / [Bỏ qua hướng dẫn], thẻ cuối [Bắt đầu dùng]. Chỉ hiện sau lần tạo tài khoản đầu (cờ trên máy) hoặc khi xem lại (PLAN mục 8.3) */
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { T, Icon, Button, colors, space, radius, type IconName } from "@/ui";
import { usePrefs } from "@/state/prefs";
import { useConfig } from "@/state/config";

export default function Guide() {
  const router = useRouter();
  const { prefs, setGuideSeen } = usePrefs();
  const { config } = useConfig();
  const { review } = useLocalSearchParams<{ review?: string }>();
  const [i, setI] = useState(0);
  const CARDS: { icon: IconName; title: string; text: string }[] = [
    { icon: "calendar", title: "Lịch học", text: "Mở app là thấy ngay hôm nay con có buổi học không, lịch hằng tuần và các buổi lớp nghỉ, học bù." },
    { icon: "calendarCheck", title: "Điểm danh", text: "Từng buổi con có mặt, đi muộn hay nghỉ. Thầy điểm danh xong là app hiện ngay." },
    { icon: "award", title: "Điểm số và Bài tập", text: "Điểm số: điểm trung bình và điểm từng bài. Bài tập: bài con chưa làm, đang chờ chấm, đã chấm." },
    { icon: "chat", title: "Thêm", text: "Nhắn tin cho thầy, xin nghỉ cho con, xem học phí và thông báo. Có gì mới, điện thoại sẽ báo." },
    { icon: "phone", title: "Cần hỏi gì?", text: `Bấm nút xanh Gọi thầy ${config.contact.phone}. Muốn chữ to hơn: Thêm → Tài khoản và cài đặt → Cỡ chữ.` },
  ];
  const finish = () => {
    if (!prefs.guideSeen) setGuideSeen(true);
    if (review) router.back();
    else router.replace("/(tabs)");
  };
  const c = CARDS[i];
  const last = i === CARDS.length - 1;
  return (
    <SafeAreaView style={st.safe}>
      <View style={st.card} accessibilityViewIsModal testID="guide">
        <View style={st.dots}>
          {CARDS.map((_, k) => (
            <View key={k} style={[st.dot, k === i && st.dotOn]} />
          ))}
        </View>
        <View style={st.iconWrap}>
          <Icon name={c.icon} size={48} color={colors.primary} />
        </View>
        <T v="title" center accessibilityRole="header">
          {c.title}
        </T>
        <T center>{c.text}</T>
        <View style={{ gap: space.sm, alignSelf: "stretch" }}>
          {last ? <Button title="Bắt đầu dùng" onPress={finish} testID="guide-done" /> : <Button title="Tiếp" onPress={() => setI(i + 1)} testID="guide-next" />}
          {!last ? <Button title="Bỏ qua hướng dẫn" kind="ghost" onPress={finish} testID="guide-skip" /> : null}
        </View>
      </View>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: space.xl },
  card: { backgroundColor: colors.card, borderRadius: radius.xl, padding: space.xl, alignItems: "center", gap: space.lg },
  dots: { flexDirection: "row", gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.line },
  dotOn: { backgroundColor: colors.primary, width: 24 },
  iconWrap: { width: 96, height: 96, borderRadius: 48, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
});
