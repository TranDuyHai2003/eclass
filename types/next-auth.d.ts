import { Role, StudentType, Level } from "@prisma/client";
import NextAuth, { DefaultSession } from "next-auth";
import { JWT } from "next-auth/jwt";

export type ExtendedUser = DefaultSession["user"] & {
  role: Role;
  studentType: StudentType;
  level: Level;
  isDemo?: boolean;
  /** Thầy đang xem web như học sinh này (lib/student-view.ts) */
  studentView?: boolean;
  /** Lớp đang học (null = chưa xếp lớp) */
  classId?: string | null;
  /** Học sinh online được nhận xu (admin bật) */
  xuEnabled?: boolean;
};

declare module "next-auth" {
  interface Session {
    user: ExtendedUser;
  }

  interface User {
    role?: Role;
    studentType?: StudentType;
    level?: Level;
    isDemo?: boolean;
  }
}

// QUAN TRỌNG: Mở rộng JWT để token.role không bị lỗi
declare module "next-auth/jwt" {
  interface JWT {
    role?: Role;
    studentType?: StudentType;
    level?: Level;
    isDemo?: boolean;
  }
}
