import { normalizeVietnamese } from "@/lib/utils";
import type {
  AuditLogEntry,
  CaddieGrade,
  ContractType,
  Department,
  Employee,
  EmployeeHistoryEvent,
  EmployeePrivateDetails,
  LanguageSkill,
  Position,
  ReportingLine,
  Team,
  UserAccount,
} from "@/types/domain";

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
  auditLogs: AuditLogEntry[];
}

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

function pad3(n: number): string {
  return String(n).padStart(3, "0");
}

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
      name: "Bộ phận Caddie",
      description: "Quản lý vận hành, đánh giá và phát triển đội ngũ ~200 Caddie sân golf",
    },
  ];

  const teams: Team[] = [
    { id: "team-t1", departmentId: deptId, code: "T1", name: "Tổ 1", teamType: "caddie_squad", leadEmployeeId: "emp-tl-1" },
    { id: "team-t2", departmentId: deptId, code: "T2", name: "Tổ 2", teamType: "caddie_squad", leadEmployeeId: "emp-tl-2" },
    { id: "team-t3", departmentId: deptId, code: "T3", name: "Tổ 3", teamType: "caddie_squad", leadEmployeeId: "emp-tl-3" },
    { id: "team-t4", departmentId: deptId, code: "T4", name: "Tổ 4", teamType: "caddie_squad", leadEmployeeId: "emp-tl-4" },
    { id: "team-assistant", departmentId: deptId, code: "ASSISTANT_TEAM", name: "Đội Caddie Assistant", teamType: "assistant_squad", leadEmployeeId: "emp-as-1" },
    { id: "team-trainer", departmentId: deptId, code: "TRAINER_TEAM", name: "Đội Caddie Trainer", teamType: "trainer_squad", leadEmployeeId: "emp-tr-1" },
    { id: "team-mgmt", departmentId: deptId, code: "MGMT", name: "Ban Quản lý Caddie", teamType: "management", leadEmployeeId: "emp-cm-1" },
  ];

  const positions: Position[] = [
    { id: "pos-caddie-c", code: "CADDIE_C", name: "Caddie Hạng C", track: "specialist", levelOrder: 1, isKeySuccessionRole: false, description: "Nền tảng nghiệp vụ sân & tác phong chuẩn" },
    { id: "pos-caddie-b", code: "CADDIE_B", name: "Caddie Hạng B", track: "specialist", levelOrder: 2, isKeySuccessionRole: false, description: "Thực hiện độc lập, ổn định, ngoại ngữ cơ bản" },
    { id: "pos-caddie-a", code: "CADDIE_A", name: "Caddie Hạng A", track: "specialist", levelOrder: 3, isKeySuccessionRole: false, description: "Chuyên môn cao, phục vụ khách VIP & quốc tế" },
    { id: "pos-assistant", code: "CADDIE_ASSISTANT", name: "Caddie Assistant", track: "management", levelOrder: 4, isKeySuccessionRole: true, description: "Đội hỗ trợ vận hành, điều phối và kiểm tra dịch vụ" },
    { id: "pos-trainer", code: "CADDIE_TRAINER", name: "Caddie Trainer", track: "training", levelOrder: 5, isKeySuccessionRole: true, description: "Đội đào tạo nghiệp vụ, chấm kỹ năng & kèm cặp" },
    { id: "pos-leader", code: "TEAM_LEADER", name: "Tổ trưởng", track: "management", levelOrder: 6, isKeySuccessionRole: true, description: "Quản lý trực tiếp Tổ 1–4 (~50 Caddie/Tổ)" },
    { id: "pos-master", code: "CADDIE_MASTER", name: "Caddie Master", track: "management", levelOrder: 7, isKeySuccessionRole: true, description: "Trưởng bộ phận Caddie — toàn quyền 200 nhân sự" },
  ];

  const employees: Employee[] = [];
  const privateDetails: EmployeePrivateDetails[] = [];
  const reportingLines: ReportingLine[] = [];
  const history: EmployeeHistoryEvent[] = [];

  const pushStaff = (opts: {
    id: string;
    userId: string | null;
    code: string;
    bib: string | null;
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
    employees.push({
      id: opts.id,
      userId: opts.userId,
      employeeCode: opts.code,
      bibNumber: opts.bib,
      fullName: opts.name,
      fullNameNormalized: normalizeVietnamese(opts.name),
      avatarUrl: null,
      hireDate: opts.hireDate,
      departmentId: deptId,
      teamId: opts.teamId,
      positionId: opts.positionId,
      contractType: opts.contractType,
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
      updatedBy: "usr-admin",
      updatedAt: now,
    });

    history.push({
      id: `hist-hire-${opts.id}`,
      employeeId: opts.id,
      eventType: "hire",
      eventDate: opts.hireDate,
      title: "Tiếp nhận vào Bộ phận Caddie",
      description: `Khởi tạo hồ sơ nhân sự ${opts.code} (${opts.contractType === "full_time" ? "Full-time" : "Part-time"})`,
      oldValue: null,
      newValue: {
        teamId: opts.teamId,
        positionId: opts.positionId,
        caddieGrade: opts.grade,
        contractType: opts.contractType,
      },
      recordedBy: "usr-hr",
      recordedByName: "Phạm Thị Minh Châu (HR)",
      createdAt: now,
    });
  };

  // 1. Caddie Master (1)
  pushStaff({
    id: "emp-cm-1",
    userId: "usr-master",
    code: "CM001",
    bib: null,
    name: "Nguyễn Quốc Bảo",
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
    adminNotes: "Caddie Master phụ trách điều hành chung bộ phận 200 Caddie.",
  });

  // 2. 4 Tổ trưởng (Tổ 1..4)
  const leaders = [
    { id: "emp-tl-1", uid: "usr-tl-1", code: "TL001", name: "Trần Minh Đức", teamId: "team-t1", dob: "1990-02-18", gender: "Nam", phone: "0902000001" },
    { id: "emp-tl-2", uid: "usr-tl-2", code: "TL002", name: "Lê Thị Thu Hà", teamId: "team-t2", dob: "1991-07-22", gender: "Nữ", phone: "0902000002" },
    { id: "emp-tl-3", uid: "usr-tl-3", code: "TL003", name: "Phạm Văn Khánh", teamId: "team-t3", dob: "1989-11-05", gender: "Nam", phone: "0902000003" },
    { id: "emp-tl-4", uid: "usr-tl-4", code: "TL004", name: "Hoàng Thị Mai Anh", teamId: "team-t4", dob: "1992-04-12", gender: "Nữ", phone: "0902000004" },
  ];

  leaders.forEach((l, idx) => {
    pushStaff({
      id: l.id,
      userId: l.uid,
      code: l.code,
      bib: null,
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
      adminNotes: `Tổ trưởng phụ trách trực tiếp Tổ ${idx + 1}.`,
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
    { id: "emp-tr-1", uid: "usr-trainer", code: "TR001", name: "Vũ Quang Hải", dob: "1991-09-10", gender: "Nam", phone: "0903000001" },
    { id: "emp-tr-2", uid: null, code: "TR002", name: "Đặng Thị Thanh Tâm", dob: "1993-01-25", gender: "Nữ", phone: "0903000002" },
    { id: "emp-tr-3", uid: null, code: "TR003", name: "Bùi Đức Thành", dob: "1992-12-03", gender: "Nam", phone: "0903000003" },
  ];
  trainers.forEach((t, idx) => {
    pushStaff({
      id: t.id,
      userId: t.uid,
      code: t.code,
      bib: null,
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
    { id: "emp-as-1", uid: "usr-assistant", code: "AS001", name: "Ngô Thúy Quỳnh", dob: "1995-06-18", gender: "Nữ", phone: "0904000001" },
    { id: "emp-as-2", uid: null, code: "AS002", name: "Đỗ Xuân Trường", dob: "1996-08-29", gender: "Nam", phone: "0904000002" },
    { id: "emp-as-3", uid: null, code: "AS003", name: "Phan Ngọc Diệp", dob: "1997-03-11", gender: "Nữ", phone: "0904000003" },
  ];
  assistants.forEach((a, idx) => {
    pushStaff({
      id: a.id,
      userId: a.uid,
      code: a.code,
      bib: null,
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
      adminNotes: "Thành viên Đội Caddie Assistant — hỗ trợ vận hành & duyệt QR.",
    });
    reportingLines.push({
      id: `rl-${a.id}-tr`,
      employeeId: a.id,
      managerEmployeeId: "emp-tr-1",
      relationshipType: "assigned_trainer",
      isPrimary: true,
      effectiveFrom: "2024-01-01",
      effectiveTo: null,
    });
  });

  // 5. 200 Nhân viên Caddie (CD001..CD200, Bib 001..200) chia đều Tổ 1–4 (50/Tổ)
  const squadTeamIds = ["team-t1", "team-t2", "team-t3", "team-t4"];
  const leaderIds = ["emp-tl-1", "emp-tl-2", "emp-tl-3", "emp-tl-4"];
  const trainerIds = ["emp-tr-1", "emp-tr-2", "emp-tr-3"];

  for (let i = 1; i <= 200; i++) {
    const teamIdx = (i - 1) % 4;
    const teamId = squadTeamIds[teamIdx];
    const isProbation = i > 192; // 8 Caddie mới chưa có kỳ đánh giá chính thức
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

    const empId = `emp-cd-${pad3(i)}`;
    const userId = i === 1 ? "usr-caddy-1" : i === 2 ? "usr-caddy-2" : null;

    pushStaff({
      id: empId,
      userId,
      code: `CD${pad3(i)}`,
      bib: pad3(i),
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
      isPublic: true,
      gender: isMale ? "Nam" : "Nữ",
      dob: `${1993 + (i % 10)}-${String((i % 12) + 1).padStart(2, "0")}-${String(((i * 3) % 27) + 1).padStart(2, "0")}`,
      phone: `09${String(10000000 + i * 137).slice(0, 8)}`,
      adminNotes: `Hồ sơ giả lập CD${pad3(i)} — Tổ ${teamIdx + 1}, Hạng ${grade}, ${contractType === "full_time" ? "Full-time" : "Part-time"}.`,
    });

    // Direct supervisor (Tổ trưởng Tổ 1..4)
    reportingLines.push({
      id: `rl-${empId}-sup`,
      employeeId: empId,
      managerEmployeeId: leaderIds[teamIdx],
      relationshipType: "direct_supervisor",
      isPrimary: true,
      effectiveFrom: hireDate,
      effectiveTo: null,
    });

    // Assigned Trainer (đánh giá nghiệp vụ)
    reportingLines.push({
      id: `rl-${empId}-trn`,
      employeeId: empId,
      managerEmployeeId: trainerIds[i % trainerIds.length],
      relationshipType: "assigned_trainer",
      isPrimary: false,
      effectiveFrom: hireDate,
      effectiveTo: null,
    });

    // Add realistic extra career history for Grade A/B caddies
    if (!isProbation && grade === "A") {
      history.push({
        id: `hist-grade-${empId}`,
        employeeId: empId,
        eventType: "grade_change",
        eventDate: "2025-07-01",
        title: "Nâng bậc lên Caddie Hạng A",
        description: "Đạt xuất sắc kỳ đánh giá năng lực 6 tháng đầu năm và chứng chỉ Tiếng Anh Golf.",
        oldValue: { caddieGrade: "B", positionId: "pos-caddie-b" },
        newValue: { caddieGrade: "A", positionId: "pos-caddie-a" },
        recordedBy: "usr-master",
        recordedByName: "Nguyễn Quốc Bảo (Caddie Master)",
        createdAt: "2025-07-02T08:00:00.000Z",
      });
    } else if (!isProbation && grade === "B" && i <= 40) {
      history.push({
        id: `hist-grade-${empId}`,
        employeeId: empId,
        eventType: "grade_change",
        eventDate: "2026-01-15",
        title: "Nâng bậc lên Caddie Hạng B",
        description: "Hoàn thành khóa Luật Golf & An toàn xe điện, điểm đánh giá đạt chuẩn Hạng B.",
        oldValue: { caddieGrade: "C", positionId: "pos-caddie-c" },
        newValue: { caddieGrade: "B", positionId: "pos-caddie-b" },
        recordedBy: "usr-master",
        recordedByName: "Nguyễn Quốc Bảo (Caddie Master)",
        createdAt: "2026-01-15T09:30:00.000Z",
      });
    }
  }

  // 6. Demo User Accounts covering ALL 7 roles (including 2 Tổ trưởng & 2 Caddie for scope testing)
  const users: UserAccount[] = [
    {
      id: "usr-admin",
      email: "admin@edpcaddie.vn",
      fullName: "Lê Minh Hoàng (System Admin)",
      roles: ["system_admin"],
      scopedTeamIds: [],
      employeeId: null,
      isActive: true,
      lastLoginAt: now,
      createdAt: now,
      passwordPlainDemo: DEMO_PASSWORD,
    },
    {
      id: "usr-master",
      email: "master@edpcaddie.vn",
      fullName: "Nguyễn Quốc Bảo (Caddie Master)",
      roles: ["caddy_manager"],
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
      id: "usr-hr",
      email: "hr@edpcaddie.vn",
      fullName: "Phạm Thị Minh Châu (HR / Nhân sự)",
      roles: ["hr"],
      scopedTeamIds: [],
      employeeId: null,
      isActive: true,
      lastLoginAt: now,
      createdAt: now,
      passwordPlainDemo: DEMO_PASSWORD,
    },
    {
      id: "usr-caddy-1",
      email: "caddy001@edpcaddie.vn",
      fullName: `${employees.find((e) => e.id === "emp-cd-001")?.fullName || "Caddy 001"} (CD001 — Tổ 1)`,
      roles: ["caddy_employee"],
      scopedTeamIds: [],
      employeeId: "emp-cd-001",
      isActive: true,
      lastLoginAt: now,
      createdAt: now,
      passwordPlainDemo: DEMO_PASSWORD,
    },
    {
      id: "usr-caddy-2",
      email: "caddy002@edpcaddie.vn",
      fullName: `${employees.find((e) => e.id === "emp-cd-002")?.fullName || "Caddy 002"} (CD002 — Tổ 2)`,
      roles: ["caddy_employee"],
      scopedTeamIds: [],
      employeeId: "emp-cd-002",
      isActive: true,
      lastLoginAt: null,
      createdAt: now,
      passwordPlainDemo: DEMO_PASSWORD,
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: "audit-seed-1",
      actorUserId: "usr-admin",
      actorEmailSnapshot: "admin@edpcaddie.vn",
      actorRoleSnapshot: "system_admin",
      action: "SYSTEM_INIT",
      entityType: "system",
      entityId: "phase-1-seed",
      oldData: null,
      newData: {
        totalCaddies: 200,
        teams: ["Tổ 1", "Tổ 2", "Tổ 3", "Tổ 4"],
        grades: ["A", "B", "C"],
        assessmentCycleDefault: "6 tháng (semi_annual)",
      },
      reason: "Khởi tạo dữ liệu giả lập Phase 1 (200 Caddie + 7 vai trò chuẩn)",
      createdAt: now,
    },
  ];

  return {
    version: 1,
    departments,
    teams,
    positions,
    users,
    employees,
    privateDetails,
    reportingLines,
    history,
    auditLogs,
  };
}
