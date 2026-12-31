import { describe, expect, it } from "vitest";
import {
  computePersonalFeeRankFromEntries,
  type RankableFeeEntry,
} from "../personal-rank";

describe("computePersonalFeeRankFromEntries", () => {
  const startDate = "2026-11-26";
  const endDate = "2026-12-25";

  const sampleEntries: RankableFeeEntry[] = [
    // emp-1: 3.5 fee (1 + 1.5 + 1) -> #1
    { employeeId: "emp-1", feeDate: "2026-12-01", feeValue: 1, isVoided: false },
    { employeeId: "emp-1", feeDate: "2026-12-02", feeValue: 1.5, isVoided: false },
    { employeeId: "emp-1", feeDate: "2026-12-03", feeValue: 1, isVoided: false },
    // emp-1 voided entry (ignored)
    { employeeId: "emp-1", feeDate: "2026-12-04", feeValue: 2, isVoided: true },
    // emp-2: 2.0 fee (0.5 + 1.5) -> tied #2
    { employeeId: "emp-2", feeDate: "2026-11-26", feeValue: 0.5, isVoided: false },
    { employeeId: "emp-2", feeDate: "2026-12-25", feeValue: 1.5, isVoided: false },
    // emp-3: 2.0 fee -> tied #2
    { employeeId: "emp-3", feeDate: "2026-12-10", feeValue: 2, isVoided: false },
    // emp-4: 1.0 fee -> #4 (standard competition ranking: 1, 2, 2, 4)
    { employeeId: "emp-4", feeDate: "2026-12-11", feeValue: 1, isVoided: false },
    // Out-of-period entries (ignored)
    { employeeId: "emp-4", feeDate: "2026-11-25", feeValue: 5, isVoided: false },
    { employeeId: "emp-4", feeDate: "2026-12-26", feeValue: 5, isVoided: false },
    // emp-5: only voided entries -> null
    { employeeId: "emp-5", feeDate: "2026-12-12", feeValue: 1, isVoided: true },
  ];

  it("returns #1 for highest total fee and ignores voided / out-of-period entries", () => {
    expect(
      computePersonalFeeRankFromEntries(
        sampleEntries,
        startDate,
        endDate,
        "emp-1"
      )
    ).toEqual({ rank: 1, totalRanked: 4 });
  });

  it("applies standard competition ranking (1, 2, 2, 4) for ties", () => {
    expect(
      computePersonalFeeRankFromEntries(
        sampleEntries,
        startDate,
        endDate,
        "emp-2"
      )
    ).toEqual({ rank: 2, totalRanked: 4 });

    expect(
      computePersonalFeeRankFromEntries(
        sampleEntries,
        startDate,
        endDate,
        "emp-3"
      )
    ).toEqual({ rank: 2, totalRanked: 4 });

    expect(
      computePersonalFeeRankFromEntries(
        sampleEntries,
        startDate,
        endDate,
        "emp-4"
      )
    ).toEqual({ rank: 4, totalRanked: 4 });
  });

  it("returns null when employee has no active fee in the period", () => {
    expect(
      computePersonalFeeRankFromEntries(
        sampleEntries,
        startDate,
        endDate,
        "emp-5"
      )
    ).toBeNull();
    expect(
      computePersonalFeeRankFromEntries(
        sampleEntries,
        startDate,
        endDate,
        "emp-unknown"
      )
    ).toBeNull();
  });
});
