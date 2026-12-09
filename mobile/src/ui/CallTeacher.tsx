/** Nút xanh "Gọi thầy 024 8999 8668" — đường thoát ở mọi chỗ có thể bị kẹt (PLAN mục 8.1). Số lấy từ Cài đặt app trên web. */
import { Linking } from "react-native";
import { Button } from "./Button";
import { useConfig } from "@/state/config";

export function telUrl(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

export function CallTeacher({ prefix = "Gọi thầy", kind = "call", small }: { prefix?: string; kind?: "call" | "secondary"; small?: boolean }) {
  const { config } = useConfig();
  const phone = config.contact.phone;
  return <Button kind={kind} icon="phone" small={small} title={`${prefix} ${phone}`} onPress={() => Linking.openURL(telUrl(phone)).catch(() => {})} testID="call-teacher" />;
}
