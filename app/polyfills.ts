"use client";

// Polyfills cho các thiết bị cũ như iPhone 8 (Safari cũ)
import 'core-js/features/array/at';
import 'core-js/features/array/flat';
import 'core-js/features/array/flat-map';
import 'core-js/features/array/find-last';
import 'core-js/features/array/find-last-index';
import 'core-js/features/string/replace-all';
import 'core-js/features/string/match-all';
import 'core-js/features/promise/all-settled';
import 'core-js/features/promise/finally';
import 'core-js/features/object/from-entries';
import 'core-js/features/global-this';

// pdf.js 5 (react-pdf) gọi Promise.withResolvers — chỉ có từ Chrome 119 / Safari, iOS 17.4 → máy cũ quay "Đang tải tài liệu…" mãi
// (09/12/2026 thầy báo học sinh không tải được đề). Worker PDF có polyfill riêng ở public/pdf.worker.wrapper.js.
if (typeof Promise !== 'undefined' && typeof (Promise as any).withResolvers !== 'function') {
  (Promise as any).withResolvers = function () {
    let resolve: (v: unknown) => void = () => {};
    let reject: (e: unknown) => void = () => {};
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}

if (typeof window !== 'undefined') {
  if (!window.requestIdleCallback) {
    window.requestIdleCallback = function (cb: any) {
      const start = Date.now();
      return setTimeout(function () {
        cb({
          didTimeout: false,
          timeRemaining: function () {
            return Math.max(0, 50 - (Date.now() - start));
          }
        });
      }, 1) as any;
    };
  }

  if (!window.cancelIdleCallback) {
    window.cancelIdleCallback = function (id: any) {
      clearTimeout(id);
    };
  }

  if (!window.queueMicrotask) {
    window.queueMicrotask = function (callback) {
      Promise.resolve().then(callback);
    };
  }
}
