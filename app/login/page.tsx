import { headers } from "next/headers";
import Link from "next/link";
import LoginForm from "@/components/auth/LoginForm";
import { isAppUA } from "@/lib/app-ua";
import { beVietnam } from "@/lib/fonts/be-vietnam";
import EveningScene from "./EveningScene";
import styles from "./Login.module.css";

export const metadata = { title: "Đăng nhập" };

export default async function LoginPage() {
  // Trong ứng dụng học sinh, giữ hướng dẫn thay cho liên kết tạo tài khoản.
  const inApp = isAppUA((await headers()).get("user-agent"));
  return (
    <div id="dang-nhap">
      <main className={`${beVietnam.variable} ${styles.stage}`}>
        <EveningScene />
        <div className={styles.panel}>
          <div className={styles.className}>
            <span aria-hidden>✦</span>Lớp Toán thầy Đức
            <span aria-hidden>✦</span>
          </div>
          <h1>Chào mừng trở lại</h1>
          <p className={styles.sub}>Đăng nhập để tiếp tục học cùng thầy.</p>
          <LoginForm />
          <p className={styles.terms}>
            Khi đăng nhập, bạn đồng ý với{" "}
            <Link href="#" className={styles.link}>
              Điều khoản dịch vụ
            </Link>{" "}
            và{" "}
            <Link href="/privacy" className={styles.link}>
              Chính sách bảo mật
            </Link>
            .
          </p>
          {inApp ? (
            <p className={styles.new} data-testid="login-app-register">
              Chưa có tài khoản? Đăng ký trên trang{" "}
              <span className="font-bold">teacherduc.me</span> hoặc hỏi thầy,
              rồi đăng nhập tại đây.
            </p>
          ) : (
            <p className={styles.new}>
              Chưa có tài khoản?{" "}
              <Link href="/register" className={styles.link}>
                Đăng ký ngay
              </Link>
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
