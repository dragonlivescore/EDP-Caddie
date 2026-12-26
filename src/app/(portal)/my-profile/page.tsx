import Link from "next/link";
import {
  Award,
  Briefcase,
  Calendar,
  ClipboardCheck,
  Clock,
  ShieldCheck,
  Star,
  UserCheck,
} from "lucide-react";
import { requireActivePasswordSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { getFeeRepository } from "@/lib/fees/provider";
import { getAnnouncementRepository } from "@/lib/announcements/provider";
import {
  SELF_SIGN_LOOKBACK_DAYS,
  addDaysIso,
  getTodayIsoVietnam,
} from "@/lib/fees/period";
import { getAssessmentRepository } from "@/lib/assessments/provider";
import { getIdpRepository } from "@/lib/idp/provider";
import { getTalentRepository } from "@/lib/talent/provider";
import { isEdpModulesEnabled } from "@/lib/feature-flags";
import { MyIdpPanel } from "@/components/portal/MyIdpPanel";
import { MyFeeSigningPanel } from "@/components/portal/MyFeeSigningPanel";
import { BulletinBanner } from "@/components/portal/BulletinBanner";
import {
  MyProfileTabsShell,
  type MyProfileTabKey,
} from "@/components/portal/MyProfileTabsShell";
import { MyProfileSelfEditCard } from "@/components/portal/MyProfileSelfEditCard";
import { CareerPathCard } from "@/components/portal/CareerPathCard";
import {
  getActionableSelfAssessments,
  SelfAssessmentBanner,
} from "@/components/portal/SelfAssessmentBanner";
import {
  canAccessAdminPortal,
  canSignSelfFee,
  ROLE_META,
} from "@/lib/rbac/permissions";
import {
  formatDateVi,
  formatExperienceLabel,
  getCurrentFeePeriod,
  getCurrentMonthKey,
  getInitials,
  getVietnamGreeting,
} from "@/lib/utils";
import { LogoutButton } from "@/components/layout/LogoutButton";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { ChangePasswordTriggerButton } from "@/components/auth/ChangePasswordTriggerButton";
import { SessionKeepAlive } from "@/components/auth/SessionKeepAlive";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { EmployeeOpsPanel } from "@/components/portal/EmployeeOpsPanel";

export const dynamic = "force-dynamic";

export default async function MyProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string; tab?: string }>;
}) {
  const session = await requireActivePasswordSession();
  const params = await searchParams;
  const dataRepo = getDataRepository();
  const detail = session.employeeId
    ? await dataRepo.getEmployeeDetailForUser(session, session.employeeId)
    : null;
  const edpEnabled = isEdpModulesEnabled();
  const feePeriod = getCurrentFeePeriod();
  const todayIso = getTodayIsoVietnam();
  const minSelfFeeDate = addDaysIso(todayIso, -SELF_SIGN_LOOKBACK_DAYS);
  const currentMonth = getCurrentMonthKey();
  const idpRepo = getIdpRepository();
  const talentRepo = getTalentRepository();
  const feeRepo = getFeeRepository();
  const activeAnnouncementsPromise =
    getAnnouncementRepository().listActiveAnnouncements();
  const [
    personalOpsStats,
    personalFeeOverview,
    myAssessments,
    myIdpHub,
    myCourses,
    myTraining,
    myOnboarding,
    careerPath,
    profileRequests,
    activeAnnouncements,
  ] = detail
    ? await Promise.all([
        dataRepo.getOpsStatisticsForUser(session, {
          month: currentMonth,
          employeeId: detail.employee.id,
        }),
        feeRepo.getFeePeriodOverviewForUser(session, {
          employeeId: detail.employee.id,
        }),
        edpEnabled
          ? getAssessmentRepository().listMyAssessmentsForUser(session)
          : Promise.resolve([]),
        edpEnabled
          ? idpRepo.listIdpHubForUser(session, {
              employeeId: detail.employee.id,
            })
          : Promise.resolve(null),
        edpEnabled
          ? idpRepo.listCoursesAndEnrollmentsForUser(session, {
              employeeId: detail.employee.id,
            })
          : Promise.resolve(null),
        edpEnabled
          ? idpRepo.listTrainingSessionsForUser(session, {
              employeeId: detail.employee.id,
            })
          : Promise.resolve(null),
        edpEnabled
          ? idpRepo.listOnboardingChecklistsForUser(session, {
              employeeId: detail.employee.id,
            })
          : Promise.resolve([]),
        edpEnabled
          ? talentRepo.getCareerPathForUser(session, detail.employee.id)
          : Promise.resolve(null),
        dataRepo.listProfileChangeRequestsForUser(session, {
          employeeId: detail.employee.id,
        }),
        activeAnnouncementsPromise,
      ])
    : [null, null, [], null, null, null, [], null, [], await activeAnnouncementsPromise];

  const actionableAssessments = edpEnabled
    ? getActionableSelfAssessments(myAssessments)
    : [];
  const firstActionableAssessment = actionableAssessments[0] ?? null;

  const rawTab = params.tab;
  const initialTab: MyProfileTabKey =
    rawTab === "ops" || rawTab === "edp" || rawTab === "profile" || rawTab === "fee"
      ? rawTab
      : "fee";
  const opsAlertCount = personalOpsStats?.byCaddie[0]?.alerts?.length ?? 0;
  const edpOverdueCount = myIdpHub?.summary?.overdueCount ?? 0;
  const edpBadgeCount = actionableAssessments.length + edpOverdueCount;
  const shortHeaderName = detail
    ? detail.employee.fullName.split(" ").slice(-2).join(" ")
    : "";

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
                {detail
                  ? `CD ${detail.employee.cdCode || detail.employee.employeeCode} · ${shortHeaderName}`
                  : "Hồ sơ Cá nhân"}
              </p>
              <p className="text-[11px] text-[#54665f] truncate">
                Dragon Golf Links
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {firstActionableAssessment && (
              <Link
                href={`/my-profile/assessments/${firstActionableAssessment.assignment.id}`}
                className="hidden sm:inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg bg-amber-500 text-white hover:bg-amber-600 shadow-2xs transition"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Tự đánh giá</span>
              </Link>
            )}
            {canAccessAdminPortal(session) && (
              <Link
                href="/admin"
                className="text-xs font-semibold px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#0f4c3a] text-white hover:bg-[#145a44] whitespace-nowrap"
              >
                Quản trị
              </Link>
            )}
            <NotificationBell surface="light" placement="right" />
            <ChangePasswordTriggerButton />
            <LogoutButton hideLabelOnMobile />
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-3.5 sm:px-6 pt-4 sm:pt-6 pb-24 lg:pb-10 space-y-4 sm:space-y-5">
        {params.denied && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
            Tài khoản của bạn không có quyền truy cập vào khu vực Quản trị. Hệ thống chỉ cho phép xem hồ sơ và thống kê của chính mình.
          </div>
        )}

        {!detail ? (
          <div className="bg-white rounded-2xl border border-[#e3e8e2] p-8 text-center">
            <p className="font-semibold text-[#13221d]">
              Tài khoản {session.email} ({ROLE_META[session.primaryRole].label}) chưa liên kết với một hồ sơ nhân viên CD cụ thể.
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
            {/* Profile Hero Card — Mã số CD nổi bật ĐẦU TIÊN trước Họ tên */}
            <div className="relative overflow-hidden bg-gradient-to-r from-[#092c22] via-[#0f4c3a] to-[#145a44] text-white rounded-2xl p-5 sm:p-6 shadow-sm">
              <img
                src="/images/dragon-golf-course.jpg"
                alt=""
                aria-hidden="true"
                className="absolute inset-0 w-full h-full object-cover object-center opacity-25 pointer-events-none"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#07241c]/92 via-[#0f4c3a]/85 to-[#145a44]/80 pointer-events-none" />
              <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start sm:items-center gap-3.5 sm:gap-4">
                  {detail.employee.avatarUrl ? (
                    <img
                      src={detail.employee.avatarUrl}
                      alt={detail.employee.fullName}
                      className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-cover border border-white/25 shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white/15 border border-white/25 text-[#e7cf96] flex items-center justify-center font-bold text-lg sm:text-xl shrink-0">
                      {getInitials(detail.employee.fullName)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs text-emerald-100/90 font-medium mb-1">
                      {getVietnamGreeting()} · Hôm nay {formatDateVi(todayIso)}
                    </p>
                    <div className="flex items-center gap-2 flex-wrap">
                      <CdCodeBadge
                        code={detail.employee.cdCode}
                        fallbackLabel={detail.employee.employeeCode}
                        size="lg"
                        variant="gold"
                      />
                      {detail.employee.caddieGrade && (
                        <span className="text-xs font-bold bg-white/15 text-[#f6e2b3] border border-white/20 px-2.5 py-1 rounded-lg">
                          Hạng {detail.employee.caddieGrade}
                        </span>
                      )}
                      <span className="text-xs bg-white/10 text-emerald-100 px-2 py-1 rounded-lg">
                        {detail.employee.contractType === "full_time"
                          ? "Full-time"
                          : "Part-time"}
                      </span>
                    </div>
                    <h1 className="text-xl sm:text-2xl font-bold mt-2">
                      {detail.employee.fullName}
                    </h1>
                    <p className="text-xs sm:text-sm text-emerald-100/85 mt-0.5">
                      {detail.employee.positionName} ·{" "}
                      {detail.employee.teamName || "Chưa gán tổ"} ·{" "}
                      {formatExperienceLabel(detail.employee.experienceYears)}
                    </p>
                  </div>
                </div>

                {edpEnabled ? (
                  <div className="bg-white/10 border border-white/20 rounded-xl px-4 py-3 text-left sm:text-right shrink-0">
                    <p className="text-[11px] uppercase tracking-wider text-emerald-100/80">
                      Điểm EDP công bố gần nhất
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
                ) : (
                  <div className="bg-white/10 border border-white/20 rounded-xl px-4 py-3 text-left sm:text-right shrink-0">
                    <p className="text-[11px] uppercase tracking-wider text-emerald-100/80">
                      Kỳ fee hiện tại
                    </p>
                    <p className="text-sm sm:text-base font-bold font-mono text-[#e7cf96] mt-1">
                      {feePeriod.rangeLabel}
                    </p>
                    <p className="text-[11px] text-emerald-100/80 mt-0.5">
                      {feePeriod.periodLabel}
                    </p>
                  </div>
                )}
              </div>
            </div>

            <MyProfileTabsShell
              initialTab={initialTab}
              edpEnabled={edpEnabled}
              opsAlertCount={opsAlertCount}
              edpBadgeCount={edpBadgeCount}
              feeContent={
                <>
                  <BulletinBanner announcements={activeAnnouncements} />

                  {edpEnabled && actionableAssessments.length > 0 && (
                    <SelfAssessmentBanner items={myAssessments} />
                  )}

                  {personalFeeOverview && (
                    <MyFeeSigningPanel
                      initialOverview={personalFeeOverview}
                      employeeId={detail.employee.id}
                      currentUserId={session.id}
                      cdCode={detail.employee.cdCode}
                      fullName={detail.employee.fullName}
                      canSignSelf={canSignSelfFee(session)}
                      isSecretary={session.primaryRole === "department_secretary"}
                      todayIso={todayIso}
                      minDateIso={minSelfFeeDate}
                    />
                  )}
                </>
              }
              opsContent={
                personalOpsStats ? (
                  <EmployeeOpsPanel
                    employeeId={detail.employee.id}
                    cdCode={detail.employee.cdCode}
                    initialStats={personalOpsStats}
                    initialMonth={currentMonth}
                    canRecord={false}
                    section="all"
                  />
                ) : (
                  <div className="bg-white rounded-2xl border border-[#e3e8e2] p-6 text-center text-xs text-[#54665f]">
                    Chưa có dữ liệu Phạt · Xin nghỉ · Đổi ca trong tháng này.
                  </div>
                )
              }
              edpContent={
                edpEnabled ? (
                  <div className="space-y-4 sm:space-y-5">
                    {actionableAssessments.length > 0 && (
                      <SelfAssessmentBanner items={myAssessments} />
                    )}

                    {myAssessments.length > 0 ? (
                      <section className="space-y-2.5">
                        <div className="flex items-center gap-2">
                          <ClipboardCheck className="w-4 h-4 text-[#0f4c3a]" />
                          <h2 className="text-base font-bold text-[#13221d]">
                            Đánh giá Năng lực Định kỳ
                          </h2>
                        </div>
                        <div className="grid sm:grid-cols-2 gap-3">
                          {myAssessments.map(({ cycle, assignment }) => {
                            const isPublished =
                              cycle.status === "published" ||
                              cycle.status === "locked";
                            const needsSelfAction = [
                              "not_started",
                              "self_in_progress",
                              "revision_requested",
                            ].includes(assignment.status);
                            return (
                              <div
                                key={assignment.id}
                                className="bg-white rounded-2xl border border-[#e3e8e2] p-4 shadow-2xs flex flex-col justify-between gap-3"
                              >
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-[#f3f9f6] text-[#0f4c3a]">
                                      {cycle.code}
                                    </span>
                                    <span className="text-[11px] font-semibold text-[#54665f]">
                                      {formatDateVi(cycle.startDate)} →{" "}
                                      {formatDateVi(cycle.endDate)}
                                    </span>
                                  </div>
                                  <p className="text-sm font-bold text-[#13221d]">
                                    {cycle.name}
                                  </p>
                                  <p className="text-xs text-[#54665f]">
                                    Tự chấm:{" "}
                                    <strong className="font-mono text-[#13221d]">
                                      {assignment.selfTotalScore?.toFixed(2) ??
                                        "Chưa nộp"}
                                    </strong>
                                    {isPublished && (
                                      <>
                                        {" "}
                                        · Kết quả chính thức:{" "}
                                        <strong className="font-mono text-[#0f4c3a]">
                                          {assignment.finalTotalScore?.toFixed(
                                            2
                                          ) ?? "—"}{" "}
                                          / 5.00
                                        </strong>
                                      </>
                                    )}
                                  </p>
                                </div>
                                <Link
                                  href={`/my-profile/assessments/${assignment.id}`}
                                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] transition"
                                >
                                  <ClipboardCheck className="w-4 h-4" />
                                  {needsSelfAction
                                    ? "Thực hiện Tự đánh giá"
                                    : isPublished
                                      ? "Xem & Xác nhận Kết quả"
                                      : "Xem phiếu đánh giá"}
                                </Link>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    ) : (
                      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-6 text-center text-xs text-[#54665f]">
                        Hiện chưa có kỳ đánh giá năng lực nào dành cho bạn.
                      </div>
                    )}

                    {careerPath && <CareerPathCard profile={careerPath} />}

                    {myIdpHub && (
                      <MyIdpPanel
                        initialGoals={myIdpHub.goals}
                        enrollments={myCourses?.enrollments ?? []}
                        trainingReports={myTraining?.reports ?? []}
                        onboarding={myOnboarding[0] ?? null}
                      />
                    )}
                  </div>
                ) : undefined
              }
              profileContent={
                <div className="space-y-4 sm:space-y-5">
                  <div
                    className={`grid gap-4 sm:gap-5 ${
                      edpEnabled ? "md:grid-cols-3" : "md:grid-cols-2"
                    }`}
                  >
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
                            {formatDateVi(
                              detail.employee.privateDetails?.dateOfBirth
                            )}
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
                        <p className="text-[11px] text-[#54665f] mb-1.5">
                          Ngoại ngữ
                        </p>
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
                        <p className="text-[11px] text-[#54665f] mb-1.5">
                          Thẻ tính cách
                        </p>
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
                        <p className="text-[11px] text-[#54665f] mb-1.5">
                          Chứng chỉ / Đào tạo
                        </p>
                        <ul className="text-xs text-[#13221d] space-y-1">
                          {detail.employee.certificatesSummary.map((c) => (
                            <li key={c}>• {c}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {edpEnabled && (
                      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-5 space-y-3">
                        <h2 className="text-sm font-bold text-[#13221d] flex items-center gap-2">
                          <UserCheck className="w-4 h-4 text-[#0f4c3a]" />
                          Lộ trình Phát triển
                        </h2>
                        <div className="space-y-2 text-xs text-[#54665f]">
                          <div className="p-2.5 rounded-xl bg-[#f7f8f5] border border-[#e3e8e2]">
                            <p className="font-semibold text-[#13221d]">
                              Chuỗi thăng tiến chuẩn bộ phận CD
                            </p>
                            <p className="mt-0.5">
                              Hạng C → Hạng B → Hạng A → Assistant → Trainer → Tổ trưởng →{" "}
                              <strong>Caddie Master</strong>.
                            </p>
                          </div>
                          <div className="p-2.5 rounded-xl bg-[#f7f8f5] border border-[#e3e8e2]">
                            <p className="font-semibold text-[#13221d]">
                              Tự đánh giá &amp; IDP
                            </p>
                            <p className="mt-0.5">
                              Tự đánh giá định kỳ 6 tháng, đối chiếu chuyên cần &amp; kỷ luật và theo dõi kế hoạch phát triển cá nhân.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <MyProfileSelfEditCard
                    initialRequests={profileRequests}
                    currentValues={{
                      phone: detail.employee.privateDetails?.phone ?? null,
                      personalEmail:
                        detail.employee.privateDetails?.personalEmail ?? null,
                      address: detail.employee.privateDetails?.address ?? null,
                      emergencyContactName:
                        detail.employee.privateDetails?.emergencyContactName ??
                        null,
                      emergencyContactPhone:
                        detail.employee.privateDetails?.emergencyContactPhone ??
                        null,
                      educationLevel: detail.employee.educationLevel ?? null,
                      personalityTags: detail.employee.personalityTags ?? [],
                    }}
                  />

                  <div className="bg-white rounded-2xl border border-[#e3e8e2] p-5 sm:p-6">
                    <h2 className="text-sm font-bold text-[#13221d] flex items-center gap-2 mb-4">
                      <Clock className="w-4 h-4 text-[#0f4c3a]" />
                      Quá trình công tác (Lịch sử lưu trữ vĩnh viễn)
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

                  {/* Account Quick Actions on mobile */}
                  <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 flex flex-wrap items-center justify-between gap-2">
                    <ChangePasswordTriggerButton
                      label="Đổi mật khẩu"
                      className="min-h-[42px] inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-xl border border-[#cfe5d8] bg-[#f4f8f5] text-[#0f4c3a] hover:bg-[#e7f3ee] cursor-pointer"
                    />
                    <div className="border border-red-200 rounded-xl bg-red-50/60 px-1 py-0.5">
                      <LogoutButton />
                    </div>
                  </div>
                </div>
              }
            />
          </>
        )}
      </main>
    </div>
  );
}
