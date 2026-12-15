"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { getBlockedUsers, unblockUserAction } from "@/actions/comment-moderation";

/** Cuối phần thảo luận: danh sách người mình đang chặn + nút Bỏ chặn. Chưa chặn ai thì không hiện gì. */
export function BlockedUsers({ version, onChange }: { version: number; onChange: () => void }) {
  const [list, setList] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    let live = true;
    getBlockedUsers().then((r) => live && setList(r), () => {});
    return () => {
      live = false;
    };
  }, [version]);

  if (list.length === 0) return null;
  const unblock = async (id: string, name: string) => {
    setBusy(id);
    const res = await unblockUserAction(id).catch(() => null);
    setBusy("");
    if (!res?.success) {
      toast.error(res?.error || "Lỗi hệ thống");
      return;
    }
    toast.success(`Đã bỏ chặn ${name}`);
    onChange();
  };
  return (
    <details data-testid="blocked-users" className="shrink-0 border-t border-slate-100 px-5 py-1 text-sm text-slate-600">
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Đang chặn {list.length} người</summary>
      <ul className="space-y-1 pb-3">
        {list.map((u) => (
          <li key={u.id} className="flex items-center justify-between gap-3">
            <span className="min-w-0 truncate">{u.name}</span>
            <button type="button" disabled={busy === u.id} onClick={() => unblock(u.id, u.name)} className="min-h-11 shrink-0 rounded-lg px-3 font-bold text-blue-600 hover:bg-blue-50 disabled:opacity-50">Bỏ chặn</button>
          </li>
        ))}
      </ul>
    </details>
  );
}
