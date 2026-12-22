import { beforeEach, describe, expect, it } from "vitest";
import {
  getAdminDashboardStats,
  getEmployeeDetailForUser,
  listEmployeesForUser,
  resetSandboxDatabase,
  updateEmployeeForUser,
} from "@/lib/data/repository";
import { addDaysIso, getTodayIsoVietnam } from "@/lib/fees/period";
import {
  AVATAR_MAX_BYTES,
  applyFourLanguageLevels,
  buildBirthdaysYearOverview,
  buildLanguageMatrixSummary,
  getContractExpiryStatus,
  getCoreLanguageLevel,
  validateAvatarFile,
} from "@/lib/hr/ops-insights";
import type { SessionUser } from "@/types/domain";

const GOM_USER: SessionUser = {
  id: "usr-gom",
  email: "gom@edpcaddie.vn",
  fullName: "Trần Thị Miên (GOM)",
  roles: ["gom"],
  primaryRole: "gom",
  scopedTeamIds: [],
  employeeId: "emp-gom-1",
  mode: "sandbox",
};

describe("Phase 9 (Ý 3) — Ảnh chân dung, Hợp đồng & Nhắc việc, Sinh nhật 12 tháng, Ngoại ngữ 4 thứ tiếng", () => {
  beforeEach(() => {
    resetSandboxDatabase(GOM_USER);
  });

  it("validates portrait file MIME types (JPG/PNG/WebP) and 5 MB size limit", () => {
    expect(validateAvatarFile({ type: "image/jpeg", size: 1024 * 500 })).toEqual({
      ok: true,
      ext: "jpg",
    });
    expect(validateAvatarFile({ type: "image/png", size: AVATAR_MAX_BYTES })).toEqual({
      ok: true,
      ext: "png",
    });
    expect(validateAvatarFile({ type: "image/webp", size: 2048 })).toEqual({
      ok: true,
      ext: "webp",
    });

    expect(validateAvatarFile({ type: "image/gif", size: 1024 }).ok).toBe(false);
    expect(validateAvatarFile({ type: "application/pdf", size: 1024 }).ok).toBe(false);
    expect(validateAvatarFile({ type: "image/jpeg", size: 0 }).ok).toBe(false);
    expect(
      validateAvatarFile({ type: "image/png", size: AVATAR_MAX_BYTES + 1 }).ok
    ).toBe(false);
  });

  it("classifies contract expiry status accurately (expired, expiring_soon, upcoming, ok, none)", () => {
    const today = "2026-12-23";
    expect(getContractExpiryStatus(null, today).status).toBe("none");
    expect(getContractExpiryStatus("2026-12-10", today)).toMatchObject({
      status: "expired",
      daysLeft: -13,
    });
    expect(getContractExpiryStatus("2026-12-23", today)).toMatchObject({
      status: "expiring_soon",
      daysLeft: 0,
    });
    expect(getContractExpiryStatus("2027-01-10", today)).toMatchObject({
      status: "expiring_soon",
      daysLeft: 18,
    });
    expect(getContractExpiryStatus("2027-02-05", today)).toMatchObject({
      status: "upcoming",
      daysLeft: 44,
    });
    expect(getContractExpiryStatus("2027-06-01", today).status).toBe("ok");
  });

  it("manages the 4-language matrix (Anh/Trung/Hàn/Nhật) and summarizes bilingual staff", () => {
    const next = applyFourLanguageLevels(
      [{ code: "vi", label: "Tiếng Việt", level: "Bản ngữ" }],
      { en: "Thành thạo", zh: "Cơ bản", ko: "Giao tiếp", ja: "" }
    );
    expect(next.find((l) => l.code === "vi")?.level).toBe("Bản ngữ");
    expect(getCoreLanguageLevel(next, "en")).toBe("Thành thạo");
    expect(getCoreLanguageLevel(next, "zh")).toBe("Cơ bản");
    expect(getCoreLanguageLevel(next, "ko")).toBe("Giao tiếp");
    expect(getCoreLanguageLevel(next, "ja")).toBe("");

    const employees = listEmployeesForUser(GOM_USER);
    const target = employees.find((e) => Boolean(e.cdCode))!;
    updateEmployeeForUser(GOM_USER, target.id, { languages: next });

    const refreshed = listEmployeesForUser(GOM_USER);
    const summary = buildLanguageMatrixSummary(refreshed);
    expect(summary.byLanguage).toHaveLength(4);
    const koStats = summary.byLanguage.find((l) => l.code === "ko")!;
    expect(koStats.total).toBeGreaterThanOrEqual(1);
    expect(koStats.fluentOrGood).toBeGreaterThanOrEqual(1);
  });

  it("persists avatarUrl & contract fields, writes contract history, and surfaces expiring reminders on Dashboard", () => {
    const employees = listEmployeesForUser(GOM_USER);
    const emp1 = employees.find((e) => e.teamCode === "T1" && Boolean(e.cdCode))!;
    const emp2 = employees.find(
      (e) => e.teamCode === "T1" && Boolean(e.cdCode) && e.id !== emp1.id
    )!;

    const today = getTodayIsoVietnam();
    const expiredDate = addDaysIso(today, -5);
    const soonDate = addDaysIso(today, 15);

    const updated1 = updateEmployeeForUser(
      GOM_USER,
      emp1.id,
      {
        avatarUrl: "https://example.supabase.co/storage/v1/object/public/employee-avatars/emp1.jpg",
        contractLabel: "HĐLĐ 1 năm",
        contractEndDate: expiredDate,
      },
      "Cập nhật hợp đồng và ảnh"
    );
    expect(updated1.avatarUrl).toContain("employee-avatars/emp1.jpg");
    expect(updated1.contractLabel).toBe("HĐLĐ 1 năm");
    expect(updated1.contractEndDate).toBe(expiredDate);

    updateEmployeeForUser(GOM_USER, emp2.id, {
      contractLabel: "HĐ Thử việc",
      contractEndDate: soonDate,
    });

    const detail1 = getEmployeeDetailForUser(GOM_USER, emp1.id)!;
    expect(detail1.history.some((h) => h.eventType === "contract_change")).toBe(true);

    const stats = getAdminDashboardStats(GOM_USER);
    expect(stats.contractsExpiring.expiredCount).toBeGreaterThanOrEqual(1);
    expect(stats.contractsExpiring.expiringSoonCount).toBeGreaterThanOrEqual(1);
    expect(stats.contractsExpiring.items[0].employeeId).toBe(emp1.id);
    expect(stats.contractsExpiring.items[0].status).toBe("expired");
  });

  it("builds a complete 12-month birthday calendar with today highlight and missing DOB list", () => {
    const employees = listEmployeesForUser(GOM_USER);
    const emp = employees.find((e) => Boolean(e.cdCode))!;
    const empNoDob = employees.find((e) => Boolean(e.cdCode) && e.id !== emp.id)!;

    updateEmployeeForUser(GOM_USER, emp.id, {
      privateDetails: { dateOfBirth: "1998-07-15" },
    });
    updateEmployeeForUser(GOM_USER, empNoDob.id, {
      privateDetails: { dateOfBirth: null },
    });

    const refreshed = listEmployeesForUser(GOM_USER);
    const overview = buildBirthdaysYearOverview(refreshed, "2026-07-15");

    expect(overview.currentMonth).toBe(7);
    const julyMatch = overview.byMonth[7].find((b) => b.employeeId === emp.id)!;
    expect(julyMatch).toBeDefined();
    expect(julyMatch.isToday).toBe(true);
    expect(julyMatch.turningAge).toBe(28);
    expect(
      overview.missingDobEmployees.some((m) => m.employeeId === empNoDob.id)
    ).toBe(true);
  });
});
