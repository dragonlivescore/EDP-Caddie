import type {
  AssessmentAssignment,
  AssessmentCycle,
  AssessmentResponse,
  CompetencyFramework,
  CourseEnrollment,
  Employee,
  IdpGoal,
  IdpPlan,
  IdpProgressLog,
  OnboardingChecklistItem,
  Team,
  TrainingCourse,
} from "@/types/domain";

export interface Phase4SeedBundle {
  idpPlans: IdpPlan[];
  idpGoals: IdpGoal[];
  idpProgressLogs: IdpProgressLog[];
  trainingCourses: TrainingCourse[];
  courseEnrollments: CourseEnrollment[];
  onboardingChecklists: OnboardingChecklistItem[];
}

export function createInitialPhase4Data(params: {
  employees: Employee[];
  teams: Team[];
  cycles: AssessmentCycle[];
  assignments: AssessmentAssignment[];
  responses: AssessmentResponse[];
  frameworks: CompetencyFramework[];
}): Phase4SeedBundle {
  const now = "2026-12-02T03:00:00.000Z";

  const trainingCourses: TrainingCourse[] = [
    {
      id: "crs-m1-orient",
      code: "CRS-M1-ORIENT",
      title: "Hội nhập văn hóa & Nội quy sân Dragon Golf Links",
      description:
        "Quy định tác phong, đồng phục, thẻ tên, quy trình đón khách và giao tiếp chuẩn tại sân.",
      competencyGroupCode: "C",
      linkedMilestone: "M1_ORIENTATION",
      durationHours: 4,
      passScore: 75,
      isMandatoryOnboarding: true,
      isActive: true,
      createdBy: "usr-trainer",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "crs-m2-golf",
      code: "CRS-M2-GOLF",
      title: "Luật Golf căn bản & Đọc line green chuyên sâu",
      description:
        "Nắm vững luật golf R&A/USGA, đọc độ dốc green và tư vấn chọn gậy theo khoảng cách.",
      competencyGroupCode: "A",
      linkedMilestone: "M2_GOLF_BASICS",
      durationHours: 8,
      passScore: 75,
      isMandatoryOnboarding: true,
      isActive: true,
      createdBy: "usr-trainer",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "crs-m3-cart",
      code: "CRS-M3-CART",
      title: "An toàn xe điện & Bảo quản bộ gậy chuẩn Tour",
      description:
        "Kỹ năng vận hành xe điện trên địa hình dốc, quy trình vệ sinh và bảo quản gậy khách.",
      competencyGroupCode: "A",
      linkedMilestone: "M3_CART_SAFETY",
      durationHours: 4,
      passScore: 80,
      isMandatoryOnboarding: true,
      isActive: true,
      createdBy: "usr-trainer",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "crs-m4-field",
      code: "CRS-M4-FIELD",
      title: "Thực địa 18 hố & Xử lý tình huống pace of play",
      description:
        "Thực hành kèm cặp 18 hố thực tế, kiểm soát tốc độ chơi và xử lý tình huống phát sinh.",
      competencyGroupCode: "B",
      linkedMilestone: "M4_FIELD_PRACTICE",
      durationHours: 12,
      passScore: 75,
      isMandatoryOnboarding: true,
      isActive: true,
      createdBy: "usr-trainer",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "crs-a-vip",
      code: "CRS-A-VIP",
      title: "Giao tiếp tiếng Anh & Phục vụ đoàn khách VIP",
      description:
        "Mẫu câu giao tiếp chuyên ngành golf bằng tiếng Anh/Hàn và nghi thức phục vụ VIP.",
      competencyGroupCode: "B",
      linkedMilestone: null,
      durationHours: 6,
      passScore: 75,
      isMandatoryOnboarding: false,
      isActive: true,
      createdBy: "usr-trainer",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "crs-e-coach",
      code: "CRS-E-COACH",
      title: "Kỹ năng huấn luyện kèm cặp & Điều phối hiện trường",
      description:
        "Dành cho Trainer/Assistant: hướng dẫn CD mới và điều phối nhóm ca cao điểm.",
      competencyGroupCode: "E",
      linkedMilestone: null,
      durationHours: 6,
      passScore: 80,
      isMandatoryOnboarding: false,
      isActive: true,
      createdBy: "usr-master",
      createdAt: now,
      updatedAt: now,
    },
  ];

  const courseEnrollments: CourseEnrollment[] = [
    {
      id: "enr-cd01-golf",
      courseId: "crs-m2-golf",
      employeeId: "emp-cd-01",
      status: "completed",
      preTestScore: 62,
      postTestScore: 88,
      completedAt: "2026-11-20T09:00:00.000Z",
      instructorUserId: "usr-trainer",
      instructorName: "Vũ Quang Hải (Trainer)",
      notes: "Tiến bộ rõ rệt phần đọc line green và chọn gậy.",
      createdAt: "2026-11-10T03:00:00.000Z",
      updatedAt: "2026-11-20T09:00:00.000Z",
    },
    {
      id: "enr-cd01-vip",
      courseId: "crs-a-vip",
      employeeId: "emp-cd-01",
      status: "completed",
      preTestScore: 58,
      postTestScore: 84,
      completedAt: "2026-11-28T09:00:00.000Z",
      instructorUserId: "usr-trainer",
      instructorName: "Vũ Quang Hải (Trainer)",
      notes: "Giao tiếp tự tin với nhóm khách quốc tế.",
      createdAt: "2026-11-21T03:00:00.000Z",
      updatedAt: "2026-11-28T09:00:00.000Z",
    },
    {
      id: "enr-cd02-cart",
      courseId: "crs-m3-cart",
      employeeId: "emp-cd-02",
      status: "completed",
      preTestScore: 65,
      postTestScore: 90,
      completedAt: "2026-11-25T09:00:00.000Z",
      instructorUserId: "usr-trainer",
      instructorName: "Vũ Quang Hải (Trainer)",
      notes: "Hoàn thành kiểm tra an toàn xe điện đạt chuẩn.",
      createdAt: "2026-11-18T03:00:00.000Z",
      updatedAt: "2026-11-25T09:00:00.000Z",
    },
    {
      id: "enr-cd03-field",
      courseId: "crs-m4-field",
      employeeId: "emp-cd-03",
      status: "in_progress",
      preTestScore: 55,
      postTestScore: null,
      completedAt: null,
      instructorUserId: "usr-trainer",
      instructorName: "Vũ Quang Hải (Trainer)",
      notes: "Đang hoàn thiện vòng thực địa thứ 2.",
      createdAt: "2026-12-01T03:00:00.000Z",
      updatedAt: "2026-12-01T03:00:00.000Z",
    },
  ];

  const publishedCycle =
    params.cycles.find((c) => c.status === "published" || c.status === "locked") ??
    params.cycles[0] ??
    null;

  const fw = params.frameworks[0];
  const allCriteria = fw ? fw.groups.flatMap((g) => g.criteria) : [];
  const critA2 = allCriteria.find((c) => c.code === "A2") ?? allCriteria[0];
  const critB1 = allCriteria.find((c) => c.code === "B1") ?? allCriteria[1];
  const critC2 = allCriteria.find((c) => c.code === "C2") ?? allCriteria[2];

  const idpPlans: IdpPlan[] = [
    {
      id: "idp-plan-cd01",
      employeeId: "emp-cd-01",
      sourceCycleId: publishedCycle?.id ?? null,
      title: "Kế hoạch phát triển năng lực CD 01 — Quý IV/2026",
      status: "active",
      thresholdScore: 2.5,
      createdBy: "usr-master",
      approvedBy: "usr-master",
      approvedAt: "2026-11-18T04:00:00.000Z",
      createdAt: "2026-11-18T03:00:00.000Z",
      updatedAt: now,
    },
    {
      id: "idp-plan-cd02",
      employeeId: "emp-cd-02",
      sourceCycleId: publishedCycle?.id ?? null,
      title: "Kế hoạch phát triển năng lực CD 02 — Quý IV/2026",
      status: "active",
      thresholdScore: 2.5,
      createdBy: "usr-master",
      approvedBy: "usr-gom",
      approvedAt: "2026-11-19T04:00:00.000Z",
      createdAt: "2026-11-19T03:00:00.000Z",
      updatedAt: now,
    },
    {
      id: "idp-plan-cd03",
      employeeId: "emp-cd-03",
      sourceCycleId: publishedCycle?.id ?? null,
      title: "Kế hoạch phát triển năng lực CD 03 — Quý IV/2026",
      status: "active",
      thresholdScore: 2.5,
      createdBy: "usr-master",
      approvedBy: "usr-master",
      approvedAt: "2026-11-20T04:00:00.000Z",
      createdAt: "2026-11-20T03:00:00.000Z",
      updatedAt: now,
    },
  ];

  const idpGoals: IdpGoal[] = [
    {
      id: "idp-goal-cd01-1",
      planId: "idp-plan-cd01",
      employeeId: "emp-cd-01",
      criteriaId: critA2?.id ?? null,
      criteriaCode: critA2?.code ?? "A2",
      criteriaName: critA2?.name ?? "Đọc line green & Tư vấn hướng đánh",
      groupCode: "A",
      currentScore: 2.0,
      targetScore: 3.5,
      title: "Nâng cao độ chính xác đọc line green 18 hố",
      actionPlan:
        "Thực hành đọc độ dốc green vào buổi sáng 2 buổi/tuần cùng Mentor và hoàn thành bài test khóa CRS-M2-GOLF.",
      mentorEmployeeId: "emp-tr-1",
      dueDate: "2026-12-20",
      status: "completed",
      progressPercent: 100,
      completedAt: "2026-12-01T08:00:00.000Z",
      createdAt: "2026-11-18T03:00:00.000Z",
      updatedAt: "2026-12-01T08:00:00.000Z",
    },
    {
      id: "idp-goal-cd01-2",
      planId: "idp-plan-cd01",
      employeeId: "emp-cd-01",
      criteriaId: critB1?.id ?? null,
      criteriaCode: critB1?.code ?? "B1",
      criteriaName: critB1?.name ?? "Giao tiếp chuẩn mực & Ngoại ngữ sân golf",
      groupCode: "B",
      currentScore: 2.5,
      targetScore: 3.5,
      title: "Hoàn thiện phản xạ giao tiếp tiếng Anh trên sân",
      actionPlan:
        "Thực hành 15 mẫu câu giao tiếp hàng ngày cùng Tổ trưởng/Trainer trước giờ ra ca.",
      mentorEmployeeId: "emp-tl-1",
      dueDate: "2026-12-03",
      status: "in_progress",
      progressPercent: 60,
      completedAt: null,
      createdAt: "2026-11-18T03:00:00.000Z",
      updatedAt: "2026-11-28T03:00:00.000Z",
    },
    {
      id: "idp-goal-cd02-1",
      planId: "idp-plan-cd02",
      employeeId: "emp-cd-02",
      criteriaId: critC2?.id ?? null,
      criteriaCode: critC2?.code ?? "C2",
      criteriaName: critC2?.name ?? "Tuân thủ giờ giấc & Điều phối ca",
      groupCode: "C",
      currentScore: 2.0,
      targetScore: 3.5,
      title: "Đảm bảo có mặt đúng giờ tập trung 30 ngày liên tiếp",
      actionPlan:
        "Check-in trước ca 15 phút, rà soát lịch phân công tối hôm trước và xác nhận với Tổ trưởng Tổ 2.",
      mentorEmployeeId: "emp-tl-2",
      dueDate: "2026-12-01",
      status: "in_progress",
      progressPercent: 50,
      completedAt: null,
      createdAt: "2026-11-19T03:00:00.000Z",
      updatedAt: "2026-11-29T03:00:00.000Z",
    },
    {
      id: "idp-goal-cd03-1",
      planId: "idp-plan-cd03",
      employeeId: "emp-cd-03",
      criteriaId: critA2?.id ?? null,
      criteriaCode: critA2?.code ?? "A2",
      criteriaName: critA2?.name ?? "Đọc line green & Tư vấn hướng đánh",
      groupCode: "A",
      currentScore: 2.0,
      targetScore: 3.5,
      title: "Thực hành kèm cặp 5 vòng sân cùng CD hạng A",
      actionPlan:
        "Đi kèm CD hạng A tổ 3 trong 5 vòng, ghi chép lại thông số khoảng cách cờ và độ dốc green.",
      mentorEmployeeId: "emp-tl-3",
      dueDate: "2026-12-05",
      status: "in_progress",
      progressPercent: 40,
      completedAt: null,
      createdAt: "2026-11-20T03:00:00.000Z",
      updatedAt: "2026-12-01T03:00:00.000Z",
    },
  ];

  const idpProgressLogs: IdpProgressLog[] = [
    {
      id: "idp-log-1",
      goalId: "idp-goal-cd01-1",
      actorUserId: "usr-master",
      actorName: "Nguyễn Hoài Nam (CD Master)",
      actorRole: "caddy_master",
      actionType: "approved",
      previousStatus: "draft",
      newStatus: "in_progress",
      progressPercent: 0,
      note: "Phê duyệt mục tiêu IDP sau kỳ đánh giá Q4.",
      createdAt: "2026-11-18T04:00:00.000Z",
    },
    {
      id: "idp-log-2",
      goalId: "idp-goal-cd01-1",
      actorUserId: "usr-trainer",
      actorName: "Vũ Quang Hải (Trainer)",
      actorRole: "caddy_trainer",
      actionType: "mentor_checkin",
      previousStatus: "in_progress",
      newStatus: "completed",
      progressPercent: 100,
      note: "Mentor xác nhận CD 01 đã đọc line chuẩn xác và đạt 88 điểm Post-Test.",
      createdAt: "2026-12-01T08:00:00.000Z",
    },
    {
      id: "idp-log-3",
      goalId: "idp-goal-cd02-1",
      actorUserId: "usr-tl-2",
      actorName: "Lê Thị Thu Hà (Tổ trưởng T2)",
      actorRole: "caddy_supervisor",
      actionType: "mentor_checkin",
      previousStatus: "in_progress",
      newStatus: "in_progress",
      progressPercent: 50,
      note: "Đã duy trì đúng giờ 15 ngày đầu, tiếp tục theo dõi tuần cuối.",
      createdAt: "2026-11-29T03:00:00.000Z",
    },
  ];

  const probationCaddies = params.employees
    .filter((e) => e.employmentStatus === "probation" && Boolean(e.cdCode))
    .slice(0, 8);

  const onboardingChecklists: OnboardingChecklistItem[] = [];
  for (const emp of probationCaddies) {
    onboardingChecklists.push(
      {
        id: `ob-${emp.id}-cd_code`,
        employeeId: emp.id,
        itemKey: "cd_code",
        title: `Đăng ký & cấp phát Mã số CD (${emp.cdCode ?? "Chờ cấp"})`,
        category: "cd_code",
        linkedCourseId: null,
        linkedMilestone: "M1_ORIENTATION",
        dueDate: "2026-12-10",
        status: emp.cdCode ? "completed" : "pending",
        completedBy: emp.cdCode ? "usr-master" : null,
        completedByName: emp.cdCode ? "Nguyễn Hoài Nam (CD Master)" : null,
        completedAt: emp.cdCode ? now : null,
        note: emp.cdCode ? `Đã gán mã số CD ${emp.cdCode}` : null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `ob-${emp.id}-uniform`,
        employeeId: emp.id,
        itemKey: "uniform",
        title: "Cấp phát đồng phục, thẻ tên & bộ dụng cụ cơ bản",
        category: "uniform",
        linkedCourseId: null,
        linkedMilestone: "M1_ORIENTATION",
        dueDate: "2026-12-12",
        status: "completed",
        completedBy: "usr-assistant",
        completedByName: "Ngô Thúy Quỳnh (Assistant)",
        completedAt: now,
        note: "Đã nhận đủ 2 bộ đồng phục và thẻ tên.",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `ob-${emp.id}-safety`,
        employeeId: emp.id,
        itemKey: "safety",
        title: "Hoàn thành khóa Hội nhập & An toàn xe điện",
        category: "safety",
        linkedCourseId: "crs-m3-cart",
        linkedMilestone: "M3_CART_SAFETY",
        dueDate: "2026-12-18",
        status: "in_progress",
        completedBy: null,
        completedByName: null,
        completedAt: null,
        note: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `ob-${emp.id}-mentor`,
        employeeId: emp.id,
        itemKey: "mentor",
        title: "Gán Trainer / CD Hạng A kèm cặp thực địa",
        category: "mentor",
        linkedCourseId: null,
        linkedMilestone: "M2_GOLF_BASICS",
        dueDate: "2026-12-15",
        status: "completed",
        completedBy: "usr-trainer",
        completedByName: "Vũ Quang Hải (Trainer)",
        completedAt: now,
        note: "Đã phân công Trainer hướng dẫn.",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `ob-${emp.id}-assess30`,
        employeeId: emp.id,
        itemKey: "assessment_30d",
        title: "Đánh giá nhập môn 30 ngày & Thực địa 18 hố",
        category: "assessment_30d",
        linkedCourseId: "crs-m4-field",
        linkedMilestone: "M4_FIELD_PRACTICE",
        dueDate: "2026-12-30",
        status: "pending",
        completedBy: null,
        completedByName: null,
        completedAt: null,
        note: null,
        createdAt: now,
        updatedAt: now,
      }
    );
  }

  return {
    idpPlans,
    idpGoals,
    idpProgressLogs,
    trainingCourses,
    courseEnrollments,
    onboardingChecklists,
  };
}
