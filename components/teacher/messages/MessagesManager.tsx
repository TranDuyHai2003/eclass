"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { History, Loader2, MessageSquare, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { listOlderMessagesAction, sendMessageAction } from "@/actions/parent-app";
import type { MessageView, ThreadRow } from "@/lib/parent-app/messages";
import { formatVnDateTime } from "@/shared/vn-date";

interface Page {
  items: MessageView[];
  nextBefore: string | null;
}
interface Props {
  threads: ThreadRow[];
  threadId: string | null;
  initial: Page | null;
  messageMax: number;
}

const childrenLabel = (t: ThreadRow) => t.children.map((c) => `${c.relation} của ${c.name}${c.className ? ` (${c.className})` : ""}`).join(", ");

/**
 * Hai cột: trái là danh sách luồng (mỗi phụ huynh một luồng, số chưa đọc đỏ), phải là tin của luồng đang mở (?thread=)
 * với nút tải tin cũ, khung soạn (Enter gửi, Shift+Enter xuống dòng). Luồng mở thì 15 giây làm mới một lần.
 */
export function MessagesManager(p: Props) {
  const router = useRouter();
  const current = p.threads.find((t) => t.id === p.threadId) ?? null;

  useEffect(() => {
    if (!p.threadId) return;
    const id = setInterval(() => router.refresh(), 15_000);
    return () => clearInterval(id);
  }, [p.threadId, router]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="bg-white p-6 sm:p-8 rounded-[2.5rem] border border-blue-100 shadow-sm flex flex-col gap-2">
        <div className="w-12 h-12 bg-[#2563EB] rounded-2xl flex items-center justify-center text-white shadow-lg shadow-blue-200 mb-1">
          <MessageSquare className="w-6 h-6" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-800 uppercase tracking-tight">Tin nhắn phụ huynh</h1>
        <p className="text-slate-500 font-bold uppercase tracking-widest text-xs">Mỗi phụ huynh một cuộc trò chuyện · trả lời được báo ngay lên app</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[20rem_minmax(0,1fr)] gap-6 items-start">
        <div className="bg-white p-4 sm:p-5 rounded-[2.5rem] border border-blue-100 shadow-sm">
          <h2 className="text-sm font-black uppercase tracking-widest text-slate-500 px-2 pb-2">Cuộc trò chuyện · {p.threads.length}</h2>
          {p.threads.length === 0 ? (
            <p className="text-slate-500 font-semibold py-6 text-center">Chưa có phụ huynh nào nhắn tin.</p>
          ) : (
            <ul className="space-y-1 max-h-[70vh] overflow-y-auto" data-testid="thread-list">
              {p.threads.map((t) => {
                const active = t.id === p.threadId;
                return (
                  <li key={t.id} data-thread={t.id}>
                    <Link
                      href={`/teacher/messages?thread=${t.id}`}
                      scroll={false}
                      className={cn("block rounded-2xl px-3 py-2.5 transition-colors", active ? "bg-blue-50 border-2 border-blue-200" : "border-2 border-transparent hover:bg-slate-50")}
                      aria-current={active ? "page" : undefined}
                    >
                      <div className="flex items-center gap-2">
                        <span className={cn("font-extrabold truncate flex-1 min-w-0", t.unread > 0 ? "text-slate-900" : "text-slate-700")}>{t.parentName}</span>
                        {t.unread > 0 && (
                          <span className="shrink-0 min-w-5 h-5 rounded-full bg-rose-500 px-1.5 text-[11px] font-black text-white inline-flex items-center justify-center" data-testid="thread-unread">
                            {t.unread}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-bold text-blue-700 truncate">{childrenLabel(t) || "Chưa liên kết con"}</div>
                      <div className="flex items-baseline gap-2">
                        <span className={cn("text-xs truncate flex-1 min-w-0", t.unread > 0 ? "font-bold text-slate-700" : "font-semibold text-slate-500")}>{t.lastPreview ?? "…"}</span>
                        <span className="shrink-0 text-[11px] font-semibold text-slate-400">{formatVnDateTime(t.lastMessageAt)}</span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="bg-white p-4 sm:p-6 rounded-[2.5rem] border border-blue-100 shadow-sm min-h-[24rem] flex flex-col">
          {!current || !p.initial ? (
            <p className="text-slate-500 font-semibold py-12 text-center m-auto">Chọn một cuộc trò chuyện.</p>
          ) : (
            <ThreadView key={current.id} thread={current} initial={p.initial} messageMax={p.messageMax} />
          )}
        </div>
      </div>
    </div>
  );
}

/** Nội dung một luồng; đổi luồng là đổi key → state tải thêm / tin vừa gửi làm mới từ đầu */
function ThreadView(p: { thread: ThreadRow; initial: Page; messageMax: number }) {
  const router = useRouter();
  const [older, setOlder] = useState<Page | null>(null);
  const [sent, setSent] = useState<MessageView[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"send" | "older" | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Hợp nhất: tin cũ (tải thêm) → trang đầu từ server → tin vừa gửi chưa kịp về qua refresh; lib trả mới nhất trước nên đảo lại
  const byId = new Map<string, MessageView>();
  for (const m of [...(older?.items ?? [])].reverse()) byId.set(m.id, m);
  for (const m of [...p.initial.items].reverse()) byId.set(m.id, m);
  for (const m of sent) if (!byId.has(m.id)) byId.set(m.id, m);
  const messages = [...byId.values()];
  const nextBefore = older ? older.nextBefore : p.initial.nextBefore;
  const lastId = messages[messages.length - 1]?.id ?? null;

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  const send = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy("send");
    try {
      const r = await sendMessageAction(p.thread.id, t);
      if (!r.success) return void toast.error(r.error);
      setSent((prev) => [...prev, r.message]);
      setText("");
      router.refresh();
    } finally {
      setBusy(null);
    }
  };
  const loadOlder = async () => {
    if (!nextBefore || busy) return;
    setBusy("older");
    try {
      const r = await listOlderMessagesAction(p.thread.id, nextBefore);
      if (!r.success) return void toast.error(r.error);
      setOlder((prev) => ({ items: [...(prev?.items ?? []), ...r.items], nextBefore: r.nextBefore }));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="pb-3 border-b border-slate-100">
        <div className="text-lg font-black text-slate-800">{p.thread.parentName}</div>
        <div className="text-xs font-bold text-slate-500">
          {childrenLabel(p.thread) || "Chưa liên kết con"} · {p.thread.phone}
        </div>
      </div>
      <div ref={listRef} className="flex-1 overflow-y-auto max-h-[55vh] py-3 space-y-2" data-testid="message-list">
        {nextBefore && (
          <div className="text-center">
            <button type="button" onClick={loadOlder} disabled={busy !== null} className="h-9 rounded-xl border-2 border-slate-200 px-3 text-[12px] font-extrabold text-slate-600 hover:border-blue-300 hover:text-blue-700 disabled:opacity-40 inline-flex items-center gap-1">
              {busy === "older" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <History className="w-3.5 h-3.5" />} Tải thêm tin cũ
            </button>
          </div>
        )}
        {messages.length === 0 && <p className="text-slate-400 font-semibold text-center py-6">Chưa có tin nào.</p>}
        {messages.map((m) => {
          const mine = m.from === "TEACHER";
          return (
            <div key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")} data-message={m.id} data-from={m.from}>
              <div className={cn("max-w-[80%] rounded-2xl px-3 py-2", mine ? "bg-[#2563EB] text-white rounded-br-md" : "bg-slate-100 text-slate-800 rounded-bl-md")}>
                <div className="text-sm font-semibold whitespace-pre-wrap break-words">{m.text}</div>
                <div className={cn("text-[10px] font-semibold mt-1", mine ? "text-blue-100 text-right" : "text-slate-400")}>
                  {formatVnDateTime(m.at)}
                  {mine && m.read ? " · đã xem" : ""}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <form
        className="pt-3 border-t border-slate-100 flex items-end gap-2"
        data-testid="message-form"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          maxLength={p.messageMax}
          rows={2}
          placeholder="Nhập tin trả lời… (Enter gửi, Shift+Enter xuống dòng)"
          className="flex-1 min-w-0 rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-base font-semibold text-slate-800 focus:border-blue-400 focus:outline-none resize-none"
          aria-label="Tin nhắn"
          name="text"
        />
        <button type="submit" disabled={busy !== null || !text.trim()} className="h-11 rounded-xl bg-[#2563EB] px-4 text-sm font-extrabold text-white shadow-lg shadow-blue-200 hover:bg-blue-700 disabled:opacity-40 inline-flex items-center gap-2">
          {busy === "send" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Gửi
        </button>
      </form>
    </>
  );
}
