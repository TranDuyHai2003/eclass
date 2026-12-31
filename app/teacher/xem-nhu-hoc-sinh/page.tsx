import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "Xem như học sinh" };
export const dynamic = "force-dynamic";

const lastName = (name: string | null) => (name ?? "").trim().split(/\s+/).pop() ?? "";

/** Chọn một em để xem web đúng như em đó thấy */
export default async function StudentViewPage() {
  const students = await prisma.user.findMany({
    where: { role: "STUDENT", isApproved: true, isDemo: false },
    select: { id: true, name: true, studyClass: { select: { name: true, grade: true } } },
  });
  const groups = new Map<string, typeof students>();
  for (const s of students) {
    const key = s.studyClass?.name ?? "Chưa xếp lớp";
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const rank = (list: typeof students) => list[0].studyClass?.grade ?? 0;
  const classes = [...groups].sort((a, b) => rank(b[1]) - rank(a[1]) || a[0].localeCompare(b[0], "vi"));
  for (const [, list] of classes) list.sort((a, b) => lastName(a.name).localeCompare(lastName(b.name), "vi") || (a.name ?? "").localeCompare(b.name ?? "", "vi"));

  return (
    <div className="space-y-5">
      <div>
        <h1>Xem như học sinh</h1>
        <p className="mt-1 text-[15px] text-[#4E5C80]">Bấm tên một em để xem web đúng như em đó thấy. Thầy chỉ xem, bấm gì cũng không lưu vào tài khoản của em.</p>
      </div>
      {classes.length === 0 && <p className="rounded-[22px] border-2 border-[#DCD5F6] bg-white p-6 text-[#4E5C80]">Chưa có học sinh nào được duyệt.</p>}
      <form action="/api/xem-nhu-hoc-sinh" method="post" className="grid gap-4 xl:grid-cols-2">
        {classes.map(([name, list]) => (
          <section key={name} className="rounded-[22px] border-2 border-[#DCD5F6] bg-white p-4 sm:p-5">
            <h2 className="mb-3 text-lg font-extrabold text-[#17234B]">
              {name} <span className="text-sm font-semibold text-[#5B6789]">{list.length} em</span>
            </h2>
            <div className="flex flex-wrap gap-2">
              {list.map((s) => (
                <button key={s.id} type="submit" name="em" value={s.id} className="min-h-11 rounded-[12px] border-2 border-[#E3E8FF] bg-[#F6F3FF] px-3 text-left text-[15px] font-semibold text-[#17234B] transition-colors hover:border-[#324FD6] hover:bg-[#324FD6] hover:text-white">
                  {s.name ?? "Chưa có tên"}
                </button>
              ))}
            </div>
          </section>
        ))}
      </form>
    </div>
  );
}
