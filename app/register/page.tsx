import palette from "@/components/course/CourseTheme.module.css";
import Link from "next/link";
import RegisterForm from "@/components/auth/RegisterForm";
import { beVietnam } from "@/lib/fonts/be-vietnam";
import EveningScene from "../login/EveningScene";
import styles from "../login/Login.module.css";

export const metadata = { title: "Đăng ký" };

export default function RegisterPage() {
  return (
    <div id="dang-nhap" className={palette.theme}>
      <main className={`${beVietnam.variable} ${styles.stage}`}>
        <EveningScene />
        <div className={styles.panel}>
          <Link href="/" className={styles.className}>
            <span aria-hidden>✦</span>Lớp Toán thầy Đức
            <span aria-hidden>✦</span>
          </Link>
          <h1>Tạo tài khoản mới</h1>
          <p className={styles.sub}>Đăng ký để bắt đầu học cùng thầy.</p>
          <RegisterForm />
          <p className={styles.new}>
            Đã có tài khoản? <Link href="/login" className={styles.link}>Đăng nhập ngay</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
