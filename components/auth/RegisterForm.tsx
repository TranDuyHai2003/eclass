"use client"

import { ArrowRight, Eye, EyeOff, Lock, Mail, User } from "lucide-react"
import styles from "@/app/login/Login.module.css"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { register } from "@/actions/register"

export default function RegisterForm() {
  const [showPw, setShowPw] = useState(false)
  const router = useRouter()
  const [isPending, setIsPending] = useState(false)

  const handleSubmit = async (formData: FormData) => {
    setIsPending(true)
    try {
      const result = await register(formData)
      
      if (result.error) {
        toast.error(result.error)
        setIsPending(false)
      } else if (result.success) {
        // Tài khoản mới phải chờ thầy duyệt (actions/login.ts); nút giữ khoá tới lúc sang trang để bấm lần hai không báo trùng email
        toast.success("Đăng ký xong! Em chờ thầy duyệt rồi đăng nhập nhé.", { duration: 8000 })
        // Small delay to let user see toast
        setTimeout(() => {
            router.push("/login")
        }, 2500)
      }
    } catch (error) {
      toast.error("Đã có lỗi xảy ra")
      setIsPending(false)
    }
  }

  return (
    <form action={handleSubmit}>
      <div className={styles.group}>
        <label htmlFor="name">Họ và tên</label>
        <div className={styles.field}>
          <User className="h-[18px] w-[18px] shrink-0" aria-hidden />
          <input
            id="name"
            name="name"
            type="text"
            autoComplete="name"
            required
            placeholder="Nhập họ và tên"
          />
        </div>
      </div>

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
            autoComplete="new-password"
            required
            minLength={6}
            placeholder="Tạo mật khẩu, từ 6 ký tự"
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

      <button type="submit" disabled={isPending} className={styles.primary}>
        {isPending ? "Đang xử lý..." : "Đăng ký"}
        <ArrowRight size={18} aria-hidden />
      </button>
    </form>
  )
}
