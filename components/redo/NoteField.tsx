"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { toast } from "sonner";
import { NOTE_MAX } from "@/lib/redo/reasons";
import { cn } from "@/lib/utils";

/** Phần cần dùng của Web Speech API (TypeScript chưa có sẵn kiểu này) */
interface Recognition {
  lang: string; interimResults: boolean;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type Speech = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
const engine = () => (window as unknown as Speech).SpeechRecognition ?? (window as unknown as Speech).webkitSpeechRecognition;

const ERRORS: Record<string, string> = {
  "not-allowed": "Em bấm Cho phép dùng micro rồi thử lại nhé.",
  "no-speech": "Chưa nghe thấy gì, em bấm nói lại nhé.",
  "audio-capture": "Máy chưa có micro, em gõ vào ô nhé.",
};

/** Nghe em nói rồi ghi thành chữ. `can` = trình duyệt nghe được (mở trong Zalo thì không) */
export function useSpeech(value: string, onChange: (text: string) => void) {
  const [can, setCan] = useState(false);
  const [on, setOn] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const change = useRef(onChange);
  useEffect(() => { change.current = onChange; });
  useEffect(() => {
    setCan(!!engine());
    return () => { const r = rec.current; if (r) { r.onresult = r.onerror = r.onend = null; r.abort(); } };
  }, []);

  const toggle = () => {
    if (on) return rec.current?.stop();
    const Engine = engine();
    if (!Engine) return;
    const r = new Engine();
    const before = value.trim() ? `${value.trim()} ` : "";
    r.lang = "vi-VN";
    r.interimResults = true;
    r.onresult = (e) => change.current((before + Array.from(e.results, (x) => x[0].transcript).join("").trim()).slice(0, NOTE_MAX));
    r.onerror = (e) => { if (e.error !== "aborted") toast.error(ERRORS[e.error] ?? "Chưa nghe được, em gõ vào ô nhé."); };
    r.onend = () => { rec.current = null; setOn(false); };
    rec.current = r;
    try { r.start(); setOn(true); } catch { rec.current = null; toast.error("Chưa nghe được, em gõ vào ô nhé."); }
  };
  return { can, on, toggle };
}

/** Ô ghi lỗi: em nói hoặc gõ. Trình duyệt không nghe được thì chỉ còn ô gõ */
export function NoteField({ value, onChange, disabled, placeholder, testId, label = "Bấm để nói em sai ở đâu" }: { value: string; onChange: (text: string) => void; disabled: boolean; placeholder: string; testId: string; label?: string }) {
  const { can, on, toggle } = useSpeech(value, onChange);
  return (
    <div className="space-y-2">
      {can && (
        <button type="button" onClick={toggle} disabled={disabled} aria-pressed={on} data-testid="speak"
          className={cn("flex min-h-12 w-full touch-manipulation items-center justify-center gap-2 rounded-xl border-2 px-4 text-base font-bold disabled:opacity-50", on ? "border-rose-600 bg-rose-600 text-white hover:bg-rose-700" : "border-blue-200 bg-white text-blue-700 hover:bg-blue-50")}>
          {on ? <><Square className="h-4 w-4 animate-pulse fill-current" aria-hidden /> Đang nghe, bấm để dừng</> : <><Mic className="h-5 w-5" aria-hidden /> {label}</>}
        </button>
      )}
      <textarea rows={2} value={value} onChange={(e) => onChange(e.target.value)} onFocus={(e) => e.currentTarget.scrollIntoView({ block: "center" })} disabled={disabled || on} maxLength={NOTE_MAX} autoComplete="off"
        aria-label="Em sai ở đâu" placeholder={placeholder} data-testid={testId}
        className="w-full rounded-xl border-2 border-slate-200 bg-white p-3 text-base font-semibold text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-500 focus:border-blue-500 disabled:opacity-100" />
    </div>
  );
}
