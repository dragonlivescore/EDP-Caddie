import { normalizeCdCode, normalizeVietnamese } from "@/lib/utils";
import { createInitialPhase3Data } from "@/lib/assessments/seed-phase3";
import { createInitialPhase4Data } from "@/lib/idp/seed-phase4";
import { createInitialPhase5Data } from "@/lib/talent/seed-phase5";
import type {
  AssessmentApproval,
  AssessmentAppeal,
  AssessmentAssignment,
  AssessmentCycle,
  AssessmentEvidence,
  AssessmentResponse,
  AttendanceMark,
  AuditLogEntry,
  CaddieGrade,
  CalibrationRecord,
  CompetencyFramework,
  ContractType,
  CourseEnrollment,
  CycleUnlockLog,
  Department,
  Employee,
  EmployeeHistoryEvent,
  EmployeePrivateDetails,
  FeeEntry,
  FeePeriodRecord,
  IdpGoal,
  IdpPlan,
  IdpProgressLog,
  LanguageSkill,
  NineBoxAuditLog,
  NineBoxPlacement,
  OnboardingChecklistItem,
  OpsAlertThresholds,
  PenaltyRecord,
  Position,
  PotentialAssessment,
  ProfileChangeRequest,
  ReportingLine,
  SuccessionPlan,
  Team,
  TrainingCourse,
  UserAccount,
  AppNotification,
} from "@/types/domain";

export const SANDBOX_SCHEMA_VERSION = 9;

export interface SandboxDatabase {
  version: number;
  departments: Department[];
  teams: Team[];
  positions: Position[];
  users: UserAccount[];
  employees: Employee[];
  privateDetails: EmployeePrivateDetails[];
  reportingLines: ReportingLine[];
  history: EmployeeHistoryEvent[];
  penaltyRecords: PenaltyRecord[];
  attendanceMarks: AttendanceMark[];
  feeEntries: FeeEntry[];
  feePeriods: FeePeriodRecord[];
  alertThresholds: OpsAlertThresholds;
  auditLogs: AuditLogEntry[];
  competencyFrameworks: CompetencyFramework[];
  assessmentCycles: AssessmentCycle[];
  assessmentAssignments: AssessmentAssignment[];
  assessmentResponses: AssessmentResponse[];
  assessmentEvidence: AssessmentEvidence[];
  calibrationRecords: CalibrationRecord[];
  assessmentApprovals: AssessmentApproval[];
  assessmentAppeals: AssessmentAppeal[];
  cycleUnlockLogs: CycleUnlockLog[];
  idpPlans: IdpPlan[];
  idpGoals: IdpGoal[];
  idpProgressLogs: IdpProgressLog[];
  trainingCourses: TrainingCourse[];
  courseEnrollments: CourseEnrollment[];
  onboardingChecklists: OnboardingChecklistItem[];
  potentialAssessments: PotentialAssessment[];
  nineBoxPlacements: NineBoxPlacement[];
  nineBoxAuditLogs: NineBoxAuditLog[];
  successionPlans: SuccessionPlan[];
  notifications: AppNotification[];
  profileChangeRequests: ProfileChangeRequest[];
}

export const DEFAULT_ALERT_THRESHOLDS: OpsAlertThresholds = {
  penaltyCountPerMonth: 2,
  penaltyDaysPerMonth: 3,
  leaveCountPerMonth: 3,
  shiftSwapCountPerMonth: 3,
};

export const COMMON_VIOLATION_SUGGESTIONS = [
  "Đi muộn ca làm việc / tập trung trễ",
  "Sai quy định đồng phục, thẻ tên hoặc tác phong",
  "Lỗi nghiệp vụ sân (báo sai khoảng cách, bảo quản gậy chưa tốt)",
  "Vi phạm quy trình an toàn xe điện trên sân",
  "Không tuân thủ điều phối lịch / tự ý rời vị trí",
  "Thái độ giao tiếp hoặc phối hợp đồng nghiệp chưa phù hợp",
  "Không dọn sạch hố cát / không sửa vết bóng (divot/ball mark)",
];

const SURNAMES = [
  "Nguyễn",
  "Trần",
  "Lê",
  "Phạm",
  "Hoàng",
  "Huỳnh",
  "Phan",
  "Vũ",
  "Võ",
  "Đặng",
  "Bùi",
  "Đỗ",
  "Hồ",
  "Ngô",
  "Dương",
];

const MIDDLES_FEMALE = [
  "Thị",
  "Ngọc",
  "Thu",
  "Thanh",
  "Kim",
  "Thúy",
  "Phương",
  "Minh",
  "Hoàng",
  "Anh",
];

const MIDDLES_MALE = ["Văn", "Quốc", "Minh", "Đức", "Hoàng", "Xuân", "Gia", "Hải"];

const NAMES_FEMALE = [
  "Lan",
  "Hương",
  "Linh",
  "Trang",
  "Thảo",
  "My",
  "Ngân",
  "Vy",
  "Nhung",
  "Quỳnh",
  "Huyền",
  "Yến",
  "Châu",
  "Hà",
  "Mai",
  "Nhi",
  "Anh",
  "Trâm",
  "Diệp",
  "Tâm",
];

const NAMES_MALE = [
  "Hùng",
  "Tuấn",
  "Khoa",
  "Dũng",
  "Khánh",
  "Nam",
  "Đạt",
  "Long",
  "Quân",
  "Bình",
];

const PERSONALITY_POOL = [
  "Vui vẻ",
  "Điềm đạm",
  "Nhanh nhẹn",
  "Chu đáo",
  "Kiên nhẫn",
  "Nhiệt tình",
  "Tỉ mỉ",
  "Linh hoạt",
];

export const DEMO_PASSWORD = "Demo@123";

function isoDateDaysAgo(daysAgo: number): string {
  const base = new Date("2026-12-06T00:00:00.000Z");
  base.setUTCDate(base.getUTCDate() - daysAgo);
  return base.toISOString().slice(0, 10);
}

function makeLanguages(grade: CaddieGrade, idx: number): LanguageSkill[] {
  const langs: LanguageSkill[] = [
    { code: "vi", label: "Tiếng Việt", level: "Bản ngữ" },
  ];
  if (grade === "A") {
    langs.push({ code: "en", label: "Tiếng Anh", level: "Giao tiếp tốt" });
    if (idx % 3 === 0) {
      langs.push({ code: "ko", label: "Tiếng Hàn", level: "Giao tiếp tốt" });
    } else if (idx % 3 === 1) {
      langs.push({ code: "zh", label: "Tiếng Trung", level: "Cơ bản" });
    } else {
      langs.push({ code: "ja", label: "Tiếng Nhật", level: "Cơ bản" });
    }
  } else if (grade === "B") {
    langs.push({ code: "en", label: "Tiếng Anh", level: "Cơ bản" });
    if (idx % 4 === 0) {
      langs.push({ code: "ko", label: "Tiếng Hàn", level: "Cơ bản" });
    }
  } else if (idx % 5 === 0) {
    langs.push({ code: "en", label: "Tiếng Anh", level: "Cơ bản" });
  }
  return langs;
}

export function generateSandboxDatabase(): SandboxDatabase {
  const now = "2026-12-06T03:00:00.000Z";
  const deptId = "dept-caddie-ops";

  const departments: Department[] = [
    {
      id: deptId,
      code: "CADDIE_OPS",
      name: "Bộ phận Caddie — Điều hành Golf",
      description:
        "Quản lý vận hành, theo dõi kỷ luật/chuyên cần và phát triển đội ngũ ~200 CD sân golf",
    },
  ];

  const teams: Team[] = [
    { id: "team-t1", departmentId: deptId, code: "T1", name: "Tổ 1", teamType: "caddie_squad", leadEmployeeId: "emp-tl-1" },
    { id: "team-t2", departmentId: deptId, code: "T2", name: "Tổ 2", teamType: "caddie_squad", leadEmployeeId: "emp-tl-2" },
    { id: "team-t3", departmentId: deptId, code: "T3", name: "Tổ 3", teamType: "caddie_squad", leadEmployeeId: "emp-tl-3" },
    { id: "team-t4", departmentId: deptId, code: "T4", name: "Tổ 4", teamType: "caddie_squad", leadEmployeeId: "emp-tl-4" },
    { id: "team-assistant", departmentId: deptId, code: "ASSISTANT_TEAM", name: "Đội Caddie Assistant", teamType: "assistant_squad", leadEmployeeId: "emp-as-1" },
    { id: "team-trainer", departmentId: deptId, code: "TRAINER_TEAM", name: "Đội Caddie Trainer", teamType: "trainer_squad", leadEmployeeId: "emp-tr-1" },
    { id: "team-mgmt", departmentId: deptId, code: "MGMT", name: "Ban Điều hành & Quản lý", teamType: "management", leadEmployeeId: "emp-gom-1" },
  ];

  // Trần Career Path & Cán bộ nguồn chỉ đến CADDIE_MASTER; GOM nằm ngoài lộ trình phát triển CD
  const positions: Position[] = [
    { id: "pos-caddie-c", code: "CADDIE_C", name: "CD Hạng C", track: "specialist", levelOrder: 1, isKeySuccessionRole: false, isInCareerPath: true, description: "Nền tảng nghiệp vụ sân & tác phong chuẩn" },
    { id: "pos-caddie-b", code: "CADDIE_B", name: "CD Hạng B", track: "specialist", levelOrder: 2, isKeySuccessionRole: false, isInCareerPath: true, description: "Thực hiện độc lập, ổn định, ngoại ngữ cơ bản" },
    { id: "pos-caddie-a", code: "CADDIE_A", name: "CD Hạng A (Senior CD)", track: "specialist", levelOrder: 3, isKeySuccessionRole: false, isInCareerPath: true, description: "Chuyên môn cao, phục vụ khách VIP & quốc tế" },
    { id: "pos-assistant", code: "CADDIE_ASSISTANT", name: "Caddie Assistant", track: "management", levelOrder: 4, isKeySuccessionRole: true, isInCareerPath: true, description: "Đội hỗ trợ vận hành, điều phối & đánh dấu nghỉ/đổi ca/phạt" },
    { id: "pos-secretary", code: "SECRETARY", name: "Thư ký Bộ phận", track: "management", levelOrder: 4, isKeySuccessionRole: false, isInCareerPath: false, description: "Thư ký bộ phận — giữ mã CD, xem và xuất báo cáo toàn bộ phận, không thuộc diện đánh giá định kỳ" },
    { id: "pos-trainer", code: "CADDIE_TRAINER", name: "Caddie Trainer", track: "training", levelOrder: 5, isKeySuccessionRole: true, isInCareerPath: true, description: "Đội đào tạo nghiệp vụ, chấm kỹ năng & kèm cặp" },
    { id: "pos-leader", code: "TEAM_LEADER", name: "Tổ trưởng", track: "management", levelOrder: 6, isKeySuccessionRole: true, isInCareerPath: true, description: "Quản lý trực tiếp Tổ 1–4 (~50 CD/Tổ), kiêm HR cấp tổ" },
    { id: "pos-master", code: "CADDIE_MASTER", name: "Caddie Master", track: "management", levelOrder: 7, isKeySuccessionRole: true, isInCareerPath: true, description: "Trưởng bộ phận Caddie (Nguyễn Hoài Nam) — Trần cao nhất của Career Path & Cán bộ nguồn" },
    { id: "pos-gom", code: "GOM", name: "Golf Operation Manager (GOM)", track: "executive", levelOrder: 8, isKeySuccessionRole: false, isInCareerPath: false, description: "Trưởng bộ phận Điều hành Golf (Trần Thị Miên) — Cấp cao nhất, ngoài lộ trình CD" },
  ];

  const employees: Employee[] = [];
  const privateDetails: EmployeePrivateDetails[] = [];
  const reportingLines: ReportingLine[] = [];
  const history: EmployeeHistoryEvent[] = [];

  const pushStaff = (opts: {
    id: string;
    userId: string | null;
    code: string;
    cdCode: string | null;
    name: string;
    hireDate: string;
    teamId: string;
    positionId: string;
    contractType: ContractType;
    grade: CaddieGrade | null;
    status: Employee["employmentStatus"];
    languages: LanguageSkill[];
    tags: string[];
    rating: number | null;
    stars: number | null;
    isPublic: boolean;
    gender: string;
    dob: string;
    phone: string;
    adminNotes: string;
  }) => {
    const normalizedCd = normalizeCdCode(opts.cdCode);
    employees.push({
      id: opts.id,
      userId: opts.userId,
      employeeCode: opts.code,
      cdCode: normalizedCd,
      fullName: opts.name,
      fullNameNormalized: normalizeVietnamese(opts.name),
      avatarUrl: null,
      hireDate: opts.hireDate,
      departmentId: deptId,
      teamId: opts.teamId,
      positionId: opts.positionId,
      contractType: opts.contractType,
      contractEndDate: null,
      contractLabel: null,
      caddieGrade: opts.grade,
      employmentStatus: opts.status,
      educationLevel: "Trung cấp / Cao đẳng",
      languages: opts.languages,
      personalityTags: opts.tags,
      certificatesSummary:
        opts.grade === "A" || !opts.grade
          ? ["Luật Golf Cơ bản", "An toàn Xe điện", "Giao tiếp Tiếng Anh Golf"]
          : ["Luật Golf Cơ bản", "An toàn Xe điện"],
      publicSkillRating: opts.rating,
      publicSkillStars: opts.stars,
      isPublicListed: opts.isPublic,
      createdAt: now,
      updatedAt: now,
    });

    privateDetails.push({
      employeeId: opts.id,
      dateOfBirth: opts.dob,
      gender: opts.gender,
      phone: opts.phone,
      personalEmail: `${opts.code.toLowerCase()}@demo.edpcaddie.local`,
      nationalIdMasked: `079***${opts.code.slice(-3)}`,
      address: "Khu vực Sân Golf (Dữ liệu giả lập thử nghiệm)",
      emergencyContactName: `Người thân ${opts.name.split(" ").pop()}`,
      emergencyContactPhone: `098${opts.phone.slice(3)}`,
      adminNotes: opts.adminNotes,
      updatedBy: "usr-master",
      updatedAt: now,
    });

    history.push({
      id: `hist-hire-${opts.id}`,
      employeeId: opts.id,
      eventType: "hire",
      eventDate: opts.hireDate,
      title: "Tiếp nhận vào Bộ phận Caddie",
      description: `Khởi tạo hồ sơ nhân sự ${normalizedCd ? `Mã số CD ${normalizedCd}` : opts.code} (${opts.contractType === "full_time" ? "Full-time" : "Part-time"})`,
      oldValue: null,
      newValue: {
        cdCode: normalizedCd,
        teamId: opts.teamId,
        positionId: opts.positionId,
        caddieGrade: opts.grade,
        contractType: opts.contractType,
      },
      recordedBy: "usr-master",
      recordedByName: "Nguyễn Hoài Nam (Caddie Master)",
      createdAt: now,
    });
  };

  // 0. Golf Operation Manager (GOM) — Trần Thị Miên
  pushStaff({
    id: "emp-gom-1",
    userId: "usr-gom",
    code: "GOM01",
    cdCode: null,
    name: "Trần Thị Miên",
    hireDate: "2014-01-15",
    teamId: "team-mgmt",
    positionId: "pos-gom",
    contractType: "full_time",
    grade: null,
    status: "active",
    languages: [
      { code: "vi", label: "Tiếng Việt", level: "Bản ngữ" },
      { code: "en", label: "Tiếng Anh", level: "Thành thạo" },
    ],
    tags: ["Điềm đạm", "Chu đáo"],
    rating: null,
    stars: null,
    isPublic: false,
    gender: "Nữ",
    dob: "1983-08-20",
    phone: "0900000001",
    adminNotes: "Golf Operation Manager (GOM) — Trưởng bộ phận Điều hành Golf, cấp phê duyệt cao nhất.",
  });

  // 1. Caddie Master — Nguyễn Hoài Nam (báo cáo trực tiếp GOM Trần Thị Miên)
  pushStaff({
    id: "emp-cm-1",
    userId: "usr-master",
    code: "CM01",
    cdCode: null,
    name: "Nguyễn Hoài Nam",
    hireDate: "2016-03-01",
    teamId: "team-mgmt",
    positionId: "pos-master",
    contractType: "full_time",
    grade: null,
    status: "active",
    languages: [
      { code: "vi", label: "Tiếng Việt", level: "Bản ngữ" },
      { code: "en", label: "Tiếng Anh", level: "Thành thạo" },
    ],
    tags: ["Điềm đạm", "Chu đáo"],
    rating: 4.85,
    stars: 5.0,
    isPublic: false,
    gender: "Nam",
    dob: "1986-05-14",
    phone: "0901000001",
    adminNotes: "Caddie Master — Trưởng bộ phận Caddie (kiêm quản lý nhân sự HR toàn bộ phận ~200 CD).",
  });

  reportingLines.push({
    id: "rl-emp-cm-1-gom",
    employeeId: "emp-cm-1",
    managerEmployeeId: "emp-gom-1",
    relationshipType: "gom",
    isPrimary: true,
    effectiveFrom: "2020-01-01",
    effectiveTo: null,
  });

  // 2. 4 Tổ trưởng (Tổ 1..4) — báo cáo Caddie Master Nguyễn Hoài Nam
  const leaders = [
    { id: "emp-tl-1", uid: "usr-tl-1", code: "TL01", cdCode: "201", name: "Trần Minh Đức", teamId: "team-t1", dob: "1990-02-18", gender: "Nam", phone: "0902000001" },
    { id: "emp-tl-2", uid: "usr-tl-2", code: "TL02", cdCode: "202", name: "Lê Thị Thu Hà", teamId: "team-t2", dob: "1991-07-22", gender: "Nữ", phone: "0902000002" },
    { id: "emp-tl-3", uid: "usr-tl-3", code: "TL03", cdCode: "203", name: "Phạm Văn Khánh", teamId: "team-t3", dob: "1989-11-05", gender: "Nam", phone: "0902000003" },
    { id: "emp-tl-4", uid: "usr-tl-4", code: "TL04", cdCode: "204", name: "Hoàng Thị Mai Anh", teamId: "team-t4", dob: "1992-04-12", gender: "Nữ", phone: "0902000004" },
  ];

  leaders.forEach((l, idx) => {
    pushStaff({
      id: l.id,
      userId: l.uid,
      code: l.code,
      cdCode: l.cdCode,
      name: l.name,
      hireDate: `2018-0${idx + 2}-15`,
      teamId: l.teamId,
      positionId: "pos-leader",
      contractType: "full_time",
      grade: null,
      status: "active",
      languages: [
        { code: "vi", label: "Tiếng Việt", level: "Bản ngữ" },
        { code: "en", label: "Tiếng Anh", level: "Giao tiếp tốt" },
      ],
      tags: ["Chu đáo", "Nhanh nhẹn"],
      rating: 4.4,
      stars: 4.5,
      isPublic: false,
      gender: l.gender,
      dob: l.dob,
      phone: l.phone,
      adminNotes: `Tổ trưởng phụ trách trực tiếp Tổ ${idx + 1} (kiêm tác vụ HR cấp tổ).`,
    });
    reportingLines.push({
      id: `rl-${l.id}-cm`,
      employeeId: l.id,
      managerEmployeeId: "emp-cm-1",
      relationshipType: "caddie_master",
      isPrimary: true,
      effectiveFrom: "2022-01-01",
      effectiveTo: null,
    });
  });

  // 3. Đội Caddie Trainer (3 người mẫu)
  const trainers = [
    { id: "emp-tr-1", uid: "usr-trainer", code: "TR01", cdCode: "205", name: "Vũ Quang Hải", dob: "1991-09-10", gender: "Nam", phone: "0903000001" },
    { id: "emp-tr-2", uid: null, code: "TR02", cdCode: "206", name: "Đặng Thị Thanh Tâm", dob: "1993-01-25", gender: "Nữ", phone: "0903000002" },
    { id: "emp-tr-3", uid: null, code: "TR03", cdCode: "207", name: "Bùi Đức Thành", dob: "1992-12-03", gender: "Nam", phone: "0903000003" },
  ];
  trainers.forEach((t, idx) => {
    pushStaff({
      id: t.id,
      userId: t.uid,
      code: t.code,
      cdCode: t.cdCode,
      name: t.name,
      hireDate: `2019-0${idx + 5}-01`,
      teamId: "team-trainer",
      positionId: "pos-trainer",
      contractType: "full_time",
      grade: null,
      status: "active",
      languages: [
        { code: "vi", label: "Tiếng Việt", level: "Bản ngữ" },
        { code: "en", label: "Tiếng Anh", level: "Thành thạo" },
      ],
      tags: ["Kiên nhẫn", "Tỉ mỉ"],
      rating: 4.35,
      stars: 4.5,
      isPublic: false,
      gender: t.gender,
      dob: t.dob,
      phone: t.phone,
      adminNotes: "Thành viên Đội Caddie Trainer — phụ trách đào tạo & đánh giá nghiệp vụ.",
    });
    reportingLines.push({
      id: `rl-${t.id}-cm`,
      employeeId: t.id,
      managerEmployeeId: "emp-cm-1",
      relationshipType: "caddie_master",
      isPrimary: true,
      effectiveFrom: "2023-01-01",
      effectiveTo: null,
    });
  });

  // 4. Đội Caddie Assistant (3 người mẫu)
  const assistants = [
    { id: "emp-as-1", uid: "usr-assistant", code: "AS01", cdCode: "208", name: "Ngô Thúy Quỳnh", dob: "1995-06-18", gender: "Nữ", phone: "0904000001" },
    { id: "emp-as-2", uid: null, code: "AS02", cdCode: "209", name: "Đỗ Xuân Trường", dob: "1996-08-29", gender: "Nam", phone: "0904000002" },
    { id: "emp-as-3", uid: null, code: "AS03", cdCode: "210", name: "Phan Ngọc Diệp", dob: "1997-03-11", gender: "Nữ", phone: "0904000003" },
  ];
  assistants.forEach((a, idx) => {
    pushStaff({
      id: a.id,
      userId: a.uid,
      code: a.code,
      cdCode: a.cdCode,
      name: a.name,
      hireDate: `2021-0${idx + 3}-01`,
      teamId: "team-assistant",
      positionId: "pos-assistant",
      contractType: "full_time",
      grade: null,
      status: "active",
      languages: [
        { code: "vi", label: "Tiếng Việt", level: "Bản ngữ" },
        { code: "en", label: "Tiếng Anh", level: "Giao tiếp tốt" },
      ],
      tags: ["Nhanh nhẹn", "Nhiệt tình"],
      rating: 4.1,
      stars: 4.0,
      isPublic: false,
      gender: a.gender,
      dob: a.dob,
      phone: a.phone,
      adminNotes: "Thành viên Đội Caddie Assistant — hỗ trợ điều phối ca & đánh dấu nghỉ/đổi ca/phạt.",
    });
    reportingLines.push({
      id: `rl-${a.id}-cm`,
      employeeId: a.id,
      managerEmployeeId: "emp-cm-1",
      relationshipType: "caddie_master",
      isPrimary: true,
      effectiveFrom: "2024-01-01",
      effectiveTo: null,
    });
  });

  // 5. 200 Nhân viên CD — Mã số CD: 01..09 (1 số thêm 0), 10..99, 100..200
  const squadTeamIds = ["team-t1", "team-t2", "team-t3", "team-t4"];
  const leaderIds = ["emp-tl-1", "emp-tl-2", "emp-tl-3", "emp-tl-4"];
  const trainerIds = ["emp-tr-1", "emp-tr-2", "emp-tr-3"];

  for (let i = 1; i <= 200; i++) {
    const teamIdx = (i - 1) % 4;
    const teamId = squadTeamIds[teamIdx];
    const isProbation = i > 192;
    const isOnLeave = i === 187 || i === 188;

    let grade: CaddieGrade;
    let positionId: string;
    if (isProbation) {
      grade = "C";
      positionId = "pos-caddie-c";
    } else if (i % 5 === 0) {
      grade = "A";
      positionId = "pos-caddie-a";
    } else if (i % 2 === 0) {
      grade = "B";
      positionId = "pos-caddie-b";
    } else {
      grade = "C";
      positionId = "pos-caddie-c";
    }

    const contractType: ContractType = i % 4 === 0 ? "part_time" : "full_time";
    const isMale = i % 5 === 0;
    const surname = SURNAMES[(i * 3) % SURNAMES.length];
    const middle = isMale
      ? MIDDLES_MALE[(i * 5) % MIDDLES_MALE.length]
      : MIDDLES_FEMALE[(i * 5) % MIDDLES_FEMALE.length];
    const given = isMale
      ? NAMES_MALE[(i * 7) % NAMES_MALE.length]
      : NAMES_FEMALE[(i * 7) % NAMES_FEMALE.length];
    const fullName = `${surname} ${middle} ${given}`;

    const daysAgo = isProbation ? 35 + (i % 45) : 180 + ((i * 53) % 2400);
    const hireDate = isoDateDaysAgo(daysAgo);

    const rawRating = isProbation
      ? null
      : grade === "A"
        ? Number((4.15 + ((i * 7) % 75) / 100).toFixed(2))
        : grade === "B"
          ? Number((3.45 + ((i * 11) % 65) / 100).toFixed(2))
          : Number((2.85 + ((i * 13) % 60) / 100).toFixed(2));
    const stars = rawRating !== null ? Math.round(rawRating * 2) / 2 : null;

    const tags = [
      PERSONALITY_POOL[(i - 1) % PERSONALITY_POOL.length],
      PERSONALITY_POOL[(i + 2) % PERSONALITY_POOL.length],
    ];

    const cdCode = normalizeCdCode(i) as string; // "01".."09", "10".."99", "100".."200"
    const empId = `emp-cd-${cdCode}`;
    const userId =
      i === 1 ? "usr-caddy-1" : i === 2 ? "usr-caddy-2" : i === 3 ? "usr-caddy-3" : null;

    pushStaff({
      id: empId,
      userId,
      code: `CD${cdCode}`,
      cdCode,
      name: fullName,
      hireDate,
      teamId,
      positionId,
      contractType,
      grade,
      status: isProbation ? "probation" : isOnLeave ? "on_leave" : "active",
      languages: makeLanguages(grade, i),
      tags,
      rating: rawRating,
      stars,
      isPublic: false,
      gender: isMale ? "Nam" : "Nữ",
      dob: `${1993 + (i % 10)}-${String((i % 12) + 1).padStart(2, "0")}-${String(((i * 3) % 27) + 1).padStart(2, "0")}`,
      phone: `09${String(10000000 + i * 137).slice(0, 8)}`,
      adminNotes: `Hồ sơ giả lập Mã số CD ${cdCode} — Tổ ${teamIdx + 1}, Hạng ${grade}, ${contractType === "full_time" ? "Full-time" : "Part-time"}.`,
    });

    reportingLines.push({
      id: `rl-${empId}-sup`,
      employeeId: empId,
      managerEmployeeId: leaderIds[teamIdx],
      relationshipType: "direct_supervisor",
      isPrimary: true,
      effectiveFrom: hireDate,
      effectiveTo: null,
    });

    reportingLines.push({
      id: `rl-${empId}-trn`,
      employeeId: empId,
      managerEmployeeId: trainerIds[i % trainerIds.length],
      relationshipType: "assigned_trainer",
      isPrimary: false,
      effectiveFrom: hireDate,
      effectiveTo: null,
    });

    if (!isProbation && grade === "A") {
      history.push({
        id: `hist-grade-${empId}`,
        employeeId: empId,
        eventType: "grade_change",
        eventDate: "2025-07-01",
        title: "Nâng bậc lên CD Hạng A",
        description:
          "Đạt xuất sắc kỳ đánh giá năng lực 6 tháng đầu năm và chứng chỉ Tiếng Anh Golf.",
        oldValue: { caddieGrade: "B", positionId: "pos-caddie-b" },
        newValue: { caddieGrade: "A", positionId: "pos-caddie-a" },
        recordedBy: "usr-master",
        recordedByName: "Nguyễn Hoài Nam (Caddie Master)",
        createdAt: "2025-07-02T08:00:00.000Z",
      });
    } else if (!isProbation && grade === "B" && i <= 40) {
      history.push({
        id: `hist-grade-${empId}`,
        employeeId: empId,
        eventType: "grade_change",
        eventDate: "2026-01-15",
        title: "Nâng bậc lên CD Hạng B",
        description:
          "Hoàn thành khóa Luật Golf & An toàn xe điện, điểm đánh giá đạt chuẩn Hạng B.",
        oldValue: { caddieGrade: "C", positionId: "pos-caddie-c" },
        newValue: { caddieGrade: "B", positionId: "pos-caddie-b" },
        recordedBy: "usr-master",
        recordedByName: "Nguyễn Hoài Nam (Caddie Master)",
        createdAt: "2026-01-15T09:30:00.000Z",
      });
    }
  }

  // 6. Dữ liệu mẫu Phase 2: Phạt (ngày mắc lỗi, nội dung lỗi, số ngày phạt), Xin nghỉ & Xin đổi ca
  // Trải đều tháng 10, 11 và 12/2026 để kiểm chứng thống kê theo tháng & khoảng ngày tùy chọn
  const penaltyRecords: PenaltyRecord[] = [];
  const attendanceMarks: AttendanceMark[] = [];

  const leaderRecorders = [
    { id: "usr-tl-1", name: "Trần Minh Đức (Tổ trưởng Tổ 1)", role: "caddy_supervisor" as const },
    { id: "usr-tl-2", name: "Lê Thị Thu Hà (Tổ trưởng Tổ 2)", role: "caddy_supervisor" as const },
    { id: "usr-tl-3", name: "Phạm Văn Khánh (Tổ trưởng Tổ 3)", role: "caddy_supervisor" as const },
    { id: "usr-tl-4", name: "Hoàng Thị Mai Anh (Tổ trưởng Tổ 4)", role: "caddy_supervisor" as const },
  ];
  const assistantRecorder = {
    id: "usr-assistant",
    name: "Ngô Thúy Quỳnh (Caddie Assistant)",
    role: "caddy_assistant" as const,
  };
  const masterRecorder = {
    id: "usr-master",
    name: "Nguyễn Hoài Nam (Caddie Master)",
    role: "caddy_master" as const,
  };

  const samplePenalties: Array<{
    cdNum: number;
    date: string;
    content: string;
    days: number;
    recorder: "leader" | "assistant" | "master";
    notes?: string;
  }> = [
    // Tháng 12/2026 (tháng hiện tại)
    { cdNum: 3, date: "2026-12-02", content: "Đi muộn ca sáng 20 phút, không báo trước cho Tổ trưởng", days: 1, recorder: "leader" },
    { cdNum: 3, date: "2026-12-05", content: "Vi phạm quy trình an toàn xe điện tại đường dốc hố 12", days: 3, recorder: "master", notes: "Đã nhắc nhở và hướng dẫn lại quy trình xe điện" },
    { cdNum: 1, date: "2026-12-04", content: "Thiếu bảng tên khi ra điểm tập kết", days: 0.5, recorder: "assistant" },
    { cdNum: 6, date: "2026-12-03", content: "Báo sai khoảng cách green 2 lần trong vòng 18 hố", days: 2, recorder: "leader" },
    { cdNum: 14, date: "2026-12-01", content: "Sử dụng điện thoại cá nhân trong giờ phục vụ flight", days: 2, recorder: "assistant" },
    { cdNum: 14, date: "2026-12-06", content: "Đi muộn tập trung đầu ca sáng", days: 1, recorder: "leader" },
    { cdNum: 27, date: "2026-12-04", content: "Không sửa vết bóng và cào hố cát sau khi khách đánh xong", days: 1, recorder: "leader" },
    { cdNum: 42, date: "2026-12-02", content: "Tự ý đổi lượt xuất phát không báo Assistant điều phối", days: 3, recorder: "master" },
    { cdNum: 78, date: "2026-12-05", content: "Sai quy định đồng phục giày thi đấu", days: 1, recorder: "assistant" },
    { cdNum: 115, date: "2026-12-03", content: "Đi muộn ca chiều 15 phút", days: 1, recorder: "leader" },
    // Tháng 11/2026
    { cdNum: 3, date: "2026-11-12", content: "Đi muộn ca sáng 15 phút", days: 1, recorder: "leader" },
    { cdNum: 5, date: "2026-11-18", content: "Bảo quản gậy chưa sạch sau khi kết thúc vòng golf", days: 1, recorder: "assistant" },
    { cdNum: 14, date: "2026-11-08", content: "Vi phạm tốc độ xe điện khu vực Clubhouse", days: 2, recorder: "master" },
    { cdNum: 33, date: "2026-11-22", content: "Không có mặt đúng giờ điểm danh Tổ 1", days: 1, recorder: "leader" },
    { cdNum: 78, date: "2026-11-15", content: "Chưa kiểm tra đủ số lượng gậy trước khi bàn giao túi", days: 2, recorder: "leader" },
    { cdNum: 120, date: "2026-11-26", content: "Tác phong nói chuyện ồn khu vực tee phát bóng", days: 1, recorder: "assistant" },
    // Tháng 10/2026
    { cdNum: 6, date: "2026-10-14", content: "Đi muộn tập trung buổi sáng", days: 1, recorder: "leader" },
    { cdNum: 42, date: "2026-10-21", content: "Quên mang dụng cụ sửa divot theo tiêu chuẩn", days: 0.5, recorder: "assistant" },
    { cdNum: 95, date: "2026-10-27", content: "Vi phạm khoảng cách an toàn khi đỗ xe điện", days: 2, recorder: "master" },
  ];

  samplePenalties.forEach((p, idx) => {
    const cd = normalizeCdCode(p.cdNum) as string;
    const teamIdx = (p.cdNum - 1) % 4;
    const rec =
      p.recorder === "master"
        ? masterRecorder
        : p.recorder === "assistant"
          ? assistantRecorder
          : leaderRecorders[teamIdx];
    penaltyRecords.push({
      id: `pen-seed-${idx + 1}`,
      employeeId: `emp-cd-${cd}`,
      cdCodeSnapshot: cd,
      incidentDate: p.date,
      violationContent: p.content,
      penaltyMode: "days",
      penaltyDays: p.days,
      customHandling: null,
      violationStatus: idx % 4 === 0 ? "resolved" : idx % 4 === 1 ? "report_submitted" : idx % 4 === 2 ? "report_missing" : "pending",
      supplements: [],
      notes: p.notes ?? null,
      recordedBy: rec.id,
      recordedByName: rec.name,
      recordedByRole: rec.role,
      isVoided: false,
      voidReason: null,
      voidedBy: null,
      voidedAt: null,
      createdAt: `${p.date}T09:00:00.000Z`,
      updatedAt: `${p.date}T09:00:00.000Z`,
    });
  });

  const sampleMarks: Array<{
    cdNum: number;
    type: "leave" | "shift_swap";
    date: string;
    partnerNum?: number;
    note?: string;
    recorder: "leader" | "assistant";
  }> = [
    // Tháng 12/2026 (tháng hiện tại)
    { cdNum: 1, type: "leave", date: "2026-12-03", note: "Xin nghỉ khám sức khỏe", recorder: "leader" },
    { cdNum: 1, type: "shift_swap", date: "2026-12-06", partnerNum: 5, note: "Đổi ca sáng sang chiều", recorder: "assistant" },
    { cdNum: 2, type: "leave", date: "2026-12-02", note: "Việc gia đình", recorder: "leader" },
    { cdNum: 3, type: "leave", date: "2026-12-01", note: "Nghỉ ốm", recorder: "leader" },
    { cdNum: 3, type: "shift_swap", date: "2026-12-04", partnerNum: 7, note: "Đổi ca sáng → chiều", recorder: "assistant" },
    { cdNum: 3, type: "shift_swap", date: "2026-12-05", partnerNum: 11, note: "Đổi ca chiều → sáng", recorder: "assistant" },
    { cdNum: 3, type: "shift_swap", date: "2026-12-06", partnerNum: 15, note: "Đổi ca cuối tuần", recorder: "leader" },
    { cdNum: 9, type: "leave", date: "2026-12-01", note: "Xin nghỉ việc riêng", recorder: "leader" },
    { cdNum: 9, type: "leave", date: "2026-12-03", note: "Xin nghỉ việc riêng", recorder: "leader" },
    { cdNum: 9, type: "leave", date: "2026-12-05", note: "Nghỉ ốm đột xuất", recorder: "assistant" },
    { cdNum: 14, type: "shift_swap", date: "2026-12-03", partnerNum: 18, note: "Đổi ca sáng", recorder: "assistant" },
    { cdNum: 22, type: "leave", date: "2026-12-04", note: "Xin nghỉ phép", recorder: "leader" },
    { cdNum: 35, type: "shift_swap", date: "2026-12-05", partnerNum: 39, note: "Đổi ca chiều", recorder: "assistant" },
    { cdNum: 78, type: "leave", date: "2026-12-02", note: "Xin nghỉ cá nhân", recorder: "leader" },
    { cdNum: 78, type: "shift_swap", date: "2026-12-06", partnerNum: 82, note: "Đổi ca sáng", recorder: "assistant" },
    { cdNum: 108, type: "leave", date: "2026-12-06", note: "Xin nghỉ hôm nay", recorder: "assistant" },
    { cdNum: 144, type: "shift_swap", date: "2026-12-04", partnerNum: 148, note: "Đổi ca cuối tuần", recorder: "leader" },
    // Tháng 11/2026
    { cdNum: 1, type: "leave", date: "2026-11-14", note: "Nghỉ việc gia đình", recorder: "leader" },
    { cdNum: 3, type: "leave", date: "2026-11-09", note: "Nghỉ ốm", recorder: "leader" },
    { cdNum: 3, type: "shift_swap", date: "2026-11-20", partnerNum: 7, note: "Đổi ca sáng", recorder: "assistant" },
    { cdNum: 9, type: "leave", date: "2026-11-18", note: "Nghỉ việc riêng", recorder: "leader" },
    { cdNum: 14, type: "leave", date: "2026-11-24", note: "Nghỉ cá nhân", recorder: "assistant" },
    { cdNum: 42, type: "shift_swap", date: "2026-11-11", partnerNum: 46, note: "Đổi ca chiều", recorder: "assistant" },
    { cdNum: 78, type: "leave", date: "2026-11-27", note: "Nghỉ ốm", recorder: "leader" },
    // Tháng 10/2026
    { cdNum: 1, type: "shift_swap", date: "2026-10-19", partnerNum: 5, note: "Đổi ca sáng", recorder: "assistant" },
    { cdNum: 6, type: "leave", date: "2026-10-10", note: "Nghỉ phép", recorder: "leader" },
    { cdNum: 78, type: "shift_swap", date: "2026-10-25", partnerNum: 82, note: "Đổi ca cuối tuần", recorder: "assistant" },
  ];

  sampleMarks.forEach((m, idx) => {
    const cd = normalizeCdCode(m.cdNum) as string;
    const partnerCd = m.partnerNum ? (normalizeCdCode(m.partnerNum) as string) : null;
    const teamIdx = (m.cdNum - 1) % 4;
    const rec = m.recorder === "assistant" ? assistantRecorder : leaderRecorders[teamIdx];
    attendanceMarks.push({
      id: `mark-seed-${idx + 1}`,
      employeeId: `emp-cd-${cd}`,
      cdCodeSnapshot: cd,
      markType: m.type,
      markDate: m.date,
      swapPartnerEmployeeId: partnerCd ? `emp-cd-${partnerCd}` : null,
      swapPartnerCdCodeSnapshot: partnerCd,
      note: m.note ?? null,
      recordedBy: rec.id,
      recordedByName: rec.name,
      recordedByRole: rec.role,
      isVoided: false,
      voidReason: null,
      voidedBy: null,
      voidedAt: null,
      createdAt: `${m.date}T07:30:00.000Z`,
    });
  });

  // 7. Tài khoản Kiểm thử 7 Vai trò v3.0 (Bỏ HR, thêm GOM Trần Thị Miên, CD Master Nguyễn Hoài Nam)
  const users: UserAccount[] = [
    {
      id: "usr-gom",
      email: "gom@edpcaddie.vn",
      fullName: "Trần Thị Miên (GOM — Trưởng BP Điều hành Golf)",
      roles: ["gom"],
      scopedTeamIds: [],
      employeeId: "emp-gom-1",
      isActive: true,
      lastLoginAt: now,
      createdAt: now,
      passwordPlainDemo: DEMO_PASSWORD,
    },
    {
      id: "usr-master",
      email: "master@edpcaddie.vn",
      fullName: "Nguyễn Hoài Nam (Caddie Master)",
      roles: ["caddy_master"],
      scopedTeamIds: [],
      employeeId: "emp-cm-1",
      isActive: true,
      lastLoginAt: now,
      createdAt: now,
      passwordPlainDemo: DEMO_PASSWORD,
    },
    {
      id: "usr-tl-1",
      email: "totruong1@edpcaddie.vn",
      fullName: "Trần Minh Đức (Tổ trưởng Tổ 1)",
      roles: ["caddy_supervisor"],
      scopedTeamIds: ["team-t1"],
      employeeId: "emp-tl-1",
      isActive: true,
      lastLoginAt: now,
      createdAt: now,
      passwordPlainDemo: DEMO_PASSWORD,
    },
    {
      id: "usr-tl-2",
      email: "totruong2@edpcaddie.vn",
      fullName: "Lê Thị Thu Hà (Tổ trưởng Tổ 2)",
      roles: ["caddy_supervisor"],
      scopedTeamIds: ["team-t2"],
      employeeId: "emp-tl-2",
      isActive: true,
      lastLoginAt: now,
      createdAt: now,
      passwordPlainDemo: DEMO_PASSWORD,
    },
    {
      id: "usr-tl-3",
      email: "totruong3@edpcaddie.vn",
      fullName: "Phạm Văn Khánh (Tổ trưởng Tổ 3)",
      roles: ["caddy_supervisor"],
      scopedTeamIds: ["team-t3"],
      employeeId: "emp-tl-3",
      isActive: true,
      lastLoginAt: null,
      createdAt: now,
      passwordPlainDemo: DEMO_PASSWORD,
    },
    {
      id: "usr-tl-4",
      email: "totruong4@edpcaddie.vn",
      fullName: "Hoàng Thị Mai Anh (Tổ trưởng Tổ 4)",
      roles: ["caddy_supervisor"],
      scopedTeamIds: ["team-t4"],
      employeeId: "emp-tl-4",
      isActive: true,
      lastLoginAt: null,
      createdAt: now,
      passwordPlainDemo: DEMO_PASSWORD,
    },
    {
      id: "usr-assistant",
      email: "assistant@edpcaddie.vn",
      fullName: "Ngô Thúy Quỳnh (Caddie Assistant)",
      roles: ["caddy_assistant"],
      scopedTeamIds: [],
      employeeId: "emp-as-1",
      isActive: true,
      lastLoginAt: now,
      createdAt: now,
      passwordPlainDemo: DEMO_PASSWORD,
    },
    {
      id: "usr-trainer",
      email: "trainer@edpcaddie.vn",
      fullName: "Vũ Quang Hải (Caddie Trainer)",
      roles: ["caddy_trainer"],
      scopedTeamIds: [],
      employeeId: "emp-tr-1",
      isActive: true,
      lastLoginAt: now,
      createdAt: now,
      passwordPlainDemo: DEMO_PASSWORD,
    },
    {
      id: "usr-admin",
      email: "admin@edpcaddie.vn",
      fullName: "Hoàng Phi Hùng",
      roles: ["system_admin"],
      scopedTeamIds: [],
      employeeId: null,
      isActive: true,
      lastLoginAt: now,
      createdAt: now,
      passwordPlainDemo: DEMO_PASSWORD,
    },
    {
      id: "usr-caddy-1",
      email: "caddy01@edpcaddie.vn",
      fullName: `[CD 01] ${employees.find((e) => e.id === "emp-cd-01")?.fullName || "CD 01"} (Tổ 1)`,
      roles: ["caddy_employee"],
      scopedTeamIds: [],
      employeeId: "emp-cd-01",
      isActive: true,
      lastLoginAt: now,
      createdAt: now,
      passwordPlainDemo: DEMO_PASSWORD,
    },
    {
      id: "usr-caddy-2",
      email: "caddy02@edpcaddie.vn",
      fullName: `[CD 02] ${employees.find((e) => e.id === "emp-cd-02")?.fullName || "CD 02"} (Tổ 2)`,
      roles: ["caddy_employee"],
      scopedTeamIds: [],
      employeeId: "emp-cd-02",
      isActive: true,
      lastLoginAt: null,
      createdAt: now,
      passwordPlainDemo: DEMO_PASSWORD,
    },
    {
      id: "usr-caddy-3",
      email: "caddy03@edpcaddie.vn",
      fullName: `[CD 03] ${employees.find((e) => e.id === "emp-cd-03")?.fullName || "CD 03"} (Tổ 3)`,
      roles: ["caddy_employee"],
      scopedTeamIds: [],
      employeeId: "emp-cd-03",
      isActive: true,
      lastLoginAt: null,
      createdAt: now,
      passwordPlainDemo: DEMO_PASSWORD,
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: "audit-seed-v3",
      actorUserId: "usr-admin",
      actorEmailSnapshot: "admin@edpcaddie.vn",
      actorRoleSnapshot: "system_admin",
      action: "SYSTEM_INIT",
      entityType: "system",
      entityId: "v3-phase1-phase2-seed",
      oldData: null,
      newData: {
        totalCaddies: 200,
        gom: "Trần Thị Miên",
        caddieMaster: "Nguyễn Hoài Nam",
        cdCodeFormat: "01..09, 10..99, 100..200",
        seededPenalties: penaltyRecords.length,
        seededAttendanceMarks: attendanceMarks.length,
      },
      reason:
        "Khởi tạo dữ liệu v3.0 (GOM Trần Thị Miên, CD Master Nguyễn Hoài Nam, 200 CD & dữ liệu mẫu Phạt/Nghỉ/Đổi ca)",
      createdAt: now,
    },
  ];

  const phase3 = createInitialPhase3Data({
    employees,
    reportingLines,
    teams,
  });

  const phase4 = createInitialPhase4Data({
    employees,
    teams,
    cycles: phase3.assessmentCycles,
    assignments: phase3.assessmentAssignments,
    responses: phase3.assessmentResponses,
    frameworks: phase3.competencyFrameworks,
  });

  const phase5 = createInitialPhase5Data({
    employees,
    cycles: phase3.assessmentCycles,
    assignments: phase3.assessmentAssignments,
  });

  return {
    version: SANDBOX_SCHEMA_VERSION,
    departments,
    teams,
    positions,
    users,
    employees,
    privateDetails,
    reportingLines,
    history,
    penaltyRecords,
    attendanceMarks,
    feeEntries: [],
    feePeriods: [],
    alertThresholds: { ...DEFAULT_ALERT_THRESHOLDS },
    auditLogs,
    ...phase3,
    ...phase4,
    ...phase5,
    notifications: [],
    profileChangeRequests: [],
  };
}
