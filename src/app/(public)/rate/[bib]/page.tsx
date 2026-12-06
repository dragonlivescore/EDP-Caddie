import Link from "next/link";
import { ArrowLeft, QrCode } from "lucide-react";
import { listPublicCaddies } from "@/lib/data/repository";
import { formatExperienceLabel, getInitials } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function QrRateStubPage({
  params,
}: {
  params: Promise<{ bib: string }>;
}) {
  const { bib } = await params;
  const caddies = listPublicCaddies();
  const caddie = caddies.find((c) => c.bibNumber === bib);

  return (
    <div className="min-h-screen bg-[#f7f8f5] flex items-center justify-center px-4 py-10">
      <div className="max-w-md w-full bg-white rounded-2xl border border-[#e3e8e2] shadow-sm p-6 text-center">
        <div className="w-14 h-14 rounded-2xl bg-[#fbf4e4] text-[#a87e29] flex items-center justify-center mx-auto mb-4">
          <QrCode className="w-7 h-7" />
        </div>

        {caddie ? (
          <>
            <div className="w-16 h-16 rounded-full bg-[#0f4c3a] text-[#e7cf96] font-bold text-lg flex items-center justify-center mx-auto mb-3">
              {getInitials(caddie.fullName)}
            </div>
            <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded bg-[#0f4c3a]/10 text-[#0f4c3a]">
              SỐ ÁO #{caddie.bibNumber}
            </span>
            <h1 className="text-xl font-bold text-[#13221d] mt-2">
              {caddie.fullName}
            </h1>
            <p className="text-xs text-[#54665f] mt-0.5">
              {formatExperienceLabel(caddie.experienceYears)}
              {caddie.teamName ? ` · ${caddie.teamName}` : ""}
            </p>
            <div className="mt-5 p-4 rounded-xl bg-[#f3f9f6] border border-[#d6e8df] text-xs text-[#0f4c3a] leading-relaxed">
              Biểu mẫu chấm điểm QR đa ngôn ngữ (Việt / Anh / Hàn / Trung) kèm chống spam `device_hash` và luồng kiểm duyệt sẽ được hoàn thiện đầy đủ ở <strong>Phase 2</strong>.
            </div>
          </>
        ) : (
          <>
            <h1 className="text-lg font-bold text-[#13221d]">
              Không tìm thấy Caddie số áo #{bib}
            </h1>
            <p className="text-xs text-[#54665f] mt-1">
              Mã số áo chưa được đăng ký hoặc nhân viên không còn hoạt động công khai.
            </p>
          </>
        )}

        <Link
          href="/caddies"
          className="mt-6 inline-flex items-center justify-center gap-1.5 text-sm font-medium text-[#0f4c3a] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại danh sách Caddie
        </Link>
      </div>
    </div>
  );
}
