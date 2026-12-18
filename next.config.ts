import type { NextConfig } from "next";
import { OPTIMIZED_IMAGE_HOSTS } from "./lib/image-hosts";

const nextConfig: NextConfig = {
  output: "standalone",
  // Trình duyệt đã vào https một lần thì 1 năm sau tự dùng https (kèm middleware ép https — lib/https-redirect.ts).
  // Trên http header này bị trình duyệt bỏ qua nên chạy local không ảnh hưởng.
  async headers() {
    return [{ source: "/(.*)", headers: [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] }];
  },
  // Dev: cho phép mở server dev từ điện thoại trong mạng LAN (chỉ ảnh hưởng `next dev`)
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.16.*.*"],
  images: {
    // Ảnh trên CDN đặt tên theo mã ngẫu nhiên (đổi ảnh = đổi URL) → giữ bản đã tối ưu 7 ngày
    minimumCacheTTL: 60 * 60 * 24 * 7,
    remotePatterns: [
      ...OPTIMIZED_IMAGE_HOSTS.map((hostname) => ({ protocol: "https" as const, hostname, pathname: "/**" })),
      { protocol: "https", hostname: "ui-avatars.com", pathname: "/**" },
    ],
  },
};

export default nextConfig;
