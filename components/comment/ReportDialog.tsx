"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { reportCommentAction } from "@/actions/comment-moderation";
import { COMMENT_REPORT_NOTE_MAX, COMMENT_REPORT_REASONS } from "@/lib/comments/shared";

/** Hộp báo cáo một bình luận: chọn lý do, ghi thêm nếu muốn. Gửi xong thì bình luận ẩn với người báo. */
export function ReportDialog({ commentId, authorName, open, onOpenChange, onReported }: {
  commentId: string;
  authorName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReported?: () => void;
}) {
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);

  const send = async () => {
    setSending(true);
    const res = await reportCommentAction(commentId, reason, note).catch(() => null);
    setSending(false);
    if (!res?.success) {
      toast.error(res?.error || "Lỗi hệ thống");
      return;
    }
    toast.success("Đã gửi thầy xem lại. Bình luận này sẽ không hiện với em nữa.");
    onOpenChange(false);
    onReported?.();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Báo cáo bình luận</DialogTitle>
          <DialogDescription>Bình luận của {authorName}. Thầy sẽ xem và xử lý, bạn ấy không biết ai báo.</DialogDescription>
        </DialogHeader>
        <fieldset className="space-y-2">
          <legend className="sr-only">Lý do báo cáo</legend>
          {COMMENT_REPORT_REASONS.map((r) => (
            <label key={r.code} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border-2 border-slate-200 px-3 text-sm font-semibold text-slate-700 has-checked:border-blue-500 has-checked:bg-blue-50 has-checked:text-blue-700">
              <input type="radio" name={`report-${commentId}`} value={r.code} checked={reason === r.code} onChange={() => setReason(r.code)} className="h-4 w-4 accent-blue-600" />
              {r.label}
            </label>
          ))}
        </fieldset>
        <Textarea value={note} maxLength={COMMENT_REPORT_NOTE_MAX} onChange={(e) => setNote(e.target.value)} aria-label="Ghi thêm cho thầy" placeholder="Ghi thêm cho thầy (không bắt buộc)" className="min-h-[70px] rounded-xl" />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" className="h-11 rounded-xl px-4 font-bold" onClick={() => onOpenChange(false)}>Huỷ</Button>
          <Button type="button" disabled={!reason || sending} className="h-11 rounded-xl bg-blue-600 px-5 font-bold text-white hover:bg-blue-700" onClick={send}>{sending ? "Đang gửi..." : "Gửi báo cáo"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
