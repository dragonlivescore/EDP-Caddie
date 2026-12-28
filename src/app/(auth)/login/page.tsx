import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { listDemoAccountsForLogin } from "@/lib/data/repository";
import { ROLE_META } from "@/lib/rbac/permissions";
import { isPostgresConfigured } from "@/lib/postgres/config";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { LoginClient } from "@/components/auth/LoginClient";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reason?: string }>;
}) {
  const session = await getSessionUser();
  if (session) {
    redirect(ROLE_META[session.primaryRole].defaultPath);
  }
  const params = await searchParams;
  const isSupabaseLive = isPostgresConfigured() || isSupabaseConfigured();
  const demoAccounts = isSupabaseLive ? [] : listDemoAccountsForLogin();

  return (
    <LoginClient
      demoAccounts={demoAccounts}
      isSupabaseLive={isSupabaseLive}
      nextPath={params.next}
      logoutReason={
        params.reason === "expired" || params.reason === "locked"
          ? params.reason
          : undefined
      }
    />
  );
}
