import type { ReactNode } from "react";
import { HomeSidebar } from "@/components/home/HomeSidebar";
import { StudentViewButton } from "./StudentViewButton";

/** Khung chung trang thầy và quản trị: cùng nền, phông, thanh bên với trang học sinh (kiểu tiêu đề ở globals.css, .khu-thay) */
export function StaffShell({ user, children }: { user: any; children: ReactNode }) {
  return (
    <div className="page-shell khu-thay">
      <div className="flex min-h-[calc(100svh-57px)] w-full sm:min-h-[calc(100svh-65px)]">
        <aside className="hidden w-[250px] shrink-0 border-r-2 border-[#DCD5F6] bg-white p-3 lg:block">
          <div className="sticky top-24 flex h-[calc(100vh-7rem)] flex-col gap-3">
            <StudentViewButton />
            <div className="min-h-0 flex-1">
              <HomeSidebar user={user} />
            </div>
          </div>
        </aside>
        <main className="min-w-0 max-w-[1600px] flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
