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
    { icon: "home", title: "Trang chính", text: "Mở app là thấy ngay hôm nay con có đi học không và những việc cần chú ý." },
    { icon: "calendar", title: "Đi học", text: "Lịch học hằng tuần và điểm danh từng buổi trong tháng. Bấm vào ngày để xem chi tiết." },
    { icon: "book", title: "Bài và điểm", text: "Bài con làm trên web và bài tập về nhà nộp ảnh: bài nào chưa làm, chờ chấm, đã có điểm." },
    { icon: "chat", title: "Thầy nhắn", text: "Nhắn tin cho thầy, xem thông báo chung, xin nghỉ cho con ngay trong app. Có gì mới, điện thoại sẽ báo." },
    { icon: "phone", title: "Cần hỏi gì?", text: `Bấm nút xanh Gọi thầy ${config.contact.phone}. Muốn chữ to hơn: vào Tài khoản → Cỡ chữ.` },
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
