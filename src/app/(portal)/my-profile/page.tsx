import Link from "next/link";
import {
  Award,
  Briefcase,
  Calendar,
  Clock,
  ShieldCheck,
  Star,
  UserCheck,
} from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { getEmployeeDetailForUser } from "@/lib/data/repository";
import { canAccessAdminPortal, ROLE_META } from "@/lib/rbac/permissions";
import {
  formatDateVi,
  formatExperienceLabel,
  getInitials,
} from "@/lib/utils";
import { LogoutButton } from "@/components/layout/LogoutButton";

export const dynamic = "force-dynamic";

export default async function MyProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string }>;
}) {
  const session = await requireSession();
  const params = await searchParams;
  const detail = session.employeeId
    ? getEmployeeDetailForUser(session, session.employeeId)
    : null;

  return (
    <div className="min-h-screen bg-[#f7f8f5]">
      <header className="bg-white border-b border-[#e3e8e2] sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="w-9 h-9 rounded-lg bg-[#0f4c3a] text-[#e7cf96] flex items-center justify-center font-bold text-xs"
            >
              EDP
            </Link>
            <div>
              <p className="text-sm font-bold text-[#13221d]">
                Cổng Cá nhân (`/my-profile`)
              </p>
              <p className="text-[11px] text-[#54665f]">
                Hồ sơ Phát triển Cá nhân — Phạm vi riêng tư (Self-only)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canAccessAdminPortal(session) && (
              <Link
                href="/admin"
                className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#0f4c3a] text-white hover:bg-[#145a44]"
              >
                Vào Cổng Quản trị
              </Link>
            )}
            <Link
              href="/caddies"
              className="hidden sm:inline-flex text-xs font-medium px-3 py-1.5 rounded-lg border border-[#e3e8e2] text-[#13221d] hover:bg-stone-50"
            >
              Trang Công khai
            </Link>
            <LogoutButton />
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {params.denied && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
            Tài khoản của bạn không có quyền truy cập vào khu vực Quản trị (`/admin`). Hệ thống chỉ cho phép xem hồ sơ cá nhân của chính mình.
          </div>
        )}

        {!detail ? (
          <div className="bg-white rounded-2xl border border-[#e3e8e2] p-8 text-center">
            <p className="font-semibold text-[#13221d]">
              Tài khoản {session.email} ({ROLE_META[session.primaryRole].label}) chưa liên kết với một hồ sơ nhân viên Caddy cụ thể.
            </p>
            {canAccessAdminPortal(session) && (
              <Link
                href="/admin"
                className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-[#0f4c3a] hover:underline"
              >
                Chuyển đến Cổng Quản trị /admin →
              </Link>
            )}
          </div>
        ) : (
          <>
            {/* Profile Hero Card */}
            <div className="bg-gradient-to-r from-[#0f4c3a] to-[#145a44] text-white rounded-2xl p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-2xl bg-white/15 border border-white/25 text-[#e7cf96] flex items-center justify-center font-bold text-xl">
                    {getInitials(detail.employee.fullName)}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs bg-white/15 px-2 py-0.5 rounded">
                        {detail.employee.employeeCode}
                      </span>
                      {detail.employee.bibNumber && (
                        <span className="font-mono text-xs bg-[#c59b43]/30 text-[#f6e2b3] px-2 py-0.5 rounded">
                          Số áo #{detail.employee.bibNumber}
                        </span>
                      )}
                      {detail.employee.caddieGrade && (
                        <span className="text-xs font-semibold bg-[#e7cf96] text-[#092c22] px-2 py-0.5 rounded">
                          Hạng {detail.employee.caddieGrade}
                        </span>
                      )}
                    </div>
                    <h1 className="text-2xl font-bold mt-1.5">
                      {detail.employee.fullName}
                    </h1>
                    <p className="text-xs sm:text-sm text-emerald-100/85 mt-0.5">
                      {detail.employee.positionName} · {detail.employee.teamName || "Chưa gán tổ"} ·{" "}
                      {detail.employee.contractType === "full_time" ? "Full-time" : "Part-time"} ·{" "}
                      {formatExperienceLabel(detail.employee.experienceYears)}
                    </p>
                  </div>
                </div>

                <div className="bg-white/10 border border-white/20 rounded-xl px-4 py-3 text-left sm:text-right">
                  <p className="text-[11px] uppercase tracking-wider text-emerald-100/80">
                    Kết quả EDP công bố gần nhất
                  </p>
                  <div className="flex items-center sm:justify-end gap-1.5 mt-1">
                    <Star className="w-5 h-5 fill-[#e7cf96] text-[#e7cf96]" />
                    <span className="text-2xl font-bold font-mono text-[#e7cf96]">
                      {detail.employee.edpTotalScore !== null
                        ? detail.employee.edpTotalScore.toFixed(2)
                        : "—"}
                    </span>
                    <span className="text-xs text-emerald-100/80">/ 5.00</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Detail Grid */}
            <div className="grid md:grid-cols-3 gap-5">
              <div className="bg-white rounded-2xl border border-[#e3e8e2] p-5 space-y-3">
                <h2 className="text-sm font-bold text-[#13221d] flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-[#0f4c3a]" />
                  Thông tin công việc
                </h2>
                <dl className="text-xs space-y-2.5">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#54665f]">Quản lý trực tiếp</dt>
                    <dd className="font-semibold text-[#13221d] text-right">
                      {detail.employee.directManagerName || "—"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#54665f]">Ngày vào làm</dt>
                    <dd className="font-mono text-[#13221d]">
                      {formatDateVi(detail.employee.hireDate)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#54665f]">Trạng thái</dt>
                    <dd className="font-semibold text-emerald-800">
                      {detail.employee.employmentStatus === "active"
                        ? "Đang làm việc"
                        : detail.employee.employmentStatus === "probation"
                          ? "Thử việc"
                          : detail.employee.employmentStatus}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#54665f]">SĐT cá nhân</dt>
                    <dd className="font-mono text-[#13221d]">
                      {detail.employee.privateDetails?.phone || "—"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#54665f]">Ngày sinh</dt>
                    <dd className="font-mono text-[#13221d]">
                      {formatDateVi(detail.employee.privateDetails?.dateOfBirth)}
                    </dd>
                  </div>
                </dl>
                <p className="text-[11px] text-[#54665f] pt-2 border-t border-[#eef1ed] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0f4c3a] shrink-0" />
                  Ghi chú hành chính nội bộ &amp; ma trận 9-Box được bảo vệ riêng biệt.
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-[#e3e8e2] p-5 space-y-3">
                <h2 className="text-sm font-bold text-[#13221d] flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#c59b43]" />
                  Ngoại ngữ, Tính cách &amp; Chứng chỉ
                </h2>
                <div>
                  <p className="text-[11px] text-[#54665f] mb-1.5">Ngoại ngữ</p>
                  <div className="flex flex-wrap gap-1.5">
                    {detail.employee.languages.map((l) => (
                      <span
                        key={l.code}
                        className="text-xs px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-800 font-medium"
                      >
                        {l.label} ({l.level})
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] text-[#54665f] mb-1.5">Thẻ tính cách điều hành</p>
                  <div className="flex flex-wrap gap-1.5">
                    {detail.employee.personalityTags.map((t) => (
                      <span
                        key={t}
                        className="text-xs px-2.5 py-0.5 rounded-full bg-[#f3f9f6] text-[#0f4c3a] border border-[#d6e8df]"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] text-[#54665f] mb-1.5">Chứng chỉ / Đào tạo</p>
                  <ul className="text-xs text-[#13221d] space-y-1">
                    {detail.employee.certificatesSummary.map((c) => (
                      <li key={c}>• {c}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-[#e3e8e2] p-5 space-y-3">
                <h2 className="text-sm font-bold text-[#13221d] flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#0f4c3a]" />
                  Lộ trình sắp mở (Phase 3–5)
                </h2>
                <div className="space-y-2 text-xs text-[#54665f]">
                  <div className="p-2.5 rounded-xl bg-[#f7f8f5] border border-[#e3e8e2]">
                    <p className="font-semibold text-[#13221d]">Tự đánh giá định kỳ 6 tháng</p>
                    <p className="mt-0.5">Mở ở Phase 3 — Lưu nháp, nộp tự đánh giá &amp; gửi đề nghị xem xét lại.</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#f7f8f5] border border-[#e3e8e2]">
                    <p className="font-semibold text-[#13221d]">Kế hoạch Phát triển Cá nhân (IDP)</p>
                    <p className="mt-0.5">Mở ở Phase 4 — Theo dõi mục tiêu, Mentor &amp; khóa đào tạo.</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#f7f8f5] border border-[#e3e8e2]">
                    <p className="font-semibold text-[#13221d]">Lộ trình thăng tiến chuẩn sân</p>
                    <p className="mt-0.5">Hạng C → B → A → Assistant → Trainer → Tổ trưởng → Caddie Master.</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Immutable Work History */}
            <div className="bg-white rounded-2xl border border-[#e3e8e2] p-6">
              <h2 className="text-sm font-bold text-[#13221d] flex items-center gap-2 mb-4">
                <Clock className="w-4 h-4 text-[#0f4c3a]" />
                Quá trình công tác (Lịch sử bất biến — Không ghi đè)
              </h2>
              <div className="space-y-3 border-l-2 border-[#e3e8e2] pl-4 ml-2">
                {detail.history.map((ev) => (
                  <div key={ev.id} className="relative">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#0f4c3a] absolute -left-[21px] top-1.5 ring-4 ring-white" />
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#54665f]">
                        <Calendar className="w-3 h-3" />
                        {formatDateVi(ev.eventDate)}
                      </span>
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-stone-100 text-stone-700">
                        {ev.eventType}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-[#13221d] mt-0.5">
                      {ev.title}
                    </p>
                    {ev.description && (
                      <p className="text-xs text-[#54665f] mt-0.5">
                        {ev.description}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
