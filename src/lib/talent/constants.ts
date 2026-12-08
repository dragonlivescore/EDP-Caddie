import type {
  NineBoxCode,
  PotentialCriterionCode,
  TalentBand,
} from "@/types/domain";

export const POTENTIAL_CRITERIA: Array<{
  code: PotentialCriterionCode;
  name: string;
  description: string;
}> = [
  {
    code: "POT1",
    name: "Tư duy học hỏi & tiếp thu nhanh",
    description: "Chủ động học luật golf, ngoại ngữ và chuẩn hóa kỹ năng mới.",
  },
  {
    code: "POT2",
    name: "Khả năng kèm cặp & chia sẻ đồng nghiệp",
    description: "Sẵn sàng hướng dẫn CD mới và hỗ trợ đồng đội trên sân.",
  },
  {
    code: "POT3",
    name: "Bình tĩnh xử lý tình huống áp lực",
    description: "Giữ thái độ chuyên nghiệp khi gặp khách khó hoặc kẹt pace.",
  },
  {
    code: "POT4",
    name: "Tinh thần kỷ luật & làm gương",
    description: "Tuân thủ giờ giấc, đồng phục và quy trình vận hành ổn định.",
  },
  {
    code: "POT5",
    name: "Khả năng điều phối & tổ chức nhóm",
    description: "Sắp xếp công việc khoa học, phối hợp nhịp nhàng giữa các tổ.",
  },
  {
    code: "POT6",
    name: "Định hướng phục vụ khách hàng VIP",
    description: "Tạo ấn tượng tốt và nâng tầm trải nghiệm khách tại Dragon Golf Links.",
  },
  {
    code: "POT7",
    name: "Sáng kiến cải tiến vận hành",
    description: "Đề xuất giải pháp thực tế giúp giảm sai sót hoặc tăng hiệu suất.",
  },
  {
    code: "POT8",
    name: "Cam kết gắn bó dài hạn",
    description: "Ổn định công tác, sẵn sàng nhận nhiệm vụ mở rộng khi được giao.",
  },
];

export const NINE_BOX_DEFINITIONS: Array<{
  code: NineBoxCode;
  performanceBand: TalentBand;
  potentialBand: TalentBand;
  label: string;
  shortDesc: string;
  badgeClass: string;
}> = [
  {
    code: "B9",
    performanceBand: "high",
    potentialBand: "high",
    label: "Ngôi sao nòng cốt (Star)",
    shortDesc: "Ưu tiên quy hoạch Tổ trưởng / CD Master",
    badgeClass: "bg-emerald-50 border-emerald-300 text-emerald-950",
  },
  {
    code: "B8",
    performanceBand: "medium",
    potentialBand: "high",
    label: "Tiềm năng cao (High Potential)",
    shortDesc: "Kèm cặp nâng hiệu suất ổn định",
    badgeClass: "bg-teal-50 border-teal-300 text-teal-950",
  },
  {
    code: "B7",
    performanceBand: "low",
    potentialBand: "high",
    label: "Tiềm năng chưa khai phá",
    shortDesc: "Tìm nguyên nhân & đào tạo bổ sung",
    badgeClass: "bg-amber-50 border-amber-300 text-amber-950",
  },
  {
    code: "B6",
    performanceBand: "high",
    potentialBand: "medium",
    label: "Chuyên gia vững vàng (Core Star)",
    shortDesc: "Phù hợp Mentor / Trainer chuyên môn",
    badgeClass: "bg-emerald-50/70 border-emerald-200 text-emerald-900",
  },
  {
    code: "B5",
    performanceBand: "medium",
    potentialBand: "medium",
    label: "Lực lượng ổn định (Core)",
    shortDesc: "Duy trì phong độ & phát triển IDP",
    badgeClass: "bg-sky-50 border-sky-200 text-sky-900",
  },
  {
    code: "B4",
    performanceBand: "low",
    potentialBand: "medium",
    label: "Cần củng cố hiệu suất",
    shortDesc: "Theo dõi sát KPI & IDP 30–60 ngày",
    badgeClass: "bg-orange-50 border-orange-200 text-orange-900",
  },
  {
    code: "B3",
    performanceBand: "high",
    potentialBand: "low",
    label: "Kỹ thuật tốt — Ổn định vai trò",
    shortDesc: "Giữ vai trò chuyên sâu hiện tại",
    badgeClass: "bg-stone-50 border-stone-300 text-stone-800",
  },
  {
    code: "B2",
    performanceBand: "medium",
    potentialBand: "low",
    label: "Đạt chuẩn cơ bản",
    shortDesc: "Cần nâng tính chủ động & kỹ năng",
    badgeClass: "bg-stone-100 border-stone-300 text-stone-800",
  },
  {
    code: "B1",
    performanceBand: "low",
    potentialBand: "low",
    label: "Cần cảnh báo & kế hoạch cải thiện",
    shortDesc: "Rà soát vi phạm, đào tạo lại",
    badgeClass: "bg-red-50 border-red-300 text-red-900",
  },
];

export interface CareerLadderStepDef {
  stepOrder: number;
  positionCode: string;
  label: string;
  minScore: number;
  minTenureMonths: number;
  maxPenaltyDays6m: number;
  requiredCourseCodes: string[];
}

/**
 * [Q3] Trần lộ trình thăng tiến dừng tại Caddie Master (tuyệt đối không đưa GOM).
 */
export const CAREER_PATH_LADDER: CareerLadderStepDef[] = [
  {
    stepOrder: 1,
    positionCode: "CADDIE_C",
    label: "Caddie Hạng C",
    minScore: 2.5,
    minTenureMonths: 0,
    maxPenaltyDays6m: 5,
    requiredCourseCodes: ["CRS-M1-ORIENT"],
  },
  {
    stepOrder: 2,
    positionCode: "CADDIE_B",
    label: "Caddie Hạng B",
    minScore: 3.2,
    minTenureMonths: 6,
    maxPenaltyDays6m: 3,
    requiredCourseCodes: ["CRS-M2-GOLF", "CRS-M3-CART"],
  },
  {
    stepOrder: 3,
    positionCode: "CADDIE_A",
    label: "Caddie Hạng A",
    minScore: 3.8,
    minTenureMonths: 12,
    maxPenaltyDays6m: 1,
    requiredCourseCodes: ["CRS-M4-FIELD", "CRS-A-VIP"],
  },
  {
    stepOrder: 4,
    positionCode: "CADDIE_ASSISTANT",
    label: "Caddie Assistant",
    minScore: 3.9,
    minTenureMonths: 18,
    maxPenaltyDays6m: 1,
    requiredCourseCodes: ["CRS-E-COACH"],
  },
  {
    stepOrder: 5,
    positionCode: "CADDIE_TRAINER",
    label: "Caddie Trainer",
    minScore: 4.1,
    minTenureMonths: 24,
    maxPenaltyDays6m: 0.5,
    requiredCourseCodes: ["CRS-E-COACH"],
  },
  {
    stepOrder: 6,
    positionCode: "TEAM_LEADER",
    label: "Tổ trưởng",
    minScore: 4.2,
    minTenureMonths: 30,
    maxPenaltyDays6m: 0.5,
    requiredCourseCodes: ["CRS-E-COACH"],
  },
  {
    stepOrder: 7,
    positionCode: "CADDIE_MASTER",
    label: "Caddie Master (Trần lộ trình)",
    minScore: 4.4,
    minTenureMonths: 48,
    maxPenaltyDays6m: 0,
    requiredCourseCodes: ["CRS-E-COACH"],
  },
];

export function scoreToTalentBand(score: number | null): TalentBand {
  if (score === null) return "medium";
  if (score >= 3.8) return "high";
  if (score >= 2.8) return "medium";
  return "low";
}

export function bandsToBoxCode(
  performanceBand: TalentBand,
  potentialBand: TalentBand
): NineBoxCode {
  const match = NINE_BOX_DEFINITIONS.find(
    (d) =>
      d.performanceBand === performanceBand &&
      d.potentialBand === potentialBand
  );
  return match?.code ?? "B5";
}

export function boxCodeToBands(boxCode: NineBoxCode): {
  performanceBand: TalentBand;
  potentialBand: TalentBand;
} {
  const match = NINE_BOX_DEFINITIONS.find((d) => d.code === boxCode);
  return {
    performanceBand: match?.performanceBand ?? "medium",
    potentialBand: match?.potentialBand ?? "medium",
  };
}
