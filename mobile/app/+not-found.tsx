import { useRouter } from "expo-router";
import { Screen, T, Button } from "@/ui";

/** Đường dẫn không có trong app (deep link lạ) */
export default function NotFound() {
  const router = useRouter();
  return (
    <Screen title="Không mở được trang này">
      <T>Đường dẫn không có trong app. Hãy quay về trang chính.</T>
      <Button title="Về trang chính" onPress={() => router.replace("/")} />
    </Screen>
  );
}
