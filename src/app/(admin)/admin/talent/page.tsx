import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Clock } from "lucide-react";
import { requireAdminSession } from "@/lib/auth/session";
import { isEdpModulesEnabled } from "@/lib/feature-flags";
import { getDataRepository } from "@/lib/data/provider";
import { canViewTalent9Box, ROLE_META } from "@/lib/rbac/permissions";
import { getTalentRepository } from "@/lib/talent/provider";
import { TalentNineBoxClient } from "@/components/admin/TalentNineBoxClient";

export const dynamic = "force-dynamic";

export default async function AdminTalentPage() {
  const session = await requireAdminSession();
  if (!isEdpModulesEnabled()) {
    return (
      <div className="max-w-xl mx-auto bg-white rounded-2xl border border-[#dce9e1] p-8 text-center space-y-3 shadow-xs">
        <Clock className="w-10 h-10 text-[#08634e] mx-auto" />
        <h1 className="text-lg font-bold text-[#15342d]">
          Phân hệ Đánh giá &amp; Phát triển đang tạm ẩn
        </h1>
        <p className="text-xs sm:text-sm text-[#536d64]">
          Hệ thống hiện ưu tiên vận hành Ký fee, Hồ sơ nhân sự và Phạt – Nghỉ – Đổi ca. Phân hệ Ma trận 9-Box &amp; Kế nhiệm sẽ được mở lại ở giai đoạn sau.
        </p>
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-xs font-bold px-4 py-2.5 rounded-xl bg-[#08634e] text-white hover:bg-[#0f4c3a] transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại Tổng quan
        </Link>
      </div>
    );
  }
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
