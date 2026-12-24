import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { ROLE_META } from "@/lib/rbac/permissions";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getSessionUser();
  if (!session) {
    redirect("/login");
  }
  if (session.mustChangePassword) {
    redirect("/change-password?forced=1");
  }
  redirect(ROLE_META[session.primaryRole].defaultPath);
}
