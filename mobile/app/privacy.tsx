/** Quyền riêng tư bằng câu ngắn: app lưu gì, hiện gì, ai xem được, không quảng cáo (PLAN mục 8.3). Bản đầy đủ: teacherduc.me/privacy */
import { Linking } from "react-native";
import { Screen, T, Card, Button, Icon, colors } from "@/ui";

const ITEMS: { icon: "lock" | "eye" | "user" | "x" | "doc"; title: string; text: string }[] = [
  { icon: "doc", title: "App hiện gì", text: "Điểm danh, lịch học, điểm bài làm trên web, kết quả và nhận xét bài tập về nhà của con bạn. Không hiện câu hỏi, đáp án hay ảnh bài làm." },
  { icon: "user", title: "Ai xem được", text: "Chỉ số điện thoại thầy đã thêm vào hồ sơ của con. Mỗi con tối đa 4 phụ huynh. Mỗi khi có máy mới đăng nhập, thầy được báo và có thể đăng xuất máy đó hoặc gỡ phụ huynh bất cứ lúc nào." },
  { icon: "lock", title: "App lưu gì trên máy", text: "Mã đăng nhập (trong kho an toàn của điện thoại) và bản sao thông tin lần xem gần nhất để mở nhanh khi mất mạng. Đăng xuất là xoá hết." },
  { icon: "eye", title: "App lưu gì trên máy chủ", text: "Họ tên, số điện thoại, tên điện thoại đang đăng nhập và mã nhận diện máy (đã mã hoá). Không lưu danh bạ, vị trí hay ảnh." },
  { icon: "x", title: "Không quảng cáo, không bán dữ liệu", text: "App không có quảng cáo, không gửi thông tin cho bên nào khác. Xoá tài khoản ở Thêm, Tài khoản và cài đặt là xoá hết liên kết và phiên đăng nhập." },
];

export default function Privacy() {
  return (
    <Screen title="Quyền riêng tư" back testID="privacy-screen">
      {ITEMS.map((it) => (
        <Card key={it.title}>
          <Icon name={it.icon} size={28} color={colors.primary} />
          <T v="title">{it.title}</T>
          <T>{it.text}</T>
        </Card>
      ))}
      <Button title="Xem bản đầy đủ trên web" kind="secondary" onPress={() => Linking.openURL("https://teacherduc.me/privacy").catch(() => {})} />
    </Screen>
  );
}
