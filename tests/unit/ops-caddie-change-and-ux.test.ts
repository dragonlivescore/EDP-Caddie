import { beforeEach, describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  getOpsStatisticsForUser,
  listEmployeesForUser,
  recordAttendanceMarkForUser,
  resetSandboxDatabase,
} from "@/lib/data/repository";
import { buildOpsStatisticsWorkbook } from "@/lib/excel/ops-excel";
import { CAREER_PATH_LADDER } from "@/lib/talent/constants";
import {
  getCareerPathForUser,
  getSuccessionOverviewForUser,
} from "@/lib/talent/repository";
import { getActionableSelfAssessments } from "@/lib/assessments/self-assessment-helpers";
import {
  createCycleForUser,
  deleteCycleForUser,
  listCyclesForUser,
  updateCycleDetailsForUser,
  updateCycleStatusForUser,
} from "@/lib/assessments/repository";
import type {
  AssessmentAssignmentListItem,
  AssessmentCycle,
  SessionUser,
} from "@/types/domain";

const MASTER_USER: SessionUser = {
  id: "usr-master",
  email: "master@edpcaddie.vn",
  fullName: "Nguyễn Hoài Nam (Caddie Master)",
  roles: ["caddy_master"],
  primaryRole: "caddy_master",
  scopedTeamIds: [],
  primaryTeamId: null,
  employeeId: "emp-cm-1",
  mode: "sandbox",
};

describe("Ops caddie change tracking, clean career labels & self-assessment CTA", () => {
  beforeEach(() => {
    resetSandboxDatabase(MASTER_USER);
  });

  it("tracks guest-requested and self-requested caddie changes separately from shift swaps and exports to Excel", () => {
    const caddies = listEmployeesForUser(MASTER_USER, { onlyCaddies: true });
    const target = caddies[0];
    expect(target).toBeTruthy();

    const before = getOpsStatisticsForUser(MASTER_USER, {
      fromDate: "2026-12-01",
      toDate: "2026-12-31",
      employeeId: target.id,
    });
    const prevShiftSwaps = before.byCaddie[0]?.shiftSwapCount ?? 0;

    recordAttendanceMarkForUser(MASTER_USER, {
      employeeId: target.id,
      markType: "caddie_change_guest",
      markDate: "2026-12-10",
      note: "Khách yêu cầu đổi ở hố 9",
    });
    recordAttendanceMarkForUser(MASTER_USER, {
      employeeId: target.id,
      markType: "caddie_change_self",
      markDate: "2026-12-11",
      note: "Caddie xin đổi do chóng mặt",
    });

    const after = getOpsStatisticsForUser(MASTER_USER, {
      fromDate: "2026-12-01",
      toDate: "2026-12-31",
      employeeId: target.id,
    });

    expect(after.byCaddie[0]?.guestRequestedChangeCount).toBe(1);
    expect(after.byCaddie[0]?.selfRequestedChangeCount).toBe(1);
    expect(after.byCaddie[0]?.caddieChangeCount).toBe(2);
    expect(after.byCaddie[0]?.shiftSwapCount).toBe(prevShiftSwaps);
    expect(after.totals.guestRequestedChangeCount).toBe(1);
    expect(after.totals.selfRequestedChangeCount).toBe(1);
    expect(after.totals.caddieChangeCount).toBe(2);

    const buf = buildOpsStatisticsWorkbook(after);
    const wb = XLSX.read(buf, { type: "buffer" });
    const summaryRows = XLSX.utils.sheet_to_json<unknown[]>(
      wb.Sheets["TongHop_TheoCD"],
      { header: 1 }
    );
    const headerRow = summaryRows[2] as string[];
    expect(headerRow).toContain("Bị khách đòi đổi CD");
    expect(headerRow).toContain("Xin đổi CD (phục vụ khách)");

    const detailRows = XLSX.utils.sheet_to_json<unknown[]>(
      wb.Sheets["ChiTiet_Nghi_DoiCa"],
      { header: 1 }
    );
    const markLabels = detailRows.slice(1).map((r) => String(r[4] ?? ""));
    expect(markLabels).toContain("Bị khách đòi đổi CD");
    expect(markLabels).toContain("Xin đổi CD (phục vụ khách)");
  });

  it("removes internal ceiling phrases from career ladder and succession labels", () => {
    for (const step of CAREER_PATH_LADDER) {
      expect(step.label).not.toContain("Trần lộ trình");
      expect(step.label).not.toContain("Trần đến CD Master");
    }

    const caddies = listEmployeesForUser(MASTER_USER, { onlyCaddies: true });
    const career = getCareerPathForUser(MASTER_USER, caddies[0].id);
    expect(career.ceilingNote).not.toContain("trần");
    expect(career.ceilingNote).not.toContain("Trần");

    const succession = getSuccessionOverviewForUser(MASTER_USER);
    for (const slot of succession.slots) {
      expect(slot.slotLabel).not.toContain("Trần lộ trình");
      for (const cand of slot.candidates) {
        expect(cand.targetPositionLabel).not.toContain("Trần kế nhiệm");
      }
    }
  });

  it("identifies actionable self-assessments and excludes locked or submitted ones", () => {
    const baseCycle: AssessmentCycle = {
      id: "cyc-1",
      code: "EDP-2026-H2",
      name: "Kỳ Đánh giá H2/2026",
      cycleType: "periodic",
      periodType: "semi_annual",
      startDate: "2026-07-01",
      endDate: "2026-12-31",
      selfReviewDeadline: "2026-12-25",
      managerReviewDeadline: "2026-12-30",
      frameworkId: "fw-1",
      status: "self_review",
      penaltyDeductionMode: "reference_only",
      createdBy: "usr-master",
      publishedBy: null,
      publishedAt: null,
      lockedBy: null,
      lockedAt: null,
      createdAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-01T00:00:00Z",
    };

    const baseAssignment = {
      id: "asg-1",
      cycleId: "cyc-1",
      employeeId: "emp-1",
      status: "not_started",
    } as AssessmentAssignmentListItem;

    const actionable = getActionableSelfAssessments([
      { cycle: baseCycle, assignment: baseAssignment },
      {
        cycle: { ...baseCycle, id: "cyc-2", status: "self_review" },
        assignment: { ...baseAssignment, id: "asg-2", status: "self_submitted" },
      },
      {
        cycle: { ...baseCycle, id: "cyc-3", status: "locked" },
        assignment: { ...baseAssignment, id: "asg-3", status: "not_started" },
      },
      {
        cycle: { ...baseCycle, id: "cyc-4", status: "published" },
        assignment: { ...baseAssignment, id: "asg-4", status: "published" },
      },
    ]);

    expect(actionable.map((x) => x.assignment.id)).toEqual(["asg-1", "asg-4"]);
  });

  it("supports cycle edit, step-back transitions, and deletion cleanly", () => {
    const created = createCycleForUser(MASTER_USER, {
      code: "EDP-TEST-EDIT",
      name: "Kỳ thử nghiệm sửa xóa",
      periodType: "semi_annual",
      startDate: "2026-07-01",
      endDate: "2026-12-31",
      initialStatus: "self_review",
    });
    expect(created.totalAssignments).toBeGreaterThan(0);

    // Step forward then step back
    const mgrStage = updateCycleStatusForUser(
      MASTER_USER,
      created.id,
      "manager_review"
    );
    expect(mgrStage.status).toBe("manager_review");

    const backToSelf = updateCycleStatusForUser(
      MASTER_USER,
      created.id,
      "self_review",
      "Lùi về tự đánh giá"
    );
    expect(backToSelf.status).toBe("self_review");

    // Edit metadata
    const edited = updateCycleDetailsForUser(MASTER_USER, created.id, {
      code: "EDP-TEST-EDITED",
      name: "Kỳ đã cập nhật tên",
      selfReviewDeadline: "2026-12-20",
    });
    expect(edited.code).toBe("EDP-TEST-EDITED");
    expect(edited.name).toBe("Kỳ đã cập nhật tên");
    expect(edited.selfReviewDeadline).toBe("2026-12-20");

    // Delete cycle
    const del = deleteCycleForUser(MASTER_USER, created.id, "Xóa kỳ thử nghiệm");
    expect(del.deletedCycleId).toBe(created.id);
    expect(del.deletedAssignmentsCount).toBe(created.totalAssignments);
    expect(listCyclesForUser(MASTER_USER).some((c) => c.id === created.id)).toBe(false);
  });
});
