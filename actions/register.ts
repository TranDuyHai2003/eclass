'use server'

import { findByEmail } from "@/lib/find-by-email"
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/password-rule"
import { prisma } from "@/lib/prisma"
import { hash } from "bcryptjs"
import { redirect } from "next/navigation"

export async function register(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim()
  const email = String(formData.get("email") ?? "").trim().toLowerCase()
  const password = formData.get("password") as string

  if (!name || !email || !password) {
    return { error: "Em điền đủ họ tên, email và mật khẩu nhé." }
  }
  if (password.length < PASSWORD_MIN_LENGTH) return { error: `Mật khẩu cần ít nhất ${PASSWORD_MIN_LENGTH} ký tự.` }
  if (password.length > PASSWORD_MAX_LENGTH) return { error: `Mật khẩu dài nhất ${PASSWORD_MAX_LENGTH} ký tự.` }

  // Check if user already exists
  const existingUser = await findByEmail(email)

  if (existingUser) {
    return { error: "Email này đã có tài khoản. Em đăng nhập nhé." }
  }

  // Hash password
  const hashedPassword = await hash(password, 10)

  // Check if there is already an ADMIN in the system
  const existingAdmin = await prisma.user.findFirst({
    where: { role: "ADMIN" },
  })

  // Create user
  await prisma.user.create({
    data: {
      name,
      email,
      password: hashedPassword,
      // If no admin exists yet and this is the special admin email, make this account ADMIN & auto-approved
      role: !existingAdmin && email === "admin@gmail.com" ? "ADMIN" : undefined,
      isApproved: !existingAdmin && email === "admin@gmail.com" ? true : undefined,
    },
  })

  return { success: true }
}
