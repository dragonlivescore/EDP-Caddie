"use client";

import { useRouter } from "next/navigation";
import { ChangePasswordForm } from "./ChangePasswordForm";

export function ChangePasswordPageClient({
  forced,
  fallbackPath,
}: {
  forced: boolean;
  fallbackPath: string;
}) {
  const router = useRouter();

  return (
    <ChangePasswordForm
      forced={forced}
      onSuccess={(redirectTo) => {
        router.push(redirectTo || fallbackPath);
        router.refresh();
      }}
    />
  );
}
