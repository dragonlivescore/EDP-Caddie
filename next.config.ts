import type { NextConfig } from "next";

const isStandaloneBuild = process.env.EDP_BUILD_STANDALONE === "1";

const nextConfig: NextConfig = {
  ...(isStandaloneBuild ? { output: "standalone" as const, compress: false } : {}),
  serverExternalPackages: ["pg", "bcrypt", "bcryptjs"],
  images: {
    unoptimized: true,
  },
  async headers() {
    const baseHeaders = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
    ];
    if (process.env.NODE_ENV === "production") {
      baseHeaders.push({
        key: "Strict-Transport-Security",
        value: "max-age=31536000; includeSubDomains",
      });
    }
    return [
      {
        source: "/(.*)",
        headers: baseHeaders,
      },
    ];
  },
};

export default nextConfig;
