import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import { ServiceWorkerRegistrar } from "@/components/layout/ServiceWorkerRegistrar";
import "./globals.css";

const beVietnam = Be_Vietnam_Pro({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-be-vietnam",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Dragon Golf Links — EDP Caddie (~200 CD)",
  description:
    "Hệ thống quản lý hồ sơ nhân sự theo Mã số CD, theo dõi Phạt – Xin nghỉ – Xin đổi ca và phát triển năng lực nội bộ cho bộ phận Caddie tại Dragon Golf Links.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Dragon EDP",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f4c3a",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={beVietnam.variable} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              'if(typeof Object.hasOwn!=="function"){Object.hasOwn=function(o,k){return Object.prototype.hasOwnProperty.call(Object(o),k);};}',
          }}
        />
      </head>
      <body
        className="min-h-screen bg-[#f7f8f5] text-[#13221d] antialiased"
        suppressHydrationWarning
      >
        <ServiceWorkerRegistrar />
        {children}
      </body>
    </html>
  );
}
