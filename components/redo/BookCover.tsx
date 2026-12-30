"use client";

import { useState, useTransition } from "react";
import { Check, Loader2, Palette } from "lucide-react";
import { toast } from "sonner";
import { setCover } from "@/actions/redo";
import { COVERS, GOAL_MAX, NO_NAME, cleanGoal, coverOf } from "@/lib/redo/cover";

export interface CoverInfo { name: string; className: string; color: string; goal: string | null }

/** Gọi tên em ngay trên bìa: "Sổ lỗi của Bình" */
export const bookTitle = (name: string) => `Sổ lỗi của ${name && name !== NO_NAME ? name.trim().split(/\s+/).pop() : "em"}`;

/** Bìa sổ với nhãn vở của riêng em. Bấm vào nhãn để đổi màu và ghi mục tiêu */
export function BookCover({ info, week, preview, onChange }: { info: CoverInfo; /** Việc em làm được trong bảy ngày qua */ week: string; preview: boolean; onChange: (c: { color: string; goal: string | null }) => void }) {
  const [open, setOpen] = useState(false);
  const [goal, setGoal] = useState(info.goal ?? "");
  const [color, setColor] = useState(coverOf(info.color).id as string);
  const [busy, start] = useTransition();
  const pick = (id: string) => { setColor(id); onChange({ color: id, goal: info.goal }); };
  const save = () => start(async () => {
    const r = preview ? { success: true as const, color, goal: cleanGoal(goal) } : await setCover(color, goal).catch(() => ({ success: false as const, error: "Mất mạng, em thử lại nhé." }));
    if (!r.success) return void toast.error(r.error);
    onChange({ color: r.color, goal: r.goal });
    setOpen(false);
  });
  return (
    <header className="sl-cover">
      <div className="sl-label">
        <p className="sl-label-kicker">Thật Dễ Học Toán</p>
        <h1>{bookTitle(info.name)}</h1>
        <dl>
          <div><dt>Họ tên</dt><dd>{info.name}</dd></div>
          <div><dt>Lớp</dt><dd>{info.className}</dd></div>
          <div><dt>Mục tiêu</dt><dd>{info.goal ?? <button type="button" className="sl-goal-empty" onClick={() => setOpen(true)}>Chạm để ghi mục tiêu của em</button>}</dd></div>
        </dl>
      </div>
      <div className="sl-cover-foot">
        <p>{week}</p>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="cover-edit"><Palette size={16} aria-hidden /> {open ? "Đóng" : "Đổi bìa"}</button>
      </div>
      {open && (
        <div className="sl-cover-edit" data-testid="cover-panel">
          <div role="group" aria-label="Màu bìa">
            {COVERS.map((c) => <button key={c.id} type="button" aria-label={c.name} aria-pressed={color === c.id} data-cover={c.id} onClick={() => pick(c.id)} style={{ background: c.ink }}>{color === c.id && <Check size={18} aria-hidden />}</button>)}
          </div>
          <label>Mục tiêu của em
            <input value={goal} maxLength={GOAL_MAX} onChange={(e) => setGoal(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} placeholder="Ví dụ: 8 điểm Toán" data-testid="cover-goal" autoComplete="off" />
          </label>
          <button type="button" className="sl-primary" onClick={save} disabled={busy} data-testid="cover-save">{busy && <Loader2 size={18} className="animate-spin" />} Lưu bìa</button>
        </div>
      )}
    </header>
  );
}
