import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "EDP Caddie — Quản lý Nhân sự & Phát triển CD",
    short_name: "EDP Caddie",
    description:
      "Hệ thống quản lý hồ sơ CD theo Mã số CD, thống kê Phạt – Xin nghỉ – Xin đổi ca và phát triển nhân sự nội bộ (Mobile-First).",
    start_url: "/admin",
    display: "standalone",
    background_color: "#f7f8f5",
    theme_color: "#0f4c3a",
    lang: "vi",
  };
}
