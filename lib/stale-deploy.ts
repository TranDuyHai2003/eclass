"use client";

import { toast } from "sonner";
import { isStaleDeployError } from "./stale-deploy-match";

export { isStaleDeployError };

let shown = false;
export function notifyStaleDeploy() {
  if (shown) return;
  shown = true;
  toast.error("Web vừa được cập nhật bản mới — tải lại trang rồi làm lại thao tác vừa rồi nhé.", {
    duration: Infinity,
    action: { label: "Tải lại", onClick: () => window.location.reload() },
    onDismiss: () => {
      shown = false;
    },
  });
}

/** Chạy server action; trang cũ sau deploy → báo tải lại thay vì im lặng. Lỗi khác ném tiếp. */
export async function runAction<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch (e) {
    if (isStaleDeployError(e)) {
      notifyStaleDeploy();
      return undefined;
    }
    throw e;
  }
}
