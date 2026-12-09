/**
 * Deep link https://teacherduc.me/p/{mã} (QR trên phiếu, app đã cài): đưa thẳng vào màn nhập mã với mã đã điền.
 * Chưa đăng nhập → luồng bắt đầu; đã đăng nhập → thêm con.
 */
import { useState } from "react";
import { Redirect, useLocalSearchParams } from "expo-router";
import { useAuth } from "@/state/auth";
import { codeFromQr } from "@/lib/validate";

export default function ParentCodeLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const auth = useAuth();
  const scanned = codeFromQr(`https://teacherduc.me/p/${code ?? ""}`) ?? "";
  const [t] = useState(() => String(Date.now()));
  return <Redirect href={{ pathname: "/code", params: { mode: auth.token ? "add" : "onboard", scanned, t } }} />;
}
