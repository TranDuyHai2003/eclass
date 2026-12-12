/** Khung web của chế độ học sinh (bản điện thoại: react-native-webview). Bản web export dùng WebFrame.web.tsx (iframe). */
import { forwardRef, useImperativeHandle, useRef, type ComponentType, type Ref } from "react";
import { StyleSheet } from "react-native";
import { WebView as RNWebView, type WebViewProps } from "react-native-webview";
import { APP_UA, isInternalUrl } from "@/lib/student-web";

// Kiểu của thư viện khai báo `WebView<P = undefined>` → props thành never với TypeScript mới; khai lại cho đúng
type NativeWebView = { reload: () => void; goBack: () => void };
const WebView = RNWebView as unknown as ComponentType<WebViewProps & { ref?: Ref<NativeWebView> }>;

export interface WebFrameHandle {
  reload: () => void;
  goBack: () => void;
}
export interface WebFrameProps {
  uri: string;
  /** Có → mở trang bằng POST (thân dạng form), vd vé chuyển phiên `t=...` (không để vé trong địa chỉ) */
  postBody?: string;
  /** Mỗi lần đổi trang: địa chỉ + còn lùi được không */
  onUrl: (url: string, canGoBack: boolean) => void;
  onProgress: (p: number) => void;
  onLoaded: () => void;
  /** Không tải được trang (mất mạng, không tới được máy chủ) */
  onFail: () => void;
  /** Liên kết ra ngoài tên miền web: mở bằng ứng dụng của máy */
  onExternal: (url: string) => void;
}

export const WebFrame = forwardRef<WebFrameHandle, WebFrameProps>(function WebFrame(p, ref) {
  const inner = useRef<NativeWebView>(null);
  useImperativeHandle(ref, () => ({ reload: () => inner.current?.reload(), goBack: () => inner.current?.goBack() }), []);
  return (
    <WebView
      ref={inner}
      source={p.postBody ? { uri: p.uri, method: "POST", body: p.postBody, headers: { "Content-Type": "application/x-www-form-urlencoded" } } : { uri: p.uri }}
      style={st.web}
      applicationNameForUserAgent={APP_UA}
      originWhitelist={["*"]}
      onShouldStartLoadWithRequest={(r) => {
        // Khung nhúng trong trang (video YouTube…) tải bình thường; chỉ lọc trang chính
        if (r.isTopFrame === false) return true;
        if (isInternalUrl(r.url)) return true;
        p.onExternal(r.url);
        return false;
      }}
      onNavigationStateChange={(s) => p.onUrl(s.url, s.canGoBack)}
      onLoadProgress={(e) => p.onProgress(e.nativeEvent.progress)}
      onLoadEnd={p.onLoaded}
      onError={p.onFail}
      // Hệ điều hành dừng tiến trình web (thiếu bộ nhớ) → tải lại thay vì để màn trắng
      onContentProcessDidTerminate={() => inner.current?.reload()}
      onRenderProcessGone={() => inner.current?.reload()}
      setSupportMultipleWindows={false}
      sharedCookiesEnabled
      allowsInlineMediaPlayback
      allowsFullscreenVideo
      allowsBackForwardNavigationGestures
      pullToRefreshEnabled
      domStorageEnabled
      javaScriptEnabled
      webviewDebuggingEnabled={__DEV__}
      testID="webview"
    />
  );
});

const st = StyleSheet.create({ web: { flex: 1, backgroundColor: "#FFFFFF" } });
