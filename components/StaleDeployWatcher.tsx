"use client";

import { useEffect } from "react";
import { isStaleDeployError, notifyStaleDeploy } from "@/lib/stale-deploy";

/** Bắt lỗi "trang cũ sau deploy" không được xử lý ở đâu (server action, tải chunk JS) → báo tải lại trang */
export function StaleDeployWatcher() {
  useEffect(() => {
    const onRejection = (e: PromiseRejectionEvent) => {
      if (isStaleDeployError(e.reason)) notifyStaleDeploy();
    };
    const onError = (e: ErrorEvent) => {
      if (isStaleDeployError(e.error ?? e.message)) notifyStaleDeploy();
    };
    window.addEventListener("unhandledrejection", onRejection);
    window.addEventListener("error", onError);
    return () => {
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener("error", onError);
    };
  }, []);
  return null;
}
