import type { Metadata, Viewport } from "next";
import { beVietnam } from "@/lib/fonts/be-vietnam";
import { Toaster } from "sonner";
import Header from "@/components/layout/Header";
import { HideOnStandalone } from "@/components/layout/HideOnRoutes";
import DemoBanner from "@/components/layout/DemoBanner";
import { Providers } from "./providers";
import AntiInspectLayout from "@/components/layout/AntiInspectLayout";
import { WatchRouteTracker } from "@/components/layout/WatchRouteTracker";
import { GameAssetBase } from "@/components/layout/GameAssetBase";
import "./globals.css";
import { isPointsEnabled } from "@/lib/points/config";
import { AskAiFab } from "@/components/ai/AskAiFab";
import { getAi } from "@/lib/ai/provider";
import { readAiConfig } from "@/lib/ai/config";
import { auth } from "@/auth";
import { maybeSweep } from "@/lib/parent-app/push";
import { maybeRunDaily } from "@/lib/parent-app/reminders";


export const metadata: Metadata = {
  metadataBase: new URL("https://teacherduc.me"),
  title: {
    default: "thatdehoctoan - Luyện Thi Đại Học Môn Toán",
    template: "%s | thatdehoctoan"
  },
  description:
    "Hệ thống học Toán luyện thi Đại học hàng đầu. Cung cấp lộ trình học bài bản, livestream tương tác và kho đề thi thử THPT Quốc gia bứt phá điểm số.",
  keywords: ["học toán online", "luyện thi đại học môn toán", "toán thpt quốc gia", "thầy đức dạy toán", "thatdehoctoan", "toán 12", "đề thi thử toán"],
  authors: [{ name: "Thầy Đức", url: "https://teacherduc.me" }],
  creator: "thatdehoctoan",
  publisher: "thatdehoctoan",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  icons: {
    // Biểu tượng đúng kích thước (trước dùng logo 470×531, 256KB cho cả favicon)
    icon: [{ url: "/icon-32.png", sizes: "32x32", type: "image/png" }],
    apple: [{ url: "/apple-icon-180.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    locale: "vi_VN",
    url: "https://teacherduc.me",
    title: "thatdehoctoan - Luyện Thi Đại Học Môn Toán",
    description: "Hệ thống học Toán online hàng đầu, bứt phá điểm số kỳ thi THPT Quốc gia.",
    siteName: "thatdehoctoan",
    images: [
      {
        url: "/logo.png?v=1",
        width: 470,
        height: 531,
        alt: "thatdehoctoan - Luyện Thi Đại Học",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "thatdehoctoan - Luyện Thi Đại Học Môn Toán",
    description: "Hệ thống học Toán online hàng đầu, bứt phá điểm số kỳ thi THPT Quốc gia.",
    images: ["/logo.png?v=1"],
    creator: "@thatdehoctoan",
  },
  alternates: {
    canonical: "https://teacherduc.me",
  },
  verification: {
    google: "google-site-verification-id", // User should update this with their actual ID
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Hàng đợi thông báo đẩy (phụ huynh + học sinh) và nhắc hạn chạy "nhờ" lượt xem web — học sinh trong app chỉ dùng web
  // (PLAN-dang-nhap-chung mục 2). Tự giới hạn 5 phút / 1 giờ, không chờ, không ảnh hưởng trang.
  const session = await auth();
  if (!session?.user?.studentView) {
    const now = new Date();
    maybeSweep(now);
    maybeRunDaily(now);
  }
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "name": "thatdehoctoan",
    "url": "https://teacherduc.me",
    "logo": "https://teacherduc.me/logo.png?v=1",
    "sameAs": [
      "https://facebook.com/thatdehoctoan",
      "https://youtube.com/thatdehoctoan"
    ],
    "description": "Hệ thống học Toán luyện thi Đại học hàng đầu Việt Nam."
  };

  return (
    <html lang="vi">
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if (typeof Promise.withResolvers === 'undefined') {
                Promise.withResolvers = function () {
                  var resolve, reject;
                  var promise = new Promise(function (res, rej) {
                    resolve = res;
                    reject = rej;
                  });
                  return { promise: promise, resolve: resolve, reject: reject };
                };
              }
            `,
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body
        suppressHydrationWarning
        className={`${beVietnam.variable} antialiased text-[15px] sm:text-base leading-relaxed`}
      >
        {/* gốc CDN tài sản game — đặt trước mọi thành phần có tranh game (Header có ảnh chibi) */}
        <GameAssetBase base={process.env.WORLD_HEAVY_ASSET_BASE || null} />
        {/* Phiên đăng nhập truyền từ server (Header đã gọi auth() — cùng request, có cache) → trình duyệt không phải gọi /api/auth/session */}
        <Providers pointsEnabled={isPointsEnabled()} session={session}>
          <WatchRouteTracker />
          <AntiInspectLayout>
            <Toaster position="top-right" richColors toastOptions={{ className: "p-4" }} gap={12} />
            <DemoBanner />
            <HideOnStandalone>
              <Header />
            </HideOnStandalone>
            {children}
            {/* Trợ lý AI "Hỏi bài" (docs/ai-reviews/ai-tim-bai/PLAN.md): chỉ hiện khi có khoá Gemini và admin bật */}
            <AskAiFab enabled={!!getAi() && (await readAiConfig()).enabled} />
          </AntiInspectLayout>
        </Providers>
      </body>
    </html>
  );
}
