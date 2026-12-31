import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActivePasswordSession } from "@/lib/auth/session";
import { getAssessmentRepository } from "@/lib/assessments/provider";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { LogoutButton } from "@/components/layout/LogoutButton";
import { SessionKeepAlive } from "@/components/auth/SessionKeepAlive";
import { AssessmentEvaluateClient } from "@/components/admin/AssessmentEvaluateClient";
import { MonthlyEvaluateClient } from "@/components/admin/assessments/MonthlyEvaluateClient";

export const dynamic = "force-dynamic";

export default async function MyProfileAssessmentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireActivePasswordSession();
  const { id } = await params;

  let detail;
  try {
    detail = await getAssessmentRepository().getAssignmentDetailForUser(
      session,
      id
    );
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message === "NOT_FOUND" ||
        err.message === "FORBIDDEN" ||
        err.message.startsWith("FORBIDDEN:"))
    ) {
      notFound();
    }
    throw err;
  }

  if (
    !session.employeeId ||
    detail.assignment.employeeId !== session.employeeId
  ) {
    notFound();
  }

  return (
    <div className="min-h-screen bg-[#f7f8f5]">
      <SessionKeepAlive />
      <header className="bg-white border-b border-[#e3e8e2] sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-3.5 sm:px-6 h-15 sm:h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link href="/my-profile" className="shrink-0">
              <BrandLogo size="md" surface="light" />
            </Link>
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#13221d] truncate">
                {detail.cycle.cycleType === "monthly"
                  ? "Kết quả Đánh giá Năng lực Tháng"
                  : "Phiếu Tự Đánh giá & Kết quả EDP"}
              </p>
              <p className="text-[11px] text-[#54665f] truncate">
                Dragon Golf Links · {detail.cycle.name}
              </p>
            </div>
          </div>
          <LogoutButton />
        </div>
      </header>

      <main className="px-3.5 sm:px-6 py-5 sm:py-6 pb-20">
        {detail.cycle.cycleType === "monthly" ? (
          <MonthlyEvaluateClient
            initialDetail={detail}
            backHref="/my-profile"
          />
        ) : (
          <AssessmentEvaluateClient
            initialDetail={detail}
            backHref="/my-profile"
            defaultMode="self"
          />
        )}
      </main>
    </div>
  );
}
