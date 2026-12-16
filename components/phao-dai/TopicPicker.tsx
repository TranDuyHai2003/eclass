"use client";
/** Bảng chọn chủ đề câu hỏi (theo lớp, ngân hàng câu riêng): dùng ở màn chọn và sảnh "Đấu Pha Lê" */
import type { Grade, Topic } from "@/lib/phao-dai/questions";

const GRADES: Grade[] = [10, 11, 12];

/** Một dòng tóm tắt lựa chọn */
export const topicLine = (topics: Topic[], picked: ReadonlySet<string>) =>
  picked.size ? (picked.size === 1 ? topics.find((t) => picked.has(t.id))?.name : `${picked.size} chủ đề đã chọn`) : "Tất cả chủ đề";

export function TopicPicker({ topics, picked, onPick, onClose }: { topics: Topic[]; picked: Set<string>; onPick: (s: Set<string>) => void; onClose: () => void }) {
  const gen = topics.filter((t) => !t.bank);
  const bank = topics.filter((t) => t.bank);
  const byGrade = (list: Topic[], g: Grade) => list.filter((t) => t.grade === g);

  const toggle = (id: string) => {
    const n = new Set(picked);
    if (!n.delete(id)) n.add(id);
    onPick(n);
  };
  const toggleMany = (ids: string[]) => {
    const all = ids.every((id) => picked.has(id));
    const n = new Set(picked);
    for (const id of ids) {
      if (all) n.delete(id);
      else n.add(id);
    }
    onPick(n);
  };

  const chip = (t: Topic) => {
    const on = picked.has(t.id);
    return (
      <button
        key={t.id}
        type="button"
        aria-pressed={on}
        data-topic={t.id}
        onClick={() => toggle(t.id)}
        className={`rounded-full border px-3 py-1.5 text-left text-sm transition ${on ? "border-amber-300 bg-amber-300 font-semibold text-slate-900" : "border-slate-500 bg-slate-800/70 text-slate-200 hover:border-amber-200"}`}
      >
        {t.name}
        {t.bank && <span className={`ml-1 text-xs ${on ? "text-slate-700" : "text-slate-400"}`}>· {t.bank.count} câu</span>}
      </button>
    );
  };

  const gradeColumns = (list: Topic[]) => (
    <div className="mt-3 grid gap-4 md:grid-cols-3">
      {GRADES.map((g) => {
        const items = byGrade(list, g);
        if (!items.length) return null;
        const all = items.every((t) => picked.has(t.id));
        return (
          <div key={g}>
            <button type="button" onClick={() => toggleMany(items.map((t) => t.id))} className="mb-2 text-sm font-semibold text-sky-200 hover:text-white">
              Lớp {g} · {all ? "bỏ chọn cả lớp" : "chọn cả lớp"}
            </button>
            <div className="flex flex-wrap gap-2">{items.map(chip)}</div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-[#0d0a24]/70 sm:items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Chọn chủ đề câu hỏi" className="pd-panel pd-in flex max-h-[92dvh] w-full max-w-4xl flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 p-4 pb-2">
          <div>
            <h2 className="pd-ink-sm text-xl font-black text-amber-100">Chọn chủ đề câu hỏi</h2>
            <p className="text-sm text-slate-300">{picked.size ? `Đã chọn ${picked.size} chủ đề` : "Chưa chọn thì hỏi tất cả chủ đề"}</p>
          </div>
          {picked.size > 0 && (
            <button type="button" onClick={() => onPick(new Set())} className="pd-btn pd-stone pd-ink-sm px-3 py-2 text-sm">
              Bỏ chọn hết
            </button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3">
          <p className="text-xs text-slate-300">Câu sinh tự động, mỗi lần một bộ số mới.</p>
          {gradeColumns(gen)}
          {bank.length > 0 && (
            <div className="mt-5 border-t border-slate-600 pt-4" data-testid="phao-dai-bank">
              <h3 className="font-bold text-sky-100">Ngân hàng câu hỏi (mẫu)</h3>
              <p className="text-xs text-slate-300">Câu trắc nghiệm viết sẵn, đáp án xáo mỗi lần. Ngân hàng thật của thầy sẽ thay phần mẫu này.</p>
              {gradeColumns(bank)}
            </div>
          )}
        </div>
        <div className="p-4 pt-2">
          <button type="button" onClick={onClose} className="pd-btn pd-gold w-full py-2.5 text-lg" data-testid="phao-dai-topics-done">
            Xong
          </button>
        </div>
      </div>
    </div>
  );
}
