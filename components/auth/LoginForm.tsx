"use client";

import { useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { ArrowRight, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { login } from "@/actions/login";

import styles from "@/app/login/Login.module.css";

/**
 * Nút gửi khoá ngay khi form đang gửi (useFormStatus — setState trong action của form chỉ hiện sau khi action xong,
 * nên trước đây nút không khoá trong lúc chờ máy chủ) và giữ khoá sau khi thành công tới khi sang trang chủ (`locked`).
 */
function SubmitButton({ locked }: { locked: boolean }) {
  const { pending } = useFormStatus();
  const busy = pending || locked;
  return (
    <button type="submit" disabled={busy} className={styles.primary}>
      {busy ? (
        "Đang đăng nhập..."
      ) : (
        <>
          Đăng nhập <ArrowRight size={19} aria-hidden />
        </>
      )}
    </button>
  );
}

export default function LoginForm() {
  const [isPending, setIsPending] = useState(false);
  const [showPw, setShowPw] = useState(false);
  /**
   * Chặn gửi lặp: bấm hai lần liền (trước khi nút kịp khoá) hoặc bấm lại trong lúc trang chủ đang tải thì lần sau gửi
   * server action khi đã có cookie phiên → middleware chuyển hướng /login về / → lời gọi lỗi → toast "Đã có lỗi xảy ra"
   * dù đã đăng nhập xong (học sinh gặp trên điện thoại 18/12/2026). Sau khi thành công giữ nút khoá tới khi sang trang.
   */
  const submitting = useRef(false);

  const handleSubmit = async (formData: FormData) => {
    if (submitting.current) return;
    submitting.current = true;
    setIsPending(true);
    try {
      const result = await login(formData);

      if (result.error) {
        toast.error(result.error);
        submitting.current = false;
        setIsPending(false);
      } else if (result.success) {
        toast.success("Đăng nhập thành công!");
        // Tải lại hẳn trang: chuyển trang mềm giữ phiên rỗng ở SessionProvider, làm nút "Xem thầy giảng" bấm không ra gì
        window.location.assign("/");
      }
    } catch {
      toast.error("Đã có lỗi xảy ra");
      submitting.current = false;
      setIsPending(false);
    }
  };

  return (
    <form action={handleSubmit}>
      <div className={styles.group}>
        <label htmlFor="email">Email</label>
        <div className={styles.field}>
          <Mail className="h-[18px] w-[18px] shrink-0" aria-hidden />
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="Nhập email của em"
          />
        </div>
      </div>

      <div className={styles.group}>
        <label htmlFor="password">Mật khẩu</label>
        <div className={styles.field}>
          <Lock className="h-[18px] w-[18px] shrink-0" aria-hidden />
          <input
            id="password"
            name="password"
            type={showPw ? "text" : "password"}
            autoComplete="current-password"
            required
            placeholder="Nhập mật khẩu"
          />
          <button
            type="button"
            onClick={() => setShowPw((v) => !v)}
            aria-pressed={showPw}
            aria-label={showPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
            data-testid="toggle-password"
            className={styles.eye}
          >
            {showPw ? (
              <EyeOff className="h-[18px] w-[18px]" aria-hidden />
            ) : (
              <Eye className="h-[18px] w-[18px]" aria-hidden />
            )}
          </button>
        </div>
      </div>

      <SubmitButton locked={isPending} />
    </form>
  );
}
