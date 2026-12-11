/** Bản web export (chỉ để xem thử giao diện): iframe thay cho WebView. Không đọc được địa chỉ trang con (khác nguồn), không lùi trang. */
import { createElement, forwardRef, useImperativeHandle, useState } from "react";
import type { WebFrameHandle, WebFrameProps } from "./WebFrame";

export type { WebFrameHandle, WebFrameProps } from "./WebFrame";

export const WebFrame = forwardRef<WebFrameHandle, WebFrameProps>(function WebFrame(p, ref) {
  const [n, setN] = useState(0);
  useImperativeHandle(ref, () => ({ reload: () => setN((x) => x + 1), goBack: () => {} }), []);
  return createElement("iframe", {
    key: n,
    src: p.uri,
    title: "teacherduc.me",
    style: { flex: 1, border: 0, width: "100%", height: "100%", background: "#FFFFFF" },
    onLoad: () => {
      p.onProgress(1);
      p.onUrl(p.uri, false);
      p.onLoaded();
    },
  });
});
