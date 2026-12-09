if (typeof URL !== "undefined" && typeof URL.parse !== "function") {
  URL.parse = function (url, base) {
    try {
      return new URL(url, base);
    } catch {
      return null;
    }
  };
}
// Máy cũ (iOS < 17.4, Chrome < 119): pdf.js 5 cần Promise.withResolvers, Array.prototype.at — thiếu là đề quay tải mãi (09/12/2026)
if (typeof Promise.withResolvers !== "function") {
  Promise.withResolvers = function () {
    let resolve, reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}
for (const C of [Array, String, Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array]) {
  if (C && C.prototype && typeof C.prototype.at !== "function") {
    Object.defineProperty(C.prototype, "at", {
      configurable: true,
      writable: true,
      value: function (i) {
        const n = Math.trunc(i) || 0;
        const k = n < 0 ? this.length + n : n;
        return k < 0 || k >= this.length ? undefined : this[k];
      },
    });
  }
}
await import("/pdf.worker.min.mjs");
