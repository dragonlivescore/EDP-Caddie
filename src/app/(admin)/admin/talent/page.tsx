import { redirect } from "next/navigation";
import { requireAdminSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { canViewTalent9Box, ROLE_META } from "@/lib/rbac/permissions";
import { getTalentRepository } from "@/lib/talent/provider";
import { TalentNineBoxClient } from "@/components/admin/TalentNineBoxClient";

export const dynamic = "force-dynamic";

export default async function AdminTalentPage() {
  const session = await requireAdminSession();
  if (!canViewTalent9Box(session)) {
    redirect("/admin?denied=talent");
  }

  const talentRepo = getTalentRepository();
  const dataRepo = getDataRepository();
  const [nineBox, succession, { teams }] = await Promise.all([
    talentRepo.getNineBoxOverviewForUser(session),
    talentRepo.getSuccessionOverviewForUser(session),
    dataRepo.getOrgMetadata(),
  ]);

  return (
    <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0f4c3a]">
          Đội ngũ Tiềm năng &amp; Kế nhiệm
        </p>
        <h1 className="text-xl sm:text-2xl font-bold text-[#13221d] mt-0.5">
          Ma trận 9-Box &amp; Quy hoạch Cán bộ nguồn
        </h1>
        <p className="text-xs sm:text-sm text-[#54665f] mt-1">
          Vai trò: <strong>{ROLE_META[session.primaryRole].label}</strong> · Kéo-thả
          hiệu chỉnh ô 9-Box, đánh giá tiềm năng và trình GOM duyệt kế nhiệm Tổ trưởng / Caddie Master.
        </p>
      </div>

      <TalentNineBoxClient
        initialNineBox={nineBox}
        initialSuccession={succession}
        teams={teams}
      />
    </div>
  );
}
