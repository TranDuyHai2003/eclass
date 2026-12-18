/** Ép https khi AUTH_URL là https (middleware) — cookie phiên Secure không giữ được trên trang http, lỗi đăng nhập iPhone 18/12/2026 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { httpsRedirectTarget } from "@/lib/https-redirect";

const h = (o: Record<string, string>) => ({ get: (k: string) => o[k.toLowerCase()] ?? null });
const PROD = "https://teacherduc.me";

test("httpsRedirectTarget: site https + request http → cùng host, đường dẫn, query; đổi sang https", () => {
  const url = new URL("http://teacherduc.me/login?next=%2Fcourses");
  assert.equal(httpsRedirectTarget(url, h({ "x-forwarded-proto": "http", host: "teacherduc.me" }), PROD), "https://teacherduc.me/login?next=%2Fcourses");
  assert.equal(httpsRedirectTarget(new URL("http://teacherduc.me/"), h({ "x-forwarded-proto": "HTTP", host: "teacherduc.me" }), PROD), "https://teacherduc.me/");
  // Qua nhiều proxy: lấy giao thức đầu (phía trình duyệt); host ưu tiên x-forwarded-host
  assert.equal(
    httpsRedirectTarget(new URL("http://localhost:3000/a"), h({ "x-forwarded-proto": "http, https", "x-forwarded-host": "www.teacherduc.me", host: "localhost:3000" }), PROD),
    "https://www.teacherduc.me/a",
  );
  // Không có header host → dùng host của URL
  assert.equal(httpsRedirectTarget(new URL("http://teacherduc.me/b"), h({ "x-forwarded-proto": "http" }), PROD), "https://teacherduc.me/b");
});

test("httpsRedirectTarget: không chuyển hướng khi request đã https hoặc thiếu header giao thức", () => {
  const url = new URL("http://teacherduc.me/login");
  assert.equal(httpsRedirectTarget(url, h({ "x-forwarded-proto": "https", host: "teacherduc.me" }), PROD), null);
  assert.equal(httpsRedirectTarget(url, h({ "x-forwarded-proto": "https, http", host: "teacherduc.me" }), PROD), null);
  assert.equal(httpsRedirectTarget(url, h({ host: "teacherduc.me" }), PROD), null);
  assert.equal(httpsRedirectTarget(url, h({ "x-forwarded-proto": "", host: "teacherduc.me" }), PROD), null);
});

test("httpsRedirectTarget: chạy local (AUTH_URL http, thiếu, hoặc hỏng) không chuyển hướng dù Next tự thêm x-forwarded-proto: http", () => {
  const url = new URL("http://localhost:3000/login");
  const hd = h({ "x-forwarded-proto": "http", host: "localhost:3000" });
  assert.equal(httpsRedirectTarget(url, hd, "http://localhost:3000"), null);
  assert.equal(httpsRedirectTarget(url, hd, undefined), null);
  assert.equal(httpsRedirectTarget(url, hd, ""), null);
  assert.equal(httpsRedirectTarget(url, hd, "không phải url"), null);
});
