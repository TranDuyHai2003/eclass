/** (Chào mừng): logo, 3 dòng ✓, [Bắt đầu — Tôi có phiếu mã thầy phát], [Tôi đã có tài khoản], "Chưa có phiếu? Gọi thầy" (PLAN mục 8.3); thẻ "Bạn là học sinh?" mở web (PLAN-hoc-sinh.md) */
import { Image, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Screen, T, Icon, Button, CallTeacher, colors, space } from "@/ui";
import { usePrefs } from "@/state/prefs";

const POINTS = ["Con có đi học đầy đủ không", "Điểm từng bài, thầy nhận xét gì", "Bài nào con chưa làm, bài nào sắp hết hạn"];

export default function Welcome() {
  const router = useRouter();
  const { setStudentMode } = usePrefs();
  const openStudent = () => {
    setStudentMode(true);
    router.replace("/student");
  };
  return (
    <Screen testID="welcome">
      <View style={st.hero}>
        { }
        <Image source={require("../assets/icon.png")} style={st.logo} accessibilityLabel="Teacher Đức" />
        <T v="label" color={colors.primary}>
          TEACHER ĐỨC · PHỤ HUYNH
        </T>
        <T v="heading" center accessibilityRole="header">
          Theo dõi việc học của con
        </T>
      </View>
      <View style={st.points}>
        {POINTS.map((p) => (
          <View key={p} style={st.point}>
            <Icon name="circleCheck" size={26} color={colors.green} />
            <T style={{ flex: 1 }}>{p}</T>
          </View>
        ))}
      </View>
      <View style={{ gap: space.md }}>
        <Button title="Bắt đầu — Tôi có phiếu mã thầy phát" icon="qr" onPress={() => router.push("/code")} testID="start" />
        <Button title="Tôi đã có tài khoản" kind="secondary" onPress={() => router.push("/login")} testID="have-account" />
      </View>
      <View style={{ gap: space.sm }}>
        <T v="small" center>
          Chưa có phiếu? Thầy phát phiếu mã cho từng học sinh ở lớp.
        </T>
        <CallTeacher prefix="Chưa có phiếu? Gọi thầy" kind="secondary" small />
      </View>
      <View style={st.student} testID="student-card">
        <View style={st.studentHead}>
          <View style={st.studentIcon}>
            <Icon name="book" size={24} color={colors.purple} />
          </View>
          <View style={{ flex: 1 }}>
            <T bold>Bạn là học sinh?</T>
            <T v="small">Đăng nhập bằng tài khoản học trên web teacherduc.me. Lần sau mở app là vào thẳng trang học.</T>
          </View>
        </View>
        <Button title="Tôi là học sinh, vào học" kind="secondary" icon="chevronRight" onPress={openStudent} testID="student-start" />
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  hero: { alignItems: "center", gap: space.sm, paddingTop: space.xl },
  logo: { width: 96, height: 96, borderRadius: 24, marginBottom: space.sm },
  points: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: space.lg, gap: space.md },
  point: { flexDirection: "row", alignItems: "center", gap: 12 },
  student: { backgroundColor: "#F5F3FF", borderRadius: 16, borderWidth: 1, borderColor: "#DDD6FE", padding: space.lg, gap: space.md },
  studentHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  studentIcon: { width: 46, height: 46, borderRadius: 15, backgroundColor: colors.purpleSoft, alignItems: "center", justifyContent: "center" },
});
