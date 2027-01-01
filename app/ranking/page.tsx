import { auth } from "@/auth";
import { getOfflineClass, getOfflineOverview } from "@/actions/ranking-offline";
import { HomeSidebar } from "@/components/home/HomeSidebar";
import { OfflineClassView } from "@/components/ranking/OfflineClassView";
import { OfflineOverview } from "@/components/ranking/OfflineOverview";
import { TREND } from "@/lib/ranking/offline-trend";
import { redirect } from "next/navigation";

export const metadata = { title: "Hunter lớp offline" };

export default async function RankingPage({ searchParams }: { searchParams: Promise<{ lop?: string | string[] }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  // layout.tsx chuyển trang; ở đây dừng trước khi dựng nội dung
  if (session.user.role !== "TEACHER" && session.user.role !== "ADMIN") return null;

  const { lop } = await searchParams;
  const detail = typeof lop === "string" ? await getOfflineClass(lop) : null;
  if (lop && !detail) redirect("/ranking");
  const classes = detail ? [] : await getOfflineOverview();

  return (
    <div className="page-shell min-h-screen bg-[#F3F1FD] text-[#1B2559]">
      <div className="flex min-h-[calc(100vh-4rem)] w-full">
        <aside className="hidden w-[250px] shrink-0 border-r-2 border-[#DCD5F6] bg-white p-3 lg:block">
          <div className="sticky top-24 h-[calc(100vh-7rem)]">
            <HomeSidebar user={session.user} />
          </div>
        </aside>
        <main className="min-w-0 flex-1 px-3 pb-16 pt-4 sm:px-6 sm:pt-6 lg:px-8">
          <div className="mx-auto max-w-[1200px]">
            <h1 className="text-xl font-extrabold sm:text-2xl">Hunter lớp offline</h1>
            <p className="mb-4 text-sm text-[#5B678F]">{TREND.recent} bài mới so với trước đó, trong {TREND.weeks} tuần</p>
            {detail ? <OfflineClassView key={detail.id} data={detail} /> : classes.length ? <OfflineOverview classes={classes} /> : <p className="text-sm">Chưa có lớp nào có học sinh offline.</p>}
          </div>
        </main>
      </div>
    </div>
  );
}
