"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createApiKey, revokeApiKey } from "@/actions/api-keys";

type Key = { id: string; name: string; prefix: string; courseIds: string[]; lastUsedAt: string | null; revokedAt: string | null; createdAt: string; user: { id: string; name: string | null; email: string } };
type Owner = { id: string; name: string | null; email: string; role: string };
type Course = { id: string; title: string };

const vn = (iso: string | null) => (iso ? new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

export default function ApiKeysClient({ keys, owners, courses }: { keys: Key[]; owners: Owner[]; courses: Course[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [userId, setUserId] = useState(owners[0]?.id ?? "");
  const [picked, setPicked] = useState<string[]>([]);
  const [newKey, setNewKey] = useState<string | null>(null);
  const courseTitle = (id: string) => courses.find((c) => c.id === id)?.title ?? id;

  const create = () =>
    start(async () => {
      const r = await createApiKey({ name, userId, courseIds: picked });
      if (!r.success) {
        toast.error("error" in r ? r.error : "Không tạo được mã");
        return;
      }
      setNewKey(r.key);
      setName("");
      setPicked([]);
      router.refresh();
    });

  const revoke = (k: Key) => {
    if (!window.confirm(`Thu hồi mã "${k.name}"? Công cụ đang dùng mã này sẽ không đăng bài được nữa.`)) return;
    start(async () => {
      const r = await revokeApiKey(k.id);
      if (r.success) {
        toast.success("Đã thu hồi mã");
        router.refresh();
      } else toast.error("error" in r ? r.error : "Không thu hồi được");
    });
  };

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="api-key-create">
        <h2 className="text-lg font-black text-slate-800">Tạo mã mới</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-bold text-slate-600">
            Tên mã
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="vd: Công cụ của thầy Thành" className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-semibold" />
          </label>
          <label className="text-xs font-bold text-slate-600">
            Chủ mã (bài đăng ghi tên người này)
            <select value={userId} onChange={(e) => setUserId(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-semibold">
              {owners.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name || o.email} ({o.role === "ADMIN" ? "admin" : "giáo viên"})
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="text-xs font-bold text-slate-600">
          Khoá học được đăng <span className="font-semibold text-slate-400">(không chọn = mọi khoá)</span>
          <div className="mt-2 flex flex-wrap gap-2">
            {courses.map((c) => (
              <label key={c.id} className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold">
                <input type="checkbox" checked={picked.includes(c.id)} onChange={() => setPicked((p) => (p.includes(c.id) ? p.filter((x) => x !== c.id) : [...p, c.id]))} />
                {c.title}
              </label>
            ))}
          </div>
        </div>
        <button type="button" disabled={pending || !name.trim() || !userId} onClick={create} className="h-10 rounded-xl bg-blue-600 px-5 text-sm font-black text-white disabled:opacity-50">
          Tạo mã
        </button>
        {newKey && (
          <div className="space-y-2 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4" data-testid="api-key-new">
            <p className="text-sm font-black text-amber-800">Mã mới — chỉ hiện MỘT lần, chép và gửi riêng cho giảng viên:</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="break-all rounded-lg bg-white px-3 py-2 text-sm font-bold text-slate-800">{newKey}</code>
              <button
                type="button"
                onClick={() => navigator.clipboard.writeText(newKey).then(() => toast.success("Đã chép mã"))}
                className="h-9 rounded-xl bg-amber-500 px-4 text-xs font-black text-white"
              >
                Chép
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-lg font-black text-slate-800">Mã đã cấp</h2>
        {keys.length === 0 ? (
          <p className="text-sm text-slate-500">Chưa có mã nào.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {keys.map((k) => (
              <div key={k.id} className="flex flex-wrap items-center gap-3 py-3" data-testid="api-key-row">
                <div className="min-w-[200px] flex-1">
                  <p className="font-black text-slate-800">
                    {k.name} <code className="ml-1 text-xs font-bold text-slate-400">{k.prefix}…</code>
                  </p>
                  <p className="text-xs font-semibold text-slate-500">
                    Chủ mã: {k.user.name || k.user.email} · Khoá: {k.courseIds.length ? k.courseIds.map(courseTitle).join(", ") : "mọi khoá"}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Tạo {vn(k.createdAt)} · Dùng gần nhất {vn(k.lastUsedAt)}
                  </p>
                </div>
                {k.revokedAt ? (
                  <span className="rounded-lg bg-slate-100 px-3 py-1 text-xs font-bold text-slate-500">Đã thu hồi {vn(k.revokedAt)}</span>
                ) : (
                  <button type="button" disabled={pending} onClick={() => revoke(k)} className="h-9 rounded-xl border border-red-200 px-4 text-xs font-black text-red-600 hover:bg-red-50">
                    Thu hồi
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
