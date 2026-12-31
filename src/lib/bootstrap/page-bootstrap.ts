import { getAnnouncementRepository } from "@/lib/announcements/provider";
import {
  listCyclesForUser,
  listFrameworksForUser,
  listMyAssessmentsForUser,
} from "@/lib/assessments/repository";
import {
  getEmployeeDetailForUser,
  getOpsStatisticsForUser,
  getOrgMetadata,
  listEmployeesForUser,
  listPenaltiesForUser,
  listProfileChangeRequestsForUser,
  runWithDbSnapshot,
} from "@/lib/data/repository";
import type {
  EmployeeDetailResult,
  PenaltyListResult,
} from "@/lib/data/repository-types";
import type { SupabaseClientFactory } from "@/lib/data/supabase-repository";
import { loadSnapshotFromSupabase } from "@/lib/data/supabase-snapshot";
import { isEdpModulesEnabled } from "@/lib/feature-flags";
import {
  getFeePeriodByKey,
  getTodayIsoVietnam,
  resolveDefaultFeeSelectedDate,
} from "@/lib/fees/period";
import { queryPersonalFeeRank } from "@/lib/fees/personal-rank";
import { getFeePeriodOverviewForUser } from "@/lib/fees/repository";
import type {
  CoursesAndEnrollmentsResult,
  IdpHubResult,
  TrainingSessionsResult,
} from "@/lib/idp/interface";
import {
  listCoursesAndEnrollmentsForUser,
  listIdpHubForUser,
  listOnboardingChecklistsForUser,
  listTrainingSessionsForUser,
} from "@/lib/idp/repository";
import { canReadOpsForEmployee } from "@/lib/rbac/permissions";
import { isPostgresConfigured } from "@/lib/postgres/config";
import { getPostgresQueryClient } from "@/lib/postgres/query-client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { SupabaseLikeClient } from "@/lib/supabase/query-client";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  NineBoxOverviewResult,
  SuccessionOverviewResult,
} from "@/lib/talent/interface";
import {
  getCareerPathForUser,
  getNineBoxOverviewForUser,
  getSuccessionOverviewForUser,
} from "@/lib/talent/repository";
import { getCurrentMonthKey, getMonthDateRange } from "@/lib/utils";
import type {
  AssessmentAssignmentListItem,
  AssessmentCycle,
  AssessmentCycleView,
  BulletinAnnouncement,
  CareerPathProfile,
  CompetencyFramework,
  EmployeeViewModel,
  FeePeriodOverview,
  OnboardingEmployeeSummary,
  OpsStatisticsResult,
  Position,
  ProfileChangeRequestView,
  SessionUser,
  Team,
} from "@/types/domain";

export interface BootstrapRuntimeOptions {
  customClientFactory?: SupabaseClientFactory;
  edpEnabled?: boolean;
  currentMonth?: string;
  feePeriodCode?: string;
}

async function resolveBootstrapSupabaseClient(
  customClientFactory?: SupabaseClientFactory
): Promise<SupabaseLikeClient | null> {
  if (customClientFactory) {
    return customClientFactory();
  }
  if (isPostgresConfigured()) {
    return getPostgresQueryClient();
  }
  if (!isSupabaseConfigured()) {
    return null;
  }
  const client =
    ((await createSupabaseServerClient()) as unknown as SupabaseLikeClient | null) ??
    null;
  if (!client) {
    throw new Error(
      "Chưa xác thực phiên Supabase hoặc thiếu cấu hình kết nối."
    );
  }
  return client;
}

// =============================================================================
// 1. /my-profile — 1-snapshot bootstrap (~16–25 subrequests thay vì ~115–120)
// =============================================================================

export interface MyProfilePageBootstrapData {
  detail: EmployeeDetailResult | null;
  personalOpsStats: OpsStatisticsResult | null;
  personalFeeOverview: FeePeriodOverview | null;
  myAssessments: Array<{
    cycle: AssessmentCycle;
    assignment: AssessmentAssignmentListItem;
  }>;
  myIdpHub: IdpHubResult | null;
  myCourses: CoursesAndEnrollmentsResult | null;
  myTraining: TrainingSessionsResult | null;
  myOnboarding: OnboardingEmployeeSummary[];
  careerPath: CareerPathProfile | null;
  profileRequests: ProfileChangeRequestView[];
  activeAnnouncements: BulletinAnnouncement[];
  edpEnabled: boolean;
  currentMonth: string;
}

function computeMyProfileFromCurrentDb(
  session: SessionUser,
  empId: string,
  edpEnabled: boolean,
  currentMonth: string,
  feePeriodCode?: string
): Omit<
  MyProfilePageBootstrapData,
  "activeAnnouncements" | "edpEnabled" | "currentMonth"
> {
  const detail = getEmployeeDetailForUser(session, empId);
  if (!detail) {
    return {
      detail: null,
      personalOpsStats: null,
      personalFeeOverview: null,
      myAssessments: [],
      myIdpHub: null,
      myCourses: null,
      myTraining: null,
      myOnboarding: [],
      careerPath: null,
      profileRequests: [],
    };
  }
  const targetId = detail.employee.id;
  return {
    detail,
    personalOpsStats: getOpsStatisticsForUser(session, {
      month: currentMonth,
      employeeId: targetId,
    }),
    personalFeeOverview: getFeePeriodOverviewForUser(session, {
      periodCode: feePeriodCode,
      employeeId: targetId,
      selectedDate: resolveDefaultFeeSelectedDate(
        getFeePeriodByKey(feePeriodCode),
        getTodayIsoVietnam()
      ),
    }),
    myAssessments: edpEnabled ? listMyAssessmentsForUser(session) : [],
    myIdpHub: edpEnabled
      ? listIdpHubForUser(session, { employeeId: targetId })
      : null,
    myCourses: edpEnabled
      ? listCoursesAndEnrollmentsForUser(session, { employeeId: targetId })
      : null,
    myTraining: edpEnabled
      ? listTrainingSessionsForUser(session, { employeeId: targetId })
      : null,
    myOnboarding: edpEnabled
      ? listOnboardingChecklistsForUser(session, { employeeId: targetId })
      : [],
    careerPath: edpEnabled ? getCareerPathForUser(session, targetId) : null,
    profileRequests: listProfileChangeRequestsForUser(session, {
      employeeId: targetId,
    }),
  };
}

export async function loadMyProfilePageBootstrap(
  session: SessionUser,
  options?: BootstrapRuntimeOptions & {
    announcementsLoader?: () => Promise<BulletinAnnouncement[]>;
  }
): Promise<MyProfilePageBootstrapData> {
  const edpEnabled = options?.edpEnabled ?? isEdpModulesEnabled();
  const currentMonth = options?.currentMonth ?? getCurrentMonthKey();
  const loadAnnouncements =
    options?.announcementsLoader ??
    (() => getAnnouncementRepository().listActiveAnnouncements());

  if (!session.employeeId) {
    const activeAnnouncements = await loadAnnouncements();
    return {
      detail: null,
      personalOpsStats: null,
      personalFeeOverview: null,
      myAssessments: [],
      myIdpHub: null,
      myCourses: null,
      myTraining: null,
      myOnboarding: [],
      careerPath: null,
      profileRequests: [],
      activeAnnouncements,
      edpEnabled,
      currentMonth,
    };
  }

  const empId = session.employeeId;
  const client = await resolveBootstrapSupabaseClient(
    options?.customClientFactory
  );
  if (!client) {
    const activeAnnouncements = await loadAnnouncements();
    return {
      ...computeMyProfileFromCurrentDb(
        session,
        empId,
        edpEnabled,
        currentMonth,
        options?.feePeriodCode
      ),
      activeAnnouncements,
      edpEnabled,
      currentMonth,
    };
  }

  const resolvedFeePeriod = getFeePeriodByKey(options?.feePeriodCode);
  const rankMode = isPostgresConfigured() ? "postgres" : "supabase";
  const [snapshot, activeAnnouncements, myFeeRank] = await Promise.all([
    loadSnapshotFromSupabase(client, {
      org: true,
      skipDepartments: true,
      employees: true,
      privateDetails: true,
      privateDetailsEmployeeId: empId,
      reportingLines: true,
      history: true,
      historyEmployeeId: empId,
      ops: true,
      opsFilter: {
        employeeId: empId,
      },
      users: true,
      userRolesOnly: true,
      fees: true,
      feeFilter: {
        startDate: resolvedFeePeriod.startDate,
        endDate: resolvedFeePeriod.endDate,
        periodCode: resolvedFeePeriod.periodCode,
        employeeId: empId,
      },
      profileChangeRequests: true,
      profileChangeRequestsEmployeeId: empId,
      assessmentsLight: edpEnabled,
      assessmentsEmployeeId: edpEnabled ? empId : undefined,
      idp: edpEnabled,
    }),
    loadAnnouncements(),
    options?.customClientFactory
      ? Promise.resolve(null)
      : queryPersonalFeeRank(
          rankMode,
          resolvedFeePeriod.startDate,
          resolvedFeePeriod.endDate,
          empId
        ),
  ]);

  const data = runWithDbSnapshot(snapshot, () =>
    computeMyProfileFromCurrentDb(
      session,
      empId,
      edpEnabled,
      currentMonth,
      resolvedFeePeriod.periodCode
    )
  );
  if (data.personalFeeOverview) {
    data.personalFeeOverview.myFeeRank = myFeeRank;
  }

  return {
    ...data,
    activeAnnouncements,
    edpEnabled,
    currentMonth,
  };
}

// =============================================================================
// 2. /admin/idp — 1-snapshot bootstrap (~16 subrequests thay vì ~99+)
// =============================================================================

export interface AdminIdpPageBootstrapData {
  idpHub: IdpHubResult;
  coursesData: CoursesAndEnrollmentsResult;
  trainingSessions: TrainingSessionsResult;
  onboarding: OnboardingEmployeeSummary[];
  employees: EmployeeViewModel[];
  teams: Team[];
  cycles: AssessmentCycleView[];
  frameworks: CompetencyFramework[];
}

function computeAdminIdpFromCurrentDb(
  session: SessionUser
): AdminIdpPageBootstrapData {
  const { teams } = getOrgMetadata();
  return {
    idpHub: listIdpHubForUser(session),
    coursesData: listCoursesAndEnrollmentsForUser(session),
    trainingSessions: listTrainingSessionsForUser(session),
    onboarding: listOnboardingChecklistsForUser(session),
    employees: listEmployeesForUser(session, { onlyCaddies: true }),
    teams,
    cycles: listCyclesForUser(session),
    frameworks: listFrameworksForUser(session),
  };
}

export async function loadAdminIdpPageBootstrap(
  session: SessionUser,
  options?: BootstrapRuntimeOptions
): Promise<AdminIdpPageBootstrapData> {
  const client = await resolveBootstrapSupabaseClient(
    options?.customClientFactory
  );
  if (!client) {
    return computeAdminIdpFromCurrentDb(session);
  }

  const snapshot = await loadSnapshotFromSupabase(client, {
    org: true,
    skipDepartments: true,
    employees: true,
    idp: true,
    frameworksOnly: true,
    assessmentsLight: true,
  });

  return runWithDbSnapshot(snapshot, () =>
    computeAdminIdpFromCurrentDb(session)
  );
}

// =============================================================================
// 3. /admin/employees/[id] — 1-snapshot bootstrap (~16 subrequests thay vì ~66+)
// =============================================================================

export interface AdminEmployeeDetailPageBootstrapData {
  detail: EmployeeDetailResult | null;
  teams: Team[];
  positions: Position[];
  initialOpsStats: OpsStatisticsResult | null;
  careerPath: CareerPathProfile | null;
  trainingData: TrainingSessionsResult | null;
  edpEnabled: boolean;
  currentMonth: string;
}

function computeAdminEmployeeDetailFromCurrentDb(
  session: SessionUser,
  employeeId: string,
  edpEnabled: boolean,
  currentMonth: string
): AdminEmployeeDetailPageBootstrapData {
  const { teams, positions } = getOrgMetadata();
  const detail = getEmployeeDetailForUser(session, employeeId);
  if (!detail) {
    return {
      detail: null,
      teams,
      positions,
      initialOpsStats: null,
      careerPath: null,
      trainingData: null,
      edpEnabled,
      currentMonth,
    };
  }
  const targetId = detail.employee.id;
  return {
    detail,
    teams,
    positions,
    initialOpsStats: canReadOpsForEmployee(session, detail.employee)
      ? getOpsStatisticsForUser(session, {
          month: currentMonth,
          employeeId: targetId,
        })
      : null,
    careerPath: edpEnabled ? getCareerPathForUser(session, targetId) : null,
    trainingData: edpEnabled
      ? listTrainingSessionsForUser(session, { employeeId: targetId })
      : null,
    edpEnabled,
    currentMonth,
  };
}

export async function loadAdminEmployeeDetailPageBootstrap(
  session: SessionUser,
  employeeId: string,
  options?: BootstrapRuntimeOptions
): Promise<AdminEmployeeDetailPageBootstrapData> {
  const edpEnabled = options?.edpEnabled ?? isEdpModulesEnabled();
  const currentMonth = options?.currentMonth ?? getCurrentMonthKey();
  const client = await resolveBootstrapSupabaseClient(
    options?.customClientFactory
  );
  if (!client) {
    return computeAdminEmployeeDetailFromCurrentDb(
      session,
      employeeId,
      edpEnabled,
      currentMonth
    );
  }

  const snapshot = await loadSnapshotFromSupabase(client, {
    org: true,
    skipDepartments: true,
    employees: true,
    privateDetails: true,
    privateDetailsEmployeeId: employeeId,
    reportingLines: true,
    history: true,
    historyEmployeeId: employeeId,
    users: true,
    ops: true,
    opsFilter: {
      employeeId,
    },
    assessmentsLight: edpEnabled,
    assessmentsEmployeeId: edpEnabled ? employeeId : undefined,
    idpTrainingAndCoursesOnly: edpEnabled,
    idpEmployeeId: edpEnabled ? employeeId : undefined,
  });

  return runWithDbSnapshot(snapshot, () =>
    computeAdminEmployeeDetailFromCurrentDb(
      session,
      employeeId,
      edpEnabled,
      currentMonth
    )
  );
}

// =============================================================================
// 4. /admin/talent — 1-snapshot bootstrap (~9 subrequests thay vì ~43)
// =============================================================================

export interface AdminTalentPageBootstrapData {
  nineBox: NineBoxOverviewResult;
  succession: SuccessionOverviewResult;
  teams: Team[];
}

function computeAdminTalentFromCurrentDb(
  session: SessionUser
): AdminTalentPageBootstrapData {
  const { teams } = getOrgMetadata();
  return {
    nineBox: getNineBoxOverviewForUser(session),
    succession: getSuccessionOverviewForUser(session),
    teams,
  };
}

export async function loadAdminTalentPageBootstrap(
  session: SessionUser,
  options?: BootstrapRuntimeOptions
): Promise<AdminTalentPageBootstrapData> {
  const client = await resolveBootstrapSupabaseClient(
    options?.customClientFactory
  );
  if (!client) {
    return computeAdminTalentFromCurrentDb(session);
  }

  const snapshot = await loadSnapshotFromSupabase(client, {
    org: true,
    skipDepartments: true,
    employees: true,
    assessmentsLight: true,
    talent: true,
  });

  return runWithDbSnapshot(snapshot, () =>
    computeAdminTalentFromCurrentDb(session)
  );
}

// =============================================================================
// 5. /admin/ops — 1-snapshot bootstrap (~6 subrequests thay vì ~23)
// =============================================================================

export interface AdminOpsPageBootstrapData {
  initialStats: OpsStatisticsResult;
  initialPenaltyList: PenaltyListResult;
  caddies: EmployeeViewModel[];
  teams: Team[];
  currentMonth: string;
}

function computeAdminOpsFromCurrentDb(
  session: SessionUser,
  currentMonth: string
): AdminOpsPageBootstrapData {
  const { teams } = getOrgMetadata();
  return {
    initialStats: getOpsStatisticsForUser(session, { month: currentMonth }),
    initialPenaltyList: listPenaltiesForUser(session),
    caddies: listEmployeesForUser(session, { onlyCaddies: true }),
    teams,
    currentMonth,
  };
}

export async function loadAdminOpsPageBootstrap(
  session: SessionUser,
  options?: BootstrapRuntimeOptions
): Promise<AdminOpsPageBootstrapData> {
  const currentMonth = options?.currentMonth ?? getCurrentMonthKey();
  const client = await resolveBootstrapSupabaseClient(
    options?.customClientFactory
  );
  if (!client) {
    return computeAdminOpsFromCurrentDb(session, currentMonth);
  }

  const { fromDate, toDate } = getMonthDateRange(currentMonth);
  const snapshot = await loadSnapshotFromSupabase(client, {
    org: true,
    skipDepartments: true,
    employees: true,
    ops: true,
    opsFilter: {
      onlyActivePenalties: true,
      attendanceStartDate: fromDate,
      attendanceEndDate: toDate,
      excludeVoidedAttendance: true,
    },
  });

  return runWithDbSnapshot(snapshot, () =>
    computeAdminOpsFromCurrentDb(session, currentMonth)
  );
}
