import NextAuth from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prismaBase as prisma } from "@/lib/prisma";
import authConfig from "@/auth.config";
import { compare } from "bcryptjs";
import Credentials from "next-auth/providers/credentials";
import { Role } from "@prisma/client";
import { cache } from "react";
import { cookies } from "next/headers";
import { STUDENT_VIEW_COOKIE } from "@/lib/student-view";

/**
 * Thông tin người dùng làm mới phiên (tên, ảnh, quyền…). Gộp trong MỘT request: layout, Header, trang, component đều gọi
 * auth() → trước đây mỗi lần là một truy vấn DB (28/11: tối ưu hiệu năng). Ngoài lúc dựng React (route handler, action) cache() gọi thẳng.
 */
const sessionUser = cache((id: string) =>
  prisma.user.findUnique({
    where: { id },
    select: { name: true, image: true, role: true, studentType: true, level: true, isApproved: true, isDemo: true, classId: true, xuEnabled: true },
  }),
);

/** Mã em mà thầy đang xem như (null = không ở chế độ này, hoặc không đọc được cookie) */
const viewedStudentId = async () => {
  try {
    return (await cookies()).get(STUDENT_VIEW_COOKIE)?.value || null;
  } catch {
    return null;
  }
};

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: "jwt" },
  trustHost: true,
  ...authConfig,
  providers: [
    ...authConfig.providers,
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }

        const user = await prisma.user.findUnique({
          where: {
            email: credentials.email as string,
          },
        });

        if (!user || !user.password) {
          return null;
        }

        const isPasswordValid = await compare(
          credentials.password as string,
          user.password,
        );

        if (!isPasswordValid) {
          return null;
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          studentType: user.studentType,
          level: user.level,
          image: user.image,
          isApproved: user.isApproved,
          isDemo: user.isDemo,
        };
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async session({ session, token }) {
      // Inherit basic session logic from auth.config.ts
      if (token.role && session.user) {
        session.user.role = token.role as Role;
      }
      if (token.studentType && session.user) {
        session.user.studentType = token.studentType as any;
      }
      if (token.level && session.user) {
        (session.user as any).level = token.level as any;
      }
      if (token.isApproved !== undefined && session.user) {
        (session.user as any).isApproved = token.isApproved;
      }
      if (token.sub && session.user) {
        session.user.id = token.sub;
      }

      // Fetch fresh data from DB to ensure profile changes (name, image) reflect immediately
      if (token.sub) {
        const dbUser = await sessionUser(token.sub);
        if (dbUser) {
          session.user.name = dbUser.name;
          session.user.image = dbUser.image;
          session.user.role = dbUser.role as Role;
          session.user.studentType = dbUser.studentType;
          // Lớp (02/12/2026: học sinh online đã xếp lớp dùng Tiệm quà / nhiệm vụ như offline — lib/points/shop-access.ts)
          session.user.classId = dbUser.classId;
          session.user.xuEnabled = dbUser.xuEnabled;
          (session.user as any).level = dbUser.level;
          (session.user as any).isApproved = dbUser.isApproved;
          // Cờ demo trong token (đặt lúc đăng nhập) vẫn giữ hiệu lực dù DB đổi
          session.user.isDemo = dbUser.isDemo || !!token.isDemo;
        } else {
          // Tài khoản đã bị xoá nhưng JWT còn hạn → không giữ quyền cũ trong token
          session.user.role = "STUDENT" as Role;
          (session.user as any).isApproved = false;
          session.user.isDemo = !!token.isDemo;
        }

        // Thầy xem như học sinh (lib/student-view.ts): quyền và thông tin là của em, isDemo để mọi chỗ ghi đều bị chặn
        if (dbUser && dbUser.role !== "STUDENT" && !session.user.isDemo) {
          const viewed = await viewedStudentId();
          const student = viewed ? await sessionUser(viewed) : null;
          if (viewed && student?.role === "STUDENT") {
            Object.assign(session.user, student, { id: viewed, isDemo: true, studentView: true });
          }
        }
      }

      return session;
    },
    async signIn({ user }) {
      return true;
    },
  },
});
