import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Download, Lock } from "lucide-react";
import { requireAdminSession } from "@/lib/auth/session";
import { formatCompetencyGroupLabel } from "@/lib/assessments/scoring";
import { isEdpModulesEnabled } from "@/lib/feature-flags";
import { getTalentRepository } from "@/lib/talent/provider";
import { formatDateVi, formatExperienceLabel } from "@/lib/utils";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { StarRatingBadge } from "@/components/ui/StarRatingBadge";
import { CompetencyRadarSvg } from "@/components/reports/CompetencyRadarSvg";
import { PrintReportButton } from "@/components/reports/PrintReportButton";
import { CareerPathCard } from "@/components/portal/CareerPathCard";

export const dynamic = "force-dynamic";

const IDP_STATUS_LABEL: Record<string, string> = {
  draft: "Nháp",
  in_progress: "Đang thực hiện",
  completed: "Hoàn thành",
  cancelled: "Đã hủy",
};

export default async function CaddieReportPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!isEdpModulesEnabled()) {
    redirect("/admin");
  }
  const session = await requireAdminSession();
  const { id } = await params;

  let data;
  try {
    data = await getTalentRepository().getCaddieProfileReportDataForUser(
      session,
      id
    );
  } catch {
    return (
      <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-[#e3e8e2] p-8 text-center space-y-3">
        <Lock className="w-10 h-10 text-stone-400 mx-auto" />
        <h1 className="text-lg font-bold text-[#13221d]">
          Không thể xem báo cáo hồ sơ CD
        </h1>
        <p className="text-xs text-[#54665f]">
          Hồ sơ không tồn tại hoặc vượt phạm vi quyền truy cập của tài khoản hiện tại.
        </p>
        <Link
          href="/admin/employees"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0f4c3a] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại Danh bạ CD
        </Link>
      </div>
    );
  }

  const displayScore = data.latestFinalScore ?? data.employee.edpTotalScore;

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link
          href={`/admin/employees/${data.employee.id}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#54665f] hover:text-[#0f4c3a]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Quay lại Hồ sơ {data.employee.fullName}
        </Link>
        <div className="flex items-center gap-2">
          <PrintReportButton />
          <a
            href={`/api/reports/caddie/${data.employee.id}/pdf`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44]"
          >
            <Download className="w-4 h-4" />
            Tải PDF
          </a>
        </div>
      </div>

      <article className="bg-white rounded-2xl border border-[#e3e8e2] p-6 space-y-5 print:border-0 print:shadow-none print:p-0">
        {/* Header */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#e3e8e2] pb-4">
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#0f4c3a]">
              Dragon Golf Links · Báo cáo Hồ sơ Năng lực Caddie (A4)
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              <CdCodeBadge
                code={data.employee.cdCode}
                fallbackLabel={data.employee.employeeCode}
                size="lg"
                variant="gold"
              />
              {data.employee.caddieGrade && (
                <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-[#f3f9f6] text-[#0f4c3a] border border-[#d6e8df]">
                  Hạng {data.employee.caddieGrade}
                </span>
              )}
              <span className="text-xs text-[#54665f]">
                {data.employee.contractType === "full_time"
                  ? "Full-time"
                  : "Part-time"}
              </span>
            </div>
            <h1 className="text-xl font-bold text-[#13221d]">
              {data.employee.fullName}
            </h1>
            <p className="text-xs text-[#54665f]">
              {data.employee.positionName} · {data.employee.teamName || "Chưa gán tổ"} ·{" "}
              {formatExperienceLabel(data.employee.experienceYears)} · Vào làm:{" "}
              {formatDateVi(data.employee.hireDate)}
            </p>
          </div>

          <div className="bg-[#f7f8f5] border border-[#e3e8e2] rounded-xl px-4 py-3 text-left sm:text-right shrink-0">
            <p className="text-[11px] text-[#54665f] uppercase tracking-wider">
              {data.latestCycleName ? `Kỳ: ${data.latestCycleName}` : "Điểm EDP gần nhất"}
            </p>
            <div className="mt-1 flex sm:justify-end">
              <StarRatingBadge score={displayScore} size="md" />
            </div>
          </div>
        </header>

        {/* Competency Radar + Table */}
        <section className="grid md:grid-cols-2 gap-4 items-center">
          <div className="bg-[#f7f8f5] rounded-xl border border-[#e3e8e2] p-3">
            <p className="text-xs font-bold text-[#13221d] mb-2">
              Biểu đồ Radar Nhóm Năng lực
            </p>
            <CompetencyRadarSvg groups={data.groupScores} />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold text-[#13221d]">
              Điểm thành phần theo nhóm năng lực
            </p>
            {data.groupScores.length === 0 ? (
              <p className="text-xs text-[#54665f] italic">
                Chưa có dữ liệu điểm thành phần.
              </p>
            ) : (
              <table className="w-full text-xs border border-[#e3e8e2] rounded-xl overflow-hidden">
                <thead className="bg-[#f7f8f5] text-[#54665f]">
                  <tr>
                    <th className="text-left px-3 py-2 font-semibold">Nhóm</th>
                    <th className="text-right px-3 py-2 font-semibold">Trọng số</th>
                    <th className="text-right px-3 py-2 font-semibold">Điểm</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1ed]">
                  {data.groupScores.map((g) => {
                    const score = g.managerScore ?? g.selfScore ?? g.trainerScore;
                    return (
                      <tr key={g.groupId}>
                        <td className="px-3 py-2 text-[#13221d] font-medium">
                          {formatCompetencyGroupLabel(g.groupCode)} — {g.groupName}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[#54665f]">
                          {g.weightPercent}%
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-[#0f4c3a]">
                          {score !== null ? score.toFixed(2) : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>

        {/* Ops + IDP */}
        <section className="grid md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-[#e3e8e2] p-4 space-y-2">
            <h2 className="text-xs font-bold text-[#13221d] uppercase tracking-wider">
              Vận hành · Kỷ luật &amp; Chuyên cần (Tiêu chí phụ)
            </h2>
            {data.opsStats ? (
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-[#f7f8f5] rounded-lg p-2.5">
                  <dt className="text-[11px] text-[#54665f]">Tổng ngày phạt</dt>
                  <dd className="font-mono font-bold text-red-700 text-sm">
                    {data.opsStats.totals.totalPenaltyDays} ngày
                  </dd>
                </div>
                <div className="bg-[#f7f8f5] rounded-lg p-2.5">
                  <dt className="text-[11px] text-[#54665f]">Số lượt vi phạm</dt>
                  <dd className="font-mono font-bold text-[#13221d] text-sm">
                    {data.opsStats.totals.penaltyCount} lượt
                  </dd>
                </div>
                <div className="bg-[#f7f8f5] rounded-lg p-2.5">
                  <dt className="text-[11px] text-[#54665f]">Số lần xin nghỉ</dt>
                  <dd className="font-mono font-bold text-[#13221d] text-sm">
                    {data.opsStats.totals.leaveCount} lần
                  </dd>
                </div>
                <div className="bg-[#f7f8f5] rounded-lg p-2.5">
                  <dt className="text-[11px] text-[#54665f]">Số lần đổi ca</dt>
                  <dd className="font-mono font-bold text-[#13221d] text-sm">
                    {data.opsStats.totals.shiftSwapCount} lần
                  </dd>
                </div>
                <div className="bg-[#f7f8f5] rounded-lg p-2.5 col-span-2">
                  <dt className="text-[11px] text-[#54665f]">
                    Đổi CD khi phục vụ khách
                  </dt>
                  <dd className="font-mono font-bold text-violet-800 text-sm">
                    {data.opsStats.totals.caddieChangeCount} lần{" "}
                    <span className="text-xs font-sans font-normal text-[#54665f]">
                      (Khách đổi:{" "}
                      <strong className="text-rose-700">
                        {data.opsStats.totals.guestRequestedChangeCount}
                      </strong>{" "}
                      · Xin đổi CD:{" "}
                      <strong>
                        {data.opsStats.totals.selfRequestedChangeCount}
                      </strong>
                      )
                    </span>
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-xs text-[#54665f] italic">
                Tài khoản hiện tại không có quyền xem chi tiết vận hành.
              </p>
            )}
          </div>

          <div className="rounded-xl border border-[#e3e8e2] p-4 space-y-2">
            <h2 className="text-xs font-bold text-[#13221d] uppercase tracking-wider">
              Kế hoạch Phát triển Cá nhân (IDP)
            </h2>
            {data.idpGoals.length === 0 ? (
              <p className="text-xs text-[#54665f] italic">
                Chưa có mục tiêu IDP nào được ghi nhận.
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {data.idpGoals.slice(0, 5).map((g) => (
                  <li
                    key={g.id}
                    className="flex items-center justify-between gap-2 bg-[#f7f8f5] rounded-lg px-2.5 py-1.5"
                  >
                    <span className="truncate font-medium text-[#13221d]">
                      {g.title}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-[#54665f]">
                      {IDP_STATUS_LABEL[g.status] ?? g.status} · {g.progressPercent}% · Hạn{" "}
                      {formatDateVi(g.dueDate)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Training Session Reports */}
        <section className="rounded-xl border border-[#e3e8e2] p-4 space-y-2.5">
          <h2 className="text-xs font-bold text-[#13221d] uppercase tracking-wider">
            Lịch sử Đào tạo &amp; Phiếu báo cáo Trainer (Bậc 1–5)
          </h2>
          {data.trainingReports.length === 0 ? (
            <p className="text-xs text-[#54665f] italic">
              Chưa có phiếu báo cáo đào tạo nào được nộp.
            </p>
          ) : (
            <div className="space-y-2 text-xs">
              {data.trainingReports.slice(0, 6).map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-lg bg-[#f7f8f5] border border-[#e8ece7] p-2.5 space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#13221d]">
                      {formatDateVi(rep.sessionDate)} · {rep.sessionTitle}
                    </span>
                    <span className="font-mono font-bold text-[#0f4c3a]">
                      {rep.overallScore !== null
                        ? `${rep.overallScore.toFixed(2)}/5`
                        : "—"}{" "}
                      ·{" "}
                      {rep.followUpStatus === "passed"
                        ? "Đạt yêu cầu"
                        : rep.followUpStatus === "failed"
                          ? "Chưa đạt"
                          : "Cần kèm tiếp"}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#54665f]">
                    Trainer: <strong>{rep.trainerName}</strong>
                  </p>
                  {rep.achievedNotes && (
                    <p className="text-[11px] text-[#13221d]">
                      <strong>Đã làm được:</strong> {rep.achievedNotes}
                    </p>
                  )}
                  {rep.improvementNotes && (
                    <p className="text-[11px] text-amber-900">
                      <strong>Chưa đạt / Lưu ý:</strong> {rep.improvementNotes}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Career Path */}
        <CareerPathCard profile={data.careerPath} />

        {/* Recent Immutable Work History */}
        <section className="rounded-xl border border-[#e3e8e2] p-4 space-y-2">
          <h2 className="text-xs font-bold text-[#13221d] uppercase tracking-wider">
            Lịch sử công tác gần nhất (Bất biến)
          </h2>
          {data.recentHistory.length === 0 ? (
            <p className="text-xs text-[#54665f] italic">
              Chưa có sự kiện lịch sử công tác.
            </p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {data.recentHistory.slice(0, 6).map((ev) => (
                <li key={ev.id} className="flex items-start gap-2">
                  <span className="font-mono text-[#54665f] shrink-0">
                    {formatDateVi(ev.eventDate)}
                  </span>
                  <span className="text-[#13221d]">
                    <strong>{ev.title}</strong>
                    {ev.description ? ` — ${ev.description}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </article>
    </div>
  );
}
