"use client";

import { ChangePasswordForm } from "./ChangePasswordForm";

function resolveSafeRedirectPath(
  candidate: string | undefined,
  fallbackPath: string
): string {
  const raw = (candidate || fallbackPath || "/my-profile").trim();
  if (!raw || /[\u0000-\u001f\u007f]/.test(raw) || !/^\/(?![/\\])/.test(raw)) {
    return fallbackPath || "/my-profile";
  }
  if (typeof window !== "undefined") {
    try {
      const parsed = new URL(raw, window.location.origin);
      if (parsed.origin !== window.location.origin) {
        return fallbackPath || "/my-profile";
      }
    } catch {
      return fallbackPath || "/my-profile";
    }
  }
  return raw;
}

export function ChangePasswordPageClient({
  forced,
  fallbackPath,
}: {
  forced: boolean;
  fallbackPath: string;
}) {
  return (
    <ChangePasswordForm
      forced={forced}
      onSuccess={(redirectTo) => {
        const destination = resolveSafeRedirectPath(redirectTo, fallbackPath);
        // Dùng full-page navigation để Safari iOS / PWA gửi chắc chắn cookie phiên 1 mảnh mới đặt
        // và tránh tái sử dụng cache RSC cũ của trạng thái forced=1.
        window.location.assign(destination);
      }}
    />
  );
}
