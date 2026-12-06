import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Dragon Golf Links — EDP Caddie",
    short_name: "Dragon EDP",
    description:
      "Hệ thống quản lý hồ sơ CD theo Mã số CD, thống kê Phạt – Xin nghỉ – Xin đổi ca và phát triển nhân sự nội bộ (Mobile-First).",
    start_url: "/admin",
    display: "standalone",
    background_color: "#f7f8f5",
    theme_color: "#0f4c3a",
    lang: "vi",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
