"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, Clock, Eye, EyeOff, Loader2, Play, Plus, RotateCcw, Save, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import VideoPlayer, { type VideoPlayerHandle } from "@/components/player/VideoPlayer";
import { MathText } from "@/components/world/ui/MathText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { buildSaveBody, fmtTime, parseTime, toDraft, type DraftSegment, type VideoSourceName } from "@/lib/video-index";
import { saveVideoIndexAction } from "@/actions/video-index";

type Seg = { id: string; source: VideoSourceName; startSec: number; endSec: number; title: string; exampleLatex: string | null; summary: string | null; tags: string[]; difficulty: string | null; embedded: boolean };
export type VideoIndexData = {
  lessonId: string;
  lessonTitle: string;
  courseId: string;
  courseTitle: string;
  chapterTitle: string;
  videos: Record<VideoSourceName, string | null>;
  sections: { name: string; count: number }[];
  segments: Seg[];
  map: { question: number; segmentId: string }[];
};

const LABEL: Record<VideoSourceName, string> = { LECTURE: "Video bài giảng", HOMEWORK: "Video chữa BTVN" };
const LABEL_LOWER: Record<VideoSourceName, string> = { LECTURE: "video bài giảng", HOMEWORK: "video chữa BTVN" };
let seq = 0;
const newKey = () => `new-${Date.now()}-${seq++}`;

const bySource = (src: VideoSourceName, segs: Seg[]) => segs.filter((s) => s.source === src);

function draftsOf(segs: Seg[], map: { question: number; segmentId: string }[]): DraftSegment[] {
  return segs.map((s) => toDraft(s, map.filter((m) => m.segmentId === s.id).map((m) => m.question).sort((a, b) => a - b)));
}

/** Trang "Mục lục video": thầy duyệt / sửa đoạn video cho Trợ lý AI (PLAN ai-tim-bai mục 6.5) */
export function VideoIndexEditor({ data, initialSource }: { data: VideoIndexData; initialSource: VideoSourceName }) {
  const [source, setSource] = useState<VideoSourceName>(initialSource);
  const [saved, setSaved] = useState(() => ({ segments: data.segments, map: data.map }));
  const [drafts, setDrafts] = useState<Record<VideoSourceName, DraftSegment[]>>(() => ({
    LECTURE: draftsOf(bySource("LECTURE", data.segments), data.map),
    HOMEWORK: draftsOf(bySource("HOMEWORK", data.segments), data.map),
  }));
  const [preview, setPreview] = useState<Record<string, boolean>>({});
  const [now, setNow] = useState<number | null>(null);
  const [pending, startSave] = useTransition();
  const player = useRef<VideoPlayerHandle>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const questionCount = data.sections.reduce((a, s) => a + s.count, 0);
  const sectionHint = useMemo(
    () => data.sections.map((s, i) => {
      const from = data.sections.slice(0, i).reduce((a, x) => a + x.count, 0) + 1;
      return `${s.name} (câu ${from}–${from + s.count - 1})`;
    }).join(" · "),
    [data.sections],
  );

  const baseline = useMemo(
    () => ({ LECTURE: JSON.stringify(draftsOf(bySource("LECTURE", saved.segments), saved.map)), HOMEWORK: JSON.stringify(draftsOf(bySource("HOMEWORK", saved.segments), saved.map)) }),
    [saved],
  );
  const dirty = (src: VideoSourceName) => JSON.stringify(drafts[src]) !== baseline[src];
  const anyDirty = dirty("LECTURE") || dirty("HOMEWORK");

  // Rời trang khi còn thay đổi chưa lưu → trình duyệt hỏi lại
  useEffect(() => {
    if (!anyDirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [anyDirty]);

  // Giây đang phát: tô đoạn đang xem + nút "lấy giây đang phát"
  useEffect(() => {
    const t = setInterval(() => setNow(player.current?.getCurrentTime() ?? null), 1000);
    return () => clearInterval(t);
  }, [source]);

  const list = drafts[source];
  const setList = (fn: (l: DraftSegment[]) => DraftSegment[]) => setDrafts((d) => ({ ...d, [source]: fn(d[source]) }));
  const patch = (key: string, p: Partial<DraftSegment>) => setList((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const seek = (raw: string) => {
    const s = parseTime(raw);
    if (s === null) return toast.error("Giờ không đúng định dạng (vd 12:05).");
    if (!player.current?.seekTo(s)) toast.info("Player chưa sẵn sàng — bấm phát video một lần rồi thử lại.");
  };
  const current = () => {
    const t = player.current?.getCurrentTime();
    if (t === null || t === undefined) {
      toast.info("Bấm phát video trước để lấy giây đang phát.");
      return null;
    }
    return fmtTime(t);
  };
  const add = () => {
    const t = player.current?.getCurrentTime() ?? null;
    const start = t ?? (list.length ? parseTime(list[list.length - 1].end) ?? 0 : 0);
    const d: DraftSegment = { key: newKey(), start: fmtTime(start), end: fmtTime(start + 300), title: "", exampleLatex: "", summary: "", tags: "", difficulty: "", questions: "" };
    setList((l) => [...l, d].sort((a, b) => (parseTime(a.start) ?? 0) - (parseTime(b.start) ?? 0)));
    setTimeout(() => listRef.current?.querySelector(`[data-key="${d.key}"] input[name=title]`)?.scrollIntoView({ block: "center" }), 50);
  };
  const remove = (key: string, title: string) => {
    if (!window.confirm(`Xoá đoạn "${title || "chưa đặt tên"}"? (Bấm Lưu mới xoá thật.)`)) return;
    setList((l) => l.filter((x) => x.key !== key));
  };
  const undo = () => setDrafts((d) => ({ ...d, [source]: JSON.parse(baseline[source]) as DraftSegment[] }));

  const save = () => {
    const built = buildSaveBody(list, { questionCount });
    if (!built.ok) return toast.error(built.error);
    startSave(async () => {
      const r = await saveVideoIndexAction(data.lessonId, source, built.body);
      if (!r.success) return void toast.error(r.error);
      const segs: Seg[] = r.segments.map((s) => ({ ...s, source }));
      const next = { segments: [...saved.segments.filter((s) => s.source !== source), ...segs], map: r.map.map((m) => ({ question: m.question, segmentId: m.segmentId })) };
      setSaved(next);
      setDrafts((d) => ({ ...d, [source]: draftsOf(segs, next.map) }));
      toast.success(`Đã lưu ${segs.length} đoạn${r.created ? ` (${r.created} đoạn mới — vài phút nữa AI tìm được theo nghĩa)` : ""}.`);
    });
  };

  const nowSec = now ?? -1;
  const url = data.videos[source];
  const savedHere = bySource(source, saved.segments);
  const notEmbedded = savedHere.filter((s) => !s.embedded).length;

  return (
    <div className="mx-auto max-w-[1400px] p-4 pb-0 md:p-6 md:pb-0">
      <Link href={`/teacher/courses/${data.courseId}`} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" /> {data.courseTitle}
      </Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Mục lục video · {data.lessonTitle}</h1>
          <p className="text-sm text-slate-500">
            {data.chapterTitle} · Trợ lý AI dùng các đoạn này để chỉ học sinh tới đúng chỗ thầy giảng. Bấm giờ để tua video.
          </p>
        </div>
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1" role="tablist">
          {(["LECTURE", "HOMEWORK"] as const).map((s) => (
            <button
              key={s}
              role="tab"
              aria-selected={source === s}
              disabled={!data.videos[s]}
              data-testid={`vi-tab-${s}`}
              onClick={() => setSource(s)}
              className={cn("rounded-md px-3 py-1.5 text-sm font-medium transition", source === s ? "bg-white text-slate-900 shadow" : "text-slate-600 hover:text-slate-900", !data.videos[s] && "opacity-40 cursor-not-allowed")}
            >
              {LABEL[s]} ({drafts[s].length}){dirty(s) ? " •" : ""}
            </button>
          ))}
        </div>
      </div>

      {!url ? (
        <p className="mt-6 rounded-lg border border-dashed p-6 text-center text-slate-500">Bài này chưa có {LABEL_LOWER[source]}.</p>
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="lg:sticky lg:top-4 self-start space-y-2">
            <div className="overflow-hidden rounded-xl bg-black aspect-video">
              <VideoPlayer key={source} ref={player} src={url} title={`${LABEL[source]} · ${data.lessonTitle}`} />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1 tabular-nums" data-testid="vi-now"><Clock className="h-4 w-4" /> {now === null ? "—" : fmtTime(now)}</span>
              <Button size="sm" variant="outline" onClick={add} data-testid="vi-add"><Plus className="h-4 w-4" /> Thêm đoạn từ giây này</Button>
            </div>
            {notEmbedded > 0 && (
              <p className="text-xs text-amber-700"><Sparkles className="inline h-3 w-3" /> {notEmbedded} đoạn đang chờ tính dữ liệu tìm kiếm (vài phút) — trong lúc chờ AI vẫn tìm được theo chữ.</p>
            )}
            {questionCount > 0 && <p className="text-xs text-slate-500">Đề BTVN online: {sectionHint}. Ô &quot;Nối câu&quot; nhận số câu như học sinh thấy, vd <b>3</b> hoặc <b>3, 4</b>.</p>}
          </div>

          <div ref={listRef} className="space-y-3">
            {list.length === 0 && <p className="rounded-lg border border-dashed p-6 text-center text-slate-500">Chưa có đoạn nào. Phát video tới chỗ thầy bắt đầu một ví dụ rồi bấm &quot;Thêm đoạn từ giây này&quot;.</p>}
            {list.map((d, i) => {
              const st = parseTime(d.start);
              const en = parseTime(d.end);
              const playing = st !== null && en !== null && nowSec >= st && nowSec < en;
              return (
                <div key={d.key} data-key={d.key} data-testid="vi-seg" className={cn("rounded-xl border bg-white p-3 shadow-sm space-y-2", playing && "ring-2 ring-indigo-400")}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{i + 1}</span>
                    <button type="button" onClick={() => seek(d.start)} className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100" title="Tua video tới giờ bắt đầu">
                      <Play className="h-3 w-3" /> Xem
                    </button>
                    <TimeField label="Từ" value={d.start} onChange={(v) => patch(d.key, { start: v })} onNow={() => { const c = current(); if (c) patch(d.key, { start: c }); }} name="start" />
                    <TimeField label="đến" value={d.end} onChange={(v) => patch(d.key, { end: v })} onNow={() => { const c = current(); if (c) patch(d.key, { end: c }); }} name="end" />
                    <span className="text-xs text-slate-400">{st !== null && en !== null && en > st ? `${Math.round((en - st) / 60)} phút` : ""}</span>
                    <button type="button" onClick={() => remove(d.key, d.title)} className="ml-auto rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Xoá đoạn" data-testid="vi-del">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <Input name="title" value={d.title} onChange={(e) => patch(d.key, { title: e.target.value })} placeholder="Tên đoạn, vd: VD2: Tìm m để hàm số đồng biến trên R" className="font-medium" />
                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
                      <span>Đề ví dụ (công thức trong $…$)</span>
                      <button type="button" className="inline-flex items-center gap-1 hover:text-slate-800" onClick={() => setPreview((p) => ({ ...p, [d.key]: !p[d.key] }))}>
                        {preview[d.key] ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />} {preview[d.key] ? "Sửa" : "Xem trước"}
                      </button>
                    </div>
                    {preview[d.key] ? (
                      <div className="min-h-16 rounded-md border bg-slate-50 p-2 text-sm whitespace-pre-line">{d.exampleLatex ? <MathText text={d.exampleLatex} /> : <span className="text-slate-400">(trống)</span>}</div>
                    ) : (
                      <Textarea name="exampleLatex" rows={3} value={d.exampleLatex} onChange={(e) => patch(d.key, { exampleLatex: e.target.value })} placeholder="Chép đề ví dụ thầy giảng" className="text-sm" />
                    )}
                  </div>
                  <Textarea name="summary" rows={2} value={d.summary} onChange={(e) => patch(d.key, { summary: e.target.value })} placeholder="Tóm tắt cách giải (1–3 câu, không ghi đáp số)" className="text-sm" />
                  <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                    <Input name="tags" value={d.tags} onChange={(e) => patch(d.key, { tags: e.target.value })} placeholder="Từ khoá học sinh hay gõ, cách nhau dấu phẩy" className="text-sm" />
                    <select name="difficulty" value={d.difficulty} onChange={(e) => patch(d.key, { difficulty: e.target.value })} className="h-9 rounded-md border bg-white px-2 text-sm" aria-label="Độ khó">
                      <option value="">Độ khó</option>
                      <option value="dễ">Dễ</option>
                      <option value="vừa">Vừa</option>
                      <option value="khó">Khó</option>
                    </select>
                    {questionCount > 0 && (
                      <Input name="questions" value={d.questions} onChange={(e) => patch(d.key, { questions: e.target.value })} placeholder="Nối câu BTVN số…" className="text-sm sm:w-40" title={`Câu BTVN online (1–${questionCount}) mà đoạn này giảng / chữa`} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {url && (
        <div className="sticky bottom-0 z-30 -mx-4 mt-4 border-t bg-white/95 backdrop-blur md:-mx-6">
          <div className="flex items-center justify-end gap-2 px-4 py-3 md:px-6">
            <span className="mr-auto text-sm text-slate-500">{dirty(source) ? "Có thay đổi chưa lưu." : "Đã lưu."}</span>
            <Button variant="outline" onClick={undo} disabled={!dirty(source) || pending}><RotateCcw className="h-4 w-4" /> Hoàn tác</Button>
            <Button onClick={save} disabled={!dirty(source) || pending} data-testid="vi-save">
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Lưu {LABEL_LOWER[source]}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function TimeField({ label, value, onChange, onNow, name }: { label: string; value: string; onChange: (v: string) => void; onNow: () => void; name: string }) {
  const bad = parseTime(value) === null;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
      {label}
      <input name={name} value={value} onChange={(e) => onChange(e.target.value)} className={cn("w-[68px] rounded border px-1.5 py-1 text-center text-sm tabular-nums text-slate-800", bad && "border-red-400 bg-red-50")} inputMode="numeric" />
      <button type="button" onClick={onNow} className="rounded p-0.5 hover:bg-slate-100" title="Lấy giây đang phát">
        <Clock className="h-3.5 w-3.5" />
      </button>
    </span>
  );
}
