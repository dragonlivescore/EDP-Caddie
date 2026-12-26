import type {
  AssessmentCycleType,
  AssessmentEvidence,
  AssessmentResponse,
  CompetencyCriterion,
  CompetencyFramework,
  CompetencyGroup,
  ScoringSummary,
  TeamType,
  TrainingMilestoneCode,
} from "@/types/domain";

export const BEHAVIOR_LEVEL_META: Record<
  1 | 2 | 3 | 4 | 5,
  { level: 1 | 2 | 3 | 4 | 5; label: string; shortLabel: string; badgeClass: string }
> = {
  1: {
    level: 1,
    label: "1 - Chưa đạt",
    shortLabel: "Chưa đạt",
    badgeClass: "bg-red-50 text-red-800 border-red-200",
  },
  2: {
    level: 2,
    label: "2 - Cần cải thiện",
    shortLabel: "Cần cải thiện",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  3: {
    level: 3,
    label: "3 - Đạt yêu cầu",
    shortLabel: "Đạt",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
  },
  4: {
    level: 4,
    label: "4 - Tốt",
    shortLabel: "Tốt",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  5: {
    level: 5,
    label: "5 - Xuất sắc",
    shortLabel: "Xuất sắc",
    badgeClass: "bg-[#fbf4e4] text-[#8a6315] border-[#e7cf96]",
  },
};

export const TRAINING_MILESTONES: Array<{
  code: TrainingMilestoneCode;
  order: number;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    code: "M1_ORIENTATION",
    order: 1,
    label: "Chặng 1: Hội nhập, Nội quy & Giao tiếp",
    shortLabel: "Chặng 1: Hội nhập",
    description: "Giờ giấc, đồng phục, bảo mật, chào hỏi và ứng xử chuẩn Dragon Golf Links.",
  },
  {
    code: "M2_GOLF_BASICS",
    order: 2,
    label: "Chặng 2: Kiến thức Golf, Luật & Sơ đồ sân",
    shortLabel: "Chặng 2: Luật & Sân",
    description: "Thuật ngữ, tên gậy, khoảng cách yardage, luật golf & etiquette.",
  },
  {
    code: "M3_CART_SAFETY",
    order: 3,
    label: "Chặng 3: Xe điện, Cảnh báo bóng & Sơ cứu",
    shortLabel: "Chặng 3: An toàn",
    description: "Hô Fore!, lái xe điện an toàn, quy trình sấm sét & sơ cấp cứu cơ bản.",
  },
  {
    code: "M4_FIELD_PRACTICE",
    order: 4,
    label: "Chặng 4: Thực địa 18 hố & Đọc Green",
    shortLabel: "Chặng 4: Thực địa",
    description: "Đọc line putt, cào hố cát, sửa divot, đáp ứng golfer & xử lý tình huống.",
  },
];

export const DISCREPANCY_THRESHOLD = 0.75;
export const MANDATORY_COMMENT_MIN_LENGTH = 20;

export interface ResponseInputItem {
  criteriaId: string;
  score: 1 | 2 | 3 | 4 | 5 | null;
  isNa: boolean;
  comment: string;
}

export interface ValidationIssue {
  criteriaId: string;
  code: string;
  message: string;
}

export interface AssessmentScopeOptions {
  employeeTeamType?: TeamType | null;
  cycleType?: AssessmentCycleType;
  unlockedMilestones?: TrainingMilestoneCode[];
  bonusAwarded?: boolean;
  bonusNote?: string | null;
  includeInactiveGroups?: boolean;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function isMonthlyGroupDirectFramework(
  framework: Pick<CompetencyFramework, "scoringMode" | "frameworkScope">,
  cycleType?: AssessmentCycleType
): boolean {
  return (
    cycleType === "monthly" ||
    framework.scoringMode === "group_direct" ||
    framework.frameworkScope === "monthly"
  );
}

export function getApplicableGroups(
  framework: CompetencyFramework,
  employeeTeamType?: TeamType | null,
  includeInactiveGroups = false
): CompetencyGroup[] {
  return [...framework.groups]
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .filter((g) => {
      if (!includeInactiveGroups && g.isActive === false) {
        return false;
      }
      if (!g.applicableTeamTypes || g.applicableTeamTypes.length === 0) {
        return true;
      }
      if (!employeeTeamType) return false;
      return g.applicableTeamTypes.includes(employeeTeamType);
    });
}

export function isCriterionUnlocked(
  criterion: Pick<CompetencyCriterion, "trainingMilestone">,
  cycleType?: AssessmentCycleType,
  unlockedMilestones?: TrainingMilestoneCode[]
): boolean {
  if (cycleType !== "new_caddie_onboarding") return true;
  if (!criterion.trainingMilestone) return true;
  return Boolean(unlockedMilestones?.includes(criterion.trainingMilestone));
}

/**
 * Tính điểm theo từng nhóm và điểm tổng (thang 1.00 - 5.00).
 * - Khung Định kỳ / Đào tạo CD Mới: 3 nhóm cốt lõi (A 40% + B 35% + C 25% = 100%).
 * - Khung Hàng tháng (6 nhóm):
 *   + 5 nhóm chính (M1 30% + M2 30% + M3 10% + M4 10% + M5 20% = 100%) tính trên thang 5.00.
 *   + Nhóm 6 Khen thưởng (isBonus = true, 5%): tháng không có khen thưởng KHÔNG tính vào mẫu số;
 *     tháng CÓ khen thưởng ốp thẳng +5% của 5 sao (+0.25 điểm) vào tổng điểm (chặn trần tối đa 5.00).
 * - Trong kỳ Đánh giá CD Mới, các tiêu chí chưa mở khóa theo tiến độ đào tạo không tính vào mẫu số.
 * - Tiêu chí chọn N/A hoặc bỏ trống bị loại khỏi mẫu số (tuyệt đối không quy thành 0).
 */
export function calculateAssessmentScores(
  framework: CompetencyFramework,
  responses: Array<Pick<AssessmentResponse, "criteriaId" | "score" | "isNa">>,
  opts?: AssessmentScopeOptions
): ScoringSummary {
  const responseMap = new Map<
    string,
    Pick<AssessmentResponse, "criteriaId" | "score" | "isNa">
  >();
  for (const r of responses) {
    responseMap.set(r.criteriaId, r);
  }

  const applicableGroups = getApplicableGroups(
    framework,
    opts?.employeeTeamType,
    opts?.includeInactiveGroups
  );

  let answeredCount = 0;
  let naCount = 0;
  let totalCriteriaCount = 0;

  let totalWeightedScoreSum = 0;
  let totalActiveGroupWeight = 0;
  let bonusPoints = 0;
  let bonusAwarded = false;

  const groupResults = applicableGroups.map((group) => {
    const sortedCriteria = [...group.criteria]
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .filter((c) =>
        isCriterionUnlocked(c, opts?.cycleType, opts?.unlockedMilestones)
      );

    if (group.isBonus) {
      const bonusCrit = sortedCriteria[0];
      const bonusResp = bonusCrit ? responseMap.get(bonusCrit.id) : undefined;
      const awarded =
        typeof opts?.bonusAwarded === "boolean"
          ? opts.bonusAwarded
          : Boolean(bonusResp && !bonusResp.isNa && bonusResp.score !== null && bonusResp.score > 0);
      if (awarded) {
        bonusAwarded = true;
        bonusPoints = round2(bonusPoints + (group.weightPercent / 100) * 5);
      }
      return {
        groupId: group.id,
        groupCode: group.code,
        groupName: group.name,
        weightPercent: group.weightPercent,
        isBonus: true,
        score: awarded ? 5 : null,
        scoredCriteriaCount: awarded ? 1 : 0,
        naCriteriaCount: awarded ? 0 : 1,
        totalCriteriaCount: sortedCriteria.length,
      };
    }

    let groupWeightedSum = 0;
    let groupActiveWeight = 0;
    let scoredCriteriaCount = 0;
    let groupNaCount = 0;

    for (const crit of sortedCriteria) {
      totalCriteriaCount += 1;
      const resp = responseMap.get(crit.id);
      if (!resp) continue;

      if (resp.isNa) {
        answeredCount += 1;
        naCount += 1;
        groupNaCount += 1;
        continue;
      }

      if (resp.score !== null && resp.score >= 1 && resp.score <= 5) {
        answeredCount += 1;
        scoredCriteriaCount += 1;
        const w = crit.weightInGroup > 0 ? crit.weightInGroup : 1;
        groupWeightedSum += resp.score * w;
        groupActiveWeight += w;
      }
    }

    const groupScore =
      groupActiveWeight > 0 ? round2(groupWeightedSum / groupActiveWeight) : null;

    if (groupScore !== null && group.weightPercent > 0) {
      totalWeightedScoreSum += groupScore * group.weightPercent;
      totalActiveGroupWeight += group.weightPercent;
    }

    return {
      groupId: group.id,
      groupCode: group.code,
      groupName: group.name,
      weightPercent: group.weightPercent,
      isBonus: false,
      score: groupScore,
      scoredCriteriaCount,
      naCriteriaCount: groupNaCount,
      totalCriteriaCount: sortedCriteria.length,
    };
  });

  const baseScore =
    totalActiveGroupWeight > 0
      ? round2(totalWeightedScoreSum / totalActiveGroupWeight)
      : null;

  const totalScore =
    baseScore !== null ? round2(Math.min(5, baseScore + bonusPoints)) : null;

  const percentOfFive =
    totalScore !== null ? round2((totalScore / 5) * 100) : null;

  return {
    totalScore,
    baseScore,
    bonusPoints,
    bonusAwarded,
    percentOfFive,
    groups: groupResults,
    answeredCount,
    naCount,
    totalCriteriaCount,
  };
}

/**
 * Kiểm tra điều kiện nộp phiếu đánh giá theo quy chế:
 * - Đánh giá Tháng (group_direct):
 *   + Bắt buộc chọn mức 1–5 cho đủ 5 nhóm chính (M1–M5).
 *   + Nhận xét chung là tùy chọn (KHÔNG bắt buộc nhận xét >= 20 ký tự hay minh chứng cho mức 1, 2, 5).
 *   + Nếu bật Khen thưởng (+5%): BẮT BUỘC nhập ghi chú lý do khen thưởng.
 * - Đánh giá Định kỳ / CD Mới:
 *   + Chỉ kiểm tra các nhóm áp dụng và tiêu chí đã mở khóa theo đào tạo.
 *   + Điểm mức 1, 2 và 5 bắt buộc có nhận xét >= 20 ký tự VÀ ít nhất 1 minh chứng đính kèm.
 */
export function validateEvaluationSubmission(
  framework: CompetencyFramework,
  responses: ResponseInputItem[],
  evidence: Array<Pick<AssessmentEvidence, "criteriaId">>,
  opts?: AssessmentScopeOptions & {
    criteriaIdFilter?: Set<string>;
  }
): { valid: boolean; errors: ValidationIssue[] } {
  const responseMap = new Map<string, ResponseInputItem>();
  for (const r of responses) {
    responseMap.set(r.criteriaId, r);
  }

  const evidenceCountMap = new Map<string, number>();
  for (const ev of evidence) {
    evidenceCountMap.set(
      ev.criteriaId,
      (evidenceCountMap.get(ev.criteriaId) ?? 0) + 1
    );
  }

  const isMonthly = isMonthlyGroupDirectFramework(framework, opts?.cycleType);
  const errors: ValidationIssue[] = [];
  const applicableGroups = getApplicableGroups(
    framework,
    opts?.employeeTeamType,
    opts?.includeInactiveGroups
  );

  for (const group of applicableGroups) {
    if (group.isBonus) {
      const bonusCrit = group.criteria[0];
      const bonusResp = bonusCrit ? responseMap.get(bonusCrit.id) : undefined;
      const awarded =
        typeof opts?.bonusAwarded === "boolean"
          ? opts.bonusAwarded
          : Boolean(bonusResp && !bonusResp.isNa && bonusResp.score !== null && bonusResp.score > 0);
      if (awarded) {
        const noteText = (opts?.bonusNote ?? bonusResp?.comment ?? "").trim();
        if (noteText.length < 3) {
          errors.push({
            criteriaId: bonusCrit?.id ?? group.id,
            code: group.code,
            message:
              "Khi bật Khen thưởng (+5%), bắt buộc nhập ghi chú lý do khen thưởng (tối thiểu 3 ký tự).",
          });
        }
      }
      continue;
    }

    const sortedCriteria = [...group.criteria]
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .filter((c) =>
        isCriterionUnlocked(c, opts?.cycleType, opts?.unlockedMilestones)
      );

    for (const crit of sortedCriteria) {
      if (opts?.criteriaIdFilter && !opts.criteriaIdFilter.has(crit.id)) {
        continue;
      }

      const resp = responseMap.get(crit.id);
      if (!resp || (!resp.isNa && resp.score === null)) {
        if (crit.isRequired) {
          errors.push({
            criteriaId: crit.id,
            code: isMonthly ? group.code : crit.code,
            message: isMonthly
              ? `Nhóm "${group.name}" chưa được chấm điểm (chọn bậc 1–5).`
              : `Tiêu chí ${crit.code} (${crit.name}) chưa được chấm điểm.`,
          });
        }
        continue;
      }

      if (resp.isNa) {
        if (!crit.allowNa) {
          errors.push({
            criteriaId: crit.id,
            code: isMonthly ? group.code : crit.code,
            message: isMonthly
              ? `Nhóm "${group.name}" không cho phép chọn N/A.`
              : `Tiêu chí ${crit.code} không cho phép chọn N/A.`,
          });
        }
        continue;
      }

      if (resp.score === null || resp.score < 1 || resp.score > 5) {
        errors.push({
          criteriaId: crit.id,
          code: isMonthly ? group.code : crit.code,
          message: `Nhóm/tiêu chí ${crit.name} có mức điểm không hợp lệ.`,
        });
        continue;
      }

      // Đánh giá tháng: ghi chú tùy chọn, bỏ bắt buộc nhận xét >= 20 ký tự & minh chứng
      if (!isMonthly && (resp.score === 1 || resp.score === 2 || resp.score === 5)) {
        const commentLen = resp.comment.trim().length;
        if (commentLen < MANDATORY_COMMENT_MIN_LENGTH) {
          errors.push({
            criteriaId: crit.id,
            code: crit.code,
            message: `Tiêu chí ${crit.code} đạt mức ${resp.score} bắt buộc nhập nhận xét tối thiểu ${MANDATORY_COMMENT_MIN_LENGTH} ký tự (hiện tại ${commentLen}).`,
          });
        }
        const evCount = evidenceCountMap.get(crit.id) ?? 0;
        if (evCount < 1) {
          errors.push({
            criteriaId: crit.id,
            code: crit.code,
            message: `Tiêu chí ${crit.code} đạt mức ${resp.score} bắt buộc đính kèm tối thiểu 1 minh chứng cụ thể.`,
          });
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function calculateDiscrepancy(
  selfTotal: number | null,
  managerTotal: number | null
): { gap: number; isLargeDiscrepancy: boolean } {
  if (selfTotal === null || managerTotal === null) {
    return { gap: 0, isLargeDiscrepancy: false };
  }
  const gap = round2(Math.abs(selfTotal - managerTotal));
  return {
    gap,
    isLargeDiscrepancy: gap >= DISCREPANCY_THRESHOLD,
  };
}

export function getPerformanceBand(score: number | null): {
  key: "outstanding" | "good" | "meets" | "needs_improvement" | "unsatisfactory" | "unscored";
  label: string;
  badgeClass: string;
} {
  if (score === null) {
    return {
      key: "unscored",
      label: "Chưa có điểm",
      badgeClass: "bg-stone-100 text-stone-600 border-stone-200",
    };
  }
  if (score >= 4.5) {
    return {
      key: "outstanding",
      label: "Xuất sắc (4.50–5.00)",
      badgeClass: "bg-[#fbf4e4] text-[#8a6315] border-[#e7cf96]",
    };
  }
  if (score >= 3.75) {
    return {
      key: "good",
      label: "Tốt (3.75–4.49)",
      badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    };
  }
  if (score >= 3.0) {
    return {
      key: "meets",
      label: "Đạt yêu cầu (3.00–3.74)",
      badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
    };
  }
  if (score >= 2.0) {
    return {
      key: "needs_improvement",
      label: "Cần cải thiện (2.00–2.99)",
      badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }
  return {
    key: "unsatisfactory",
    label: "Chưa đạt (< 2.00)",
    badgeClass: "bg-red-50 text-red-800 border-red-200",
  };
}

/**
 * Chia 4 nấc mỗi sao (0%, 25%, 50%, 75%, 100%) để hiển thị trực quan từ trắng đến đầy.
 */
export function scoreToQuarterStars(score: number | null): number | null {
  if (score === null || Number.isNaN(score)) return null;
  const clamped = Math.min(5, Math.max(0, score));
  return Math.round(clamped * 4) / 4;
}

export function scoreToPublicStars(score: number | null): number | null {
  return scoreToQuarterStars(score);
}

export const COMPETENCY_GROUP_DISPLAY: Record<
  string,
  { shortCode: string; groupLabel: string; name: string }
> = {
  A: { shortCode: "N1", groupLabel: "Nhóm 1", name: "Chuyên môn, nghiệp vụ" },
  B: { shortCode: "N2", groupLabel: "Nhóm 2", name: "Dịch vụ khách hàng" },
  C: { shortCode: "N3", groupLabel: "Nhóm 3", name: "Ý thức, kỷ luật" },
  // Legacy mapping giữ lại để hiển thị dữ liệu lịch sử cũ nếu có
  E: { shortCode: "N4", groupLabel: "Nhóm 4", name: "Hỗ trợ & Đào tạo" },
  M1: { shortCode: "M1", groupLabel: "Nhóm 1", name: "Ý thức, thái độ làm việc" },
  M2: { shortCode: "M2", groupLabel: "Nhóm 2", name: "Nghiệp vụ chuyên môn" },
  M3: { shortCode: "M3", groupLabel: "Nhóm 3", name: "Kỹ năng giao tiếp" },
  M4: { shortCode: "M4", groupLabel: "Nhóm 4", name: "Ngoại ngữ" },
  M5: { shortCode: "M5", groupLabel: "Nhóm 5", name: "Kỷ luật" },
  M6: { shortCode: "M6", groupLabel: "Khen thưởng", name: "Khen thưởng (+5%)" },
};

export function formatCompetencyGroupShortCode(code: string | null | undefined): string {
  if (!code) return "N1";
  return COMPETENCY_GROUP_DISPLAY[code]?.shortCode ?? code;
}

export function formatCompetencyGroupLabel(code: string | null | undefined): string {
  if (!code) return "Nhóm 1";
  return COMPETENCY_GROUP_DISPLAY[code]?.groupLabel ?? `Nhóm ${code}`;
}

export function formatCriterionDisplayCode(code: string | null | undefined): string {
  if (!code) return "";
  const match = code.trim().match(/^([ABCE])(\d+)$/i);
  if (!match) return code;
  const prefixMap: Record<string, string> = { A: "1", B: "2", C: "3", E: "4" };
  const mapped = prefixMap[match[1]!.toUpperCase()];
  return mapped ? `${mapped}.${match[2]}` : code;
}
