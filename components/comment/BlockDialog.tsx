"use client";

import { useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { blockUserAction } from "@/actions/comment-moderation";

/** Hỏi lại trước khi chặn một người trong phần bình luận */
export function BlockDialog({ userId, name, open, onOpenChange, onBlocked }: {
  userId: string;
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onBlocked?: () => void;
}) {
  const [sending, setSending] = useState(false);
  const block = async () => {
    setSending(true);
    const res = await blockUserAction(userId).catch(() => null);
    setSending(false);
    if (!res?.success) {
      toast.error(res?.error || "Lỗi hệ thống");
      return;
    }
    toast.success(`Đã chặn ${name}`);
    onOpenChange(false);
    onBlocked?.();
  };
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Chặn {name}?</AlertDialogTitle>
          <AlertDialogDescription>Em sẽ không thấy bình luận của bạn này nữa, bạn ấy không được báo. Muốn bỏ chặn thì xem ở cuối phần thảo luận.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={sending}>Huỷ</AlertDialogCancel>
          <Button type="button" disabled={sending} onClick={block} className="bg-rose-600 text-white hover:bg-rose-700">{sending ? "Đang chặn..." : "Chặn"}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
