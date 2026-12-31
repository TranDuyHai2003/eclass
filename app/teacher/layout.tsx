import { StaffShell } from "@/components/layout/StaffShell";
import { auth } from "@/auth";
import { redirect } from "next/navigation";

export default async function TeacherLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session || (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")) {
    redirect("/login");
  }

  return <StaffShell user={session.user}>{children}</StaffShell>;
}
